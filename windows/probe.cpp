#include <windows.h>
#include <msctf.h>
#include <objbase.h>
#include <iostream>

int main() {
    const auto init = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    if (FAILED(init)) {
        std::cerr << "COM unavailable: 0x" << std::hex << init << '\n';
        return 1;
    }

    ITfThreadMgr* manager = nullptr;
    const auto created = CoCreateInstance(CLSID_TF_ThreadMgr, nullptr, CLSCTX_INPROC_SERVER,
                                         IID_ITfThreadMgr, reinterpret_cast<void**>(&manager));
    if (FAILED(created)) {
        std::cerr << "TSF unavailable: 0x" << std::hex << created << '\n';
        CoUninitialize();
        return 1;
    }

    TfClientId id = 0;
    const auto activated = manager->Activate(&id);
    if (SUCCEEDED(activated)) manager->Deactivate();
    manager->Release();
    CoUninitialize();

    if (FAILED(activated) || !id) {
        std::cerr << "TSF activation unavailable: 0x" << std::hex << activated << '\n';
        return 1;
    }
    std::cout << "Windows Text Services Framework activated and released in this test process.\n";
}
