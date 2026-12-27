#include "protocol.hpp"

#include <msctf.h>
#include <objbase.h>
#include <shlobj.h>
#include <aclapi.h>
#include <sddl.h>
#include <wrl/client.h>
#include <wintrust.h>
#include <softpub.h>
#include <filesystem>
#include <iostream>
#include <iterator>
#include <string>
#include <string_view>
#include <vector>

namespace {

using Microsoft::WRL::ComPtr;
using flowwrite::service_id;
using flowwrite::profile_id;
using flowwrite::language;

struct RegistryKey {
    HKEY handle = nullptr;
    ~RegistryKey() { if (handle) RegCloseKey(handle); }
};

std::wstring clsid_path() {
    WCHAR name[40]{};
    if (!StringFromGUID2(service_id, name, static_cast<int>(std::size(name)))) return {};
    return std::wstring(L"Software\\Classes\\CLSID\\") + name;
}

std::wstring setup_path() {
    WCHAR path[MAX_PATH]{};
    const auto length = GetModuleFileNameW(nullptr, path, MAX_PATH);
    if (!length || length == MAX_PATH) return {};
    return path;
}

std::wstring local_dll() {
    const auto setup = setup_path();
    if (setup.empty()) return {};
    return (std::filesystem::path(setup).parent_path() / L"Flowwrite.dll").wstring();
}

std::vector<BYTE> trusted_signer(const std::wstring& path) {
    WINTRUST_FILE_INFO file{};
    file.cbStruct = sizeof(file);
    file.pcwszFilePath = path.c_str();
    WINTRUST_DATA data{};
    data.cbStruct = sizeof(data);
    data.dwUIChoice = WTD_UI_NONE;
    data.fdwRevocationChecks = WTD_REVOKE_WHOLECHAIN;
    data.dwUnionChoice = WTD_CHOICE_FILE;
    data.pFile = &file;
    data.dwStateAction = WTD_STATEACTION_VERIFY;
    data.dwProvFlags = WTD_REVOCATION_CHECK_CHAIN_EXCLUDE_ROOT;
    GUID action = WINTRUST_ACTION_GENERIC_VERIFY_V2;
    const auto result = WinVerifyTrust(nullptr, &action, &data);
    std::vector<BYTE> certificate;
    if (result == ERROR_SUCCESS) {
        const auto provider = WTHelperProvDataFromStateData(data.hWVTStateData);
        const auto signer = provider ? WTHelperGetProvSignerFromChain(provider, 0, FALSE, 0) : nullptr;
        const auto cert = signer ? WTHelperGetProvCertFromChain(signer, 0) : nullptr;
        if (cert && cert->pCert && cert->pCert->pbCertEncoded && cert->pCert->cbCertEncoded) {
            certificate.assign(cert->pCert->pbCertEncoded, cert->pCert->pbCertEncoded + cert->pCert->cbCertEncoded);
        }
    }
    data.dwStateAction = WTD_STATEACTION_CLOSE;
    WinVerifyTrust(nullptr, &action, &data);
    return certificate;
}

bool approved_dll(const std::wstring& dll) {
    const auto publisher = trusted_signer(setup_path());
    return !publisher.empty() && publisher == trusted_signer(dll);
}

bool approved_release(const std::wstring& dll, bool development) {
    if (development) return approved_dll(dll);
    const auto publisher = trusted_signer(setup_path());
    if (publisher.empty()) return false;
    constexpr const wchar_t* signed_files[] = {
        L"Flowwrite.dll", L"engine-test.exe", L"tsf-probe.exe",
        L"Flowwrite-words.ps1", L"personal-words.ps1", L"Flowwrite-launch.js",
        L"create-desktop-shortcut.ps1", L"install-signed.ps1"
    };
    const auto directory = std::filesystem::path(dll).parent_path();
    for (const auto* name : signed_files) {
        if (trusted_signer((directory / name).wstring()) != publisher) return false;
    }
    return true;
}

// Standard-user registration must point at files that cannot be changed by
// the registering user. An elevated administrator stages the signed release
// first, and then the original user registers the text service without elevation.
bool denies_access(const std::filesystem::path& path, DWORD access, bool directory) {
    const auto flags = FILE_FLAG_OPEN_REPARSE_POINT | (directory ? FILE_FLAG_BACKUP_SEMANTICS : 0);
    const HANDLE handle = CreateFileW(path.c_str(), access,
        FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, flags, nullptr);
    if (handle == INVALID_HANDLE_VALUE) return GetLastError() == ERROR_ACCESS_DENIED;
    CloseHandle(handle);
    return false;
}

bool regular_path(const std::filesystem::path& path, bool directory) {
    const auto attributes = GetFileAttributesW(path.c_str());
    return attributes != INVALID_FILE_ATTRIBUTES && !(attributes & FILE_ATTRIBUTE_REPARSE_POINT) &&
        static_cast<bool>(attributes & FILE_ATTRIBUTE_DIRECTORY) == directory;
}

bool trusted_owner_or_writer(PSID sid) {
    if (!sid || !IsValidSid(sid)) return false;
    if (IsWellKnownSid(sid, WinLocalSystemSid) || IsWellKnownSid(sid, WinBuiltinAdministratorsSid)) return true;
    PSID installer = nullptr;
    if (!ConvertStringSidToSidW(L"S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464", &installer)) return false;
    const bool trusted = EqualSid(sid, installer);
    LocalFree(installer);
    return trusted;
}

bool trusted_permissions(const std::filesystem::path& path) {
    PSECURITY_DESCRIPTOR descriptor = nullptr;
    PSID owner = nullptr;
    PACL acl = nullptr;
    const auto status = GetNamedSecurityInfoW(const_cast<LPWSTR>(path.c_str()), SE_FILE_OBJECT,
        OWNER_SECURITY_INFORMATION | DACL_SECURITY_INFORMATION, &owner, nullptr, &acl, nullptr, &descriptor);
    bool valid = status == ERROR_SUCCESS && descriptor && acl && IsValidAcl(acl) && trusted_owner_or_writer(owner);
    constexpr DWORD write_rights = GENERIC_WRITE | GENERIC_ALL | FILE_WRITE_DATA | FILE_APPEND_DATA |
        FILE_WRITE_EA | FILE_WRITE_ATTRIBUTES | FILE_DELETE_CHILD | DELETE | WRITE_DAC | WRITE_OWNER;
    for (DWORD i = 0; valid && i < acl->AceCount; ++i) {
        void* raw = nullptr;
        if (!GetAce(acl, i, &raw)) { valid = false; break; }
        const auto* header = static_cast<ACE_HEADER*>(raw);
        if (header->AceType == ACCESS_DENIED_ACE_TYPE) continue;
        // The standard Program Files ACL uses simple allow/deny ACEs.
        // Reject unreviewed conditional or object-specific entries.
        if (header->AceType != ACCESS_ALLOWED_ACE_TYPE) { valid = false; break; }
        const auto* ace = static_cast<ACCESS_ALLOWED_ACE*>(raw);
        PSID sid = const_cast<DWORD*>(&ace->SidStart);
        if (!(ace->Mask & write_rights)) continue;
        const bool creator_inheritance = (header->AceFlags & INHERIT_ONLY_ACE) && IsWellKnownSid(sid, WinCreatorOwnerSid);
        if (!creator_inheritance && !trusted_owner_or_writer(sid)) valid = false;
    }
    if (descriptor) LocalFree(descriptor);
    return valid;
}

bool protected_installation(const std::wstring& dll) {
    PWSTR program_files = nullptr;
    const auto result = SHGetKnownFolderPath(FOLDERID_ProgramFiles, KF_FLAG_DONT_VERIFY, nullptr, &program_files);
    const std::filesystem::path root = result == S_OK && program_files
        ? std::filesystem::path(program_files) / L"Flowwrite" : std::filesystem::path{};
    CoTaskMemFree(program_files);
    const std::filesystem::path library(dll), setup(setup_path());
    if (root.empty() || library.parent_path() != setup.parent_path()) return false;
    // Both files and every directory up to the application root must be
    // present, local, non-reparse and protected against modification.
    const auto equal_path = [](const std::filesystem::path& a, const std::filesystem::path& b) {
        return CompareStringOrdinal(a.c_str(), -1, b.c_str(), -1, TRUE) == CSTR_EQUAL;
    };
    bool reached_root = false;
    constexpr DWORD directory_access[] = {FILE_ADD_FILE, FILE_ADD_SUBDIRECTORY, FILE_DELETE_CHILD, DELETE, WRITE_DAC, WRITE_OWNER};
    for (auto directory = library.parent_path(); !directory.empty(); directory = directory.parent_path()) {
        if (!regular_path(directory, true) || !trusted_permissions(directory)) return false;
        for (const DWORD access : directory_access) {
            if (!denies_access(directory, access, true)) return false;
        }
        if (equal_path(directory, root)) { reached_root = true; break; }
        if (equal_path(directory, directory.root_path())) break;
    }
    if (!reached_root || GetDriveTypeW(root.root_path().c_str()) != DRIVE_FIXED ||
        !regular_path(root.parent_path(), true) || !trusted_permissions(root.parent_path())) return false;
    // A user who can replace the application directory from its parent could
    // also replace otherwise protected files.
    if (!denies_access(root.parent_path(), FILE_DELETE_CHILD, true)) return false;
    constexpr DWORD file_access[] = {FILE_WRITE_DATA, FILE_APPEND_DATA, DELETE, WRITE_DAC, WRITE_OWNER};
    constexpr const wchar_t* required_files[] = {
        L"Flowwrite.dll", L"Flowwrite-setup.exe", L"engine-test.exe", L"tsf-probe.exe",
        L"Flowwrite-words.ps1", L"personal-words.ps1", L"Flowwrite-launch.js",
        L"create-desktop-shortcut.ps1", L"install-signed.ps1",
        L"flowwrite.ico", L"wordmark.png", L"flowwrite-dictionary.tsv", L"THIRD-PARTY-NOTICES.txt"
    };
    for (const auto* name : required_files) {
        const auto file = library.parent_path() / name;
        if (!regular_path(file, false) || !trusted_permissions(file)) return false;
        for (const DWORD access : file_access) {
            if (!denies_access(file, access, false)) return false;
        }
    }
    return true;
}

bool registered_path(const std::wstring& key, const std::wstring& dll) {
    const auto server = key + L"\\InprocServer32";
    WCHAR path[MAX_PATH]{};
    DWORD size = sizeof(path);
    const auto result = RegGetValueW(HKEY_CURRENT_USER, server.c_str(), nullptr, RRF_RT_REG_SZ,
                                    nullptr, path, &size);
    return result == ERROR_SUCCESS && std::wstring_view(path) == dll;
}

HRESULT write_com_registration(const std::wstring& key, const std::wstring& dll) {
    RegistryKey clsid;
    DWORD disposition = 0;
    const auto opened = RegCreateKeyExW(HKEY_CURRENT_USER, key.c_str(), 0, nullptr, 0,
                                       KEY_READ | KEY_WRITE, nullptr, &clsid.handle, &disposition);
    if (opened != ERROR_SUCCESS) return HRESULT_FROM_WIN32(opened);
    if (disposition != REG_CREATED_NEW_KEY) return HRESULT_FROM_WIN32(ERROR_ALREADY_EXISTS);

    RegistryKey server;
    auto result = RegCreateKeyExW(clsid.handle, L"InprocServer32", 0, nullptr, 0,
                                  KEY_WRITE, nullptr, &server.handle, nullptr);
    if (result == ERROR_SUCCESS) {
        result = RegSetValueExW(server.handle, nullptr, 0, REG_SZ, reinterpret_cast<const BYTE*>(dll.c_str()),
                                static_cast<DWORD>((dll.size() + 1) * sizeof(wchar_t)));
    }
    if (result == ERROR_SUCCESS) {
        constexpr wchar_t threading[] = L"Apartment";
        result = RegSetValueExW(server.handle, L"ThreadingModel", 0, REG_SZ,
                                reinterpret_cast<const BYTE*>(threading), sizeof(threading));
    }
    if (result != ERROR_SUCCESS) RegDeleteTreeW(HKEY_CURRENT_USER, key.c_str());
    return HRESULT_FROM_WIN32(result);
}

HRESULT install(ITfInputProcessorProfiles* profiles, ITfCategoryMgr* categories,
                const std::wstring& key, const std::wstring& dll, bool development) {
    if (!std::filesystem::is_regular_file(dll)) {
        return HRESULT_FROM_WIN32(ERROR_FILE_NOT_FOUND);
    }
    if (!development && !protected_installation(dll)) return E_ACCESSDENIED;
    if (!approved_release(dll, development)) return TRUST_E_SUBJECT_NOT_TRUSTED;
    auto result = write_com_registration(key, dll);
    if (FAILED(result)) return result;

    bool registered = false;
    bool categorized = false;
    constexpr wchar_t name[] = L"Untied Type";
    result = profiles->Register(service_id);
    if (SUCCEEDED(result)) {
        registered = true;
        result = profiles->AddLanguageProfile(service_id, language, profile_id,
                                               name, static_cast<ULONG>(std::size(name) - 1),
                                               dll.c_str(), static_cast<ULONG>(dll.size()), 0);
    }
    if (SUCCEEDED(result)) {
        result = categories->RegisterCategory(service_id, GUID_TFCAT_TIP_KEYBOARD, service_id);
        categorized = SUCCEEDED(result);
    }
    if (SUCCEEDED(result)) result = profiles->EnableLanguageProfile(service_id, language, profile_id, TRUE);

    if (FAILED(result)) {
        if (categorized) categories->UnregisterCategory(service_id, GUID_TFCAT_TIP_KEYBOARD, service_id);
        if (registered) profiles->Unregister(service_id);
        RegDeleteTreeW(HKEY_CURRENT_USER, key.c_str());
    }
    return result;
}

HRESULT uninstall(ITfInputProcessorProfiles* profiles, ITfCategoryMgr* categories, const std::wstring& key) {
    profiles->EnableLanguageProfile(service_id, language, profile_id, FALSE);
    categories->UnregisterCategory(service_id, GUID_TFCAT_TIP_KEYBOARD, service_id);
    profiles->Unregister(service_id);
    const auto result = RegDeleteTreeW(HKEY_CURRENT_USER, key.c_str());
    return result == ERROR_FILE_NOT_FOUND ? S_OK : HRESULT_FROM_WIN32(result);
}

HRESULT run(std::string_view action) {
    ComPtr<ITfInputProcessorProfiles> profiles;
    auto result = CoCreateInstance(CLSID_TF_InputProcessorProfiles, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&profiles));
    if (FAILED(result)) return result;
    const bool development = action == "--install-development" || action == "--check-development";
    if (action == "--check" || action == "--check-development") {
        BOOL enabled = FALSE;
        result = profiles->IsEnabledLanguageProfile(service_id, language, profile_id, &enabled);
        if (FAILED(result)) return result;
        const auto dll = local_dll();
        return enabled && !dll.empty() && registered_path(clsid_path(), dll) &&
            (development || protected_installation(dll)) && approved_release(dll, development)
            ? S_OK : HRESULT_FROM_WIN32(ERROR_NOT_FOUND);
    }

    ComPtr<ITfCategoryMgr> categories;
    result = CoCreateInstance(CLSID_TF_CategoryMgr, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&categories));
    if (FAILED(result)) return result;
    const auto key = clsid_path();
    if (key.empty()) return E_FAIL;
    if (action == "--uninstall") return uninstall(profiles.Get(), categories.Get(), key);
    const auto dll = local_dll();
    return dll.empty() ? E_FAIL : install(profiles.Get(), categories.Get(), key, dll, development);
}
}

int main(int argc, char** argv) {
    const std::string_view action = argc == 2 ? argv[1] : "";
    if (action != "--install" && action != "--uninstall" && action != "--check" &&
        action != "--install-development" && action != "--check-development") {
        std::cerr << "Use --install, --uninstall, or --check. Signed development testing also supports --install-development and --check-development.\n";
        return 2;
    }

    const auto init = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    HRESULT result = init;
    if (SUCCEEDED(init)) {
        try { result = run(action); } catch (...) { result = E_FAIL; }
        CoUninitialize();
    }
    if (FAILED(result)) {
        std::cerr << action << " failed: 0x" << std::hex << static_cast<unsigned long>(result) << '\n';
        return 1;
    }
    std::cout << "Untied Type " << action << " succeeded.\n";
}
