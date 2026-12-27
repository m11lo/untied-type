#pragma once

#include <algorithm>
#include <array>
#include <string>
#include <string_view>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <vector>

namespace flowwrite {

class SoundIndex {
    struct Rule { std::string letters, sound, position; };
    struct Entry { std::string word, code, key; };
    std::vector<Rule> rules_;
    std::vector<Entry> entries_;
    std::unordered_map<std::string,std::vector<std::size_t>> index_;

    static bool vowel(char sound) { return std::string_view("aeiouq").find(sound)!=std::string_view::npos; }
    static std::string skeleton(std::string code) {
        std::erase_if(code, vowel);
        return code;
    }
    static std::unordered_set<std::string> fragments(const std::string& key) {
        std::unordered_set<std::string> result{key};
        if(key.size()>=4)for(std::size_t i=0;i<key.size();++i)result.insert(key.substr(0,i)+key.substr(i+1));
        return result;
    }
    std::string encode(const std::string& word) const {
        std::string code;
        for(std::size_t i=0;i<word.size();){
            const auto found=std::ranges::find_if(rules_,[&](const Rule& rule){
                if(!std::string_view(word).substr(i).starts_with(rule.letters))return false;
                const bool end=i+rule.letters.size()==word.size();
                return rule.position=="any" || (rule.position=="start"&&i==0) ||
                    (rule.position=="end"&&end) ||
                    (rule.position=="soft"&&i+1<word.size()&&std::string_view("eiy").find(word[i+1])!=std::string_view::npos) ||
                    (rule.position=="silent-end"&&end&&i>=2&&std::string_view("aeiouy").find(word[i-1])==std::string_view::npos);
            });
            if(found!=rules_.end()){code+=found->sound;i+=found->letters.size();}
            else {code+=vowel(word[i])?word[i]:static_cast<char>(word[i]-'a'+'A');++i;}
        }
        code.erase(std::unique(code.begin(),code.end()),code.end());
        return code;
    }
    static unsigned phone_distance(std::string_view a,std::string_view b) {
        constexpr std::array close{"BP","DT","FV","GK","SZ","CX","JQ","MN","0T","1D"};
        const auto cost=[](char phone){return vowel(phone)?2u:4u;};
        std::vector<unsigned> row(b.size()+1),next(b.size()+1);
        for(std::size_t j=0;j<b.size();++j)row[j+1]=row[j]+cost(b[j]);
        for(const auto left:a){
            next[0]=row[0]+cost(left);
            for(std::size_t j=0;j<b.size();++j){
                const auto right=b[j];
                const auto similar=std::ranges::any_of(close,[&](std::string_view pair){
                    return pair.find(left)!=std::string_view::npos&&pair.find(right)!=std::string_view::npos;
                });
                const unsigned substitution=left==right?0:vowel(left)&&vowel(right)?(left=='q'||right=='q'?3:1):similar?2:4;
                next[j+1]=std::min({row[j+1]+cost(left),next[j]+cost(right),row[j]+substitution});
            }
            row.swap(next);
        }
        return row.back();
    }
public:
    void add_rule(std::string letters,std::string sound,std::string position){
        if (letters.empty() || letters.size() > 4 || sound.size() > 4 || rules_.size() >= 128) return;
        rules_.push_back({std::move(letters),std::move(sound),std::move(position)});
    }
    void add(std::string word,std::string code){
        auto key=skeleton(code);
        if(word.size()<4||word.size()>24||code.size()>24||key.size()<2)return;
        for(const auto& fragment:fragments(key))index_[fragment].push_back(entries_.size());
        entries_.push_back({std::move(word),std::move(code),std::move(key)});
    }
    auto candidates(const std::string& word,
                    const std::unordered_map<std::string,unsigned long long>& frequencies,
                    unsigned (*distance)(std::string_view,std::string_view)) const {
        std::unordered_map<std::string,unsigned> result;
        if(word.size()<4||index_.empty()||word.find_first_of("aeiou")==std::string::npos)return result;
        const auto code=encode(word),key=skeleton(code);
        if(key.size()<2 || code.size()>31)return result;
        std::unordered_set<std::size_t> matches;
        for(const auto& fragment:fragments(key)){
            if(const auto found=index_.find(fragment);found!=index_.end())matches.insert(found->second.begin(),found->second.end());
        }
        for(const auto position:matches){
            const auto& item=entries_[position];
            const auto found=frequencies.find(item.word);
            if(found==frequencies.end()||found->second<350000)continue;
            const bool fuzzy=item.key!=key;
            if(fuzzy&&(key.size()<4||found->second<1500000||distance(key,item.key)>1))continue;
            const auto sound_distance=phone_distance(code,item.code)+(vowel(code.front())==vowel(item.code.front())?0:2);
            if(sound_distance>(fuzzy?5u:3u))continue;
            const auto edits=distance(word,item.word);
            const auto length=std::max(word.size(),item.word.size());
            if(fuzzy?(edits>3||edits>.44*length):edits>.72*length)continue;
            const auto earlier=result.find(item.word);
            if(earlier==result.end()||sound_distance<earlier->second)result[item.word]=sound_distance;
        }
        return result;
    }
};

}
