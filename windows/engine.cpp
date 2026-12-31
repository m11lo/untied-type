#include "engine.hpp"

#include <algorithm>
#include <array>
#include <charconv>
#include <cmath>
#include <initializer_list>

namespace flowwrite {
namespace {

bool among(std::string_view word,std::initializer_list<std::string_view> choices) {
    return std::ranges::find(choices,word)!=choices.end();
}

bool letter(wchar_t c) { return (c >= L'a' && c <= L'z') || (c >= L'A' && c <= L'Z'); }
bool gap(wchar_t c) { return c == L' ' || c == L'\t' || c == L'\r' || c == L'\n'; }

std::string lowercase(std::wstring_view word) {
    std::string result;
    for (const auto c : word) {
        if (c >= L'A' && c <= L'Z') result.push_back(static_cast<char>(c - L'A' + L'a'));
        else if (c < 128) result.push_back(static_cast<char>(c));
        else if (c == L'\u2019') result.push_back('\'');
        else return {};
    }
    return result;
}

struct Token { std::size_t start, end; std::wstring_view original; };

std::optional<Token> last_word(std::wstring_view text) {
    auto end = text.size();
    while (end && (gap(text[end-1]) || std::wstring_view(L".,!?;:)\"\u201d").find(text[end-1]) != std::wstring_view::npos)) --end;
    auto start = end;
    while (start && letter(text[start-1])) --start;
    if (start<end && start>=2 && (text[start-1]==L'\'' || text[start-1]==L'\u2019') && letter(text[start-2])) {
        --start;
        while (start && letter(text[start-1])) --start;
    }
    // An opening quote or bracket inside an address is not a word boundary.
    auto boundary = start;
    while (boundary && std::wstring_view(L"(\"\u201c").find(text[boundary-1]) != std::wstring_view::npos) --boundary;
    if (start == end || (boundary && !gap(text[boundary-1]))) return std::nullopt;
    return Token{start, end, text.substr(start, end-start)};
}

std::vector<std::string> preceding_words(std::wstring_view text) {
    const auto boundary = text.find_last_of(L".!?;:\r\n");
    std::vector<std::string> result;
    std::size_t cursor = boundary == std::wstring::npos ? 0 : boundary+1;
    while (cursor < text.size()) {
        if (!letter(text[cursor])) { ++cursor; continue; }
        const auto start = cursor++;
        while (cursor < text.size() && (letter(text[cursor]) || text[cursor] == L'\'' || text[cursor] == L'\u2019')) ++cursor;
        auto word = lowercase(text.substr(start, cursor-start));
        while (word.ends_with("'")) word.pop_back();
        result.push_back(std::move(word));
    }
    return result;
}

bool lowercase_input(std::wstring_view original) {
    return std::ranges::all_of(original, [](wchar_t c) { return c >= L'a' && c <= L'z'; });
}

std::unordered_set<std::string> deletions(std::string word) {
    if (word.size() > 7) word.resize(7);
    std::unordered_set<std::string> result{word};
    for (std::size_t i = 0; i < word.size(); ++i) {
        auto deleted = word;
        deleted.erase(i, 1);
        result.insert(deleted);
        for (std::size_t j = i; j < deleted.size(); ++j) {
            auto twice = deleted;
            twice.erase(j, 1);
            result.insert(twice);
        }
    }
    return result;
}

std::unordered_set<std::string> swaps(std::string word) {
    std::unordered_set<std::string> result;
    for (std::size_t i = 1; i < word.size(); ++i) {
        if (word[i-1] == word[i]) continue;
        auto other = word;
        std::swap(other[i-1], other[i]);
        result.insert(std::move(other));
    }
    return result;
}

std::string letter_order(std::string word) {
    std::ranges::sort(word);
    return word;
}

std::size_t reorder_moves(std::string letters, std::string_view candidate) {
    std::size_t moves=0;
    for (std::size_t i=0; i<letters.size(); ++i) {
        const auto position=letters.find(candidate[i],i);
        moves+=position-i;
        if (moves>3) return 0;
        if (position!=i) {
            const auto c=letters[position];
            letters.erase(position,1);
            letters.insert(i,1,c);
        }
    }
    return moves;
}

constexpr std::array reorder_costs{0.0,1.05,1.8,2.1};
constexpr auto common_swap_frequency=25000000;

unsigned distance(std::string_view a, std::string_view b) {
    std::array<unsigned, 32> two_ago{}, last{}, row{};
    if (a.size() >= row.size() || b.size() >= row.size()) return 32;
    for (unsigned j = 0; j <= b.size(); ++j) last[j] = j;
    for (unsigned i = 1; i <= a.size(); ++i) {
        row[0] = i;
        for (unsigned j = 1; j <= b.size(); ++j) {
            row[j] = std::min({last[j]+1, row[j-1]+1, last[j-1]+(a[i-1] != b[j-1])});
            if (i > 1 && j > 1 && a[i-1] == b[j-2] && a[i-2] == b[j-1]) row[j] = std::min(row[j], two_ago[j-2]+1);
        }
        std::swap(last, two_ago);
        std::swap(last, row);
    }
    return last[b.size()];
}

std::string consonants(std::string value) {
    std::erase_if(value, [](char c) { return std::string_view("aeiou").find(c) != std::string_view::npos; });
    return value;
}

bool one_missing(std::string_view input,std::string_view target) {
    if(target.size()!=input.size()+1) return false;
    std::size_t i=0;
    while(i<input.size() && input[i]==target[i])++i;
    return input.substr(i)==target.substr(i+1);
}

bool two_missing(std::string_view input,std::string_view target) {
    if(target.size()!=input.size()+2)return false;
    std::size_t i=0;
    for(char c:target)if(i<input.size() && c==input[i])++i;
    return i==input.size();
}

std::string spelling_shape(std::string_view word) {
    std::string shape;
    for (std::size_t i = 0; i < word.size(); ++i) {
        auto c = word[i];
        if (c == 'p' && i+1 < word.size() && word[i+1] == 'h') { c = 'f'; ++i; }
        if (shape.empty() || shape.back() != c) shape.push_back(c);
    }
    return shape;
}

std::size_t ph_count(std::string_view word) {
    std::size_t count=0;
    for (auto position=word.find("ph"); position!=std::string_view::npos; position=word.find("ph",position+2)) ++count;
    return count;
}

bool mixed_case(std::wstring_view original) {
    if (original.size() < 2) return false;
    const auto rest = original.substr(1);
    bool lower = false;
    bool upper = false;
    for (const auto c : rest) {
        lower |= c >= L'a' && c <= L'z';
        upper |= c >= L'A' && c <= L'Z';
    }
    return upper && (lower || original.front() >= L'a');
}

std::wstring rendered(std::string_view word, std::wstring_view original) {
    if (word.empty() || original.empty()) return std::wstring(original);
    std::wstring result(word.begin(), word.end());
    if (original.find(L'\u2019')!=std::wstring_view::npos) std::ranges::replace(result,L'\'',L'\u2019');
    const auto upper = [](wchar_t c) { return c >= L'A' && c <= L'Z'; };
    if (std::ranges::all_of(original, upper)) {
        for (auto& c : result) if (c >= L'a' && c <= L'z') c = c - L'a' + L'A';
    } else if (upper(original.front()) && result.front() >= L'a' && result.front() <= L'z') {
        result.front() = result.front() - L'a' + L'A';
    }
    return result;
}

bool valid_word(std::string_view word, std::size_t limit = 40) {
    if (word.empty() || word.size() > limit || word.front() == '\'' || word.back() == '\'') return false;
    return word.find_first_not_of("abcdefghijklmnopqrstuvwxyz'") == std::string_view::npos &&
           std::ranges::count(word, '\'') <= 1;
}

bool valid_replacement(std::string_view value) {
    return !value.empty() && value.size() <= 80 &&
           value.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'-") == std::string_view::npos &&
           value.find_first_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ") != std::string_view::npos;
}

bool valid_phone(std::string_view value) {
    return value.size() <= 24 && value.find_first_not_of("ABCDEFGHIJKLMNOPQRSTUVWXYZaeiouq01") == std::string_view::npos;
}

// Read at most one bounded record, rejecting an oversized line before allocating it.
bool bounded_line(std::istream& source, std::string& line) {
    line.clear();
    char ch;
    while (source.get(ch)) {
        if (ch == '\n') return true;
        if (line.size() == 512) { source.setstate(std::ios::failbit); return false; }
        line.push_back(ch);
    }
    return source.eof() && !line.empty();
}
}

Engine::Engine(std::istream& source) {
    std::string line;
    std::size_t indexed = 0;
    std::size_t rows = 0;
    while (rows++ < 200000 && bounded_line(source, line)) {
        if (line.ends_with('\r')) line.pop_back();
        if (std::ranges::any_of(line, [](unsigned char ch) { return ch != '\t' && (ch < 32 || ch > 126); })) continue;
        const auto first = line.find('\t');
        if (first == std::string::npos) continue;
        const auto second = line.find('\t', first+1);
        if (second == std::string::npos) continue;
        const auto kind = line.substr(0, first);
        auto key = line.substr(first+1, second-first-1);
        auto value = line.substr(second+1);
        if (kind == "pair") {
            const auto space = key.find(' ');
            if (space == std::string::npos || !valid_word(std::string_view(key).substr(0, space)) ||
                !valid_word(std::string_view(key).substr(space+1))) continue;
        } else if (kind == "abbreviation") {
            if (key.empty() || key.size() > 12 || key.find_first_not_of("abcdefghijklmnopqrstuvwxyz.") != std::string::npos) continue;
        } else if (!valid_word(key)) continue;
        unsigned long long frequency = 0;
        if (kind == "word" || kind == "pair") {
            const auto parsed = std::from_chars(value.data(), value.data()+value.size(), frequency);
            if (parsed.ec != std::errc{} || parsed.ptr != value.data()+value.size() || !frequency || frequency > 1000000000000ULL) continue;
        }
        if (kind == "word") {
            frequencies_.emplace(key, frequency);
            const bool alphabetic = !key.empty() && key.find_first_not_of("abcdefghijklmnopqrstuvwxyz") == std::string::npos;
            if (alphabetic && key.size()>=2 && key.size()<=3 && frequency>=250000) short_words_.emplace_back(key,frequency);
            if (++indexed > 32000 || !alphabetic || key.size() < 3 || key.size() > 24) continue;
            for (const auto& fragment : deletions(key)) index_[fragment].push_back(key);
            if (frequency>=250000) by_letter_order_[letter_order(key)].push_back(key);
            if (key.size()>=5 && frequency>=250000) spelling_shapes_[spelling_shape(key)].push_back(key);
        } else if (kind == "pair") phrases_.emplace(std::move(key), frequency);
        else if (kind == "hint" && valid_word(value) && frequencies_.contains(key) && frequencies_.contains(value)) {
            if(after_word_[key].size()<32) after_word_[key].push_back(value);
            if(before_word_[value].size()<32) before_word_[value].push_back(key);
        }
        else if (kind == "spoken-hint" && frequencies_.contains(value) && !frequencies_.contains(key))
            spoken_hints_.emplace(std::move(key),std::move(value));
        else if (kind=="reading" && !frequencies_.contains(key) && reviewed_readings_.size()<1024) {
            std::vector<std::string> readings;
            std::size_t start=0;
            while(true){
                const auto end=value.find(',',start);
                auto choice=value.substr(start,end-start);
                if(readings.size()>=4 || !valid_word(choice) || !frequencies_.contains(choice))break;
                readings.push_back(std::move(choice));
                if(end==std::string::npos){
                    reviewed_readings_.emplace(std::move(key),std::move(readings));
                    break;
                }
                start=end+1;
            }
        }
        else if (kind == "fix" && valid_replacement(value)) common_.emplace(std::move(key), std::move(value));
        else if (kind == "ending" && key.size()<=6 && valid_word(value,6) && endings_.size()<32)
            endings_.emplace_back(std::move(key),std::move(value));
        else if (kind == "pronunciation" && key.size() <= 24 && !value.empty() && valid_phone(value)) sound_index_.add(std::move(key),std::move(value));
        else if (kind == "sound-rule") {
            const auto separator=value.find('\t');
            if (separator == std::string::npos || key.size() > 4 || !valid_phone(value.substr(0,separator))) continue;
            const auto position = value.substr(separator+1);
            if (position == "any" || position == "start" || position == "end" || position == "soft" || position == "silent-end")
                sound_index_.add_rule(std::move(key), value.substr(0,separator), position);
        }
        else if (kind == "name") possible_names_.insert(std::move(key));
        else if (kind == "keep") keep_.insert(std::move(key));
        else if (kind == "abbreviation") abbreviations_.insert(std::move(key));
        else if (kind == "contraction" && valid_replacement(value)) contractions_.emplace(std::move(key), std::move(value));
        else if (kind == "hyphen" && valid_replacement(value)) hyphens_.emplace(std::move(key), std::move(value));
        else if (kind == "personal" && valid_word(value)) personal_[std::move(key)]=std::move(value);
        else if (kind == "personal-keep") personal_keep_.insert(std::move(key));
        else if (kind == "keys" && key.size() == 1) keyboard_.emplace(key.front(), std::move(value));
        else if (kind == "short" && valid_word(value)) short_defaults_.emplace(std::move(key), std::move(value));
    }
}

bool Engine::load_personal(std::istream& source) {
    std::unordered_set<std::string> keep;
    std::unordered_map<std::string, std::string> pairs;
    std::string line;
    std::size_t rows = 0;
    while (bounded_line(source, line)) {
        if (line.ends_with('\r')) line.pop_back();
        if (++rows > 20000) return false;
        const auto first = line.find('\t');
        const auto second = first == std::string::npos ? first : line.find('\t', first+1);
        if (second == std::string::npos) return false;
        const auto kind = line.substr(0, first);
        const auto key = line.substr(first+1, second-first-1);
        const auto value = line.substr(second+1);
        if (!valid_word(key)) return false;
        if (kind == "personal-keep" && value.empty() && keep.size() < 10000) keep.insert(key);
        else if (kind == "personal" && valid_word(value) && pairs.size() < 10000) pairs[key] = value;
        else return false;
    }
    if (!source.eof() || source.bad()) return false;
    personal_keep_ = std::move(keep);
    personal_ = std::move(pairs);
    return true;
}

bool Engine::nearby_key_change(std::string_view from, std::string_view to) const {
    if (from.size() != to.size()) return false;
    bool used = false;
    for (std::size_t i = 0; i < from.size(); ++i) {
        if (from[i] == to[i]) continue;
        const auto keys = keyboard_.find(from[i]);
        if (used || keys == keyboard_.end() || keys->second.find(to[i]) == std::string::npos) return false;
        used = true;
    }
    return used;
}

unsigned Engine::extra_key_evidence(std::string_view from, std::string_view to) const {
    if (from.size()!=to.size()+1) return 0;
    unsigned best=0;
    for (std::size_t i=0;i<from.size();++i) {
        if (from.substr(0,i)!=to.substr(0,i) || from.substr(i+1)!=to.substr(i)) continue;
        const auto keys=keyboard_.find(from[i]);
        const auto adjacent=[&](char c) { return c==from[i] || (keys!=keyboard_.end() && keys->second.find(c)!=std::string::npos); };
        const unsigned evidence=(i>0 && adjacent(from[i-1]))+(i+1<from.size() && adjacent(from[i+1]));
        best=std::max(best,evidence);
    }
    return best;
}

// Mirror combinedEvidence in the editor. Call only for verified two-edit
// candidates, using the swaps already computed for the typed token.
double Engine::combined_evidence(const std::string& word,const std::string& target,
                                 const std::unordered_set<std::string>& switched) const {
    if(target.size()==word.size()+1){
        for(const auto& swap:switched)if(one_missing(swap,target))return 2.65;
        for(std::size_t i=0;i<target.size();++i)
            if(nearby_key_change(word,target.substr(0,i)+target.substr(i+1)))return .85;
    }else if(word.size()==target.size()+1){
        for(const auto& swap:switched)if(extra_key_evidence(swap,target))return 2;
    }else if(word.size()==target.size()){
        for(const auto& swap:switched){
            if(nearby_key_change(swap,target))return 1.7;
            std::size_t j=0;
            while(j<swap.size() && swap[j]==target[j])++j;
            if(j<swap.size() && ((j && swap[j]==swap[j-1]) || (j+1<swap.size() && swap[j]==swap[j+1])) &&
               std::string_view(swap).substr(j+1)==std::string_view(target).substr(j+1))return 1.7;
        }
    }else if(two_missing(word,target))return .95;
    return 0;
}

unsigned long long Engine::phrase_count(const std::string& phrase) const {
    const auto found = phrases_.find(phrase);
    return found == phrases_.end() ? 0 : found->second;
}

std::string Engine::missing_space(const std::string& word) const {
    std::string best;
    unsigned long long first=0,second=0;
    for (std::size_t i=1;i+1<word.size();++i) {
        const auto left=word.substr(0,i), right=word.substr(i);
        if (i==1 && left!="a" && left!="i") continue;
        const auto phrase=left+' '+right;
        const auto count=phrase_count(phrase);
        if (count<300000000 || !frequencies_.contains(left) || !frequencies_.contains(right)) continue;
        if (count>first) {best=phrase;second=first;first=count;}
        else if (count>second) second=count;
    }
    return first>0 && (second==0 || first/second>=8) ? best : std::string{};
}

bool Engine::sentence_continues(std::wstring_view before) const {
    const auto trim_end=[&](std::wstring_view symbols) {
        while (!before.empty() && symbols.find(before.back())!=std::wstring_view::npos) before.remove_suffix(1);
    };
    const auto original_size=before.size();
    trim_end(L" \t\r\n");
    const auto without_trailing_space=before;
    trim_end(L"\"'\u201c\u2018([");
    const auto without_opening_quote=before.size();
    trim_end(L" \t\r\n");
    if(before.size()==without_opening_quote) {
        if(without_trailing_space.size()==original_size) return true;
        before=without_trailing_space;
    }
    trim_end(L"\"'\u201d\u2019)]");
    if (before.ends_with(L'!') || before.ends_with(L'?')) return false;
    if (!before.ends_with(L'.') || before.ends_with(L"..")) return true;
    before.remove_suffix(1);
    const auto end=before.size();
    auto start=end;
    const auto digit=[](wchar_t c){return c>=L'0' && c<=L'9';};
    while(start>0 && (letter(before[start-1]) || digit(before[start-1]) || before[start-1]==L'.')) --start;
    const auto token=before.substr(start);
    if(token.empty() || abbreviations_.contains(lowercase(token))) return true;
    if(std::ranges::all_of(token,digit)) {
        const auto prefix=before.substr(0,start);
        const auto line=prefix.find_last_of(L"\r\n");
        return prefix.substr(line==std::wstring_view::npos ? 0 : line+1).find_first_not_of(L" \t")==std::wstring_view::npos;
    }
    for(std::size_t i=0;i<token.size();++i) if(i%2==0 ? !letter(token[i]) : token[i]!=L'.') return false;
    return token.size()%2==1;
}

std::optional<std::string> Engine::correct_two_letters(const std::string& word, const std::string& left,
                                                        const std::string& right) const {
    const std::string swapped{word[1],word[0]};
    std::string best;
    double best_score=-100, second_score=-100;
    bool best_supported=false, best_two_sided=false;
    for (const auto& [candidate,frequency] : short_words_) {
        if (distance(word,candidate)!=1) continue;
        const auto nearby=nearby_key_change(word,candidate);
        const auto before=std::log10(1.0+phrase_count(left+' '+candidate));
        const auto after=std::log10(1.0+phrase_count(candidate+' '+right));
        const auto context=.45*before+.9*after;
        if (context<3 && !(nearby && frequency>=20000000) && candidate!=swapped) continue;
        const auto score=.52*std::log10(1.0+frequency)+context+(nearby?1:0)+(candidate==swapped?.5:0);
        if (score>best_score) {
            second_score=best_score;
            best_score=score;
            best=candidate;
            best_supported=nearby || context>=3;
            best_two_sided=before>0 && after>0;
        } else if (score>second_score) second_score=score;
    }
    if (best_supported && best_score-second_score>=(best_two_sided?.55:.78)) return best;
    return {};
}

// Match only readings supported by the letters. An empty result string
// leaves a nonword open until more words arrive. nullopt uses normal scoring.
std::optional<std::string> Engine::sentence_reading(const std::string& word,
        const std::vector<std::string>& preceding, const std::string& left, const std::string& right,
        const std::string& next, const std::string& later) const {
    if(word.size()!=3 && word.size()!=4)return std::nullopt;
    const auto fits=[&](std::string_view target){
        return word.size()==3 ? one_missing(word,target) : nearby_key_change(word,target);
    };
    if(fits("than") && fits("then")){
        if(among(left,{"and","back","by","just","only","since","until"}) ||
           (preceding.size()>=2 && preceding[preceding.size()-2]=="if" && left=="so"))return "then";
        if((preceding.size()>=2 && among(preceding[preceding.size()-2],{"more","less"})) ||
           (left.ends_with("er") && phrase_count(left+" than")) ||
           among(left,{"more","less","worse","rather","other","taller","clearer","cleaner","quicker",
               "heavier","easier","slower","sooner","cheaper"}))return "than";
    }
    if(fits("want") && fits("went")){
        if(among(left,{"will","would","might","may","do","did","don't","didn't"}))return "want";
        if(!among(left,{"i","we","they","you","he","she","it"}))return std::nullopt;
        if(right.empty())return "";
        const bool could_be_negative=one_missing(word,"wasnt") && among(left,{"i","he","she","it"});
        // "went there" and "wasn't there" have opposite meanings.
        if(could_be_negative && right=="there")return "";
        if(among(right,{"home","there","away","back","out","upstairs","downstairs","shopping"}))return "went";
        if(could_be_negative &&
           (among(right,{"sure","ready","able","clear","happy","wrong","easy","well","late","available","at","here"}) ||
            (right.ends_with("ing") && frequencies_.contains(right) && (phrase_count("was "+right) || right=="raining"))))
            return "wasn't";
        if(right!="to")return std::nullopt;
        for(std::size_t i=preceding.size()>4?preceding.size()-4:0;i<preceding.size();++i){
            if(preceding[i]=="yesterday" || (preceding[i]=="last" && i+1<preceding.size() &&
                among(preceding[i+1],{"night","week","month","year"})))return "went";
        }
        // "to" alone fits a destination and an infinitive. Wait for a clue.
        if(next.empty())return "";
        if(later=="yesterday" || among(left,{"he","she","it"}))return "went";
        if(next=="work")return later=="tomorrow"?"want":"";
        if(among(next,{"the","a","an","my","our","his","her","their","your","school","class",
            "college","university","bed","church","town","hospital"}))return "went";
        if(phrase_count("can "+next) || phrase_count("will "+next) || phrase_count("should "+next) ||
           phrase_count("please "+next) || among(next,{"study","finish","swim","dance","sleep"}))return "want";
        if(phrase_count("at "+next) || phrase_count("in "+next))return "went";
        return "";
    }
    if(word.starts_with("you") && nearby_key_change(word,"your")){
        const auto question=among(left,{"can","could","would","will","shall","should","do","did","are","were","have"});
        const auto object=among(left,{"met","saw","see","told","asked","heard","called","miss","love"});
        if(right.empty() && (question || object || among(left,{"think","know","said","hope","that","if","when"})))return "";
        if((question || object) && among(right,{"today","yesterday","tomorrow","here","there","again","at","in","on"}))
            return "you";
        if(question && among(right,{"phone","message","text","email"})){
            if(next.empty())return "";
            if(among(next,{"me","him","her","them","us","my","your","their","our"}))return "you";
            if(phrase_count(left+" "+next) || among(next,{"ring","receive","charge","connect"}))return "your";
            return "";
        }
        if(among(right,{"are","were","have","will","would","can","could","should","need","know"}) ||
           (question && (right=="sure" || phrase_count("can "+right) || phrase_count("please "+right))))return "you";
        if(phrase_count("your "+right) || among(right,{"homework","name","notes","teacher","sister","brother","classmates"}))
            return "your";
        if(right.empty())for(char ch='a';ch<='z';++ch){
            const auto longer=frequencies_.find(word+ch);
            if(longer!=frequencies_.end() && longer->second>=1500000)return "";
        }
    }
    return std::nullopt;
}

std::optional<std::string> Engine::correct(std::string word, const std::vector<std::string>& preceding,
                                           std::string right, std::wstring_view original, bool sentence_start,
                                           const std::string& second, const std::string& third) const {
    if (word.empty() || personal_keep_.contains(word)) return {};
    if (const auto fix=personal_.find(word); fix!=personal_.end()) return fix->second;
    if (word.size() > 30) return {};
    const auto previous=preceding.empty() ? std::string{} : preceding.back();
    const auto all_caps=std::ranges::all_of(original,[](wchar_t c){return c>=L'A' && c<=L'Z';});
    if (original.front()==L'i' && (word=="i" || word=="i'm" || word=="i've" || word=="i'll" || word=="i'd")) return 'I'+word.substr(1);
    static const std::unordered_set<std::string> ambiguous_contractions{"cant","wont","hes","shes","whats","wheres","whens","hows","its","ill","id","were","lets"};
    if (frequencies_.contains(word) || ambiguous_contractions.contains(word)) return {};
    if (const auto fix=contractions_.find(word); fix!=contractions_.end() && !all_caps) return fix->second;
    if (keep_.contains(word)) return {};
    if (const auto fix=hyphens_.find(word); fix!=hyphens_.end()) return fix->second;
    const auto lower=lowercase_input(original);
    if(!lower && possible_names_.contains(word))return {};
    const auto title_name=!lower && lowercase_input(original.substr(1));
    auto left = previous;
    if (left == "im" || left == "i'm") left = "am";
    if(const auto fix=common_.find(word); fix!=common_.end() && fix->second.ends_with("n't"))return fix->second;
    // At a full stop the first pass may already have capitalized a pending
    // spelling. Only reconsider these known ambiguous forms with a next word.
    const bool waiting=word=="tryping" || word=="thak" || word=="moring" || word=="helo" || word=="wolking";
    const bool revisit=title_name && sentence_start && !right.empty() &&
        (waiting || spoken_hints_.contains(word) || reviewed_readings_.contains(word) ||
            (word.starts_with("you") && nearby_key_change(word,"your")));
    if((lower||revisit) && word.size()>=3 && word.find('\'')==std::string::npos){
        const auto includes=[](const auto& table,const auto& neighbour,const auto& candidate){
            const auto it=table.find(neighbour);
            return it!=table.end() && std::ranges::find(it->second,candidate)!=it->second.end();
        };
        if(const auto found=reviewed_readings_.find(word);found!=reviewed_readings_.end()){
            const auto& readings=found->second;
            if(readings.size()==1)return readings.front();
            std::optional<std::string> choice;
            for(const auto& candidate:readings){
                if(!includes(after_word_,left,candidate) && !includes(before_word_,right,candidate))continue;
                if(choice)return {};
                choice=candidate;
            }
            return choice;
        }
        if(!common_.contains(word)){
            const auto reading=sentence_reading(word,preceding,left,right,second,third);
            if(reading && reading->empty())return {};
            if(reading && frequencies_.contains(*reading))return reading;
        }
        std::unordered_set<std::string> options,combined;
        const auto heard=spoken_hints_.find(word);
        const auto consider=[&](const auto& table,const auto& neighbor) {
            const auto matches=table.find(neighbor);
            if(matches==table.end())return;
            for(const auto& candidate:matches->second){
                if(candidate.size()<4)continue;
                const auto edits=distance(word,candidate);
                if((heard!=spoken_hints_.end() && heard->second==candidate) || edits==1)options.insert(candidate);
                else if(word.size()>=4 && edits==2 && (two_missing(word,candidate) ||
                        (word.size()>=5 && candidate.size()==word.size()+1 && combined_evidence(word,candidate,swaps(word))>=2.5)))
                    combined.insert(candidate);
            }
        };
        consider(after_word_,left);
        consider(before_word_,right);
        if(options.size()==1)return *options.begin();
        if(options.empty() && combined.size()==1){
            const auto& local=*combined.begin();
            // A familiar pair alone cannot outweigh a relative clause.
            if(two_missing(word,local)){
                const std::size_t offset=preceding.size()>=2 && preceding[preceding.size()-2]=="the"?3:2;
                const bool measured=preceding.size()>=offset && among(preceding[preceding.size()-offset],
                    {"measure","measured","measuring","calculate","calculated","increase","increased",
                     "reduce","reduced","adjust","monitor","maximum","minimum"});
                const bool anchored=includes(after_word_,left,local);
                if(!anchored || (!measured && !includes(before_word_,right,local))){
                    const auto expansion=frequencies_.find(local);
                    for(const auto link:{"that","which","when","where","who","whose"}){
                        if(!nearby_key_change(word,link))continue;
                        const auto found=frequencies_.find(link);
                        if(found!=frequencies_.end() && expansion!=frequencies_.end() &&
                            found->second>expansion->second)return link;
                    }
                }
            }
            return local;
        }
        // Keep ambiguous typos available for the next Space. A committed
        // dictionary word is never replaced by a later guess.
        if(heard!=spoken_hints_.end() || (right.empty() && waiting))return {};
    }
    if (const auto fix = common_.find(word); fix != common_.end()) return fix->second;
    if (word.find('\'')!=std::string::npos || (all_caps && word.size()<=5)) return {};
    for(std::size_t i=2;i<word.size();++i){
        if(word[i]!=word[i-1] || word[i]!=word[i-2] || std::string_view("aeiouyh").find(word[i])==std::string_view::npos)continue;
        if(word.size()<5 || !frequencies_.contains(word.substr(0,i)+word.substr(i+1)))return {};
        break;
    }
    if (word.size() < 2 || (word.size()==3 && all_caps)) return {};
    if (word.size()==2) return lower ? correct_two_letters(word,left,right) : std::nullopt;
    if (lower || (original.front()==L'I' && lowercase_input(original.substr(1)))) {
        std::unordered_set<std::string> contractions;
        for (std::size_t i=0;i<word.size();++i) {
            auto candidate=word;
            candidate.erase(i,1);
            const auto fix=contractions_.find(candidate);
            if (fix!=contractions_.end() && fix->second.find('\'')!=std::string::npos &&
                !frequencies_.contains(candidate) && !ambiguous_contractions.contains(candidate) && extra_key_evidence(word,candidate)) contractions.insert(fix->second);
        }
        if (contractions.size()==1) return *contractions.begin();
    }
    if (word.size()>=4 && !missing_space(word).empty()) return {};
    if(lower && word.size()>=5){
        std::string choice;
        for(const auto& [typed,ending]:endings_){
            if(!word.ends_with(typed))continue;
            const auto stem=word.substr(0,word.size()-typed.size());
            if(typed=="ys" && (std::string_view("aeiou").find(stem.back())!=std::string_view::npos ||
                !frequencies_.contains(stem+'y')))continue;
            if(typed=="ly" && !frequencies_.contains(stem+"al"))continue;
            if(typed=="ane" && stem.size()<3)continue;
            const auto target=frequencies_.find(stem+ending);
            if(target==frequencies_.end() || target->second<500000)continue;
            if(!choice.empty() && choice!=target->first){choice.clear();break;}
            choice=target->first;
        }
        if(!choice.empty())return choice;
    }
    if (!title_name && word.ends_with("icly")) {
        const auto suffix=word.substr(0,word.size()-2)+"ally";
        if (frequencies_.contains(suffix)) return suffix;
    }
    if (word.size()>=4 && word.ends_with('l')) {
        const auto suffix=frequencies_.find(word+'y');
        if (suffix!=frequencies_.end() && suffix->second>=25000000) return suffix->first;
    }
    const auto fallback=short_defaults_.find(word);
    const auto default_word=fallback!=short_defaults_.end()?fallback->second:std::string{};

    std::unordered_set<std::string> following;
    if (right.size()>=3 && right.size()<=30 && !frequencies_.contains(right) && !keep_.contains(right) && !personal_keep_.contains(right)) {
        for (const auto& candidate:swaps(right)) if (frequencies_.contains(candidate)) following.insert(candidate);
        const auto common=[&](const std::string& value){const auto entry=frequencies_.find(value);return entry!=frequencies_.end() && entry->second>=25000000;};
        for (std::size_t i=0;i<right.size();++i) {
            if (const auto keys=keyboard_.find(right[i]);keys!=keyboard_.end()) {
                for (const char key:keys->second) {
                    auto candidate=right;
                    candidate[i]=key;
                    if (common(candidate)) following.insert(candidate);
                }
            }
            auto candidate=right;
            candidate.erase(i,1);
            if (common(candidate) && extra_key_evidence(right,candidate)) following.insert(candidate);
        }
    }
    const auto switched = swaps(word);
    const auto word_consonants = consonants(word);
    const unsigned max_distance = word.size() >= 10 ? 3 : (word.size() >= 5 || !right.empty() ? 2 : 1);
    std::unordered_set<std::string> candidates;
    for (const auto& fragment : deletions(word)) {
        const auto found = index_.find(fragment);
        if (found != index_.end()) candidates.insert(found->second.begin(), found->second.end());
    }
    if (word.size()==3) for (std::size_t i=0;i<word.size();++i) {
        auto candidate=word;
        candidate.erase(i,1);
        const auto entry=frequencies_.find(candidate);
        if (entry!=frequencies_.end() && (entry->second>=20000000 || !right.empty()) && extra_key_evidence(word,candidate)) candidates.insert(candidate);
    }
    std::unordered_map<std::string,std::size_t> reordered;
    bool has_common_swap=false;
    if (const auto order=by_letter_order_.find(letter_order(word)); order!=by_letter_order_.end()) {
        for (const auto& candidate : order->second) {
            if (const auto moves=reorder_moves(word,candidate)) {
                reordered.emplace(candidate,moves);
                candidates.insert(candidate);
                has_common_swap|=moves==1 && frequencies_.at(candidate)>=common_swap_frequency;
            }
        }
    }
    bool common_insertion=false;
    if (word.size()>=5 && std::ranges::none_of(reordered,[](const auto& entry){return entry.second==1;})) {
        for (std::size_t i=1;i+1<word.size();++i) {
            const auto candidate=frequencies_.find(word.substr(0,i)+word.substr(i+1));
            if (candidate!=frequencies_.end() && candidate->second>=1000000000) {common_insertion=true;break;}
        }
    }
    const auto shape=word.size()>=5 ? spelling_shapes_.find(spelling_shape(word)) : spelling_shapes_.end();
    if (shape!=spelling_shapes_.end()) candidates.insert(shape->second.begin(),shape->second.end());
    const auto ordinary_candidates=candidates;
    const auto sound_matches=sound_index_.candidates(word,frequencies_,distance);
    for (const auto& [candidate,_] : sound_matches) candidates.insert(candidate);
    std::unordered_set<std::string> omissions;
    const auto singular=frequencies_.find(word.substr(0,word.size()-1));
    const bool possible_plural=word.ends_with('s') && singular!=frequencies_.end() && singular->second>=common_swap_frequency;
    if(word.size()>=4 && !has_common_swap && !possible_plural && (word.size()>4 || word.find_first_of("aeiou")!=std::string::npos)){
        for(const auto& item:candidates){
            const auto count=frequencies_.at(item);
            if((count>=common_swap_frequency && nearby_key_change(word,item)) ||
               (count>=5000000 && extra_key_evidence(word,item)) ||
               (count>=250000000 && item.size()==word.size() && distance(word,item)==1)){
                omissions.clear();
                break;
            }
            if(count>=(word.size()==4?15000000ULL:1500000ULL) && one_missing(word,item) &&
                (word.size()>4 || (word.front()==item.front() && !item.starts_with(word))))omissions.insert(item);
        }
    }
    std::string best;
    double best_score = -100, second_score = -100, best_context = 0;
    std::string spoken;
    double spoken_score=-100,second_spoken_score=-100,spoken_context=0;
    unsigned spoken_distance=0,spoken_edits=0;
    unsigned best_distance = 0;
    std::size_t best_moves = 0;
    bool best_shape=false;
    unsigned best_extra=0;
    struct ScoredSpelling {
        std::string candidate;
        double base_score, score, context;
        unsigned long long frequency;
        unsigned edits, extra;
        std::size_t moves;
        bool nearby, shape;
    };
    std::vector<ScoredSpelling> spelling_scores;
    const auto typed_ph=ph_count(word);
    for (const auto& candidate : candidates) {
        const auto reordered_candidate=reordered.find(candidate);
        const auto moves=reordered_candidate==reordered.end() ? 0 : reordered_candidate->second;
        const auto shape_match=shape!=spelling_shapes_.end() && std::ranges::find(shape->second,candidate)!=shape->second.end();
        const auto sound=sound_matches.find(candidate);
        const auto phonetic=sound!=sound_matches.end();
        if (!shape_match && !phonetic && (word.size() + max_distance < candidate.size() || candidate.size() + max_distance < word.size())) continue;
        const auto edits = distance(word, candidate);
        if (!moves && !phonetic && edits > (shape_match ? 4 : max_distance)) continue;
        auto right_count = 0ULL;
        for (const auto& next : following) right_count = std::max(right_count, phrase_count(candidate + " " + next));
        const auto left_pair=phrase_count(left+' '+candidate), right_pair=phrase_count(candidate+" "+right);
        const auto right_context = std::max(std::log10(1.0 + right_pair), std::log10(1.0 + right_count) - 1.2);
        const bool indirect=!moves && edits>1;
        const auto context_weight=indirect && !omissions.empty() && !(left_pair && right_pair) ? .27 :
            indirect && common_insertion && !(left_pair && right_pair) ? .35 : indirect && has_common_swap ? .5 : 1;
        const auto context=context_weight*(.55*std::log10(1.0+left_pair)+(moves?.8:.55)*right_context);
        const auto ratio = word.size() >= 5 && context >= 3.5 ? .4 : .34;
        const auto ordinary_match=ordinary_candidates.contains(candidate) && (moves || (shape_match&&edits<=4) ||
            (edits<=max_distance && edits<=ratio*std::max(word.size(),candidate.size())));
        if (!ordinary_match && !phonetic) continue;
        const auto adjacency = edits == 1 && nearby_key_change(word, candidate) ? .7 : 0;
        const auto extra_key = edits==1 ? extra_key_evidence(word,candidate) : 0;
        const auto preference=candidate==default_word?.8:0;
        const auto sound_match=shape_match && typed_ph!=ph_count(candidate);
        const auto edit_cost=moves ? reorder_costs[moves] : sound_match ? .4+.1*edits : shape_match ? 1.25+.25*edits : 2.25*edits;
        const auto frequency=frequencies_.at(candidate);
        const auto extra_bonus=extra_key && (frequency>=25000000 || context>=3.5) ? 1.15+.35*extra_key : 0;
        const auto base_score = -edit_cost + .3 * std::log10(1.0 + frequency) + context + adjacency +
                           (word_consonants == consonants(candidate) ? .25 : 0) + (!moves && switched.contains(candidate) ? .8 : 0) + preference;
        const auto interior=candidate.starts_with(word)||candidate.ends_with(word)?0:.28;
        const auto completion=omissions.contains(candidate) ? .26+interior+
            std::min(.95,.48*std::log10(frequency/1500000.0))+(omissions.size()==1?.26:0) : 0;
        if (ordinary_match) spelling_scores.push_back({candidate,base_score,base_score+extra_bonus+completion,context,frequency,edits,extra_key,moves,adjacency>0,shape_match});
        if(phonetic){
            const auto score_by_sound=.52*std::log10(1.0+frequency)-1.2-.35-.18*edits-.28*sound->second+context+preference;
            if(score_by_sound>spoken_score){
                second_spoken_score=spoken_score;
                spoken_score=score_by_sound;
                spoken=candidate;
                spoken_context=context;
                spoken_distance=sound->second;
                spoken_edits=edits;
            }else if(score_by_sound>second_spoken_score)second_spoken_score=score_by_sound;
        }
    }
    if (!spelling_scores.empty()) {
        std::ranges::sort(spelling_scores,[](const auto& a,const auto& b){return a.base_score>b.base_score;});
        const auto& direct=spelling_scores.front();
        const auto runner=spelling_scores.size()>1?spelling_scores[1].base_score:-100.0;
        if (direct.edits==1 && (direct.nearby || direct.moves==1) && direct.frequency>=common_swap_frequency &&
            direct.base_score-runner>=(word.size()<5?.85:.35)) {
            for (auto& item:spelling_scores) if (item.extra && item.context<direct.context+2) item.score=item.base_score;
        }
        if (word.size()>=4) for (auto& item:spelling_scores) {
            if (item.extra && std::ranges::any_of(spelling_scores,[&](const auto& rival){
                return rival.candidate.size()>=word.size() && rival.edits==1 && rival.frequency>=common_swap_frequency &&
                    rival.base_score>=item.base_score-.85 && item.context<rival.context+2;
            })) item.score=item.base_score;
        }
        std::ranges::sort(spelling_scores,[](const auto& a,const auto& b){return a.score>b.score;});
        const auto& selected=spelling_scores.front();
        best=selected.candidate;
        best_score=selected.score;
        if (spelling_scores.size()>1) second_score=spelling_scores[1].score;
        best_distance=selected.edits;
        best_context=selected.context;
        best_moves=selected.moves;
        best_shape=selected.shape;
        best_extra=selected.extra;
    }
    const auto margin=best_score-second_score;
    const auto frequency=best.empty()?0ULL:frequencies_.at(best);
    const auto safe_title_swap=best_moves==1 && frequency>=common_swap_frequency && margin>=.85 && (left.empty() || best_context>=3.5);
    const auto reliable_reorder=(best_moves==1 && frequency>=common_swap_frequency && margin>=(word.size()==3?.95:.6)) ||
        (best_moves>1 && frequency>=10000000 && margin>=.8);
    const auto short_match=word.size()==3 && best_distance==1 &&
        (best==default_word || (best_context>=3.5 && margin>=(!default_word.empty()?.25:1.2)) ||
         (best_extra>0 && frequency>=25000000 && margin>=.7));
    std::optional<std::string> alternative;
    if(lower && word.size()>=7 && word.size()<=20 && !best_context && !best_moves && !best_shape &&
       std::ranges::none_of(spelling_scores,[](const auto& item){return item.edits==1;})){
        alternative=uncommon_spelling(word,switched);
        if(alternative && spelling_shape(word)==spelling_shape(*alternative))return alternative;
    }
    const auto combined_choice=[&]() -> const ScoredSpelling* {
        if(!lower || best.empty() || word.size()<5 || word.size()>23 || best_shape)return nullptr;
        if(word.size()<=6 && word.find_first_of("aeiou")==std::string::npos)return nullptr;
        if(best_moves==1 || best_moves==2){
            static const std::unordered_set<std::string> quantities{"two","three","four","five","many","several","both"};
            if(quantities.contains(left)){
                for(const auto& item:spelling_scores)
                    if(item.edits==2 && item.candidate==best+'s' && item.frequency*6>=frequency)return &item;
            }
            if(best_moves==1)return nullptr;
        }
        const auto clear=spelling_scores.size()==1 || margin>=.35;
        if(best_distance==1 && (best_context || best.size()>word.size() || spoken==best ||
            (clear && (spelling_scores.front().nearby || best_extra || (frequency>=5000000 && best.size()==word.size())))))return nullptr;
        const ScoredSpelling* first=nullptr;
        double score=-100,runner=-100,clue_for_best=0;
        for(const auto& item:spelling_scores){
            if(item.edits!=2 || item.moves || item.frequency<900000)continue;
            const auto clue=combined_evidence(word,item.candidate,switched);
            if(!clue)continue;
            const auto weight=clue+.48*std::log10(item.frequency/1000000.0)+item.context;
            if(weight>score){runner=score;score=weight;first=&item;clue_for_best=clue;}
            else runner=std::max(runner,weight);
        }
        if(!first || score-runner<(clue_for_best>=2.5?.12:.35))return nullptr;
        if(best_distance==1 && (clue_for_best<2.5 || frequency>first->frequency*(clear?1.5:3)))return nullptr;
        if(best_context>first->context)return nullptr;
        const bool different=first->candidate!=best;
        if(different && clear && ((best_moves==2 && frequency>=10000000) ||
            (spoken==best && first->frequency<frequency*8)))return nullptr;
        const bool intact_edges=word.front()==first->candidate.front() && word.back()==first->candidate.back();
        if(clue_for_best<1 && runner==-100 && best_distance>1 && !best_moves && first->frequency>=1000000 &&
           (word.size()>=6 || intact_edges) && std::ranges::none_of(spelling_scores,[](const auto& item){return item.edits==1;}) &&
           (!different || !sound_matches.contains(best)) &&
           (spoken.empty() || spoken==first->candidate || spoken_distance>2))return first;
        if(clue_for_best<2.5 && different && (best_moves || frequency>first->frequency*4))return nullptr;
        if(!spoken.empty() && spoken!=first->candidate && spoken_distance<=1 &&
           frequencies_.at(spoken)>=first->frequency && (spoken_edits<=2 || clue_for_best<2))return nullptr;
        if(clue_for_best<2.5 && word.size()<7 && different && score<2.15)return nullptr;
        if(clue_for_best<2.5 && different && spoken==best)return nullptr;
        if(score<(word.size()==5?2.45:word.size()==6?1.45:1.1))return nullptr;
        return first;
    };
    // Mirror recoverEnding. A unique anagram must preserve the first half.
    // In particular, an accidental extra letter is a simpler explanation
    // than moving it to the end of the word to make a plural.
    const auto recover_ending=[&](const std::optional<std::string>& proposed,bool expansion) -> std::optional<std::string> {
        if(word.size()<6)return {};
        const auto prefix=word.substr(0,(word.size()+1)/2);
        const auto disputed_ending=[&](const std::string& choice){
            return choice.back()!=word.back() && std::ranges::any_of(spelling_scores,[&](const auto& item){
                return item.frequency>=1500000 && item.candidate!=choice && item.candidate.size()==word.size() &&
                       item.candidate.compare(0,word.size()-1,choice,0,word.size()-1)==0;
            });
        };
        if(word.size()>=8 && !proposed && !best_context && best_moves && best.starts_with(prefix) && frequency>=1500000 &&
           std::ranges::none_of(spelling_scores,[&](const auto& item){
               return item.edits==1 && (!expansion || item.frequency*4>=frequency);
           })){
            const auto group=by_letter_order_.find(letter_order(word));
            if(group!=by_letter_order_.end() && std::ranges::none_of(group->second,[&](const auto& value){
                return value!=best && value.starts_with(prefix) && frequencies_.at(value)>=900000;
            }))return best;
        }
        const ScoredSpelling* single=nullptr;
        const ScoredSpelling* current=nullptr;
        for(const auto& item:spelling_scores){
            if(item.edits==1){
                if(single)return {};
                single=&item;
            }
            if(proposed && item.candidate==*proposed)current=&item;
        }
        // An adjacent-key pair at the end can be more plausible than one
        // distant substitution for a rarer word with the same stem.
        if(!proposed && word.size()>=8 && single && !single->nearby && single->frequency<2000000 &&
           single->candidate.size()==word.size() && single->candidate.back()==word.back() &&
           spoken.empty() && !best_context){
            const auto stem=word.substr(0,word.size()-2);
            const auto adjacent=[&](const std::string& value,std::size_t i){
                const auto keys=keyboard_.find(word[i]);
                return keys!=keyboard_.end() && keys->second.find(value[i])!=std::string::npos;
            };
            const std::string* ending=nullptr;
            for(const auto& item:spelling_scores){
                const auto& value=item.candidate;
                if(item.frequency<=single->frequency || value.size()!=word.size() || !value.starts_with(stem) ||
                   !adjacent(value,word.size()-2) || !adjacent(value,word.size()-1))continue;
                if(ending){ending=nullptr;break;}
                ending=&value;
            }
            if(ending && single->candidate.starts_with(stem)){
                const auto& value=single->candidate;
                if(value.ends_with('s') && frequencies_.contains(value.substr(0,value.size()-1)))return value;
                return *ending;
            }
        }
        if(word.size()>=8 && !single && (!proposed || (current && current->edits==2 && !current->moves &&
           !current->shape && !current->context && combined_evidence(word,*proposed,switched)<1.7))){
            const auto group=by_letter_order_.find(letter_order(word));
            if(group!=by_letter_order_.end()){
                const std::string* match=nullptr;
                for(const auto& candidate:group->second){
                    if(!candidate.starts_with(prefix) || frequencies_.at(candidate)<900000)continue;
                    if(match){match=nullptr;break;}
                    match=&candidate;
                }
                if(match && frequencies_.at(*match)>=1500000 && !disputed_ending(*match))return *match;
            }
        }
        if(proposed || expansion || best_context || spoken_context)return {};
        if(std::ranges::any_of(spelling_scores,[&](const auto& item){
            return item.edits==2 && combined_evidence(word,item.candidate,switched)>0;
        }))return {};
        const auto sound_agrees=[&](const std::string& value){
            return spoken.empty() || spoken_distance>2 || spoken==value;
        };
        if(single){
            const auto& candidate=single->candidate;
            if(candidate==best && !single->moves && single->frequency>=1500000 && candidate.size()==word.size() &&
               candidate.front()==word.front() && candidate.back()==word.back() && sound_agrees(candidate))return candidate;
            return {};
        }
        if(word.size()<8)return {};
        const std::string* choice=nullptr;
        unsigned score=0;
        bool tied=false;
        for(const auto& candidate:ordinary_candidates){
            if(candidate.size()!=word.size() || !candidate.starts_with(prefix) || frequencies_.at(candidate)<1500000)continue;
            unsigned changes=0,nearby=0;
            for(std::size_t i=prefix.size();i<word.size();++i){
                if(candidate[i]==word[i])continue;
                if(++changes>2)break;
                const auto keys=keyboard_.find(word[i]);
                if(keys!=keyboard_.end() && keys->second.find(candidate[i])!=std::string::npos)++nearby;
            }
            if(changes!=2 || !nearby)continue;
            if(nearby>score){choice=&candidate;score=nearby;tied=false;}
            else if(nearby==score)tied=true;
        }
        // Let the typed length resolve frequency ties between regional variants.
        const bool top=choice && std::ranges::any_of(spelling_scores,[&](const auto& item){
            return item.candidate==*choice && item.score==best_score;
        });
        if(choice && !tied && !disputed_ending(*choice) && sound_agrees(*choice) &&
           (score==2 || (top && (spoken.empty() || *choice==spoken))))return *choice;
        return {};
    };
    // Mirror recoverWord in the editor. Look for an ordered completion
    // inside the existing index, even for four-letter inputs with a normal
    // edit limit of one. No new vocabulary or user history is needed.
    const auto finish=[&](std::optional<std::string> proposed) -> std::optional<std::string> {
        if(!lower || word.size()<4 || word.size()>22)return proposed;
        bool shorthand=false;
        if(word.size()<=6 && word.find_first_of("aeiou")==std::string::npos){
            shorthand=word.find('y')!=std::string::npos;
            for(std::size_t i=2;i<word.size();++i)
                if(word[i]==word[i-1] && word[i]==word[i-2])shorthand=true;
        }
        const auto in_phrase=[&](const std::string& value){
            return (!left.empty() && phrase_count(left+' '+value)) || (!right.empty() && phrase_count(value+' '+right));
        };
        const auto seen_recently=[&](const std::string& candidate){
            const auto start=preceding.size()>10?preceding.size()-10:0;
            for(auto i=start;i+1<preceding.size();++i)if(preceding[i]==candidate)return true;
            return false;
        };
        const auto bridge=[&](const std::string& value){
            return !left.empty() && !right.empty() && phrase_count(left+' '+value) && phrase_count(value+' '+right);
        };
        std::string expansion,phrase,recent,linked;
        std::size_t linked_count=0;
        unsigned long long most=0;
        std::size_t count=0,supported=0,recent_count=0;
        for(const auto& candidate:ordinary_candidates){
            if(!two_missing(word,candidate))continue;
            const auto n=frequencies_.at(candidate);
            if(n<1500000)continue;
            ++count;
            if(n>most){most=n;expansion=candidate;}
            if(in_phrase(candidate)){phrase=candidate;++supported;}
            if(bridge(candidate)){linked=candidate;++linked_count;}
            if(seen_recently(candidate)){recent=candidate;++recent_count;}
        }
        const auto supported_at=[&](unsigned long long limit){
            if(supported!=1)return false;
            const auto specific=[&](const std::string& neighbour){
                const auto it=frequencies_.find(neighbour);
                return it!=frequencies_.end() && it->second<limit;
            };
            return (specific(left) && phrase_count(left+' '+phrase)) ||
                   (specific(right) && phrase_count(phrase+' '+right));
        };
        // A unique familiar phrase may supply two missing letters. Guard
        // against another reading that also fits the phrase or keyboard.
        if(supported_at(5000000000ULL) && (!proposed || (proposed->size()<=word.size() && !in_phrase(*proposed))) &&
           (!shorthand || (!proposed && supported_at(1000000000) && word.find('y')!=std::string::npos)) &&
           std::ranges::none_of(spelling_scores,[&](const auto& item){
               if(item.candidate==phrase)return false;
               return in_phrase(item.candidate) || item.moves || (item.edits==1 &&
                   ((item.candidate.size()>word.size() && item.frequency*2>=frequencies_.at(phrase)) ||
                    (proposed && item.candidate==*proposed && (item.extra || item.nearby || item.shape))));
           }))return phrase;
        if(shorthand){
            if(count==1 && !proposed && spoken.empty() && word.size()>=5 && expansion.front()==word.front() &&
               expansion.back()==word.back() && consonants(expansion)==word &&
               std::ranges::none_of(spelling_scores,[&](const auto& item){
                   return item.edits==1 || (item.edits==2 && item.candidate!=expansion &&
                       combined_evidence(word,item.candidate,switched)>0);
               }))return expansion;
            return proposed;
        }
        // Use the two completed neighbours together. Keep the alternatives
        // separate from the phrase count, which accepts just one neighbour.
        if(!left.empty() && !right.empty()){
            unsigned paired=0,keys=0;
            bool slip=false,nearby=false,same_length=true,swapped=false,left_rival=false,right_rival=false;
            const std::string* key=nullptr;
            for(const auto& item:spelling_scores){
                if(item.edits!=1)continue;
                slip|=item.moves || item.extra;
                swapped|=item.moves!=0;
                left_rival|=phrase_count(left+' '+item.candidate)>0;
                right_rival|=phrase_count(item.candidate+' '+right)>0;
                nearby|=item.nearby;
                if(!bridge(item.candidate))continue;
                ++paired;
                same_length&=item.candidate.size()==word.size();
                if(item.nearby){++keys;key=&item.candidate;}
            }
            const auto distinctive=[&](const std::string& value){
                const auto it=frequencies_.find(value);
                return it!=frequencies_.end() && it->second<200000000;
            };
            const auto specific=left!=right && ((distinctive(left) && !left_rival) || (distinctive(right) && !right_rival));
            if(!paired && linked_count==1 && ((!slip && !nearby) || (specific && !swapped)))return linked;
            if(!slip && !linked_count && keys==1 && same_length &&
               (word.find('s')==std::string::npos || key->find('s')!=std::string::npos || !bridge(*key+'s')))
                return *key;
        }
        // A unique common adjacent key can win an otherwise close contest.
        // Check for a frequent swap plus omission outside the usual one-edit
        // limit for short words before replacing a four-letter fragment.
        if(!proposed && !count && word.size()==4 && !spelling_scores.empty() &&
           spelling_scores.front().nearby && frequency>=90000000 && !best_context && !spoken_context &&
           std::ranges::none_of(spelling_scores,[&](const auto& item){
               return item.candidate!=best && item.edits==1 &&
                   (item.frequency>frequency*2 || (item.nearby && item.frequency>=1500000) ||
                    ((item.moves || item.extra || item.candidate.size()>word.size()) && item.frequency>=5000000));
           }) && std::ranges::none_of(ordinary_candidates,[&](const auto& value){
               return value.size()==5 && frequencies_.at(value)>=25000000 &&
                      combined_evidence(word,value,switched)>=2.5;
           }))return best;
        if(const auto ending=recover_ending(proposed,count>0))return ending;
        if(!count)return proposed;
        const ScoredSpelling* current=nullptr;
        std::size_t singles=0;
        bool strong_single=false,paired_single=false,rival=false,stronger_swap=false;
        bool weak_single=true,key_slip=false,recent_rival=false;
        unsigned other_slip=0,swap_count=0,common_singles=0;
        double current_clue=0;
        bool shorter_slip=false;
        for(const auto& item:spelling_scores){
            if(proposed && item.candidate==*proposed)current=&item;
            if(item.edits==1){
                ++singles;
                const auto sound=sound_matches.find(item.candidate);
                strong_single|=item.candidate.size()>word.size() || item.moves || item.nearby ||
                               (sound!=sound_matches.end() && sound->second<=1) || item.frequency>=5000000;
                weak_single&=item.candidate.size()<=word.size() && !item.moves &&
                    (sound==sound_matches.end() || sound->second>1) && item.frequency*2<=most*(item.nearby || item.extra ? 2 : 3);
                recent_rival|=item.moves || seen_recently(item.candidate);
                key_slip|=item.nearby || item.extra;
                if(item.frequency>=10000000)++common_singles;
                paired_single|=in_phrase(item.candidate);
            }
            if(item.edits!=2 || item.candidate.size()==word.size()+2)continue;
            const auto clue=combined_evidence(word,item.candidate,switched);
            if(!clue)continue;
            ++other_slip;
            shorter_slip|=item.candidate.size()<word.size();
            if(clue>=1.7)++swap_count;
            if(&item==current)current_clue=clue;
            if(clue>=1.7 ? item.frequency*8>most : item.frequency>most*8)rival=true;
            if(clue>=1.7 && item.frequency*2>most)stronger_swap=true;
        }
        if(current && (current->shape || current->moves))return proposed;
        if(count==1 && current && current->edits==2 && proposed->size()==word.size()-2 &&
           word.starts_with(*proposed) && expansion.starts_with(*proposed) && expansion.ends_with(word.substr(word.size()-2)))
            return expansion;
        if(proposed && in_phrase(*proposed))return proposed;
        // Compare whole error paths, retaining a direct key slip or sound
        // match unless the unique ordered completion has stronger evidence.
        const auto intact_fragment=[&](){
            const bool competing_sound=!spoken.empty() && spoken!=expansion;
            if(key_slip || std::ranges::any_of(spelling_scores,[&](const auto& item){
                return item.edits==1 && (item.moves || item.candidate.size()>word.size());
            }))return false;
            if(!proposed){
                if(other_slip)return !singles && spoken==expansion && shorter_slip;
                if(!singles)return !competing_sound || spoken_distance>=2 ||
                    ((spoken.size()<word.size() || (word.size()>=6 && spoken.size()==word.size())) &&
                     word.back()!=word[word.size()-2]);
                if(word.size()!=4 || word.front()==expansion.front() || singles<2 ||
                   (competing_sound && spoken_distance<=2))return false;
                bool shorter=word.back()==expansion.back(),same=true;
                for(const auto& item:spelling_scores){
                    if(item.edits!=1)continue;
                    if(item.frequency>200000000 || item.candidate==spoken)return false;
                    shorter&=item.candidate.size()<word.size();
                    same&=item.candidate.size()==word.size() && item.candidate.back()==word.back();
                }
                return shorter || same;
            }
            if(!singles){
                if(spoken==*proposed && spoken_distance>=2 && !swap_count)return true;
                return current_clue==.85 && proposed->compare(0,2,word,0,2)!=0 &&
                       (!competing_sound || spoken_distance>2);
            }
            if(!current || current->edits!=1 || proposed->size()>=word.size() || other_slip ||
               current->frequency>=50000000 || word.starts_with(*proposed) || word.ends_with(*proposed) ||
               (word.ends_with("ed") && proposed->ends_with("ed") && expansion.ends_with("ed")) ||
               (competing_sound && spoken_distance<2))return false;
            for(const auto& item:spelling_scores){
                if(item.edits!=1)continue;
                const auto sound=sound_matches.find(item.candidate);
                if(sound!=sound_matches.end() && sound->second<=1)return false;
            }
            std::size_t i=0;
            while(i<proposed->size() && word[i]==(*proposed)[i])++i;
            return std::string_view("aeiou").find(word[i])==std::string_view::npos;
        };
        if(count==1 && !best_context && !spoken_context && !supported && intact_fragment())return expansion;
        if((proposed && !current) || (current_clue && (current_clue>=1.7 || current->frequency>=most)))return proposed;
        if(supported==1 && !paired_single){
            const bool context=supported_at(1000000000);
            if((context && !(current && current->edits==1 && current->frequency>=common_swap_frequency)) ||
               (!current && !stronger_swap && (!singles || (!other_slip && count>1))))return phrase;
        }
        if((proposed && proposed->size()==word.size()+2) || best_context || spoken_context)return proposed;
        if(!proposed && !supported && recent_count==1 && !recent_rival)return recent;
        if(current){
            const auto sound=sound_matches.find(current->candidate);
            if(sound!=sound_matches.end() && sound->second<=2)return proposed;
        }
        if(count==1 && !rival && word.size()>=5 && expansion.front()==word.front() && expansion.back()==word.back() &&
           consonants(expansion)==word_consonants &&
           (!current || (current->edits==1 && !current->nearby && proposed->size()==word.size() && current->frequency<=most*2)) &&
           std::ranges::all_of(spelling_scores,[&](const auto& item){
               return item.edits!=1 || &item==current || item.frequency*5<most;
           }))return expansion;
        if(!current){
            const bool weak_choices=singles<=1 || (singles<=3 && spoken.empty() && !other_slip && !key_slip && common_singles<2);
            if(count==1 && !stronger_swap && swap_count<=1 && other_slip<=2 && weak_choices && weak_single &&
               (spoken.empty() || spoken==expansion || spoken_distance>1))return expansion;
            if(count!=1 || rival || strong_single || (supported && singles && other_slip))return proposed;
            if(!spoken.empty() && spoken!=expansion && spoken_distance<=1 && frequencies_.at(spoken)>=most)return proposed;
        }else{
            if(current->edits==1){
                if(current->candidate.size()>word.size() || current->frequency>=common_swap_frequency)return proposed;
                if(singles>1 && margin<.7)return {};
                if(current->extra || current->nearby ||
                   current->candidate.substr(0,current->candidate.size()-1)==word.substr(0,word.size()-1))return proposed;
            }
            if(consonants(current->candidate)==word_consonants)return proposed;
            if(count!=1 || rival)return {};
        }
        return expansion;
    };
    if(const auto combined=combined_choice())return finish(combined->candidate);
    const auto without_vowels=[](std::string value) {
        std::erase_if(value,[](char c){return std::string_view("aeiouy").find(c)!=std::string_view::npos;});
        return value;
    };
    const bool weak_substitution=word.size()>=5 && best_distance==1 && best.size()==word.size() && frequency<2000000 &&
        !best_context && !spelling_scores.front().nearby && !best_moves && !best_shape && !sound_matches.contains(best) &&
        without_vowels(word)!=without_vowels(best);
    constexpr std::string_view vowels="aeiou";
    const bool weak_onset=best_distance==2 && !best_context && !best_moves && !best_shape &&
        !sound_matches.contains(best) && best.front()!=word.front() && vowels.find(word.front())==std::string_view::npos &&
        vowels.find(best.front())==std::string_view::npos && !combined_evidence(word,best,switched);
    const bool reliable=!best.empty() && !weak_substitution && !weak_onset && (!title_name||safe_title_swap) &&
        (reliable_reorder||short_match||(best_shape&&margin>=.65)||
         (word.size()>3 && ((best_distance==1&&margin>=(word.size()<5?.85:.35))||
          (best_distance==2&&margin>=.8&&(word.size()>=7||best_context>=3.5))||
          (best_distance==3&&word.size()>=10&&margin>=1.35))));
    if(!spoken.empty()){
        const auto sound_margin=spoken_score-second_spoken_score;
        const auto spoken_frequency=frequencies_.at(spoken);
        const bool spelling_agrees=spoken==best;
        const bool clear_sound=sound_margin>=(spelling_agrees||spoken_context>=3.5?.75:1.2) &&
            !title_name &&
            (spoken_frequency>=3000000||spoken_context>=3.5||(spelling_agrees&&spoken_frequency>=1500000)) &&
            (spoken_distance<=2||spelling_agrees||spoken_context>=3.5||
             (word.size()>=7&&spoken_distance<=3&&sound_margin>=1.2&&spoken_edits<=std::max(word.size(),spoken.size())*.5));
        const bool misleading_spelling=reliable&& !best_moves&&!best_shape&&!sound_matches.contains(best)&&
            best.front()!=word.front()&&spoken_frequency>=frequency*8&&spoken_distance<=2;
        if(clear_sound&&(!reliable||misleading_spelling))return finish(spoken);
    }
    if(alternative && (spoken.empty() || spoken_distance>2))return alternative;
    return finish(reliable?std::optional<std::string>{best}:std::nullopt);
}

// Probe the full dictionary only for tightly bounded spelling alternatives.
std::optional<std::string> Engine::uncommon_spelling(const std::string& word,
        const std::unordered_set<std::string>& switched) const {
    constexpr std::string_view vowels="aeiou";
    std::unordered_set<std::string> found;
    const auto consider=[&](const std::string& value){
        const auto entry=frequencies_.find(value);
        if(value.front()==word.front() && entry!=frequencies_.end() && entry->second>=80000)found.insert(value);
    };
    for(const auto& item:switched)consider(item);
    for(std::size_t i=1;i<=word.size() && found.size()<2;++i){
        const auto a=word.substr(0,i),b=word.substr(i);
        const bool vowel=!b.empty() && vowels.find(b.front())!=std::string_view::npos;
        if(vowel || (!b.empty() && b.front()==a.back()))consider(a+b.substr(1));
        consider(a+a.back()+b);
        for(const char c:vowels){
            consider(a+c+b);
            if(vowel)consider(a+c+b.substr(1));
        }
    }
    if(found.size()==1)return *found.begin();
    return {};
}

std::optional<Fix> Engine::plan_space(std::wstring_view prefix, std::wstring_view suffix, std::size_t review_words) const {
    if (prefix.empty() || prefix.size()>prefix_limit || suffix.size()>1 || !review_words) return {};
    std::size_t trim=0;
    if (prefix.size()==prefix_limit) {
        // A full window might start in a word or URL. Drop that entire token.
        trim=prefix.find_first_of(L" \t\r\n");
        if (trim==std::wstring_view::npos) return {};
        ++trim;
    }
    const auto fix=correct_at_space(std::wstring(prefix.substr(trim))+L" ",suffix,review_words);
    if (!fix) return {};
    const auto start=trim+fix->offset;
    if (start>prefix.size() || fix->length>prefix.size()-start) return {};
    // A previous word might be the only fix. Preserve all text through the caret.
    return Fix{start,prefix.size()-start,fix->replacement+std::wstring(prefix.substr(start+fix->length))+L" "};
}

std::optional<Fix> Engine::correct_at_space(std::wstring_view before, std::wstring_view after, std::size_t review_words) const {
    if (before.size() < 2 || before.back() != L' ' || gap(before[before.size()-2])) return {};
    // Typing in the middle of a token is not word completion.
    if (!after.empty() && !gap(after.front())) return {};

    const auto last = last_word(before);
    if (!last || mixed_case(last->original)) return {};
    // Punctuation typed on its own must not reopen an earlier word.
    const auto tail=before.substr(last->end,before.size()-last->end-1);
    if (tail.find_first_of(L" \t\r\n")!=std::wstring_view::npos) return {};
    if (tail.starts_with(L':')) {
        const auto scheme=lowercase(last->original);
        if (scheme=="https" || scheme=="http" || scheme=="ftp" || scheme=="ftps" ||
            scheme=="mailto" || scheme=="tel" || scheme=="file" || scheme=="ws" || scheme=="wss") return {};
    }
    // Review a bounded run of completed words. Never cross punctuation or a
    // token that cannot safely be read as a word. Keep the original offsets
    // so the caller can verify and replace one exact contiguous range.
    std::vector<Token> tokens{*last};
    while (tokens.size()<std::min(review_words,review_limit)) {
        const auto later=tokens.back();
        const auto earlier=last_word(before.substr(0,later.start));
        if (!earlier || later.start-earlier->start>160 ||
            before.substr(earlier->end,later.start-earlier->end).find_first_not_of(L" \t")!=std::wstring_view::npos) break;
        tokens.push_back(*earlier);
    }
    std::ranges::reverse(tokens);
    std::vector<std::wstring> values;
    for (const auto& token:tokens) values.emplace_back(token.original);

    // The second pass uses already-corrected neighbors as fresh context.
    // Older ordinary vocabulary is preserved unless it is an unresolved
    // nonword. Context is only used to rank spelling candidates.
    for (int pass=0;pass<2;++pass) {
        auto prefix=std::wstring(before.substr(0,tokens.front().start));
        bool changed=false;
        for (std::size_t i=0;i<tokens.size();++i) {
            const auto& token=tokens[i];
            auto& value=values[i];
            const auto word=lowercase(value);
            const bool current=i+1==tokens.size();
            if (!word.empty() && !mixed_case(value) && !personal_keep_.contains(word)) {
                const auto preceding=preceding_words(prefix);
                const auto right=current?std::string{}:lowercase(values[i+1]);
                std::optional<std::string> fix;
                const bool recent=i+2>=tokens.size();
                const bool unresolved=!frequencies_.contains(word) && !keep_.contains(word) && !contractions_.contains(word);
                if (value==token.original && (current || (!personal_.contains(word) && (recent||unresolved) && word.size()>=2))){
                    // Only use words already inside the bounded, punctuation-free review window.
                    const bool look_ahead=word.size()<=4 && unresolved && among(right,{"to","phone","message","text","email"});
                    fix=correct(word,preceding,right,value,!sentence_continues(prefix),
                        look_ahead && i+2<values.size()?lowercase(values[i+2]):std::string{},
                        look_ahead && i+3<values.size()?lowercase(values[i+3]):std::string{});
                }
                auto replacement=fix?rendered(*fix,value):value;
                if ((current||fix) && !replacement.empty() && replacement.front()>=L'a' && replacement.front()<=L'z' && !sentence_continues(prefix))
                    replacement.front()-=L'a'-L'A';
                if (replacement!=value) {value=std::move(replacement);changed=true;}
            }
            prefix+=value;
            if (i+1<tokens.size()) prefix+=before.substr(token.end,tokens[i+1].start-token.end);
        }
        if (!changed) break;
    }
    std::size_t first=0, end=tokens.size();
    while (first<end && values[first]==tokens[first].original) ++first;
    if (first==end) return {};
    while (end>first && values[end-1]==tokens[end-1].original) --end;
    std::wstring replacement;
    for (auto i=first;i<end;++i) {
        if (i>first) replacement+=before.substr(tokens[i-1].end,tokens[i].start-tokens[i-1].end);
        replacement+=values[i];
    }
    return Fix{tokens[first].start,tokens[end-1].end-tokens[first].start,std::move(replacement)};
}

}
