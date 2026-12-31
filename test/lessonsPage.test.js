// The Lessons page (was Learn) and the lesson player's changes of 2026-12-03 (owner): every lesson on the page, unfinished
// lessons as admin-only drafts, Write with Yuna under Reading and Writing, the closing card, Block Tower Tens' toy bricks
// and Stack it rounds, no animated box beside the friend, and a lesson that picks up where the child stopped.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const index = read("index.html");
const player = read("games/lesson-player.html");
const kitSrc = read("games/lesson-kit.js");
const fn = (name) => { const i = index.indexOf("function " + name + "("); return index.slice(i, index.indexOf("\n}\n", i)); };
const pfn = (name) => { const i = player.indexOf("function " + name + "("); return player.slice(i, player.indexOf("\n}\n", i)); };
const K = (() => { const window = {}; new Function("window", kitSrc)(window); return window.LessonKit; })();
const tens = JSON.parse(read("assets/learning/lessons/block-tower-tens.json"));

describe("the Lessons page", () => {
  it("is switched on and lists every lesson (the AI Lessons are on Digital Activities again, owner 2026-12-19)", () => {
    expect(index).toContain("const LEARN_ENABLED = true;");
    const v = fn("viewLearn");
    expect(v).toContain("LESSONS.filter(lessonReady).concat(LESSONS.filter(l => !lessonReady(l) && lessonShown(l)))");
    expect(v).not.toContain("aiLesson");
    expect(fn("viewLearnSubject")).not.toContain("aiLesson");
    expect(v).not.toContain("slice(0, 4)");
  });
  it("keeps unfinished lessons as drafts only an admin sees", () => {
    expect(index).toContain("const lessonShown = (l) => lessonReady(l) || adminSeesAll();");
    expect(index).toContain("const lessonsIn = (subject) => LESSONS.filter(l => l.subject === subject && lessonShown(l));");
    expect(fn("lessonCardHTML")).toContain("Draft</span>");
    expect(fn("lessonCardHTML")).not.toContain("Coming soon");
        expect(fn("viewLearnSubject")).toContain('if (!n) return notFound("page");');
  });
  /* Write with Yuna is a Digital Activity only, not a lesson (owner 2026-12-19); a lesson card with its own href still opens it */
  it("keeps Write with Yuna off the Lessons page", () => {
    expect(index).not.toContain('{ id:"write-with-yuna"');
    expect(index).not.toMatch(/const LESSONS_READY = \[[^\]]*"write-with-yuna"/);
    expect(fn("lessonCardHTML")).toContain('data-act="go" data-hash="\' + E(l.href) + \'"');
  });
  it("ends with a card made like the Family account page's closing card", () => {
    const c = fn("learnGrownupsHTML");
    expect(c).toContain('<div class="panel guide__end learn-end"><img class="learn-end__pic" src="assets/learning/parent-progress.webp"');
    expect(c).toContain('<div class="learn-end__text"><h3>Ready to see what they can do?</h3>');
    expect(existsSync(new URL("../assets/learning/parent-progress.webp", import.meta.url))).toBe(true);
    expect(c).toContain('data-act="open-mailing-list"');
    expect(c).toContain('href="#/family"');
    expect(index).not.toContain('class="learn-note"');
  });
});

describe("lesson covers", () => {
  it("every published lesson has its own cover picture (owner, 2026-12-03: \"The lessons need card cover image\")", () => {
    const ready = index.match(/const LESSONS_READY = \[([^\]]*)\]/)[1].match(/"[^"]+"/g).map(s => s.slice(1, -1));
    const pics = [];
    for (const id of ready){
      const line = index.split("\n").find(l => l.includes('{ id:"' + id + '",'));
      const m = /picture:"([^"]+)"/.exec(line || "");
      expect(m, id).toBeTruthy();
      expect(existsSync(new URL("../" + m[1], import.meta.url)), m[1]).toBe(true);
      pics.push(m[1]);
    }
    expect(new Set(pics).size).toBe(pics.length);
  });
});

describe("the STEAMM subject tabs (owner, 2026-12-31: \"turn this into tabs\")", () => {
  it("fades in a shadow only while pinned under the header", () => {
    expect(index).toContain(".learn-tabs.is-stuck{ box-shadow:");
    expect(fn("learnTabsStuck")).toContain('bar.classList.toggle("is-stuck"');
    expect(index).toContain('window.addEventListener("scroll", learnTabsStuck, { passive:true })');
  });
  it("shows All plus all seven: colored with lessons, grey and not pickable without", () => {
    const d = fn("learnTabsHTML");
    expect(d).toContain('role="tablist"');
    expect(d).toContain(`' style="--tab:' + color + '"'`);
    expect(d).toContain('tab("", "All", "layout-grid", "", all)');
    expect(d).toContain('learn-tab learn-tab--empty" role="tab" aria-selected="false" aria-disabled="true" disabled>');
    for (const id of ["science", "technology", "engineering", "art", "math", "music", "reading"]) expect(index).toMatch(new RegExp('\\{ id:"' + id + '", color:"#[0-9A-F]{6}"'));
    expect(index).toContain('label:"Reading & Writing"');
  });
  it("a tab changes the cards in place, and a subject's address shows the page with its tab picked", () => {
    expect(index).toContain('"learn-tab": (el) => {');
    expect(fn("viewLearnSubject")).toContain("return viewLearn(s.id);");
    expect(fn("viewLearn")).toContain("const all = s ? lessonsIn(s.id) :");
  });
});

describe("toy brick blocks", () => {
  it("draws tens and ones as isometric bricks with studs on screen, flat when printed", () => {
    const svg = K.baseTenSVG({ tens: 1, ones: 4 }, false, 1);
    expect(svg).toContain("lk-iso");
    expect((svg.match(/<ellipse/g) || []).length).toBe(2);   /* one stud on the tower, one on the ones stack */
    expect(K.baseTenSVG({ tens: 1, ones: 4 }, true, 1)).not.toContain("lk-iso");
  });
  it("draws counting blocks as 3D toy bricks: shaded faces and two studs", () => {
    const g = K.shapeG("block", "#D9473F");
    expect((g.match(/<ellipse/g) || []).length).toBe(2);
    expect((g.match(/<path/g) || []).length).toBe(5);   /* 3 faces + 2 stud sides */
    expect(g).toContain('fill="#D9473F"');
    expect(g).not.toContain("<rect");
  });
  it("drops the newest brick in, decelerating, and holds still for reduced motion", () => {
    expect(K.baseTenSVG({ tens: 2, ones: 0 }, false, 1, "ten")).toContain('<g class="lk-drop">');
    expect(K.CSS).toContain(".lk-drop{animation:lkDrop .32s cubic-bezier(.2,.7,.2,1)}");
    expect(K.CSS).toContain("@media (prefers-reduced-motion: reduce){.lk-drop{animation:none}}");
  });
});

describe("Stack it: building tens and ones", () => {
  it("Block Tower Tens' Build it rounds ask the child to build the number", () => {
    const builds = ["0", "1", "2"].flatMap(g => tens.grades[g].rounds[1].items.filter(i => i.type === "build").map(i => i.target));
    expect(builds).toEqual([11, 17, 15, 18, 20, 35, 72, 99, 306, 152]);
  });
  it("the player takes build items, adds and takes off bricks, snaps ten into one, and checks the value", () => {
    expect(player).toContain('if (!/^(choice|count|order|pop|hunt|build|mix)$/.test(type)) type = "choice";');
    expect(pfn("startBuild")).toContain('data-add="');
    expect(player).toContain('data-snap="ten">Snap 10 ones into a ten</button>');
    expect(pfn("checkBuild")).toContain("const it = c.e.it, val = BUILD.h * 100 + BUILD.t * 10 + BUILD.o;");
    expect(pfn("checkBuild")).toContain("resolved($(\"mat\"));");
  });
  it("shows no animated box beside the friend", () => {
    expect(player).not.toContain('id="lotMascot"');
  });
});

describe("Kokoro reads the lessons (owner, 2026-12-03: \"change the browser voice to kokoro voice\")", () => {
  const pure = player.split("/* BEGIN voice-pure */")[1].split("/* END voice-pure */")[0];
  const V = new Function(pure + "; return { spoken, lineKey, questionLines };")();
  it("plays recorded clips, never the browser voice", () => {
    expect(player).not.toMatch(/speechSynthesis|SpeechSynthesisUtterance/);
    expect(player).toContain('const VOICE_DIR = "/assets/learning/voice/";');
  });
  it("reads a question, then each answer, with \"or\" before the last", () => {
    expect(V.questionLines("choice", "Which is bigger?", ["12", "21"])).toEqual(["Which is bigger?", "12", "or", "21"]);
    expect(V.questionLines("build", "Build 35.", [])).toEqual(["Build 35."]);
    expect(V.questionLines("pop", "Pop the tens!", [])).toEqual(["Grab the tens!"]);
  });
  it("says fractions and signs the way a person would", () => {
    expect(V.spoken("1/2 + 1/4")).toBe("1 half + 1 fourth");
    expect(V.spoken("3 × 4 = 12")).toBe("3 times 4 equals 12");
  });
  it("has a recorded clip for every line of every lesson", async () => {
    const { list } = await import("../scripts/lesson-lines.mjs");
    const missing = [...new Set(list)].filter(t => !existsSync(new URL("../assets/learning/voice/" + V.lineKey(t) + ".mp3", import.meta.url)));
    expect(missing).toEqual([]);
  });
});

describe("a lesson picks up where the child stopped", () => {
  it("saves the place after every answer and clears it when the lesson is finished", () => {
    expect(pfn("resolved")).toContain("saveAt();");
    expect(pfn("endLesson")).toContain("clearAt();");
    expect(player).toContain('$("bAgain").onclick = () => begin(true);');
  });
  it("Keep going resumes; Start over begins again; a changed lesson starts over", () => {
    /* a fresh start tells the story first (teach before asking); a saved place goes straight back to the question */
    expect(player).toContain('  return resumeAt() ? begin(false) : openStory(() => begin(false));\n}');
    /* two ways to start: quiet, or with audio; the choice is remembered (owner, 2026-12-20) */
    expect(player).toContain('$("bStart").onclick = () => startLesson(false);\n$("bStartAudio").onclick = () => startLesson(true);');
    expect(player).toContain("if (window.CCSSound) CCSSound.setOn(withAudio, true);");
    expect(player).toContain('$("bOver").onclick = () => openStory(() => begin(true));');
    expect(pfn("resumeAt")).toContain("flatten(set).length === a.n ? a : null");
    expect(pfn("paintPlayBtn")).toContain('b.textContent = at ? "Keep going" : "Start lesson";');
  });
  it("keeps only clean saved places", () => {
    const pure = player.slice(player.indexOf("const intIn"), player.indexOf("/* opened alone or as a public game"));
    const clean = new Function(pure + "; return cleanSave;")();
    const got = clean({ best: { 1: 400 }, at: { 1: { pos: 5, n: 26, score: 900, right: 4, streak: 2, rounds: [{ right: 4, pts: 900, got: 0 }], when: 1 }, 2: { pos: 30, n: 26 }, x: { pos: 1, n: 3 } } });
    expect(got.best).toEqual({ 1: 400 });
    expect(Object.keys(got.at)).toEqual(["1"]);
    expect(got.at[1]).toMatchObject({ pos: 5, n: 26, score: 900 });
  });
});

describe("lessons teach first, then ask (owner, 2026-12-19)", () => {
  const player = readFileSync(new URL("../games/lesson-player.html", import.meta.url), "utf8");
  it("plays the grade's story before round 1 and replays its scene on a miss", () => {
    expect(player).toContain('id="sStory"');
    expect(player).toContain('fetch("/assets/learning/narratives/" + SLUG + ".json"');
    expect(player).toContain("reteachFor(S.cur.e.r)");
  });
  it("a senses question is answered by tapping the body part on the friend", () => {
    expect(player).toContain("function bodyFor(e)");
    expect(player).toContain('class="pick bspot"');
  });
});
