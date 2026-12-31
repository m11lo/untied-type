#pragma once

#include <istream>
#include <optional>
#include <string>
#include <string_view>
#include <unordered_map>
#include <unordered_set>
#include <vector>
#include "phonetic.hpp"

namespace flowwrite {

struct Fix {
    std::size_t offset;
    std::size_t length;
    std::wstring replacement;
};

class Engine {
public:
    static constexpr std::size_t prefix_limit = 192;
    static constexpr std::size_t review_limit = 8;
    explicit Engine(std::istream& source);
    bool load_personal(std::istream& source);
    std::optional<Fix> correct_at_space(std::wstring_view before, std::wstring_view after = {},
                                        std::size_t review_words = review_limit) const;
    // The host has not inserted Space yet. A successful edit includes it.
    std::optional<Fix> plan_space(std::wstring_view prefix, std::wstring_view suffix,
                                  std::size_t review_words) const;

private:
    std::optional<std::string> correct(std::string word, const std::vector<std::string>& preceding,
                                       std::string right, std::wstring_view original, bool sentence_start,
                                       const std::string& second, const std::string& third) const;
    std::optional<std::string> sentence_reading(const std::string& word,
        const std::vector<std::string>& preceding, const std::string& left, const std::string& right,
        const std::string& next, const std::string& later) const;
    std::optional<std::string> correct_two_letters(const std::string& word, const std::string& left,
                                                   const std::string& right) const;
    unsigned long long phrase_count(const std::string& phrase) const;
    std::string missing_space(const std::string& word) const;
    bool sentence_continues(std::wstring_view before) const;
    bool nearby_key_change(std::string_view from, std::string_view to) const;
    unsigned extra_key_evidence(std::string_view from, std::string_view to) const;
    double combined_evidence(const std::string& word, const std::string& target,
                             const std::unordered_set<std::string>& switched) const;
    std::optional<std::string> uncommon_spelling(const std::string& word,
                             const std::unordered_set<std::string>& switched) const;
    std::unordered_map<std::string, unsigned long long> frequencies_;
    std::unordered_map<std::string, unsigned long long> phrases_;
    std::unordered_map<std::string,std::vector<std::string>> after_word_,before_word_;
    std::unordered_map<std::string, std::vector<std::string>> index_;
    std::unordered_map<std::string, std::vector<std::string>> spelling_shapes_;
    std::unordered_map<std::string, std::vector<std::string>> by_letter_order_;
    SoundIndex sound_index_;
    std::vector<std::pair<std::string, unsigned long long>> short_words_;
    std::unordered_map<std::string, std::string> common_;
    std::unordered_map<std::string, std::string> spoken_hints_;
    std::unordered_map<std::string,std::vector<std::string>> reviewed_readings_;
    std::vector<std::pair<std::string,std::string>> endings_;
    std::unordered_set<std::string> possible_names_;
    std::unordered_map<std::string, std::string> short_defaults_;
    std::unordered_set<std::string> keep_;
    std::unordered_set<std::string> abbreviations_;
    std::unordered_set<std::string> personal_keep_;
    std::unordered_map<std::string, std::string> personal_;
    std::unordered_map<std::string, std::string> contractions_, hyphens_;
    std::unordered_map<char, std::string> keyboard_;
};

}
