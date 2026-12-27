#include "engine.hpp"
#include "input_privacy.hpp"
#include "protocol.hpp"

#include <msctf.h>
#include <oleauto.h>
#include <shlobj.h>
#include <atomic>
#include <cstdint>
#include <filesystem>
#include <iterator>
#include <memory>
#include <new>
#include <optional>
#include <sstream>
#include <wrl/client.h>
#include <initguid.h>
#include <inputscope.h>

extern "C" const char flowwrite_dictionary_begin[];
extern "C" const char flowwrite_dictionary_end[];

namespace {

using Microsoft::WRL::ComPtr;
using flowwrite::Engine;
using flowwrite::SpacePhase;
using flowwrite::SpaceResult;
using flowwrite::writing_scopes;

HMODULE module = nullptr;
std::atomic<long> objects{0};
std::atomic<long> locks{0};

class Lifetime {
public:
    Lifetime() { ++objects; }
    virtual ~Lifetime() { --objects; }
    ULONG retain() { return ++refs_; }
    ULONG release() {
        const auto remaining = --refs_;
        if (!remaining) delete this;
        return remaining;
    }
private:
    std::atomic<ULONG> refs_{1};
};

static_assert(IS_TEXT == flowwrite::text_scope_id && IS_CHAT == flowwrite::chat_scope_id &&
              IS_CHAT_WITHOUT_EMOJI == flowwrite::chat_no_emoji_id);
constexpr InputScope text_scope[] = {IS_TEXT};
constexpr InputScope chat_scopes[] = {IS_CHAT, IS_CHAT_WITHOUT_EMOJI};
static_assert(writing_scopes(text_scope, 1));
static_assert(writing_scopes(chat_scopes, 2));
static_assert(!writing_scopes<InputScope>(nullptr, 0));
static_assert([] {
    for (const auto scope : {IS_DEFAULT, IS_PASSWORD, IS_PRIVATE, IS_NUMERIC_PASSWORD,
        IS_NUMERIC_PIN, IS_ALPHANUMERIC_PIN, IS_ALPHANUMERIC_PIN_SET, IS_DIGITS, IS_NUMBER,
        IS_EMAILNAME_OR_ADDRESS, IS_CURRENCY_AMOUNT, IS_TELEPHONE_FULLTELEPHONENUMBER}) {
        const InputScope mixed[] = {IS_CHAT,scope};
        if (writing_scopes(&scope,1) || writing_scopes(mixed,2)) return false;
    }
    return true;
}());

bool ordinary_mode(ITfThreadMgrEx* manager) {
    DWORD flags = 0;
    return manager && manager->GetActiveFlags(&flags) == S_OK && !(flags & (TF_TMF_SECUREMODE | TF_TMF_CONSOLE));
}

// Only an explicit per-user enable value authorizes correction. The desktop
// manager initializes the default in the user's registry. Missing, invalid or
// unreadable settings in isolated hosts pause corrections.
constexpr bool correction_allowed(LSTATUS status, DWORD size, DWORD enabled) {
    return status == ERROR_SUCCESS && size == sizeof(DWORD) && enabled == 1;
}

static_assert(!correction_allowed(ERROR_FILE_NOT_FOUND, 0, 0));
static_assert(!correction_allowed(ERROR_PATH_NOT_FOUND, 0, 0));
static_assert(correction_allowed(ERROR_SUCCESS, sizeof(DWORD), 1));
static_assert(!correction_allowed(ERROR_SUCCESS, sizeof(DWORD), 0));
static_assert(!correction_allowed(ERROR_SUCCESS, sizeof(DWORD), 2));
static_assert(!correction_allowed(ERROR_ACCESS_DENIED, 0, 0));
static_assert(!correction_allowed(ERROR_UNSUPPORTED_TYPE, 0, 0));

bool autocorrect_enabled() {
    DWORD enabled = 0;
    DWORD size = sizeof(enabled);
    const auto status = RegGetValueW(HKEY_CURRENT_USER, L"Software\\Flowwrite\\Settings",
        L"AutocorrectEnabled", RRF_RT_REG_DWORD, nullptr, &enabled, &size);
    return correction_allowed(status, size, enabled);
}

struct ProfileFile {
    HANDLE handle = INVALID_HANDLE_VALUE;
    ~ProfileFile() { if (handle != INVALID_HANDLE_VALUE) CloseHandle(handle); }
};

struct ProfileStamp {
    std::filesystem::path path;
    FILETIME modified{};
    DWORD size = 0;
};

bool same_stamp(const ProfileStamp& left, const ProfileStamp& right) {
    return left.path == right.path && left.size == right.size &&
        CompareFileTime(&left.modified, &right.modified) == 0;
}

std::optional<ProfileStamp> load_preferences(Engine& engine, const std::filesystem::path& personal) {
    // Validate and read the same open file. Opening the final reparse point itself
    // prevents a replaced preference file from redirecting reads elsewhere.
    if (GetDriveTypeW(personal.root_path().c_str()) != DRIVE_FIXED) return {};
    const auto parent_attributes = GetFileAttributesW(personal.parent_path().c_str());
    if (parent_attributes == INVALID_FILE_ATTRIBUTES || (parent_attributes & FILE_ATTRIBUTE_REPARSE_POINT)) return {};
    ProfileFile file{CreateFileW(personal.c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_DELETE, nullptr,
                                 OPEN_EXISTING, FILE_FLAG_OPEN_REPARSE_POINT, nullptr)};
    if (file.handle == INVALID_HANDLE_VALUE || GetFileType(file.handle) != FILE_TYPE_DISK) return {};
    // Check the final path of the actual open handle before reading. This
    // additionally rejects redirection through an ancestor or a replaced path.
    const auto expected = std::wstring(L"\\\\?\\") + personal.wstring();
    WCHAR final_path[MAX_PATH + 4]{};
    const auto final_length = GetFinalPathNameByHandleW(file.handle, final_path,
        static_cast<DWORD>(std::size(final_path)), FILE_NAME_NORMALIZED | VOLUME_NAME_DOS);
    if (!final_length || final_length >= std::size(final_path) ||
        CompareStringOrdinal(final_path, static_cast<int>(final_length), expected.c_str(),
            static_cast<int>(expected.size()), TRUE) != CSTR_EQUAL) return {};
    BY_HANDLE_FILE_INFORMATION info{};
    if (!GetFileInformationByHandle(file.handle, &info) ||
        (info.dwFileAttributes & (FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT)) ||
        info.nFileSizeHigh || info.nFileSizeLow > 2 * 1024 * 1024) return {};
    std::string contents(info.nFileSizeLow, '\0');
    DWORD read = 0;
    if (!contents.empty() && (!ReadFile(file.handle, contents.data(), info.nFileSizeLow, &read, nullptr) ||
                             read != info.nFileSizeLow)) return {};
    std::istringstream preferences(std::move(contents));
    if (!engine.load_personal(preferences)) return {};
    return ProfileStamp{personal, info.ftLastWriteTime, info.nFileSizeLow};
}

class PersonalPreferences {
public:
    PersonalPreferences() {
        PWSTR local = nullptr;
        if (SHGetKnownFolderPath(FOLDERID_LocalAppData, KF_FLAG_DONT_VERIFY, nullptr, &local) == S_OK && local) {
            user_ = std::filesystem::path(local) / L"Flowwrite" / L"flowwrite-personal.tsv";
        }
        CoTaskMemFree(local);
        WCHAR file[MAX_PATH]{};
        const auto length = GetModuleFileNameW(module, file, MAX_PATH);
        if (length && length < MAX_PATH) legacy_ = std::filesystem::path(file).parent_path() / L"flowwrite-personal.tsv";
    }

    void refresh(Engine& engine) {
        WIN32_FILE_ATTRIBUTE_DATA data{};
        auto path = user_;
        if (path.empty() || !GetFileAttributesExW(path.c_str(), GetFileExInfoStandard, &data)) {
            const auto error = path.empty() ? ERROR_PATH_NOT_FOUND : GetLastError();
            if (error != ERROR_FILE_NOT_FOUND && error != ERROR_PATH_NOT_FOUND) return;
            path = legacy_;
            if (path.empty() || !GetFileAttributesExW(path.c_str(), GetFileExInfoStandard, &data)) {
                const auto legacy_error = path.empty() ? ERROR_PATH_NOT_FOUND : GetLastError();
                if (loaded_ && (legacy_error == ERROR_FILE_NOT_FOUND || legacy_error == ERROR_PATH_NOT_FOUND)) {
                    std::istringstream empty;
                    engine.load_personal(empty);
                    loaded_.reset();
                }
                return;
            }
        }
        if (data.nFileSizeHigh || data.nFileSizeLow > 2 * 1024 * 1024 ||
            (data.dwFileAttributes & (FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT))) return;
        const ProfileStamp current{path, data.ftLastWriteTime, data.nFileSizeLow};
        if (loaded_ && same_stamp(*loaded_, current)) return;
        if (auto stamp = load_preferences(engine, path)) loaded_ = std::move(stamp);
    }
private:
    std::filesystem::path user_, legacy_;
    std::optional<ProfileStamp> loaded_;
};

std::unique_ptr<Engine> load_engine() {
    // The base dictionary is linked into read-only data covered by the DLL's signature.
    const auto start = reinterpret_cast<std::uintptr_t>(flowwrite_dictionary_begin);
    const auto end = reinterpret_cast<std::uintptr_t>(flowwrite_dictionary_end);
    if (end <= start) return nullptr;
    const auto size = end - start;
    if (!size || size > 8 * 1024 * 1024) return nullptr;
    std::istringstream source(std::string(flowwrite_dictionary_begin, size));
    return std::make_unique<Engine>(source);
}

bool focused_context(ITfThreadMgrEx* manager, ITfContext* context) {
    ComPtr<ITfDocumentMgr> document;
    ComPtr<ITfContext> active;
    if (!manager || !context || manager->GetFocus(&document) != S_OK || !document ||
        document->GetTop(&active) != S_OK || !active) return false;
    // Compare COM identities, even if the host returns different interface pointers.
    ComPtr<IUnknown> target_id, active_id;
    return context->QueryInterface(IID_PPV_ARGS(&target_id)) == S_OK && target_id &&
        active.As(&active_id) == S_OK && target_id.Get() == active_id.Get();
}

bool allowed_scope(ITfContext* context, TfEditCookie cookie, ITfRange* range) {
    ComPtr<ITfReadOnlyProperty> property;
    if (!range || context->GetAppProperty(GUID_PROP_INPUTSCOPE, &property) != S_OK || !property) return false;
    VARIANT value;
    VariantInit(&value);
    HRESULT result = property->GetValue(cookie, range, &value);
    ComPtr<ITfInputScope> scope;
    if (result == S_OK && value.vt == VT_UNKNOWN && value.punkVal) value.punkVal->QueryInterface(IID_PPV_ARGS(&scope));
    VariantClear(&value);
    if (!scope) return false;
    InputScope* scopes = nullptr;
    UINT count = 0;
    const auto scope_result = scope->GetInputScopes(&scopes, &count);
    const bool allowed = scope_result == S_OK && writing_scopes(scopes, count);
    CoTaskMemFree(scopes);
    return allowed;
}

bool plain_space(WPARAM key) {
    if (key != VK_SPACE) return false;
    for (const int modifier : {VK_CONTROL, VK_MENU, VK_SHIFT, VK_LWIN, VK_RWIN}) {
        if (GetKeyState(modifier) & 0x8000) return false;
    }
    return true;
}

// A scope is only an allowlist. Other host metadata may still veto a field.
bool clear_compartment(ITfCompartmentMgr* compartments, REFGUID id) {
    ComPtr<ITfCompartment> compartment;
    if (compartments->GetCompartment(id,&compartment)!=S_OK || !compartment) return false;
    VARIANT value;
    VariantInit(&value);
    const auto status=compartment->GetValue(&value);
    const bool clear=(status==S_FALSE && value.vt==VT_EMPTY) ||
                     (status==S_OK && value.vt==VT_I4 && value.lVal==0);
    VariantClear(&value);
    return clear;
}

bool editable_context(ITfContext* context) {
    TF_STATUS status{};
    ComPtr<ITfCompartmentMgr> compartments;
    return context->GetStatus(&status)==S_OK &&
        !(status.dwDynamicFlags & (TF_SD_READONLY | TF_SD_LOADING)) &&
        context->QueryInterface(IID_PPV_ARGS(&compartments))==S_OK && compartments &&
        clear_compartment(compartments.Get(),GUID_COMPARTMENT_KEYBOARD_DISABLED) &&
        clear_compartment(compartments.Get(),GUID_COMPARTMENT_EMPTYCONTEXT);
}

// Inspect only control metadata on this thread. Never request window text.
enum class Control { unknown, ordinary, dialog, restricted, password };

Control control_type(HWND window) {
    WCHAR name[256]{};
    const auto length=RealGetWindowClassW(window,name,static_cast<UINT>(std::size(name)));
    if (!length || length>=std::size(name)-1) return Control::unknown;
    const auto starts_with=[&](const wchar_t* prefix) {
        const auto size=lstrlenW(prefix);
        return static_cast<int>(length)>=size && CompareStringOrdinal(name,size,prefix,size,TRUE)==CSTR_EQUAL;
    };
    if (starts_with(L"#32770") || starts_with(L"WindowsForms10.Window")) return Control::dialog;
    if (starts_with(L"Edit") || starts_with(L"RichEdit") ||
        starts_with(L"WindowsForms10.EDIT") || starts_with(L"WindowsForms10.RichEdit")) {
        SetLastError(ERROR_SUCCESS);
        const auto style=GetWindowLongPtrW(window,GWL_STYLE);
        if (!style && GetLastError()!=ERROR_SUCCESS) return Control::unknown;
        if (style & ES_PASSWORD) return Control::password;
        if (style & (ES_READONLY | ES_NUMBER)) return Control::restricted;
    }
    return Control::ordinary;
}

// For a native sign-in dialog, stay paused even in other fields while a
// password control is visible. Never enumerate the desktop or other apps.
struct DialogCheck {
    unsigned visited=0;
    bool allowed=true;
    static BOOL CALLBACK inspect(HWND child, LPARAM state) {
        auto& check=*reinterpret_cast<DialogCheck*>(state);
        if (++check.visited>128 || GetWindowThreadProcessId(child,nullptr)!=GetCurrentThreadId())
            check.allowed=false;
        else if (IsWindowVisible(child)) {
            const auto type=control_type(child);
            if (type==Control::unknown || type==Control::password) check.allowed=false;
        }
        return check.allowed;
    }
};

bool ordinary_window(HWND window) {
    if (!window || window!=::GetFocus() || !IsWindowEnabled(window) || !IsWindowVisible(window) ||
        GetWindowThreadProcessId(window,nullptr)!=GetCurrentThreadId()) return false;
    const auto root=GetAncestor(window,GA_ROOT);
    if (!root || root!=GetForegroundWindow() || GetWindowThreadProcessId(root,nullptr)!=GetCurrentThreadId())
        return false;
    const auto type=control_type(window);
    if (type==Control::unknown || type==Control::password || type==Control::restricted) return false;
    const auto parent=control_type(root);
    if (parent!=Control::dialog) return parent==Control::ordinary;
    DialogCheck check;
    EnumChildWindows(root,DialogCheck::inspect,reinterpret_cast<LPARAM>(&check));
    return check.allowed && check.visited>0;
}

struct KeyboardData {
    std::unique_ptr<Engine> engine;
    std::optional<PersonalPreferences> preferences;
};

// All ranges and window references expire at the end of one synchronous
// edit session. Never carry a scope decision or text into a different field.
class WindowsField {
public:
    WindowsField(ITfContext* context, ITfThreadMgrEx* manager, TfEditCookie cookie, KeyboardData& data)
        : context_(context), manager_(manager), cookie_(cookie), data_(data), window_(::GetFocus()) {}

    bool ready() const {
        return ordinary_mode(manager_) && autocorrect_enabled() && focused_context(manager_,context_) &&
            editable_context(context_) && ordinary_window(window_);
    }

    bool prepare_ranges() {
        if (!empty_caret(caret_) || !allowed_scope(context_,cookie_,caret_.Get())) return false;
        constexpr LONG limit=Engine::prefix_limit;
        LONG left=0, right=0;
        if (caret_->Clone(&before_)!=S_OK || !before_ ||
            before_->ShiftStart(cookie_,-limit,&left,nullptr)!=S_OK || left>=0 || left < -limit ||
            caret_->Clone(&after_)!=S_OK || !after_ ||
            after_->ShiftEnd(cookie_,1,&right,nullptr)!=S_OK || right<0 || right>1) return false;
        before_size_=static_cast<ULONG>(-left);
        after_size_=static_cast<ULONG>(right);
        return true;
    }

    bool permitted() const {
        ComPtr<ITfRange> current;
        BOOL same=FALSE;
        return empty_caret(current) && caret_->IsEqualStart(cookie_,current.Get(),TF_ANCHOR_START,&same)==S_OK && same &&
            allowed_scope(context_,cookie_,current.Get()) && allowed_scope(context_,cookie_,before_.Get()) &&
            allowed_scope(context_,cookie_,after_.Get()) && ready();
    }

    void refresh_preferences(Engine& engine) {
        if (!data_.preferences) data_.preferences.emplace();
        data_.preferences->refresh(engine);
    }

    bool read_prefix(std::wstring& text) const { return read(before_.Get(),before_size_,text); }
    bool read_suffix(std::wstring& text) const { return read(after_.Get(),after_size_,text); }

    bool select_replacement(std::size_t offset) {
        LONG moved=0;
        if (offset>before_size_ || before_->ShiftStart(cookie_,static_cast<LONG>(offset),&moved,nullptr)!=S_OK ||
            moved!=static_cast<LONG>(offset)) return false;
        before_size_-=static_cast<ULONG>(offset);
        return true;
    }

    SpaceResult commit(const std::wstring& replacement) {
        if (before_->SetText(cookie_,0,replacement.data(),static_cast<LONG>(replacement.size()))!=S_OK)
            return SpaceResult::blocked;
        // The text already contains Space, even if the host cannot set its caret.
        if (before_->Collapse(cookie_,TF_ANCHOR_END)!=S_OK) return SpaceResult::applied_reset;
        TF_SELECTION next{before_.Get(),{TF_AE_NONE,FALSE}};
        return context_->SetSelection(cookie_,1,&next)==S_OK ? SpaceResult::applied : SpaceResult::applied_reset;
    }
private:
    bool empty_caret(ComPtr<ITfRange>& caret) const {
        TF_SELECTION selection{};
        ULONG fetched=0;
        const auto result=context_->GetSelection(cookie_,TF_DEFAULT_SELECTION,1,&selection,&fetched);
        caret.Attach(selection.range);
        BOOL empty=FALSE;
        return result==S_OK && fetched==1 && caret && !selection.style.fInterimChar &&
               caret->IsEmpty(cookie_,&empty)==S_OK && empty;
    }

    bool read(ITfRange* range, ULONG expected, std::wstring& text) const {
        if (!expected) { text.clear(); return true; }
        WCHAR buffer[Engine::prefix_limit]{};
        ULONG count=0;
        if (expected>std::size(buffer) || range->GetText(cookie_,0,buffer,expected,&count)!=S_OK || count!=expected)
            return false;
        text.assign(buffer,count);
        return true;
    }
    ITfContext* context_;
    ITfThreadMgrEx* manager_;
    TfEditCookie cookie_;
    KeyboardData& data_;
    HWND window_;
    ComPtr<ITfRange> caret_, before_, after_;
    ULONG before_size_=0, after_size_=0;
};

class SpaceEdit final : public ITfEditSession, private Lifetime {
public:
    SpaceEdit(ITfContext* context, std::shared_ptr<KeyboardData> data, ITfThreadMgrEx* manager,
              std::size_t review_words, SpacePhase phase)
        : context_(context), data_(std::move(data)), manager_(manager), review_words_(review_words), phase_(phase) {}

    SpaceResult result() const { return result_; }

    STDMETHODIMP QueryInterface(REFIID id, void** out) override {
        if (!out) return E_POINTER;
        *out = nullptr;
        if (id != IID_IUnknown && id != IID_ITfEditSession) return E_NOINTERFACE;
        *out = static_cast<ITfEditSession*>(this);
        AddRef();
        return S_OK;
    }
    STDMETHODIMP_(ULONG) AddRef() override { return retain(); }
    STDMETHODIMP_(ULONG) Release() override { return release(); }

    STDMETHODIMP DoEditSession(TfEditCookie cookie) override {
        try {
            WindowsField field(context_.Get(),manager_.Get(),cookie,*data_);
            result_=flowwrite::process_space(field,phase_,*data_->engine,review_words_);
            return result_==SpaceResult::eligible || result_==SpaceResult::applied ||
                result_==SpaceResult::applied_reset ? S_OK : S_FALSE;
        } catch (...) { result_=SpaceResult::blocked; return E_FAIL; }
    }

private:
    ComPtr<ITfContext> context_;
    std::shared_ptr<KeyboardData> data_;
    ComPtr<ITfThreadMgrEx> manager_;
    const std::size_t review_words_;
    const SpacePhase phase_;
    SpaceResult result_=SpaceResult::blocked;
};

class Service final : public ITfTextInputProcessor, public ITfKeyEventSink, private Lifetime {
public:
    STDMETHODIMP QueryInterface(REFIID id, void** out) override {
        if (!out) return E_POINTER;
        *out = nullptr;
        if (id == IID_IUnknown || id == IID_ITfTextInputProcessor) *out = static_cast<ITfTextInputProcessor*>(this);
        else if (id == IID_ITfKeyEventSink) *out = static_cast<ITfKeyEventSink*>(this);
        else return E_NOINTERFACE;
        AddRef();
        return S_OK;
    }
    STDMETHODIMP_(ULONG) AddRef() override { return retain(); }
    STDMETHODIMP_(ULONG) Release() override { return release(); }

    STDMETHODIMP Activate(ITfThreadMgr* manager, TfClientId id) override {
        if (!manager || !id || keys_) return E_INVALIDARG;
        ComPtr<ITfThreadMgrEx> extended;
        if (FAILED(manager->QueryInterface(IID_PPV_ARGS(&extended))) || !ordinary_mode(extended.Get())) return S_OK;
        try {
            data_ = std::make_shared<KeyboardData>();
            data_->engine = load_engine();
        } catch (...) { return E_FAIL; }
        if (!data_->engine) return S_OK;
        const auto result = manager->QueryInterface(IID_PPV_ARGS(&keys_));
        if (FAILED(result)) return result;
        manager_ = extended;
        id_ = id;
        const auto advised = keys_->AdviseKeyEventSink(id_, this, TRUE);
        if (FAILED(advised)) { keys_.Reset(); manager_.Reset(); id_ = 0; }
        return advised;
    }
    STDMETHODIMP Deactivate() override {
        if (keys_) keys_->UnadviseKeyEventSink(id_);
        keys_.Reset();
        manager_.Reset();
        id_ = 0;
        review_.reset();
        data_.reset();
        return S_OK;
    }
    STDMETHODIMP OnSetFocus(BOOL) override { review_.reset(); return S_OK; }
    STDMETHODIMP OnTestKeyDown(ITfContext* context, WPARAM key, LPARAM, BOOL* eaten) override {
        if (key == VK_CONTROL || key == VK_BACK || key == VK_DELETE || key == VK_TAB ||
            key == VK_RETURN || (key >= VK_PRIOR && key <= VK_DOWN)) review_.reset();
        return handle(context,key,eaten,SpacePhase::probe);
    }
    STDMETHODIMP OnKeyDown(ITfContext* context, WPARAM key, LPARAM, BOOL* eaten) override {
        return handle(context,key,eaten,SpacePhase::edit);
    }
    STDMETHODIMP OnTestKeyUp(ITfContext*, WPARAM, LPARAM, BOOL* eaten) override { return pass(eaten); }
    STDMETHODIMP OnKeyUp(ITfContext*, WPARAM, LPARAM, BOOL* eaten) override { return pass(eaten); }
    STDMETHODIMP OnPreservedKey(ITfContext*, REFGUID, BOOL* eaten) override { return pass(eaten); }

private:
    HRESULT handle(ITfContext* context, WPARAM key, BOOL* eaten, SpacePhase phase) {
        if (!eaten) return E_POINTER;
        *eaten = FALSE;
        if (key!=VK_SPACE) return S_OK;
        if (!plain_space(key) || !context || !data_ || !data_->engine || !id_ ||
            !ordinary_mode(manager_.Get()) || !autocorrect_enabled() || !ordinary_window(::GetFocus())) {
            review_.reset();
            return S_OK;
        }
        auto* raw = new (std::nothrow) SpaceEdit(context,data_,manager_.Get(),review_.words(),phase);
        if (!raw) { review_.reset(); return S_OK; }
        ComPtr<ITfEditSession> session;
        session.Attach(raw);
        HRESULT edit_result = E_FAIL;
        const auto access = phase==SpacePhase::probe ? TF_ES_READ : TF_ES_READWRITE;
        const auto result = context->RequestEditSession(id_,session.Get(),TF_ES_SYNC | access,&edit_result);
        *eaten = result == S_OK && edit_result == S_OK;
        review_.finish(result==S_OK && (edit_result==S_OK || edit_result==S_FALSE) ? raw->result() : SpaceResult::blocked);
        return S_OK;
    }

    static HRESULT pass(BOOL* eaten) {
        if (!eaten) return E_POINTER;
        *eaten = FALSE;
        return S_OK;
    }
    ComPtr<ITfKeystrokeMgr> keys_;
    TfClientId id_ = 0;
    flowwrite::ReviewWindow review_;
    std::shared_ptr<KeyboardData> data_;
    ComPtr<ITfThreadMgrEx> manager_;
};

class Factory final : public IClassFactory, private Lifetime {
public:
    STDMETHODIMP QueryInterface(REFIID id, void** out) override {
        if (!out) return E_POINTER;
        *out = nullptr;
        if (id != IID_IUnknown && id != IID_IClassFactory) return E_NOINTERFACE;
        *out = static_cast<IClassFactory*>(this);
        AddRef();
        return S_OK;
    }
    STDMETHODIMP_(ULONG) AddRef() override { return retain(); }
    STDMETHODIMP_(ULONG) Release() override { return release(); }
    STDMETHODIMP CreateInstance(IUnknown* outer, REFIID id, void** out) override {
        if (!out) return E_POINTER;
        *out = nullptr;
        if (outer) return CLASS_E_NOAGGREGATION;
        auto* service = new (std::nothrow) Service();
        if (!service) return E_OUTOFMEMORY;
        const auto result = service->QueryInterface(id, out);
        service->Release();
        return result;
    }
    STDMETHODIMP LockServer(BOOL lock) override {
        if (lock) ++locks; else --locks;
        return S_OK;
    }
};
}

BOOL WINAPI DllMain(HMODULE instance, DWORD reason, LPVOID) {
    if (reason == DLL_PROCESS_ATTACH) module = instance;
    return TRUE;
}

extern "C" HRESULT WINAPI DllCanUnloadNow() {
    return objects == 0 && locks == 0 ? S_OK : S_FALSE;
}

extern "C" HRESULT WINAPI DllGetClassObject(REFCLSID class_id, REFIID id, void** out) {
    if (!out) return E_POINTER;
    *out = nullptr;
    if (class_id != flowwrite::service_id) return CLASS_E_CLASSNOTAVAILABLE;
    auto* factory = new (std::nothrow) Factory();
    if (!factory) return E_OUTOFMEMORY;
    const auto result = factory->QueryInterface(id, out);
    factory->Release();
    return result;
}
