#include "engine.hpp"
#include "input_privacy.hpp"

#include <cstdio>
#include <cstdlib>
#include <iostream>
#include <sstream>

using flowwrite::Engine;
using flowwrite::SpacePhase;
using flowwrite::SpaceResult;

namespace {
void require_privacy(bool ok, const char* message) {
    if (!ok) {
        std::cerr << "Input privacy test failed: " << message << '\n';
        std::exit(1);
    }
}

// Fake only the host. Exercise the exact probe, read, correction and commit
// sequence used by the native keyboard. Never supply or print a real password.
struct TestField {
    bool enabled=true, secure=false, focused=true, writable=true, password_style=false;
    bool valid_selection=true, scopes_available=true, password_dialog=false;
    int caret=57, before=57, after=57;
    unsigned checks=0, deny_at=0, reads=0, refreshes=0, writes=0;
    std::wstring prefix=L"thims", updated;
    std::size_t offset=0;
    bool stale=false;

    bool ready() const { return enabled && !secure && focused && writable && !password_style && !password_dialog; }
    bool prepare_ranges() const { return valid_selection; }
    bool permitted() {
        const int scopes[]={caret,before,after};
        return ++checks!=deny_at && ready() && scopes_available && flowwrite::writing_scopes(scopes,3);
    }
    void refresh_preferences(Engine&) { ++refreshes; }
    bool read_prefix(std::wstring& text) {
        ++reads;
        text=stale && reads>1 ? L"edited" : prefix.substr(offset);
        return true;
    }
    bool read_suffix(std::wstring& text) { ++reads; text.clear(); return true; }
    bool select_replacement(std::size_t start) { offset=start; return true; }
    SpaceResult commit(const std::wstring& replacement) {
        ++writes;
        updated=prefix.substr(0,offset)+replacement;
        return SpaceResult::applied;
    }
    bool untouched() const { return !reads && !writes && !refreshes; }
};

void check_privacy(Engine& engine) {
    flowwrite::ReviewWindow history;
    const auto run=[&](TestField& field, SpacePhase phase) {
        const auto result=flowwrite::process_space(field,phase,engine,history.words());
        history.finish(result);
        return result;
    };
    const auto denied=[&](TestField& field) {
        for (auto phase : {SpacePhase::probe,SpacePhase::edit}) {
            require_privacy(run(field,phase)==SpaceResult::blocked && field.untouched(),
                            "blocked field was claimed, read, personalized or changed");
            require_privacy(history.words()==1,"private field retained prior review state");
        }
    };
    const int writing=57;
    require_privacy(!flowwrite::writing_scopes<int>(nullptr,1) && !flowwrite::writing_scopes(&writing,0) &&
                    !flowwrite::writing_scopes(&writing,65),"malformed input scopes");
    // Cover every current SDK scope, mixed ranges and unrecognized values.
    for (int id=-6;id<=100;++id) {
        if (id==57 || id==58 || id==68) continue;
        TestField field;
        field.caret=id; denied(field);
        field.caret=57; field.before=id; denied(field);
        field.before=57; field.after=id; denied(field);
    }
    for (const auto flag : {&TestField::enabled,&TestField::secure,&TestField::focused,
        &TestField::writable,&TestField::password_style,&TestField::password_dialog,
        &TestField::valid_selection,&TestField::scopes_available}) {
        TestField field;
        field.*flag=!(field.*flag);
        denied(field);
    }

    TestField field;
    field.password_dialog=true;
    denied(field);
    field.password_dialog=false;
    require_privacy(run(field,SpacePhase::edit)==SpaceResult::applied,"did not resume after leaving a login dialog");
    history.reset();
    for (const int private_scope : {31,61,63,64,65,66}) {
        field=TestField{};
        require_privacy(run(field,SpacePhase::probe)==SpaceResult::eligible && field.untouched(),
                        "probe accessed text or profile");
        require_privacy(run(field,SpacePhase::edit)==SpaceResult::applied && field.updated==L"this " &&
                        history.words()==2,"ordinary typing did not resume");
        field=TestField{};
        field.caret=private_scope;
        denied(field);
    }
    field=TestField{};
    field.caret=58; field.before=68;
    field.prefix=L"aslo thims";
    require_privacy(run(field,SpacePhase::edit)==SpaceResult::applied && field.updated==L"aslo this ",
                    "resuming in chat changed an earlier word");
    field=TestField{};
    require_privacy(run(field,SpacePhase::probe)==SpaceResult::eligible,"eligible probe rejected");
    field.caret=31;
    require_privacy(run(field,SpacePhase::edit)==SpaceResult::blocked && field.untouched(),
                    "a prior probe authorized a password edit");
    field.enabled=false;
    field.caret=57;
    denied(field);
    field.caret=61; denied(field);
    field.caret=58; denied(field);
    field.enabled=true;
    require_privacy(run(field,SpacePhase::edit)==SpaceResult::applied && field.updated==L"this ",
                    "manual re-enable failed");
    // Lose permission after the initial check, between reads, during
    // verification, or just before the write. Never allow the next operation.
    for (unsigned step=1;step<=5;++step) {
        field=TestField{}; field.deny_at=step;
        const auto expected_reads=step>1 ? step-2 : 0;
        require_privacy(run(field,SpacePhase::edit)==SpaceResult::blocked && !field.writes &&
                        field.reads==expected_reads,"permission change ignored");
    }
    field=TestField{}; field.stale=true;
    require_privacy(run(field,SpacePhase::edit)==SpaceResult::blocked && !field.writes,"stale range edited");
    std::cout << "Input privacy checks passed: blocked scopes, zero reads, automatic resume, manual pause and mid-edit changes\n";
}
}

// Exercise the exact edit plan used by the text service, one Space at a time.
// The simulated host inserts a normal space whenever Flowwrite declines.
void type_run(const Engine& engine, std::wstring_view keys, std::wstring_view expected, std::wstring text = {}) {
    std::size_t review=1;
    for (const auto key : keys) {
        if (key!=L' ') { text.push_back(key); continue; }
        const auto start=text.size()>Engine::prefix_limit ? text.size()-Engine::prefix_limit : 0;
        const auto fix=engine.plan_space(std::wstring_view(text).substr(start),{},review);
        if (fix) {
            if (start+fix->offset+fix->length!=text.size() || !fix->replacement.ends_with(L' ')) std::exit(1);
            text.replace(start+fix->offset,fix->length,fix->replacement);
        } else text.push_back(L' ');
        if (review<Engine::review_limit) ++review;
    }
    if (text!=expected) {
        std::cerr << "Space sequence expected " << std::string(expected.begin(),expected.end())
                  << ", got " << std::string(text.begin(),text.end()) << '\n';
        std::exit(1);
    }
}

void expect(const Engine& engine, std::wstring input, const std::wstring& output, std::wstring right = {}) {
    if (const auto fix = engine.correct_at_space(input, right)) {
        input.replace(fix->offset, fix->length, fix->replacement);
    }
    if (input != output) {
        std::wcerr << L"Wanted: " << output << L"; got: " << input << L'\n';
        std::exit(1);
    }
}

int main(int argc, char** argv) {
    if (argc != 2) return 2;
    std::FILE* source = std::fopen(argv[1], "rb");
    if (!source) return 2;
    std::string contents;
    char buffer[8192];
    for (;;) {
        const auto count = std::fread(buffer, 1, sizeof(buffer), source);
        if (contents.size() + count > 8 * 1024 * 1024) { std::fclose(source); return 2; }
        contents.append(buffer, count);
        // A short read already reached EOF or failed. Never retry a stream
        // at an indeterminate position or parse an incomplete fixture.
        if (count < sizeof(buffer)) break;
    }
    const bool read_failed = std::ferror(source) || !std::feof(source);
    std::fclose(source);
    if (read_failed) return 2;
    std::istringstream dictionary(std::move(contents));
    Engine engine(dictionary);
    check_privacy(engine);
    type_run(engine,L"wokin ",L"wokin ");
    type_run(engine,L"wokin home ",L"walking home ");
    type_run(engine,L"wokin hard ",L"working hard ");
    type_run(engine,L"musical intrements ",L"musical instruments ");
    type_run(engine,L"small intrements ",L"small increments ");
    type_run(engine,L"back mssge ",L"back massage ");
    type_run(engine,L"teine can ",L"tin can ");
    type_run(engine,L"we travel and then we tavl ",L"we travel and then we travel ");
    type_run(engine,L"bistuits ",L"biscuits ");
    type_run(engine,L"competel ",L"complete ");
    type_run(engine,L"witneesds ",L"witnessed ");
    type_run(engine,L"originatwr ",L"originated ");
    type_run(engine,L"cotast ",L"contrast ");
    type_run(engine,L"ecnds ",L"seconds ");
    type_run(engine,L"whrby ",L"whereby ");
    type_run(engine,L"file sysm ",L"file system ");
    type_run(engine,L"thst ",L"that ");
    type_run(engine,L"rocket thst ",L"rocket that ");
    type_run(engine,L"the rocket thst landed safely ",L"the rocket that landed safely ");
    type_run(engine,L"measure rocket thst ",L"measure rocket thrust ");
    type_run(engine,L"we measured the rocket thst ",L"we measured the rocket thrust ");
    type_run(engine,L"I wsnt sure ",L"I wasn't sure ");
    type_run(engine,L"I wsnt there yesterday ",L"I wsnt there yesterday ");
    type_run(engine,L"can yout phone me ",L"can you phone me ");
    type_run(engine,L"can yout phone ring ",L"can your phone ring ");
    type_run(engine,L"more useful thn that ",L"more useful than that ");
    type_run(engine,L"the engine thst failed ",L"the engine that failed ");
    type_run(engine,L"I wsnt to ",L"I wsnt to ");
    type_run(engine,L"I wsnt to school ",L"I went to school ");
    type_run(engine,L"I wnt to learn ",L"I want to learn ");
    type_run(engine,L"I want to school ",L"I want to school ");
    type_run(engine,L"I wsnt to work ",L"I wsnt to work ");
    type_run(engine,L"I wsnt to work tomorrow ",L"I want to work tomorrow ");
    type_run(engine,L"yesterday I wsnt to work ",L"yesterday I went to work ");
    type_run(engine,L"can yout help me ",L"can you help me ");
    type_run(engine,L"I need yout help ",L"I need your help ");
    type_run(engine,L"if so thsn we left ",L"if so then we left ");
    type_run(engine,L"faster thsn before ",L"faster than before ");
    type_run(engine,L"besy ",L"best ");
    type_run(engine,L"ckme ",L"come ");
    type_run(engine,L"wgen ",L"when ");
    type_run(engine,L"fedl ",L"fedl ");
    type_run(engine,L"the weahr was ",L"the weather was ");
    type_run(engine,L"my frnds are ",L"my friends are ");
    type_run(engine,L"the bqll of ",L"the ball of ");
    type_run(engine,L"the bsll and ",L"the bsll and ");
    type_run(engine,L"the bill of ",L"the bill of ");
    type_run(engine,L"the earth was ",L"the earth was ");
    type_run(engine,L"getl breeze ",L"gentle breeze ");
    type_run(engine,L"getl stir ",L"gently stir ");
    type_run(engine,L"the caro monoxide ",L"the carbon monoxide ");
    type_run(engine,L"this dvce ",L"this device ");
    type_run(engine,L"initiars ",L"initials ");
    type_run(engine,L"disctree ",L"disctree ");
    type_run(engine,L"behavioiq ",L"behaviour ");
    type_run(engine,L"resles ",L"restless ");
    type_run(engine,L"catalog modeling humor passcode ",L"catalog modeling humor passcode ");
    type_run(engine,L"compete complete completely witnesses originator ",L"compete complete completely witnesses originator ");
    type_run(engine,L"bisuts ",L"biscuits ");
    type_run(engine,L"schoowklro ",L"schoolwork ");
    type_run(engine,L"chemlaci ",L"chemical ");
    type_run(engine,L"complqihed ",L"complained ");
    type_run(engine,L"discharhew ",L"discharhew ");
    type_run(engine,L"my homerk ",L"my homework ");
    type_run(engine,L"after schl ",L"after school ");
    type_run(engine,L"exmle ",L"example ");
    type_run(engine,L"scnce ",L"science ");
    type_run(engine,L"cermon ",L"sermon ");
    type_run(engine,L"tasit ",L"tacit ");
    type_run(engine,L"brckt ",L"bracket ");
    type_run(engine,L"the higes ",L"the higes ");
    type_run(engine,L"the higes level ",L"the highest level ");
    type_run(engine,L"air tavl ",L"air travel ");
    type_run(engine,L"the scietist ",L"the scientist ");
    type_run(engine,L"the lesure ",L"the leisure ");
    type_run(engine,L"mssge ",L"mssge ");
    type_run(engine,L"my asignmnet is about two epncil ",L"my assignment is about two pencils ");
    type_run(engine,L"four leaf coevr and book coevr ",L"four leaf clover and book cover ");
    type_run(engine,L"four leaf cover and two pencil ",L"four leaf cover and two pencil ");
    type_run(engine,L"we need to chek the answrs ",L"we need to check the answers ");
    type_run(engine,L"scoolwrok qusetin ltettr assgnmnt ",L"schoolwork question letter assignment ");
    type_run(engine,L"storys galleped permition ",L"stories galloped permission ");
    type_run(engine,L"atentively srsly plsss offense ",L"attentively srsly plsss offense ");
    type_run(engine,L"we were wolking home ",L"we were walking home ");
    type_run(engine,L"thak you for your help ",L"thank you for your help ");
    type_run(engine,L"good moring. kud you try agen ",L"good morning. Could you try again ");
    type_run(engine,L"I couldn go. we shoulndt be late ",L"I couldn't go. We shouldn't be late ");
    type_run(engine,L"they couldn do that ",L"they couldn't do that ");
    type_run(engine,L"I cany go. we have no time ",L"I cany go. We have no time ");
    type_run(engine,L"acheiving my goals ",L"achieving my goals ");
    type_run(engine,L"my syens assigment ",L"my science assignment ");
    type_run(engine,L"Grammer Holliday giirl nor no obvs selfie ",L"Grammer Holliday giirl nor no obvs selfie ");
    type_run(engine,L"ikm not leaving soon. aslo a tiny fox is yonug ",L"I'm not leaving soon. Also a tiny fox is young ");
    type_run(engine,L"do you no teh answer rn alot ofcourse  ",L"do you no the answer rn alot ofcourse  ");
    type_run(engine,L"hwo arw you ",L"who are you ");
    type_run(engine,L"hwo are you ",L"who are you ");
    type_run(engine,L"aslo now ",L"thims also now ",L"thims "); // Paused writing before a fresh session.
    type_run(engine,L"https://example.test/(thims) aslo ",L"https://example.test/(thims) also ");
    type_run(engine,L". ",L"thims . ",L"thims ");
    type_run(engine,L"https: ",L"https: ");
    type_run(engine,L"(thims) ",L"(this) ");
    type_run(engine,L"avadable ",L"available ");
    type_run(engine,L"see wmith ",L"see wmith ");
    type_run(engine,L"my frmom ",L"my from ");
    type_run(engine,L"in piage ",L"in page ");
    type_run(engine,L"in pagie ",L"in page ");
    std::wstring fast, expected_fast;
    for (int i=0;i<32;++i) {
        fast+=L"thims assiggment rn no nor form ";
        expected_fast+=L"this assignment rn no nor form ";
    }
    type_run(engine,fast,expected_fast);
    if (engine.plan_space(L"thims",L"x",1) || engine.plan_space(L"thims",L"",0) ||
        engine.plan_space(std::wstring(Engine::prefix_limit,L'a'),L"",1) ||
        engine.plan_space(std::wstring(Engine::prefix_limit,L'a')+L" thims",L"",1)) {
        std::cerr << "Unexpected edit at a protected boundary\n"; return 1;
    }
    const auto near_caret=engine.plan_space(L"my thims",L" ",1);
    if (!near_caret || near_caret->offset!=3 || near_caret->length!=5 || near_caret->replacement!=L"this ") {
        std::cerr << "Wrong mid-line correction: " << (near_caret ?
            std::string(near_caret->replacement.begin(),near_caret->replacement.end()) : "none") << '\n'; return 1;
    }
    std::istringstream hostile("pronunciation\t" + std::string(40,'a') + "\tABC\n"
        "sound-rule\t\tA\tany\nfix\tthims\t\nfix\twrong\t<script>\n"
        "personal\tmytypo\t\nword\tlong\t18446744073709551615\n"
        "word\tthis\t900000000\nfix\tthims\tthis\n");
    Engine guarded(hostile);
    expect(guarded, L"say thims ", L"say this ");
    expect(guarded, L"say wrong ", L"say wrong ");
    std::istringstream valid_preferences("personal\tmytypo\tword\npersonal-keep\tthims\t\n");
    if (!guarded.load_personal(valid_preferences)) return 1;
    type_run(guarded,L"mytypo thims ",L"word thims ");
    expect(guarded, L"say mytypo ", L"say word ");
    expect(guarded, L"say thims ", L"say thims ");
    std::istringstream bad_preferences("personal\tmytypo\tother\nsound-rule\ta\tX\tany\n");
    if (guarded.load_personal(bad_preferences)) return 1;
    expect(guarded, L"say mytypo ", L"say word ");
    std::istringstream oversized("personal\tmytypo\t" + std::string(513,'a'));
    if (guarded.load_personal(oversized)) return 1;
    expect(guarded, L"say mytypo ", L"say word ");
    expect(engine, L"gonna mark this assiggment ", L"gonna mark this assignment ");
    expect(engine, L"im dainh ", L"I'm doing ");
    expect(engine, L"im doing prty godo ", L"im doing pretty good ");
    expect(engine, L"my PRty ", L"my PRty ");
    expect(engine, L"prty ", L"prty ");
    expect(engine, L"im doing pretty godo. ", L"im doing pretty good. ");
    expect(engine, L"assiggment", L"assiggment");
    expect(engine, L"assiggment ", L"assiggment ", L"com");
    expect(engine, L"me@assiggment.test ", L"me@assiggment.test ");
    expect(engine, L"https://assiggment.com ", L"https://assiggment.com ");
    expect(engine, L"gonna rn lol ", L"gonna rn lol ");
    expect(engine, L"Please understnad ", L"Please understand ");
    expect(engine, L"MY ASSIGMENT ", L"MY ASSIGNMENT ");
    expect(engine, L"this is nor ", L"this is nor ");
    expect(engine, L"nor ", L"nor ");
    expect(engine, L"that was a greta ", L"that was a greta ");
    expect(engine, L"neither tea nor ", L"neither tea nor ");
    expect(engine, L"i met Greta ", L"i met Greta ");
    expect(engine, L"i met greta ", L"i met greta ");
    expect(engine, L"read thims ", L"read this ");
    expect(engine, L"ikm ", L"I'm ");
    expect(engine, L"ikm not leaving soon ", L"I'm not leaving soon ");
    expect(engine, L"gpo ", L"go ");
    expect(engine, L"thwe ", L"the ");
    expect(engine, L"quickl ", L"quickly ");
    expect(engine, L"reall ", L"really ");
    expect(engine, L"coild ", L"could ");
    expect(engine, L"rfom ", L"from ");
    expect(engine, L"ther ", L"ther ");
    expect(engine, L"ivbe ", L"I've ");
    expect(engine, L"i donrt know ", L"i don't know ");
    expect(engine, L"hwo arw you ", L"who are you ");
    expect(engine, L"do you no teh answer ", L"do you no the answer ");
    expect(engine, L"ust ", L"just ");
    expect(engine, L"i type alot ", L"i type alot ");
    expect(engine, L"Ofcourse ", L"Ofcourse ");
    expect(engine, L"everytime ", L"everytime ");
    expect(engine, L"schoolwork ", L"schoolwork ");
    expect(engine, L"avadable ", L"available ");
    expect(engine, L"is avaylabul ", L"is available ");
    expect(engine, L"nolej ", L"knowledge ");
    expect(engine, L"enuff ", L"enough ");
    expect(engine, L"fiziks ", L"physics ");
    expect(engine, L"a seshun ", L"a session ");
    expect(engine, L"my intenshun ", L"my intention ");
    expect(engine, L"wenzday ", L"wednesday ");
    expect(engine, L"sykolajee ", L"psychology ");
    expect(engine, L"cristal ", L"crystal ");
    expect(engine, L"ive ", L"I've ");
    expect(engine, L"Ive ", L"I've ");
    expect(engine, L"youre ", L"you're ");
    expect(engine, L"its raining ", L"its raining ");
    expect(engine, L"lets go ", L"lets go ");
    expect(engine, L"i cant go ", L"i cant go ");
    expect(engine, L"i going shop rn alot ofcourse ", L"i going shop rn alot ofcourse ");
    expect(engine, L"the dog wagged its tail ", L"the dog wagged its tail ");
    expect(engine, L"my selfesteem ", L"my self-esteem ");
    expect(engine, L"done. tomorrow ", L"done. Tomorrow ");
    expect(engine, L"i counted 3. tomorrow ", L"i counted 3. Tomorrow ");
    expect(engine, L"ask Dr. smith ", L"ask Dr. smith ");
    expect(engine, L"1. tomorrow ", L"1. tomorrow ");
    expect(engine, L"3.14 tomorrow ", L"3.14 tomorrow ");
    expect(engine, L"yonug ", L"young ");
    expect(engine, L"a tiny fox is yonug ", L"a tiny fox is young ");
    expect(engine, L"aslo ", L"also ");
    expect(engine, L"Yonug ", L"Young ");
    expect(engine, L"Aslo my ", L"Also my ");
    expect(engine, L"Aslo ", L"Also ");
    expect(engine, L"alos ", L"also ");
    expect(engine, L"the oynug dog ", L"the young dog ");
    expect(engine, L"my proelbm ", L"my problem ");
    expect(engine, L"i need sotemhing ", L"i need something ");
    expect(engine, L"hwo ", L"hwo ");
    expect(engine, L"hwo are ", L"who are ");
    expect(engine, L"hwo to ", L"how to ");
    expect(engine, L"Oslo Greta Yong form from silent listen ", L"Oslo Greta Yong form from silent listen ");
    expect(engine, L"gi ", L"go ");
    expect(engine, L"lets gi ", L"lets go ");
    expect(engine, L"i want tp ", L"i want to ");
    expect(engine, L"we need ti ", L"we need to ");
    expect(engine, L"give ot to ", L"give it to ");
    expect(engine, L"pick up te book ", L"pick up the book ");
    expect(engine, L"GI Gi hi if ok yo og qi pi xx ", L"GI Gi hi if ok yo og qi pi xx ");
    expect(engine, L"finaly ", L"finally ");
    expect(engine, L"ocasionally ", L"occasionally ");
    expect(engine, L"fonetic ", L"phonetic ");
    expect(engine, L"filosofy ", L"philosophy ");
    expect(engine, L"elefant alfabet ", L"elephant alphabet ");
    expect(engine, L"the nxt week ", L"the next week ");
    expect(engine, L"automaticly ", L"automatically ");
    expect(engine, L"ok no ", L"ok no ");
    expect(engine, L"ok no lets ", L"ok no lets ");
    expect(engine, L"OK no let’s ", L"OK no let’s ");
    expect(engine, L"ok no, let's ", L"ok no, let's ");
    expect(engine, L"do you no the ", L"do you no the ");
    expect(engine, L"do you no the answer ", L"do you no the answer ");
    std::istringstream protected_words("word\tnor\t9000000\nfix\tnor\tnot\ncontext\tnor\tnot\ncontext-auto\tnor\t1\nfix\tbadword\tadded word\n");
    const Engine spelling_only(protected_words);
    expect(spelling_only,L"nor ",L"nor ");
    expect(spelling_only,L"badword ",L"badword ");
    std::istringstream neighbors("word\twild\t9000000\nword\tword\t9000000\nkeys\ti\top\n");
    expect(Engine(neighbors), L"my wird ", L"my word ");
    std::istringstream personal("fix\tcommon\tother\nkeep\tjk\t\npersonal\tjk\tjoke\n"
        "personal\tmytypo\tword\npersonal\tcommon\tmychoice\npersonal-keep\tmytypo\t\n"
        "personal\tpneumonoultramicroscopicsilicoever\tpneumonia\n");
    const Engine learned(personal);
    expect(learned,L"jk ",L"joke ");
    expect(learned,L"mytypo ",L"mytypo ");
    expect(learned,L"common ",L"mychoice ");
    expect(learned,L"pneumonoultramicroscopicsilicoever ",L"pneumonia ");
    std::cout << "Windows correction behavior passed\n";
}
