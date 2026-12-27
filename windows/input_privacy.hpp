#pragma once

#include "engine.hpp"

namespace flowwrite {

// InputScope values from inputscope.h. The Windows build checks these against
// the SDK. No unknown or mixed-purpose scope gets a permissive fallback.
inline constexpr int text_scope_id = 57;
inline constexpr int chat_scope_id = 58;
inline constexpr int chat_no_emoji_id = 68;

template<class Scope>
constexpr bool writing_scopes(const Scope* scopes, std::size_t count) {
    if (!scopes || count==0 || count>64) return false;
    for (std::size_t i=0;i<count;++i) {
        const auto id=static_cast<int>(scopes[i]);
        if (id!=text_scope_id && id!=chat_scope_id && id!=chat_no_emoji_id) return false;
    }
    return true;
}

enum class SpacePhase { probe, edit };
enum class SpaceResult { blocked, eligible, unchanged, applied, applied_reset };

// Only retain a count of consecutive eligible word boundaries. A blocked
// Space, focus change or manual pause starts the next field with a clean slate.
class ReviewWindow {
public:
    std::size_t words() const { return words_; }
    void reset() { words_=1; }
    void finish(SpaceResult result) {
        if (result==SpaceResult::eligible) return;
        if (result==SpaceResult::unchanged || result==SpaceResult::applied) {
            if (words_<Engine::review_limit) ++words_;
        } else reset();
    }
private:
    std::size_t words_=1;
};

// The Windows adapter and the isolated tests run the same access sequence.
// The probe examines metadata only. The edit never trusts an earlier probe.
template<class Field>
SpaceResult process_space(Field& field, SpacePhase phase, Engine& engine, std::size_t review) {
    constexpr auto blocked=SpaceResult::blocked;
    if (!field.ready() || !field.prepare_ranges() || !field.permitted()) return blocked;
    if (phase==SpacePhase::probe) return SpaceResult::eligible;

    field.refresh_preferences(engine);
    std::wstring prefix, suffix;
    if (!field.permitted() || !field.read_prefix(prefix) || prefix.empty() || prefix.size()>Engine::prefix_limit ||
        !field.permitted() || !field.read_suffix(suffix) || suffix.size()>1) return blocked;
    if (prefix.find_last_of(L" \t\r\n")==prefix.size()-1 ||
        (!suffix.empty() && suffix.find_first_of(L" \t\r\n")!=0)) return blocked;

    const auto fix=engine.plan_space(prefix,suffix,review);
    if (!fix) return SpaceResult::unchanged;
    if (fix->offset>prefix.size() || fix->length!=prefix.size()-fix->offset ||
        !field.select_replacement(fix->offset)) return blocked;
    std::wstring current;
    if (!field.permitted() || !field.read_prefix(current) ||
        current!=std::wstring_view(prefix).substr(fix->offset) || !field.permitted()) return blocked;
    return field.commit(fix->replacement);
}

}
