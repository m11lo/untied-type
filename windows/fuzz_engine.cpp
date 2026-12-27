#include "engine.hpp"
#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <sstream>
#include <string>
#ifdef FLOWWRITE_STANDALONE_FUZZ
#include <iostream>
#include <random>
#endif

extern "C" int LLVMFuzzerTestOneInput(const std::uint8_t* data, std::size_t size) {
    if (size > 4096) return 0;
    const std::string contents(reinterpret_cast<const char*>(data), size);
    std::istringstream dictionary(contents);
    flowwrite::Engine engine(dictionary);
    std::istringstream personal(contents);
    engine.load_personal(personal);
    std::wstring word;
    std::wstring mixed;
    for (std::size_t i = 0; i < size && i < 80; ++i) {
        word.push_back(static_cast<wchar_t>(L'a' + data[i] % 26));
        mixed.push_back(static_cast<wchar_t>(data[i] == 255 ? 0xD800 : data[i]));
    }
    engine.correct_at_space(L"read " + word + L" ");
    engine.correct_at_space(L"read thims ");
    engine.correct_at_space(L"say " + word + L" something ");
    engine.correct_at_space(L"say " + mixed + L" ", mixed);
    engine.plan_space(L"read " + mixed, {}, flowwrite::Engine::review_limit);
    return 0;
}

#ifdef FLOWWRITE_STANDALONE_FUZZ
int main() {
    std::mt19937 random(1731);
    const std::string seed = "word\tthis\t900000000\nfix\tthims\tthis\n"
        "sound-rule\tth\t0\tany\npronunciation\tthis\t1iS\n"
        "personal\tmytypo\tword\npersonal-keep\tthims\t\n";
    constexpr unsigned iterations = 25000;
    for (unsigned iteration = 0; iteration < iterations; ++iteration) {
        auto input = seed;
        if (iteration % 5 == 0) {
            input.resize(random() % 4097);
            for (auto& byte : input) byte = static_cast<char>(random() % 256);
        }
        for (unsigned mutation = 0; mutation < 1 + iteration % 12; ++mutation) {
            if (input.empty()) break;
            const auto position = random() % input.size();
            input[position] = static_cast<char>(random() % 256);
        }
        if (iteration % 8 == 0) input.append(std::min<std::size_t>(random() % 700, 4096 - input.size()), static_cast<char>(random() % 256));
        LLVMFuzzerTestOneInput(reinterpret_cast<const std::uint8_t*>(input.data()), input.size());
    }
    std::cout << iterations << " malformed-input mutations passed\n";
}
#endif
