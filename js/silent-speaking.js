/* ============================================================================
   صِف الموقف · Describe the Situation (Speaking — silent video)
   ----------------------------------------------------------------------------
   Mohsen (2026-12-16): a short SILENT video (~10 seconds), then one
   question — "Describe the situation that you have seen in the video."
   Speaking is the primary skill (describe aloud, scored from the
   speech-recognition transcript); an optional writing variant uses the
   exact same criteria for learners without a microphone.

   Clips: 250 real situations from the site's vetted PUBLIC-DOMAIN
   film/TV bank (data/clips.json, streamed muted from archive.org,
   10-second window). Nothing copyrighted is added; every item carries
   its PD note + source link, shown after answering.

   Scoring criteria (real-exam style, not one "correct" answer):
   - Content (60%): coverage of the situation's key points — who /
     where / what is happening / feeling — each key point accepts a
     whole synonym group, so any correct wording earns the point.
   - Fluency & coherence (25%): enough connected English (length +
     function words + verbs), so a bare keyword list cannot score high.
   - Range (15%): sentence variety / linking words (because, then,
     while, however…) and descriptive vocabulary.
   Feedback explains the score, lists key points covered/missed, and
   shows a model answer. Data: data/silent-videos.json.
   ============================================================================ */
(function () {
  "use strict";
  var cache = null;
  function load() {
    if (cache) return Promise.resolve(cache);
    return fetch("data/silent-videos.json?v=6.19").then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (d) { cache = d; return d; });
  }
  function esc(s) {
    return window.App && App.esc ? App.esc(s)
      : String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
          return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
        });
  }
  /* ---------- scoring ---------- */
  var FUNC = {};
  ("the a an is are was were be been being am to of in on for with and but or if this that it its they them their we our you your i my me he she his her him us as at by from not no can could should would will may might must have has had do does did than then so such more most other into about over after before between through when while who which what there here also very just because although however therefore despite whereas unless since though").split(" ").forEach(function (w) { FUNC[w] = true; });
  var LINKERS = ["because", "then", "while", "however", "although", "but", "so", "after", "before", "when", "first", "finally", "meanwhile", "suddenly", "instead", "also"];
  function norm(t) {
    return " " + String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[’‘]/g, "'").replace(/([.!?;]+)/g, " sentbreak ").replace(/[^a-z0-9' ]+/g, " ")
      .replace(/\bcan't\b/g, "can not").replace(/\bdon't\b/g, "do not")
      .replace(/\bit's\b/g, "it is").replace(/\bthey're\b/g, "they are")
      .replace(/\bhe's\b/g, "he is").replace(/\bshe's\b/g, "she is")
      .replace(/\bi'm\b/g, "i am").replace(/\bthere's\b/g, "there is")
      .replace(/\b([a-z]+)'s\b/g, "$1") // bank audit 2026-12-30: guy's/lady's/builder's never matched the subject form
      .replace(/\s+/g, " ").trim() + " ";
  }
  function variants(w) {
    var out = [w];
    if (!/^[a-z]+$/.test(w)) return out;
    out.push(w + "s", w + "es", w + "ed", w + "ing", w + "ly"); if (/ly$/.test(w)) out.push(w.slice(0,-2));
    if (/ing$/.test(w)) out.push(w.slice(0,-3), w.slice(0,-3)+"e", w.slice(0,-3)+"s", w.slice(0,-3)+"ed");
    if (/ed$/.test(w)) out.push(w.slice(0,-2), w.slice(0,-1), w.slice(0,-2)+"ing", w.slice(0,-2)+"s");
    if (/e$/.test(w)) out.push(w.slice(0, -1) + "ing", w.slice(0, -1) + "ed");
    if (/y$/.test(w)) out.push(w.slice(0, -1) + "ies", w.slice(0, -1) + "ied");
    if (/ies$/.test(w)) out.push(w.slice(0,-3)+"y"); if (/(s|x|z|ch|sh)es$/.test(w)) out.push(w.slice(0,-2)); if (w.length > 3 && /s$/.test(w) && !/ss$/.test(w)) out.push(w.slice(0,-1)); // bank-audit 2026-12-29: as->a matched the article // run67 plate/dish = plates/dishes
    // UK/US spelling folds
    if (/our$/.test(w)) out.push(w.replace(/our$/, "or"));
    if (/or$/.test(w)) out.push(w.replace(/or$/, "our"));
    if (/ise$/.test(w)) out.push(w.replace(/ise$/, "ize"));
    if (/ize$/.test(w)) out.push(w.replace(/ize$/, "ise"));
    return out;
  }
  var SYN = { painting: ["working", "artwork", "paint"], drawing: ["sketching", "artwork"],
    picture: ["artwork", "canvas", "painting"], art: ["artwork", "canvas"],
    careful: ["concentrating", "concentrates", "concentrate", "attention", "carefully"],
    focused: ["concentrating", "concentrates", "carefully", "attention"],
    woman: ["lady", "artist", "person"], man: ["guy", "artist", "person"],
    swimming: ["doing laps", "laps", "in the pool", "underwater"], swim: ["doing laps", "laps"],
    swimmer: ["person", "guy", "man"], colours: ["colors", "paint"],
    colors: ["colours", "paint"], happy: ["smiling", "joyful", "pleased"],
    sitting: ["seated"], standing: ["upright"], walking: ["strolling", "moving"],
    talking: ["speaking", "chatting"], looking: ["watching", "gazing"],
    construction: ["building", "builder", "building site", "steel", "reinforcement"],
    worker: ["builder", "construction", "workman", "labourer", "laborer"], building: ["construction", "site", "building site"],
    site: ["building site", "workplace", "construction", "ground"],
    safety: ["safe", "helmet", "protective", "vest", "gloves", "high-visibility", "headgear"],
    hard: ["busy", "carefully", "concentrating", "focused"],
    vegetables: ["produce", "greens", "veg"], fresh: ["freshly picked"],
    market: ["stall", "outdoor market"], shopping: ["buying", "choosing"],
    // Run 16: "enjoying a game of soccer" missed the "playing" point.
    playing: ["game of soccer", "game of football", "enjoying a game", "having a game"],
    football: ["soccer"], soccer: ["football"], children: ["kids"], kids: ["children"],
    outside: ["outdoors"], outdoors: ["outside"], running: ["chasing"],
    // Run 18: "labourers in protective headgear / high-visibility
    // clothing / structure being erected" paraphrase under-credited.
    labourer: ["worker"], labourers: ["workers"], helmet: ["headgear", "hard hat"],
    vest: ["high-visibility", "hi-vis", "bright clothing"],
    erected: ["building", "construction"], structure: ["building"], busy: ["working", "hard"],
    camera: ["foreground"], closer: ["foreground", "front"],
    happy: ["enjoying", "fun"], fun: ["enjoying", "happy", "having fun"],
    // Run 22: gym paraphrase ("working out indoors, pushing herself,
    // refusing to give up") scored 41% vs correct 76%.
    gym: ["fitness centre", "fitness center", "working out indoors", "exercise indoors", "workout indoors"],
    equipment: ["machine", "machines"], weights: ["machine", "machines"],
    fitness: ["working out", "workout", "session", "exercising"],
    determined: ["refusing to give up", "not giving up", "keeps going", "pushing herself", "pushing himself", "persistent", "will not give up"],
    strong: ["pushing herself", "pushing himself", "tough session", "powerful"],
    exercising: ["working out", "workout", "training", "pushing herself", "pushing himself"],
    // Run 26: shades/grins paraphrase under-credited (41%).
    sunglasses: ["shades", "dark glasses"], smiling: ["grinning", "grins", "grin", "beaming"],
    dancing: ["moving her body", "moving his body", "swaying", "grooving"],
    music: ["song", "tune", "beat"], hat: ["cap", "headwear"],
    // Run 30: "calm and focused" missed enjoying/relaxed point.
    relaxed: ["calm", "peaceful", "at ease"], enjoying: ["calm", "content", "happy"],
    happy: ["calm", "content", "enjoying"],
    // Run 38: correct paraphrase "a lady ... beside a large board ...
    // explaining something during a lesson" scored content 0% (18%
    // total) vs grammar-broken keyword answer 64% on SV-176.
    teacher: ["lady", "woman", "man", "instructor", "tutor"],
    teaching: ["explaining", "lesson", "giving a lesson", "instructing", "talking to the class"],
    students: ["seated", "pupils", "learners", "someone seated"],
    classroom: ["board", "lesson", "class", "indoors"],
    listening: ["looking towards", "looking toward", "paying attention", "watching"],
    learning: ["lesson", "studying"],
    together: ["nearby", "with her", "with him"],
    // Run 48: "A young boy and girl are sharing a storybook while seated
    // side by side indoors. Both youngsters look cheerful as they examine
    // the pages." scored 42% vs 72% keyword wording — synonyms missed
    // (and duplicate happy keys above overwrote each other; consolidated).
    children: ["kids", "youngsters", "youngster", "boy and girl", "girl and boy", "little ones"],
    reading: ["sharing a storybook", "storybook", "looking at the pages", "examine the pages", "examining the pages", "looking at the book", "looking at a book", "read"],
    book: ["storybook", "picture book"], story: ["storybook", "tale"],
    pages: ["page", "storybook"],
    together: ["nearby", "with her", "with him", "side by side", "sharing", "with each other"],
    enjoying: ["cheerful", "happy", "interested", "engaged", "absorbed", "delighted"],
    interested: ["engaged", "absorbed", "focused", "examining", "looking"],
    focused: ["concentrating", "concentrates", "carefully", "attention", "engaged", "absorbed"],
    happy: ["smiling", "joyful", "pleased", "enjoying", "fun", "calm", "content", "cheerful", "delighted"],
    // Run 59: correct "indoors in front of a computer... types...
    // screen" missed office/desk points (75% vs broken 74%).
    office: ["indoors", "workplace", "at work", "desk"],
    desk: ["table", "computer", "laptop"],
    laptop: ["computer", "screen"], computer: ["laptop", "screen"],
    typing: ["types", "type", "working on a computer", "working on a laptop"],
    tired: ["exhausted", "sleepy", "worried", "stressed"],
    // Run 90: fluent paraphrase "carefully prepares a meal, tossing
    // greens in a hot pan" scored content 60% — prepares was not
    // credited for cooking and greens/meal not for food.
    cooking: ["preparing", "prepares", "prepare", "prepared", "making a meal", "preparing a meal", "stir-frying", "stir frying", "frying"],
    cook: ["prepare", "prepares", "preparing", "make a meal", "fry"],
    preparing: ["prepares", "prepare", "cooking", "making"],
    making: ["makes", "preparing", "prepares", "cooking"],
    food: ["meal", "greens", "vegetables", "dish", "ingredients"],
    kitchen: ["stove", "wok", "cooker"],
    // Run 94 P0 (live): synonym paraphrase "A guy is sprinting
    // through green public grounds, keeping in shape outside and
    // appearing athletic, lively and driven" scored content 13%
    // (36% total) vs keyword wording 92% — same situation, every
    // content word a synonym. Widen the whole class.
    running: ["jogging", "sprinting", "jog", "sprint", "run", "chasing"],
    park: ["green public grounds", "public grounds", "green space", "open green space", "grounds"],
    exercising: ["working out", "workout", "training", "keeping in shape", "staying in shape", "getting exercise", "pushing herself", "pushing himself"],
    fit: ["athletic", "in shape", "healthy", "strong"],
    active: ["lively", "energetic", "full of energy"],
    determined: ["refusing to give up", "not giving up", "keeps going", "pushing herself", "pushing himself", "persistent", "will not give up", "driven", "focused"],
    energetic: ["lively", "active", "full of energy"],
    looks: ["appearing", "appears", "seems", "seeming"] };
  function grammarNotes(text) {
    var t = " " + String(text || "").toLowerCase().replace(/[’‘]/g, "'") + " ", notes = [];
    t = t.replace(/\b(does|did|can|could|will|would|should|must|may|might) (he|she|it) /g, " auxpron ");
    // Run 48: compound subject "a boy and girl are…" is CORRECT plural —
    // the singular-noun+are rule below falsely flagged "girl are" and
    // capped a correct paraphrase. Blank compound "X and Y are" first.
    t = t.replace(/\b[a-z]+ and (?:a |an |the )?(?:[a-z]+ ){0,2}[a-z]+ are\b/g, " compoundplural "); // run55: "a young girl and a little boy are" falsely flagged
    t = t.replace(/\b(crowd|group|team|class|family|pair|bunch) of (?:the )?(?:[a-z]+ )?[a-z]+ (is|was)\b/g, " collective $2 "); // run102: "A crowd of people is walking" is CORRECT, falsely capped 74 live
    function has(re, note) { if (re.test(t)) notes.push(note); }
    has(/\bi (has|does|is|are|loves|likes|wants|needs|works|goes|plans|paints|swims)\b/, "مع I الفعل من غير s ونقول have/am (I love)");
    has(/\b(he|she|it) (have|go|work|love|like|want|need|live|speak|study|play|watch|teach|know|think|feel|get|make|take|drive|write|learn|help|start|finish|use|try|eat|drink|sleep|come|paint|focus|draw|sing|dance|cook|clean|look|seem|stay|wait|wash|wear|become|borrow|swim|run|walk|talk|ask|call|show|give|bring|stand|sit|smile|laugh|listen|open|close|type)\b/, "مع he/she/it الفعل يأخذ s (she uses / she paints)");
    has(/\b(woman|man|girl|boy|artist|teacher|student) (paint|use|draw|sing|dance|cook|look|seem|stay|wait|work|live|speak|study|play|watch|teach|know|think|feel|get|make|take|drive|write|learn|help|start|finish|try|eat|drink|sleep|come|go|love|like|want|need|wash|clean|wear|become|borrow|swim|run|walk|talk|ask|call|show|give|bring|stand|sit|smile|laugh|listen|open|close)\b/, "مع الفاعل المفرد الفعل يأخذ s (a woman paints)");
    has(/\b(people|children|families|students|teachers|parents|friends) (goes|comes|plays|brings|likes|loves|wants|needs|works|lives|speaks|studies|watches|moves|swims)\b/, "مع الجمع الفعل من غير s");
    has(/\b(can't|cannot|can not|could not|will not|would not|should not|must not|can|could|will|would|should|must|may|might) (swims|works|goes|comes|likes|loves|wants|needs|lives|speaks|studies|plays|watches|plans|paints)\b/, "بعد can/can't/may الفعل في المصدر من غير s");
    has(/\b(am|is|are) (focus|concentrate|paint|draw|work|study|play|cook|clean|wait|look)\b/, "بعد is/are نحتاج -ing أو صفة (she is focused / is focusing)");
    has(/\ba (easel|artist|umbrella|hour|apple|orange|egg|idea|office|engineer)\b/, "قبل صوت متحرك نقول an لا a (an easel)");
    has(/\b(childrens|informations|advices|peoples|childs)\b/, "children/people جمع أصلًا، وinformation لا تُجمع");
    has(/\bmore (better|easier|faster|bigger)\b/, "better/easier وحدها تكفي، من غير more");
    // Human test run 8: "A construction worker are building… he don't
    // wears…" scored 93%, the highest — none of these were detected.
    has(/\b(he|she|it|nobody|somebody|everybody|everyone) don't\b/, "مع he/she/it نقول doesn't لا don't (he doesn't wear)");
    has(/\b(doesn't|don't|didn't) (wears|likes|loves|wants|needs|works|goes|comes|speaks|studies|plays|watches|teaches|knows|thinks|feels|gets|makes|takes|drives|writes|learns|helps|starts|finishes|uses|tries|eats|drinks|sleeps|reads|has|paints|cleans|washes)\b/, "بعد doesn't/don't الفعل في المصدر من غير s (don't wear)");
    has(/\b(worker|woman|man|girl|boy|teacher|student|artist|driver|child|teamwork|information|homework|money) are\b/, "الفاعل المفرد يأخذ is لا are (the worker is)");
    has(/\b(is|are) (weighs|costs|works|lives|goes|comes|likes|wants|needs|speaks|studies|plays|watches|teaches|knows|thinks|feels|gets|makes|takes|drives|writes|learns|helps|starts|finishes|uses|tries|eats|drinks|sleeps|reads)\b/, "لا نجمع is مع فعل مضارع بـs — نقول he works أو he is working");
    // Run 14 re-test: "Children is read… they looks happy… they is
    // focused" scored 93% with no correction — plural agreement missed.
    has(/\b(children|people|students|families|they|we|you) is\b/, "مع الجمع نقول are لا is (children are / they are)");
    has(/\b(they|we|you) (looks|sits|stands|reads|plays|works|lives|goes|comes|likes|wants|needs|speaks|watches|teaches|knows|thinks|feels|gets|makes|takes|helps|uses|eats|drinks|sleeps|smiles|laughs)\b/, "مع they/we/you الفعل من غير s (they look / they sit)");
    has(/\b(children|people|students) (looks|sits|stands|reads|plays|works|goes|comes|likes|wants|needs|speaks|watches|smiles|laughs|learns|teaches|listens|studies|writes|draws|paints|sings|dances|cooks|clean|cleans)\b/, "مع الجمع الفعل من غير s (children read / children sit)");
    has(/\b(is|are) (read|sit|stand|look|play|work|cook|clean|wait|smile|laugh|eat|drink|sleep|write|draw|paint|wash|wear|study|teach|learn|speak|listen|walk|run|swim|drive|help|make|take|give|bring|hold|carry)\b/, "بعد is/are نحتاج -ing للفعل الجاري (they are reading / is sitting / is washing)");
    has(/\b(boy and girl|man and woman|mother and father|he and she) (sits|stands|looks|reads|plays|works|goes|comes|smiles|laughs)\b/, "فاعلان معًا جمع — الفعل من غير s (the boy and girl sit)");
    // Run 18: broken answers equalled/beat correct ones — missing-be,
    // double subjects, possessive-after-noun, noun stacks undetected.
    has(/\bi (available|ready|happy|sorry|busy|free|tired|hungry|sure|afraid|glad|proud)\b/, "بعد I نحتاج am قبل الصفة (I am available)");
    has(/\bi (child|student|teacher|boy|girl|doctor|driver|engineer)\b/, "نقول I was a child / I am a student — لا نحذف الفعل وa");
    has(/\b(weekends|days|mornings|evenings|nights) every\b/, "الترتيب الصحيح every weekend لا weekends every");
    has(/\bevery (is|are)\b/, "every تأتي قبل اسم مفرد (every weekend)، لا نقول every is");
    has(/\bfor me (work|go|come|do|study)\b/, "نقول for me to work أو I work — لا نقول for me work");
    has(/\b(grandmother|grandfather|mother|father|teacher|sister|brother) (she|he) (read|reads|told|tells|said|says|gave|gives|worked|works)\b/, "فاعل واحد يكفي: my grandmother read — لا نضيف she بعدها");
    has(/\b(i|he|she|they|we|you) no (tired|give|go|like|want|know|have|feel|get|understand)\b/, "النفي بـ don't/doesn't أو never — لا نقول I no tired / he no give up");
    has(/\bfor (find|get|see|buy|make|take) (my|his|her|the|a|him|them)\b/, "بعد for نحتاج -ing: for finding — أو to find للغرض");
    has(/\b(mother|father|character|story|book|friend|house|name) (my|his|her|your|their) (because|and|but|is|was)\b/, "الملكية قبل الاسم: my mother / my favourite character — لا بعده");
    has(/\b(he|she) (scared|tired|afraid) (alone|very|and|because)\b/, "نحتاج was قبل الصفة: he was scared");
    // Run 59: "Man he work laptop office he type very focus desk he
    // tired work hard" scored 74%, 1 point below correct 75% — only
    // one note fired. Missing-be + double subject are separate notes.
    has(/\b(he|she) (tired|scared|afraid|happy|sad|busy|ready|hungry|worried)\b/, "نحتاج is/was قبل الصفة: he is tired — لا نقول he tired");
    has(/\b(man|woman|boy|girl|teacher|student|worker|artist) (he|she) (work|works|type|types|paint|paints|look|looks|sit|sits|stand|stands|read|reads|write|writes)\b/, "فاعل واحد يكفي: the man works — لا نقول man he work");
    has(/\b(two|three|four|five|six|seven|eight|nine|ten|\d+) (worker|man|woman|child|student|teacher|boy|girl|person)\b/, "بعد عدد أكبر من واحد الاسم بالجمع (two workers)");
    has(/\b(man|woman|boy|girl) (front|back) is\b/, "نقول the man in front — لا نقول man front is");
    has(/\b(background|foreground) in (see|look)\b/, "نقول in the background you can see — رتّب الجملة بفاعل وفعل");
    has(/\b(see|look) can you\b/, "الترتيب الصحيح you can see — لا نقول see can you");
    has(/\b(worker|workers) (construction|building) (yellow|orange|they|he|she)\b/, "رتب الجملة: construction workers are wearing… — لا تكدّس الأسماء بلا فعل");
    // Run 71: broken café answer 74% ≈ fluent 76%, fluency 88% —
    // only they-is fired. Double subject / talk many / delicious
    // very are separate basic errors.
    has(/\b(people|children|students|friends) they (eat|sit|stand|talk|play|work|look|smile|laugh|drink|read)\b/, "فاعل واحد يكفي: People eat together — لا نضيف they بعدها");
    has(/\btalk many\b/, "نقول talk a lot — لا talk many");
    has(/\b(sleep|sleeps|slept) good\b/, "بعد الفعل نقول well لا good (sleep well)");
    has(/\b(delicious|tasty|good|nice|beautiful|safe|quiet|happy|busy|clean) very\b/, "very قبل الصفة: very delicious — لا delicious very");
    has(/\bfood (delicious|tasty|good) (very|and)\b/, "نحتاج is: The food is delicious");
    // Run 73: silent broken yoga answer = fluent 93%, fluency 100% —
    // "The woman she is doing yoga on mat and she stretch her body
    // slow and breathe calm and she is balance ... room bright" had
    // zero notes. General double-subject (noun+pronoun+verb, any noun
    // class incl. tour/weather), pronoun+pronoun, adverb/adjective
    // form and postposed adjective are separate basic errors.
    has(/\b(woman|man|girl|boy|teacher|student|artist|worker|driver|mother|father|sister|brother|tour|weather|area|place|street|house|room|city|town|park|school|food|price|hotel|flight|train|bus|job|work|life|time|day|morning) (she|he|it) (is|was|are|were|works|lives|speaks|looks|smiles|suits|starts|begins|seems|feels|looks)\b/, "فاعل واحد يكفي: The woman is / The tour suits me — لا نضيف she/it بعد الاسم");
    has(/\b(i|you|he|she|we|they) (she|he|it|they|we) (can|could|will|would|should|must|is|was|are|were)\b/, "فاعل واحد يكفي: I can walk — لا نقول I she can");
    has(/\b(he|she|it) (stretch|breathe|relax|exercise|balance|practise|practice|meditate|concentrate|focus)\b/, "مع he/she/it الفعل يأخذ s (she stretches / she breathes)");
    has(/\b(is|are|am) (balance|stretch|breathe|relax|exercise|meditate)\b/, "بعد is/are نحتاج -ing: she is balancing — لا is balance");
    has(/\b(body|arms|legs|hands) (slow|quick|careful)\b/, "بعد الفعل/المفعول نقول slowly لا slow (stretch slowly)");
    has(/\b(breathe|breathes|move|moves|walk|walks|run|runs|speak|speaks) (calm|slow|quick|careful|good)\b/, "بعد الفعل حال بـ-ly أو well: breathe calmly / walk well — لا breathe calm");
    has(/\b(room|house|garden|park|street|city) (bright|quiet|busy|clean|beautiful|big|small)(?=[.,]| and| but|$)/, "الصفة قبل الاسم: a bright room — لا room bright");
    has(/\bon (mat|floor|chair|table|bed|ground)\b/, "قبل الاسم المفرد نحتاج a/the: on a mat / on the floor");
    has(/\bin (morning|afternoon|evening)\b/, "نقول in the morning — لا نحذف the");
    // Run 75: silent broken yoga variant "Woman she do yoga body
    // stretch slow and breathing calm on mat ... inside room ...
    // she is calm and concentrate very much" scored 93% fluency 100
    // live > fluent 73% — she do / stretch slow / breathing calm /
    // inside room / is calm and concentrate were separate misses.
    has(/\b(he|she|it) do\b/, "مع he/she/it نقول does لا do (she does yoga)");
    has(/\b(woman|man|girl|boy|teacher|student|mother|father|sister|brother) (she|he) (do|does|go|goes|stretch|stretches|sit|sits|stand|stands)\b/, "فاعل واحد يكفي: The woman does yoga — لا نضيف she بعدها");
    has(/\b(stretch|stretching|breathing|breathe|moving|move) (slow|calm|careful|quick)\b/, "بعد الفعل حال بـ-ly: stretch slowly / breathing calmly — لا stretch slow");
    has(/\b(is|are|am) [a-z]+ and (concentrate|focus|balance|relax|stretch)\b/, "بعد is الصفة ثم -ing: she is calm and concentrating — لا is calm and concentrate");
    has(/\binside (room|house|building|kitchen|office)\b/, "نقول inside the room — لا نحذف the");
    has(/\b(speak|speaks|talk|talks) to (phone|computer|teacher|doctor)\b/, "قبل الاسم المفرد نحتاج a/the/my: speak to my phone — لا speak to phone");
    has(/\b(pronounces|pronounce|says|reads|say|read) (sentence|word|phrase|text)\b/, "قبل الاسم المفرد نحتاج the/a: pronounces the sentence — لا pronounces sentence");
    // Run 77 sibling: AI-chat broken "The phone it is keep me awake
    // very, so I stops ... the light it keeps me awake very" = 100%.
    has(/\b(phone|light|screen|noise|music|computer|television|tv|car|book|coffee|tea|water|sun|rain|wind|decision|choice|idea|plan|problem|question|answer|result|reason|story|example|goal|dream|habit|lesson|advice|influence|experience|memory|opportunity|challenge|mistake|success|failure|change|difference|future|past|present|health|money|education|knowledge|information|language|english|arabic|history|science|art|sport|football|food|price|weather|traffic|noise) (she|he|it) (is|was|are|were|keep|keeps|make|makes|help|helps|look|looks|seem|seems|feel|feels|work|works|start|starts|has|had|changed|changes|helped|influenced|influences|gave|gives|taught|teaches|showed|shows|brought|brings|caused|causes|meant|means|cost|costs|took|takes|became|becomes|grew|grows|happened|happens|mattered|matters|affected|affects|improved|improves|saved|saves|created|creates|opened|opens|closed|closes|ended|ends|began|begins)\b/, "فاعل واحد يكفي: The phone keeps me awake — لا نضيف it بعد الاسم");
    has(/\b(is|are) (keep|make|take|give|help|wake) (me|him|her|us|them)\b/, "نقول it keeps me awake — لا is keep me");
    has(/\b(i|you|we|they) (stops|keeps|sleeps|wakes|reads|drinks|eats|works|lives|speaks|plays|watches|teaches|knows|thinks|feels|gets|makes|takes|drives|writes|learns|helps|starts|finishes|uses|tries|likes|loves|wants|needs|goes|comes|walks|talks|looks|seems|cooks|sings|runs|cleans|washes|paints|dances|plans|swims|moves|brings|borrows|happens|studies|carries|misses|wishes|fixes|passes|sees|saves|trusts|sets|checks|worries|pays|buys|sells|meets|visits|arrives|leaves|returns|wears|becomes|trains|records|tracks|counts|reviews|notes|follows|focuses|adds|spends)\b/, "مع I/you/we/they الفعل من غير s (I stop / they keep)");
    has(/\b(awake|tired|hungry|thirsty|busy|happy|sad|angry|nervous|worried) very\b/, "very قبل الصفة: very awake / very tired — لا awake very");
    // Run 79 sibling: AI-chat broken "The decision it was influenced
    // by her, she encouraged me finish university when I thought
    // leave it" = 100% fluent. Missing to after encourage/ask/tell/
    // want + object and thought + bare verb are basic errors.
    has(/\b(encourage|encouraged|encourages|ask|asked|asks|tell|told|tells|want|wanted|wants|need|needed|needs|expect|expected|expects|allow|allowed|allows|force|forced|forces|remind|reminded|reminds|advise|advised|advises|persuade|persuaded|persuades|invite|invited|invites|warn|warned|warns|teach|taught|teaches|order|ordered|orders|require|required|requires) (me|him|her|us|them|you) (finish|leave|go|come|study|work|try|do|take|make|keep|start|stop|continue|join|apply|read|write|learn|speak|eat|drink|sleep|wake|stay|wait|help|pay|buy|sell|visit|call|send|bring|change|improve|practise|practice|exercise|save|spend|quit|give|get|become|follow|listen|watch|play|run|walk|drive|travel|move|live|think|believe|remember|forget|understand|choose|decide|be|have|see|meet|arrive|return|open|close|begin|end|grow|show|sing|dance|swim|cook|clean|wash|check|book|cancel|confirm|sign|fill|complete|submit|attend|pass|fail|win|lose|reach|enter|build|create|prepare|plan|arrange|collect|deliver|carry|hold|wear|use|find|put|set|cut|break|fix|repair|paint|draw|count|measure|weigh|lift|push|pull|kick|throw|catch|hit|beat|fight|hide|seek|search|look|hear|smell|taste|touch|feel|sound|seem|appear|remain|turn|die|breathe|smile|laugh|cry|shout|whisper|scream|nod|wave|pray|hope|wish|dream|imagine|wonder|guess|suppose|assume|intend|promise|agree|refuse|offer|manage|afford|pretend|tend|happen|hesitate|rush|hurry|bother|care|dare)\b/, "بعد encouraged/asked/told me نحتاج to قبل الفعل: encouraged me to finish — لا encouraged me finish");
    has(/\b(thought|think|thinking) (leave|quit|stop|move|change|start|go|come|study|work|apply|join|try|take|do|give|sell|buy|travel|live|become|be|have|get|make|keep|continue|finish|begin|end|return|arrive|meet|see|visit|call|send|bring|pay|save|spend|exercise|practise|practice|learn|speak|read|write|eat|drink|sleep|wake|stay|wait|help|follow|listen|watch|play|run|walk|drive|choose|decide|understand|remember|forget|believe|hope|wish|open|close|sign|book|cancel|confirm|complete|submit|attend|pass|reach|enter|build|create|prepare|plan|arrange|collect|deliver|carry|wear|use|find|put|set|cut|break|fix|paint|draw|count|lift|push|pull|throw|catch|hide|search|hear|feel|die|breathe|smile|laugh|cry|pray|dream|imagine|wonder|guess|promise|agree|refuse|offer|manage|pretend|hesitate|hurry|care|dare)\b/, "بعد thought about نحتاج -ing: I thought about leaving — لا I thought leave");
    // Bank audit 2026-12-30: broken describe answers ("Family eat
    // dinner home together they sharing food and enjoy time is happy
    // yesterday") scored content 100%, totals 74-80, above every
    // fluent paraphrase, with zero grammar notes on 4/6 scenes.
    has(/\b(woman|man|girl|boy|teacher|student|artist|worker|driver|mother|father) (eat|exercise|choose|pick|buy|sell|stretch|breathe|relax|balance|meditate|concentrate|focus)\b/, "مع الفاعل المفرد الفعل يأخذ s (a woman exercises)");
    has(/\b(i|you|he|she|we|they) (sharing|eating|exercising|choosing|training|stretching|breathing|playing|working|buying|cooking|reading|writing|walking|running|swimming|dancing|singing|painting|drawing|looking|watching|listening|talking|sleeping|sitting|standing)\b/, "نحتاج is/are قبل -ing: they are sharing / she is training — لا نقول they sharing");
    has(/\b(is|are|am) (happy|sad|tired|busy|ready|hungry|angry|worried) yesterday\b/, "مع yesterday نقول was/were: they were happy yesterday — لا is happy yesterday");
    has(/\btime is (happy|good|nice|great)\b/, "نقول having a good time / enjoying their time — لا time is happy");
    // Run 83: AI-chat broken "Cash help people control spend. They
    // see money and no spend much" scored 88% "correct" above fluent
    // paraphrase 71%; silent "he enjoy" unflagged. Uncountable
    // subject + base verb, control + bare verb, pronoun + no + verb
    // and he/she + enjoy are separate basic errors.
    has(/\b(cash|money|music|traffic|weather|homework|information|advice|furniture|equipment|knowledge|education|health|time|work|life|love|happiness|success|progress|research|evidence|energy|water|food|coffee|tea|rice|sugar|bread|salt|oil|gold|silver|paper|glass|wood|plastic|electricity|pollution|violence|poverty|hunger|stress|pressure|competition|technology|internet|television|radio|news|sport|football|english|arabic|history|science|art|nature|society|culture|language|grammar|vocabulary|pronunciation|confidence|patience|practice|exercise|sleep|rest|fun|help|support|care|attention|respect|trust|freedom|justice|peace|war|crime|danger|safety|beauty|truth|power|control|change|growth|development|improvement|experience|training|learning|teaching|reading|writing|speaking|listening|smoking|drinking|shopping|cooking|cleaning|gardening|fishing|swimming|running|walking|dancing|singing|painting|drawing) (help|make|take|give|keep|bring|cause|create|change|improve|increase|reduce|affect|influence|allow|need|require|mean|seem|look|feel|sound|become|grow|stay|remain|continue|start|begin|stop|end|happen|occur|exist|matter|count|work|live|die|come|go|arrive|leave|return|fall|rise|drop|add|save|spend|cost|pay|buy|sell|win|lose|pass|fail|show|prove|teach|learn|speak|read|write|listen|watch|play|eat|drink|sleep|wake|sit|stand|run|walk|drive|travel|move|open|close|break|build|cut|catch|hold|carry|wear|use|find|get|put|set|let|ask|tell|call|try|want|like(?! (this|that|these|those)\b)|love|hate|enjoy|prefer|hope|wish|believe|know|think|understand|remember|forget|choose|decide|agree|refuse|offer|promise|manage|afford|pretend|tend|hesitate|rush|hurry|bother|care|dare)\b/, "الفاعل المفرد/غير المعدود يأخذ فعلًا بـs: Cash helps — لا Cash help");
    has(/\b(control|manage|limit|reduce|cut|watch|monitor|track|check|plan|organise|organize) (spend|save|eat|drink|smoke|work|study|sleep|exercise|shop|cook|clean|travel|drive|play|watch|read|write|speak|listen|talk|walk|run|swim|dance|sing|paint|draw|buy|sell|pay|use|waste|lose|gain|earn|borrow|lend|invest|donate|share|give|take|make|do|get|keep|hold|carry|wear|find|choose|decide|agree|refuse|offer|promise|manage|afford|pretend|tend|hesitate|rush|hurry|bother|care|dare)\b/, "بعد control نحتاج اسمًا أو -ing: control their spending — لا control spend");
    has(/\b(i|you|we|they|he|she) no (spend|save|eat|drink|smoke|work|study|sleep|exercise|shop|cook|clean|travel|drive|play|watch|read|write|speak|listen|talk|walk|run|swim|dance|sing|paint|draw|buy|sell|pay|use|waste|lose|gain|earn|borrow|lend|invest|donate|share|give|take|make|do|get|keep|hold|carry|wear|find|choose|decide|agree|refuse|offer|promise|manage|afford|pretend|tend|hesitate|rush|hurry|bother|care|dare|tired|give|go|like|want|know|have|feel|get|understand)\b/, "النفي بـ don't/doesn't: they don't spend — لا they no spend");
    has(/\b(and|but) no (spend|save|eat|drink|smoke|work|study|sleep|exercise|shop|cook|clean|travel|drive|play|watch|read|write|speak|listen|talk|walk|run|swim|dance|sing|paint|draw|buy|sell|pay|use|waste|lose|gain|earn|borrow|lend|invest|donate|share|give|take|make|do|get|keep|hold|carry|wear|find|choose|decide|agree|refuse|offer|promise|manage|afford|pretend|tend|hesitate|rush|hurry|bother|care|dare)\b/, "النفي بـ don't: and do not spend — لا and no spend");
    has(/\b(he|she|it) (enjoy|prefer|strum|perform|record|concentrate|focus|relax|balance|stretch|breathe|meditate|exercise|practise|practice)\b/, "مع he/she/it الفعل يأخذ s (he enjoys / she performs)");
    // Run 85: "He sometimes forget his homework" (AI 88% labelled
    // correct) and silent "he care" — adverb between subject and
    // verb hid the missing -s; forget/care etc. were unlisted.
    has(/\b(he|she|it) ((sometimes|often|usually|always|never|rarely|frequently|generally|normally|occasionally) )?(forget|care|remember|understand|believe|hope|wish|agree|decide|choose|improve|check|travel|build|grow|change|dare|mind|matter|count|exist|occur|remain|tend|refuse|offer|promise|manage|afford|pretend|hesitate|rush|hurry|bother|fix|repair|carry|collect|deliver|attend|pass|fail|win|lose|reach|enter|cross|climb|jump|fall|rise|die|breathe|shout|whisper|scream|nod|wave|pray|dream|imagine|wonder|guess|suppose|assume|expect|intend|plan|practise|practice|exercise|save|spend|cost|produce|provide|include|contain|consist|depend|belong|consist|seem|appear|sound|smell|taste|touch|hear|see|notice|realise|realize|recognise|recognize|admit|deny|avoid|consider|discuss|describe|explain|mention|prepare|protect|prevent|reduce|increase|develop|design|create|discover|invent)\b/, "مع he/she/it الفعل يأخذ s حتى مع sometimes/often (he sometimes forgets / he cares)");
    // Run105 sibling: me+body-part possessive, difficulty+bare verb,
    // me is, plural body part + verb-s, yesterday+base verb.
    // Boundaries: "give me back my book", "what matters for me is",
    // "difficulty sleeping" untouched.
    has(/(?<!\b(?:give|gives|gave|send|sends|sent|bring|brings|brought|hand|hands|handed|pass|passes|passed|take|takes|took|get|gets|got|pay|pays|paid|tell|tells|told|show|shows|showed|throw|throws|threw|kick|kicks|kicked) )\bme (shoulders|shoulder|neck|back|head|eyes|eye|ears|ear|hands|hand|arms|arm|legs|leg|feet|foot|teeth|tooth|stomach|chest|knees|knee|fingers|finger|hair|face|mouth|nose|throat|heart|mind|body|skin|muscles|muscle|ankles|ankle|wrists|wrist|elbows|elbow|hips|hip|waist|tongue|lips|lip|cheeks|cheek|forehead|chin|jaw|ribs|lungs|lung|brain|blood|bones|bone)\b/, "الملكية my قبل أعضاء الجسم: my shoulders — لا me shoulders");
    has(/\b(difficulty|trouble|problems?|hard time) (fall asleep|sleep|breathe|walk|run|talk|speak|eat|drink|read|write|concentrate|focus|remember|understand|hear|see|move|stand|sit|swim|swallow|wake|relax|study|work|drive|climb|bend|lift|carry|open|close|find|get)\b/, "بعد difficulty/trouble الفعل بـ-ing: difficulty sleeping — لا difficulty sleep");
    has(/(?<!\b(?:for|to|with|and|about|from|by|near|behind|beside|against|like|before|after) )\bme (is|are|was|were|has)\b/, "الفاعل I مع am/was: when I am stressed — لا me is");
    has(/\b(shoulders|eyes|ears|hands|arms|legs|feet|teeth|knees|fingers|muscles|ankles|wrists|elbows|hips|lips|cheeks|ribs|lungs|bones) (becomes|gets|feels|hurts|looks|seems|works|moves|shakes|aches)\b/, "مع الجمع الفعل من غير s (my shoulders become tight)");
    has(/\byesterday (me|i|we|they|you|he|she) (buy|go|come|get|see|eat|drink|take|give|make|do|have|feel|sleep|meet|pay|visit|start|finish|pass|call|watch|play|work|study|travel|arrive|leave|return|stay|walk|talk|help|cook|clean|wash|open|close|begin|end|send|bring|find|lose|win|read|write|speak|listen|look|wait|ask|answer|try|use|keep|put|set|cut|break|fix|grow|fall|rise|sit|stand|run|swim|drive|teach|learn|forget|remember|understand|choose|decide)\b/, "مع yesterday نستخدم الماضي: yesterday I bought");
    return notes;
  }
  // Token/word-boundary matching only: a keyword counts as a whole
  // token (or consecutive phrase), never as a substring of a longer
  // word — "man" does not credit "woman", "cat" does not credit
  // "category" (2026-12-20).

  // Run 49 P0: keyword matching was negation-blind — phone "I don't
  // want express delivery because it is not urgent" scored 100%,
  // silent "not shopping, no supermarket or food" scored 64% "good",
  // challenge60 "never refuse" credited the refuse idea. A form only
  // counts at an occurrence that is not negated in the 4 tokens before
  // it; forms that themselves contain the negation ("not sure",
  // "no extra pay", "without consulting") are exempt.

  // Bank audit 2026-12-30 (phone 133.3): a negated form must not credit
  // its affirmative opposite because some unrelated negation sits
  // elsewhere in the answer ("My brother is not supportive and I want
  // to be a burden" scored 100%). The negation must sit within 3
  // tokens before a content word of the form itself.
  function negAdjacent(t, toks) {
    var arr = t.trim().split(" ").filter(Boolean);
    for (var i = 0; i < arr.length; i++) {
      if (!/^(not|no|never|without|nor|cannot|nobody|nothing)$/.test(arr[i])) continue;
      for (var j = i + 1; j <= Math.min(arr.length - 1, i + 3); j++)
        if (toks.indexOf(arr[j]) !== -1) return true;
    }
    return false;
  }
  function negatedBefore(toks, pos) {
    // Run 57: challenge60 negated answer ("never think carefully
    // about options or pros and cons... never have to live with the
    // consequences") kept content 75% = fluent answer — the negation
    // sat 6 tokens before pros/consequences, outside the old window.
    // Widen to 8, but a clause break (but/because/although/however/
    // so/then) between negation and word ends its scope.
    for (var i = pos - 1; i >= Math.max(0, pos - 8); i--) {
      if (/^(but|because|although|however|so|then|yet|which|who|sentbreak)$/.test(toks[i])) return false; // bank audit 2026-12-29b: relative clause ends negation scope ("gave no clear information for hours, which angered passengers")
      // Bank audit 2026-12-29: negation scope ends at a new clause subject
      // ("Not completely. I need to revise…" / "…and she sleeps a lot" /
      // "had no job, few friends, and my English was weak" — models scored
      // 25-75% on their own groups). Pronoun/possessive subject between
      // negation and word = new clause.
      // Run 79: object pronoun is not a clause subject — phone "should
      // not collect it from my office in Market Street" scored 100%
      // because "it" (object of collect) ended negation scope before
      // office/Market. Pronoun breaks scope only as subject: next
      // token a verb/aux/modal (I need / she sleeps / it is).
      if (/^(i|we|you|he|she|they|it|that|this)$/.test(toks[i]) && i < pos - 1 &&
          /^(is|are|was|were|am|has|have|had|can|could|would|will|do|does|did|should|must|may|might|need|needs|want|wants|go|goes|went|come|comes|came|get|gets|got|make|makes|take|takes|give|gives|keep|keeps|feel|feels|look|looks|seem|seems|work|works|live|lives|sleep|sleeps|eat|eats|drink|drinks|read|reads|write|writes|speak|speaks|play|plays|walk|walks|run|runs|help|helps|start|starts|finish|finishes|change|changes|happen|happens|matter|matters|cost|costs|mean|means|stay|stays|sit|sits|stand|stands|bring|brings|send|sends|pay|pays|buy|buys|sell|sells|meet|meets|visit|visits|call|calls|try|tries|like|likes|love|loves|know|knows|think|thinks|believe|believes|hope|hopes|wish|wishes|remember|remembers|forget|forgets|understand|understands|choose|chooses|decide|decides|learn|learns|teach|teaches|study|studies|watch|watches|listen|listens|wait|waits|arrive|arrives|leave|leaves|return|returns|travel|travels|drive|drives|sing|sings|dance|dances|swim|swims|cook|cooks|clean|cleans|wash|washes|open|opens|close|closes|begin|begins|end|ends|grow|grows|become|becomes|show|shows|tell|tells|ask|asks|answer|answers|says|said|took|gave|kept|felt|looked|seemed|worked|lived|slept|ate|drank|wrote|spoke|played|walked|ran|helped|started|finished|changed|happened|stayed|sat|stood|brought|sent|paid|bought|sold|met|visited|called|tried|liked|loved|knew|thought|believed|hoped|wished|remembered|forgot|understood|chose|decided|learned|taught|studied|watched|listened|waited|arrived|left|returned|travelled|traveled|drove|sang|danced|swam|cooked|cleaned|washed|opened|closed|began|ended|grew|became|showed|told|asked|answered)$/.test(toks[i + 1] || "")) return false;
      if (toks[i] === "and" && /^(i|we|you|he|she|they|it|my|his|her|their|our|your)$/.test(toks[i + 1] || "")) return false;
      // Bank audit 2026-12-30: "never paid late, and another company
      // has offered…" — and + determiner + noun + auxiliary is a new
      // clause, so the earlier negation does not scope over its tail.
      if (toks[i] === "and" && /^(another|the|a|an|this|that)$/.test(toks[i + 1] || "") &&
          /^(is|are|was|were|has|have|had|can|could|would|will|does|did)$/.test(toks[i + 3] || "")) return false;
      // Bank audit 2026-12-29b: sentence-initial answer particle "No,"
      // ("No, one service is enough" / "No, drivers should watch signs")
      // does not negate the clause after it; "no hot water" still does.
      if (i === 0 && toks[0] === "no" && /^(i|we|you|he|she|they|it|my|every|sometimes|drivers|people|parents|adults|anyone|everyone|the|this|that|[0-9]+)$/.test(toks[1] || "")) return false;
      // "without + gerund" scopes over the gerund phrase only
      // ("listening without judging means a lot" / "without checking an
      // original source" — the main-clause words after it still count).
      if (toks[i] === "without" && /ing$/.test(toks[i + 1] || "") && pos > i + 2) continue;
      if (toks[i] === "never" && /ing$/.test(toks[i + 1] || "") && pos > i + 2) continue; // run105: "never-ending inbox … feeling tense" — never scopes over ending only
      if (/^(not|no|never|without|nor|cannot|nobody|nothing|none|neither|hate|hates)$/.test(toks[i])) return true;
      if (toks[i] === "far" && toks[i + 1] === "from" && pos - i <= 4) return true; // run59: "far from any office" is not office coverage; audit 2026-12-29: scope cap, "far from empty; it is full of hidden life"
    }
    return false;
  }
  function formPresent(t, f, exemptIn) {
    var toks = t.trim().split(" ").filter(Boolean);
    var ft = f.split(" ").filter(Boolean);
    var exempt = exemptIn || ft.some(function (w) { return /^(not|no|never|without|nor|cannot)$/.test(w); });
    for (var p = 0; p + ft.length <= toks.length; p++) {
      var ok = true;
      for (var j = 0; j < ft.length; j++)
        if (variants(ft[j]).indexOf(toks[p + j]) === -1 && toks[p + j] !== ft[j]) { ok = false; break; }
      if (ok && (exempt || !negatedBefore(toks, p))) return true;
    }
    return false;
  }
  function groupHit(textNorm, group) {
    // Run 16: who-groups list bare pronouns (he/she/they), so a fluent
    // off-topic answer earned a content point just for saying "he".
    // A pronoun alone never proves who is in the scene.
    var forms = (group || []).filter(function (f) {
      return !/^(he|she|they|it|him|her|them|his|hers|their)$/i.test(String(f).trim());
    });
    forms.slice().forEach(function (f) { var s = SYN[String(f).toLowerCase()]; if (s) forms = forms.concat(s); });
    return forms.find(function (form) {
      var f = norm(form).trim().replace(/\b(\d) (?=\d\b)/g, "$1").replace(/\b(\d) (?=\d\b)/g, "$1"); // 3-2 score = 32 both sides
      if (!f) return false;
      if (f.indexOf(" ") !== -1) {
        if (formPresent(textNorm, f)) return true;
        // Phrase credit when every content word of the phrase is said
        // (any inflection/order): "man made of pins" ~ "a man made of
        // sharp pins", "asking to enter" ~ "asks to enter".
        var toks = f.split(" ").filter(function (w) { return !FUNC[w]; });
        // Bank audit 2026-12-29b: a negated form ("not want to break the
        // chain") must not credit its affirmative opposite via content
        // words alone — the negation itself must be in the answer.
        var negForm = /\b(not|no|never|without|nor|cannot)\b/.test(f);
        var negOk = !negForm || negAdjacent(textNorm, toks);
        return negOk && toks.length > 1 && toks.every(function (w) {
          return formPresent(textNorm, w, /\b(not|no|never|without|nor|cannot)\b/.test(f));
        });
      }
      return formPresent(textNorm, f);
    }) || null;
  }
  // Returns {score, content, fluency, range, hit[], missed[], words}
  function scoreDescription(text, item) {
    var t = norm(text), words = t.trim() ? t.trim().split(" ") : [];
    var groups = (item && item.keywords) || [];
    var hit = [], missed = [], hitLabels = [];
    groups.forEach(function (g) { var m = groupHit(t, g); if (m) { hit.push(g); if (hitLabels.indexOf(m) === -1) hitLabels.push(m); } else missed.push(g); });
    var content = groups.length ? hit.length / groups.length : 0;
    var funcRatio = words.length ? words.filter(function (w) { return FUNC[w]; }).length / words.length : 0;
    var hasVerb = words.some(function (w) {
      return /^(is|are|was|were|am|be|been|has|have|had|can|could|would|will|do|does|did)$/.test(w) || /ing$/.test(w) || /ed$/.test(w);
    });
    var lengthF = Math.min(1, words.length / 25);           // model answers are 14-19 words; 25 words = full fluency (phase-2 audit)
    var funcF = Math.min(1, funcRatio / 0.22);
    var fluency = lengthF * (0.35 + 0.65 * funcF) * (hasVerb ? 1 : 0.4);
    var linkers = LINKERS.filter(function (l) { return t.indexOf(" " + l + " ") !== -1; }).length;
    var distinct = {};
    words.forEach(function (w) { if (w.length > 3 && !FUNC[w]) distinct[w] = true; });
    var range = Math.min(1, 0.5 * Math.min(1, linkers / 3) + 0.5 * Math.min(1, Object.keys(distinct).length / 14));
    // A keyword list (no sentence structure) can never pass: fluency gate.
    var gate = words.length < 8 ? 0.35 : (funcRatio < 0.08 ? 0.55 : 1);
    // Run 16: a bare keyword list displayed المحتوى 100%, above a correct
    // paraphrase. Points mentioned without sentences are only partly
    // credited as content, exactly as the total already treated them.
    // Run 30: repeated keyword list + "I likes she don't" scored 64%
    // content 100% — repetition pushed funcRatio over the old gate.
    var distinctRatio = words.length ? Object.keys(words.reduce(function (o, w) { o[w] = 1; return o; }, {})).length / words.length : 1;
    // Run 40: 9-word salad "music dancing woman body happily
    // enjoying time moving she" scored 70% (content 100%), near the
    // genuine paraphrase 73% — ratio 0.11 slipped the old <0.08
    // gate and "she" counted as structure. A list with no finite
    // verb (is/are/was...) and ratio <0.22 is a fragment at any
    // length 8+; its total is capped like other sections.
    var hasAux = words.some(function (w) { return /^(is|are|was|were|am|has|have|had|can|could|would|will|do|does|did|should|must)$/.test(w); });
    // Run 77 sibling: salad ending in a lone pronoun ("... drink I",
    // ratio 0.222) scored 91% in AI chat; terminal pronoun (not
    // "so do I" / "taller than I") is broken order here too.
    var terminalPronoun = words.length >= 7 && /^(i|you|he|she|we|they)$/.test(words[words.length - 1] || "") &&
      !/^(than|as|so)$/.test(words[words.length - 2] || "") &&
      !(/^(do|does|did|can|could|will|would|should|must|is|are|was|were|am|have|has|had)$/.test(words[words.length - 2] || "") &&
        (/^(so|neither|nor)$/.test(words[words.length - 3] || "") ||
         /,\s*(do|does|did|can|could|will|would|should|must|is|are|was|were|am|have|has|had)\s+(i|you|he|she|we|they)\?\s*$/i.test(String(text || "")))); // run97 sibling: "...light do I" salad
    var terminalConj = words.length >= 7 && /^(because|but|so|if|when|while|although|though|unless|since|and)$/.test(words[words.length - 1] || "");
    var fragment = terminalPronoun || terminalConj || (words.length >= 8 && ((funcRatio < 0.22 && !hasAux) || (words.length >= 12 && distinctRatio < 0.68 && funcRatio < 0.22)));
    var effContent = fragment ? Math.min(content, 0.4) : content;
    var score = Math.round(100 * gate * (0.55 + 0.45 * effContent) * (0.60 * effContent + 0.25 * fluency + 0.15 * range));
    // Grammar gate (human test run 6): a description full of agreement
    // errors scored 88%, above a correct one (85%). Errors cap the mark
    // and are explained in feedback; fluency display is content-gated so
    // fluent off-topic text no longer shows 96% fluency at 0% content.
    var gNotes = grammarNotes(text);
    var grammarCap = gNotes.length ? (gNotes.length >= 3 ? 49 : gNotes.length === 2 ? 64 : 74) : null;
    if (grammarCap !== null) score = Math.min(score, grammarCap);
    if (fragment) score = Math.min(score, 25); // run46: align salad cap
    return { score: score, grammarCap: grammarCap, fragment: fragment, content: Math.round(effContent * 100),
             fluency: Math.min(grammarCap === null ? 100 : grammarCap, Math.round(fluency * (0.3 + 0.7 * content) * 100)), // run71 fluency display cannot exceed grammar cap
             range: Math.round(range * 100), hit: hit, hitLabels: hitLabels, missed: missed, words: words.length,
             grammar: gNotes };
  }

  /* ---------- UI ---------- */
  var CSS = ".sv-video{width:100%;aspect-ratio:16/9;object-fit:contain;max-height:420px;background:#000;border-radius:12px}" +
    ".sv-q{font-size:1.15em;font-weight:700}.sv-mode button{margin-inline-end:.4em}" +
    ".sv-score{font-size:1.6em;font-weight:800}.sv-bar{height:10px;background:#eee;border-radius:6px;overflow:hidden}" +
    ".sv-bar i{display:block;height:100%;background:#0e7490}.sv-dot{display:inline-block;width:.6em;height:.6em;" +
    "border-radius:50%;background:#c0392b;margin-inline-end:.4em;animation:svp 1s infinite}" +
    "@keyframes svp{50%{opacity:.3}}";
  function injectCss() {
    if (document.getElementById("sv-css")) return;
    var st = document.createElement("style"); st.id = "sv-css"; st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }
  function renderPage(el, arg) {
    injectCss();
    if (window.App && App.stopAudio) App.stopAudio();
    el.innerHTML = '<div class="card center"><p>… جاري تحميل المقاطع</p></div>';
    return load().then(function (items) {
      var idx = Math.floor(Math.random() * items.length);
      if (arg) { var f = items.findIndex(function (x) { return x.id === arg; }); if (f >= 0) idx = f; }
      var mode = "speak"; // speaking primary; writing optional, same criteria
      function draw() {
        var item = items[idx];
        var start = item.start, end = Math.min(item.end, start + 10);
        el.innerHTML =
          '<h2 class="section-title">🎙️ صِف الموقف · <span class="ltr">Describe the Situation</span></h2>' +
          '<p class="en-sub">Speaking — watch the silent video, then describe what you saw.</p>' +
          '<div class="card">' +
          '<p>شاهد الفيديو القصير (<b>بدون صوت</b>) من موقف حقيقي واضح وبسيط، ثم صِف الموقف بصوتك بالإنجليزية: ' +
          'من في المشهد؟ أين هم؟ ماذا يحدث؟ وكيف يشعرون؟ عندك <b>' + items.length + ' موقفًا</b> للتدريب.</p>' +
          '<p class="muted small">الدرجة بمعايير امتحان حقيقي: المحتوى 60% (أي صياغة صحيحة تُحتسب — لا توجد إجابة واحدة محفوظة)، ' +
          'الطلاقة والترابط 25%، وتنوّع اللغة 15%.</p>' +
          '<div class="sv-mode"><button type="button" class="btn ' + (mode === "speak" ? "btn-gold" : "btn-ghost") + '" data-m="speak">🎙️ تحدث (Speaking)</button>' +
          '<button type="button" class="btn ' + (mode === "write" ? "btn-gold" : "btn-ghost") + '" data-m="write">✍️ اكتب بدلًا من ذلك (Writing)</button></div>' +
          '<p class="muted small">الموقف ' + (idx + 1) + ' من ' + items.length + ' · المستوى ' + esc(item.level) + '</p>' +
          '<video class="sv-video" preload="metadata" playsinline muted poster="' + esc(item.poster || "") + '"></video>' +
          '<div><button type="button" class="btn btn-gold sv-play">▶ تشغيل الفيديو الصامت القصير</button> ' +
          '<button type="button" class="btn btn-ghost sv-next">موقف آخر ↻</button></div>' +
          '<p class="sv-q ltr" dir="ltr">Describe the situation that you have seen in the video.</p>' +
          '<p class="muted">صِف الموقف الذي رأيته في الفيديو.</p>' +
          (mode === "speak"
            ? '<div><button type="button" class="btn btn-gold sv-rec">🎙️ إبدأ التسجيل</button> ' +
              '<button type="button" class="btn btn-ghost sv-done" hidden>أنهيتُ التسجيل — احسب درجتي</button></div>' +
              '<p class="sv-status" aria-live="polite"></p>'
            : '<textarea class="sv-text ltr" dir="ltr" rows="5" style="width:100%" placeholder="Describe the situation you saw… (aim for 20–40 words)"></textarea>' +
              '<div><button type="button" class="btn btn-gold sv-check">تحقّق واحسب درجتي</button></div>') +
          '<div class="sv-feedback" aria-live="polite"></div>' +
          '</div>';
        el.querySelectorAll(".sv-mode button").forEach(function (b) {
          b.addEventListener("click", function () { mode = b.getAttribute("data-m"); draw(); });
        });
        var video = el.querySelector(".sv-video");
        video.muted = true; video.volume = 0;
        var srcList = (item.urls && item.urls.length ? item.urls : [item.url]), srcIdx = 0;
        function trySrc() {
          if (srcIdx >= srcList.length) return;
          video.src = srcList[srcIdx++] + "#t=" + start + "," + end;
          video.load();
        }
        video.addEventListener("error", trySrc, true);
        // Run 46: 77/250 items have no poster, leaving a plain black
        // rectangle before play. Seek to the scene start once metadata
        // loads so the first frame shows instead (no autoplay).
        video.addEventListener("loadedmetadata", function () {
          try { if (video.paused) video.currentTime = start + 0.1; } catch (e) {}
        });
        trySrc();
        video.addEventListener("timeupdate", function () { if (video.currentTime >= end) video.pause(); });
        el.querySelector(".sv-play").addEventListener("click", function () {
          try { video.currentTime = start; } catch (e) {}
          video.muted = true; video.play();
        });
        el.querySelector(".sv-next").addEventListener("click", function () {
          idx = (idx + 1 + Math.floor(Math.random() * (items.length - 1))) % items.length; draw(); window.scrollTo(0, 0);
        });
        function feedback(text) {
          var r = scoreDescription(text, item);
          var fb = el.querySelector(".sv-feedback");
          function bar(label, v) {
            return '<p>' + label + ': <b>' + v + '%</b></p><div class="sv-bar"><i style="width:' + v + '%"></i></div>';
          }
          fb.innerHTML =
            '<hr><p class="sv-score">درجتك: ' + r.score + '%</p>' +
            '<p class="muted small">قلتَ ' + r.words + ' كلمة. ' +
            (r.score >= 75 ? "وصف قوي وواضح — أحسنت!" : r.score >= 50 ? "وصف جيد — أضف تفاصيل أكثر عن المكان والمشاعر لترفع درجتك."
             : "حاول مرة أخرى: اذكر من في المشهد، وأين هم، وماذا يفعلون، وكيف يشعرون، في جمل مترابطة.") + '</p>' +
            bar("المحتوى — النقاط الأساسية للموقف (60%)", r.content) +
            bar("الطلاقة والترابط (25%)", r.fluency) +
            bar("تنوّع اللغة (15%)", r.range) +
            (r.grammar && r.grammar.length ? '<p>⚠️ <b>أخطاء قواعد خفّضت درجتك:</b> ' + esc(r.grammar.join(" · ")) +
              (r.grammarCap ? '<br><span class="muted small">لهذا السبب درجتك النهائية لا تتجاوز ' + r.grammarCap + '% مهما كان المحتوى والطلاقة — أخطاء القواعد الأساسية تُخصم من الدرجة الكلية كما في الامتحان الحقيقي.</span>' : "") + '</p>' : "") +
            (r.fragment ? '<p>⚠️ <b>إجابتك قائمة كلمات لا جُمل</b> — النقاط المذكورة من غير جمل كاملة بفاعل وفعل لا تُحتسب محتوى كاملًا، مهما كانت الكلمات صحيحة.</p>' : "") +
            (r.content === 0 ? '<p><b>⚠️ إجابتك بعيدة عن الموقف:</b> الطلاقة وحدها لا تكفي — صِف ما رأيته فعلًا في الفيديو.</p>' : "") +
            '<p><b>نقاط الموقف التي غطّيتها (بأي صياغة بنفس المعنى):</b> <span class="ltr">' + esc((r.hitLabels || []).join(" · ") || "—") + '</span></p>' +
            (r.missed.length ? '<p><b>الكلمات التي كان يجب أن تستخدمها (Words you should have used):</b> <span class="ltr">' +
              esc(r.missed.map(function (g) { return g.slice(0, 3).join(" / "); }).join(" · ")) + '</span></p>'
              : r.fragment
                ? '<p><b>الكلمات التي كان يجب أن تستخدمها (Words you should have used):</b> ذكرتَ الكلمات، لكن في قائمة لا في جُمل — ضعها في جمل كاملة بفاعل وفعل لتُحتسب وصفًا.</p>'
                : '<p><b>الكلمات التي كان يجب أن تستخدمها (Words you should have used):</b> غطّيتها كلها — أحسنت!</p>') +
            '<p><b>الوصف الصحيح المقترح — إجابة نموذجية (Model answer):</b> <span class="ltr">' + esc(item.model) + '</span></p>' +
            '<p class="muted">' + esc(item.modelAr) + '</p>' +
            '<p class="muted small">المصدر: ' + esc(item.title) + ' (' + item.year + ') — ' + esc(item.pdNote) +
            ' <a href="' + esc(item.pdSource) + '" target="_blank" rel="noopener">رابط المصدر</a></p>';
          try {
            var key = "kalima-silent-video", prev = JSON.parse(localStorage.getItem(key) || "{}");
            prev[item.id] = Math.max(prev[item.id] || 0, r.score);
            localStorage.setItem(key, JSON.stringify(prev));
          } catch (e) {}
        }
        if (mode === "write") {
          el.querySelector(".sv-check").addEventListener("click", function () {
            feedback(el.querySelector(".sv-text").value);
          });
        } else {
          var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
          var recBtn = el.querySelector(".sv-rec"), doneBtn = el.querySelector(".sv-done"),
              status = el.querySelector(".sv-status");
          if (!SR) {
            recBtn.disabled = true;
            status.innerHTML = "🎙️ هذا المتصفح لا يدعم التعرّف على الصوت — جرّب Chrome، أو استخدم وضع الكتابة أعلاه (نفس معايير الدرجة).";
          } else {
            recBtn.addEventListener("click", function () {
              var rec; try { rec = new SR(); } catch (e) { status.textContent = "تعذّر بدء التسجيل في هذا المتصفح."; return; }
              rec.lang = "en-GB"; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 1;
              var finals = [], active = true, finished = false, restarts = 0;
              recBtn.disabled = true; doneBtn.hidden = false;
              function heard() { return finals.join(" ").replace(/\s+/g, " ").trim(); }
              function finish() {
                if (finished) return; finished = true; active = false;
                try { rec.stop(); } catch (e) {}
                recBtn.disabled = false; doneBtn.hidden = true;
                var h = heard();
                if (!h) { status.textContent = "لم يصلنا صوت — تأكد من السماح بالميكروفون ثم حاول مرة أخرى."; return; }
                status.innerHTML = 'سمعناك تقول: <span class="ltr">“' + esc(h) + '”</span>';
                feedback(h);
              }
              doneBtn.onclick = finish;
              rec.onresult = function (ev) {
                for (var k = ev.resultIndex; k < ev.results.length; k++) {
                  if (ev.results[k].isFinal) finals.push(ev.results[k][0].transcript);
                }
                status.innerHTML = '<span class="sv-dot"></span>يستمع إليك الآن… <span class="ltr">' + esc(heard()) + "</span>";
              };
              rec.onerror = function (ev) {
                if (ev.error === "no-speech" || ev.error === "aborted") return;
                finished = true; active = false; recBtn.disabled = false; doneBtn.hidden = true;
                status.textContent = "تعذّر سماعك — تأكد من أن الميكروفون مسموح به وحاول مرة أخرى، أو استخدم وضع الكتابة.";
              };
              rec.onend = function () {
                if (!active || finished) return;
                if (restarts < 10) { restarts++; try { rec.start(); } catch (e) { finish(); } }
                else finish();
              };
              status.innerHTML = '<span class="sv-dot"></span>يستمع إليك الآن… صِف الموقف بالإنجليزية';
              try { rec.start(); } catch (e) { finish(); }
            });
          }
        }
      }
      draw();
    }).catch(function () {
      el.innerHTML = '<div class="card center"><h2>🎙️ صِف الموقف</h2><p>تعذّر تحميل المقاطع الآن — حاول مرة أخرى.</p></div>';
    });
  }
  window.SilentSpeaking = { renderPage: renderPage, scoreDescription: scoreDescription, load: load };
})();
