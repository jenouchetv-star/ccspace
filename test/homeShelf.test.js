// Home page touches from 2026-11-29: the game poster shelf under the hero (owner: "update this to show the game
// posters like pbskids"), For Grown-Ups opening its menu instead of a page, and no black dividers between sections.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const home = html.split("function viewHome(")[1].split("\n}\n")[0];
const shelf = home.split('if (on("strip")){')[1].split("\n  }\n")[0];

describe("the game poster shelf", () => {
  it("takes the place of the scrolling promises band", () => {
    expect(shelf).toContain('<section class="gshelf band-grad" aria-label="Games">');
    expect(shelf).not.toContain("strip__track");
  });
  it("leads with All games, then every online game in the Play page's order", () => {
    expect(shelf).toContain("onlineGames().slice().sort(playOrderFirst(playFirstIds()))");
    expect(shelf.indexOf('href="#/play">')).toBeLessThan(shelf.indexOf("shelf.map("));
    expect(shelf).toContain("<b>All games</b>");
  });
  it("each poster opens its game, shows its name and cover, and marks family-account games with a lock", () => {
    expect(shelf).toContain('href="#/play/\' + E(g.id) + \'"');
    expect(shelf).toContain('<b class="gposter__name">\' + nameHTML(g.title) + \'</b></a></li>');   // the name comes after the picture
    // the picture fills the card; the name sits across its bottom (owner, 2026-11-29)
    expect(html).toContain(".gposter__pic{ position:absolute; inset:0; overflow:hidden; background:var(--slate); }");
    expect(html).toContain("position:absolute; left:0; right:0; bottom:0; z-index:1; text-align:center;");
    expect(shelf).toContain('data-full="\' + E(g.cover.src) + \'"');   // a missing small copy falls back to the full picture
    expect(shelf).toContain('g.kind === "members" && !portalHasAccess()');   // signed-in families see no badge
    expect(shelf).toContain('<span class="chip chip--members gposter__badge">\' + ic("lock") + \' Free account</span>');
  });
  it("every game poster is the same cream card with tight corners (owner: one color, less curve)", () => {
    expect(shelf).not.toContain("TINTS");
    expect(shelf).not.toContain("--tile");
    expect(html).toContain("background:var(--paper-card); color:var(--ink); text-decoration:none;\n  border:var(--line); border-radius:12px;");
  });
  it("All games wears the games' loading-screen blue (owner: \"use the same blue gradient from the games loading page\")", () => {
    const loader = readFileSync(new URL("../games/word-quest.html", import.meta.url), "utf8");
    const glow = "radial-gradient(ellipse at 50% 42%,#1f3f86 0,#0f1d45 52%,#081028 100%)";
    expect(loader).toContain(glow);
    expect(html).toContain(".gposter--all{ background:" + glow.replace(/,(?=\S)/g, ", ") + "; color:var(--paper);");
  });
  it("an arrow is switched off at its end of the row and back on when there are cards to slide to", () => {
    expect(shelf).toContain('data-dir="-1" aria-label="Earlier games" disabled>');
    const fn = html.split("function gshelfArrows(")[1].split("\n}\n")[0];
    expect(fn).toContain("prev.disabled = row.scrollLeft <= 8;");
    expect(fn).toContain("next.disabled = row.scrollLeft >= end;");
    expect(html).toContain('if (ev.target && ev.target.classList && ev.target.classList.contains("gshelf__row")) gshelfArrows(ev.target);');
    expect(html).toContain(".gshelf__arrow:disabled{ opacity:.4; box-shadow:none; cursor:default; }");
  });
  it("runs nearly edge to edge (owner: \"remove the side margins or reduce it\"), fitting more whole posters on wide screens", () => {
    expect(html).toContain(".gshelf__in{ max-width:none; margin:0; padding:0 clamp(16px,2vw,32px);");
    expect(html).toContain("@media (min-width:1400px){ .gshelf__row li{ flex-basis:calc((100% - 7 * 16px) / 8); } }");
  });
  it("the arrows are white buttons (owner: \"white buttons\")", () => {
    expect(html).toContain("background:#FFFFFF; border:var(--line); border-radius:10px; box-shadow:var(--hard-sm);   /* white");
  });
  it("arrows page a full row on a computer; phones swipe", () => {
    expect(shelf).toContain('data-act="gshelf-page" data-dir="-1" aria-label="Earlier games"');
    expect(shelf).toContain('data-act="gshelf-page" data-dir="1" aria-label="More games"');
    expect(html).toContain('"gshelf-page": (el) => {');
    expect(html).toContain('behavior: calm ? "auto" : "smooth"');   // reduced motion jumps instead of gliding
    expect(html).toContain(".gshelf__row li{ flex:0 0 calc((100% - 6 * 16px) / 7); scroll-snap-align:start; }");
    expect(html).toMatch(/@media \(max-width:767px\)\{\n  \.gshelf__arrow\{ display:none; \}/);
  });
});

describe("For Grown-Ups in the top bar", () => {
  it("opens its menu on a computer instead of going to the Parent & Teacher Guide", () => {
    expect(html).toContain('const GROWN_MENU_WIDE = window.matchMedia("(min-width:1081px)");');
    expect(html).toContain('const word = ev.target.closest && ev.target.closest(".nav__item--grown > .nav__link");');
    expect(html).toContain("ev.preventDefault(); ev.stopPropagation();");
    expect(html).toContain('body:not(.qu-panel-open) .nav__item--grown.is-open .nav__menu{ opacity:1; visibility:visible; transform:none; }');
    expect(html).toContain(`(grown ? ' aria-haspopup="true" aria-expanded="false" title="' + E(l.label) + '"' : "")`);
  });
});

describe("the three newest episodes", () => {
  const eps = home.split('if (on("videos")){')[1].split("\n  }\n")[0];
  it("shows the three newest published episodes, newest first, each opening its own page", () => {
    expect(eps).toContain("const newest = latestVideos(3).map(v => {");
    /* owner, 2026-11-30: KK's Ancient Pyramid shows as Zech's High-Altitude Adventure in this row */
    expect(eps).toContain('const HOME_EP_SWAP = { "vide-mtk482jq-f": "vid-ep4" };');
    expect(eps).toContain('return swap && swap.status === "published" ? swap : v;');
    const fn = html.split("function latestVideos(")[1].split("\n}\n")[0];
    expect(fn).toContain('.filter(v => v.status === "published" && isVideoId(v.youtubeId))');
    expect(fn).toContain(".sort((a,b) => b.episode - a.episode)");
    expect(fn).toContain(".slice(0, n);");
    expect(eps).toContain('<a class="eppick" href="#/watch/\' + E(v.id) + \'">');
  });
  it("each has its picture, episode number, length, title and a one-line hook, with All episodes beside the heading", () => {
    expect(eps).toContain('<h2 id="eppicks-title">Newest episodes</h2>');
    expect(eps).toContain('href="#/watch">All episodes');
    expect(eps).toContain('<span class="eppick__tag">Episode \' + E(v.episode) + \'</span>');
    expect(eps).toContain('<span class="eppick__dur">\' + E(v.duration) + \'</span>');
    expect(eps).toContain('<span class="eppick__hook">\' + E(videoHook(v)) + \'</span>');
    expect(html).toContain(".eppicks__row{ list-style:none; margin:0; padding:0; display:grid; grid-template-columns:repeat(3,minmax(0,1fr));");
  });
});

describe("the books band (it took the arcade promo's place)", () => {
  const fn = html.split("function newBooksPromoHTML(")[1].split("\n}\n")[0];
  it("shows the owner's three picks (Kiyah, Stacey, Averi) as the Books page's cards, filling a missing one with the newest", () => {
    expect(home).toContain('if (on("gravityfour")) html += newBooksPromoHTML();');
    expect(html).toContain('const HOME_BOOKS = ["story-drawing-nobody-understood", "story-song-in-the-rain", "story-slowest-dancer"];');
    expect(fn).toContain('db.list("stories").filter(s => s.status === "published" && findBook(s.id))');
    expect(fn).toContain('.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")) || rank(a) - rank(b))');
    expect(fn).toContain("const books = picks.concat(rest).slice(0, 3);");
    expect(fn).toContain("books.map(s => storyCard(s))");
  });
  it("ends its intro with what every story teaches (owner: \"include the learning at the end\")", () => {
    expect(fn).toContain("Every story ends with something to learn, like being brave and nervous at the same time.</p>");
  });
  it("tells families about Read to me, with All books beside the heading", () => {
    expect(fn).not.toContain('class="g4pill"');   // no pill over the heading (owner: "remove")
    expect(fn).toContain('<h2 id="books-title">New books to read together</h2>');
    expect(fn).toContain("tap <b>Read to me</b> and the book reads itself aloud, page by page, so early readers can follow along.");
    expect(fn).not.toContain("â€”");   // no em dashes in copy
    expect(fn).toContain('href="#/stories">All books');
  });
});

describe("Creative Space Studio on the home page", () => {
  const studio = home.split('if (on("newgame")){')[1].split("\n  }\n")[0];
  it("is the whole Studio, naming both apps as Beta, with a picture of each", () => {
    expect(studio).toContain("Creative Space Studio</h2>");
    expect(studio).toContain('"assets/studio/art-studio-icon.svg", "Art Space",');
    expect(studio).toContain('"assets/studio/sound-space-icon.svg", "Sound Space",');
    expect(studio).toContain('<span class="chip chip--ink">Beta</span>');
    expect(studio).toContain('studioApp("assets/studio/art-space-home.jpg"');
    expect(studio).toContain('studioApp("assets/studio/sound-space-keys-light.jpg"');   // Sound Space in light mode, piano keys along the bottom
  });
  it("puts the two apps side by side, not overlapping, each line under its own picture", () => {
    expect(html).toContain(".studiointro__apps{ list-style:none; margin:0; padding:0; display:grid; grid-template-columns:repeat(2,minmax(0,1fr));");
    expect(html).not.toContain(".studiopair__shot--sound{");
    const app = studio.split("const studioApp = ")[1].split(";\n")[0];
    expect(app.indexOf('class="studiointro__shot')).toBeLessThan(app.indexOf('class="studiointro__line"'));
  });
});

describe("the crew lineup on the home page", () => {
  const crew = home.split('if (on("characters")){')[1].split("\n  }\n")[0];
  it("shows every friend waving, spaced out, cheering when pointed at, each opening their own page", () => {
    expect(crew).toContain('<ul class="lineup">');
    expect(crew).toContain('pic("wave", \' alt="\' + E(c.name) + \', waving hello"\') + pic("cheer", \' alt="" aria-hidden="true"\')');
    expect(crew).toContain('<a class="lineup__kid" href="#/characters/\' + E(c.slug) + \'">');
    expect(html).toContain("display:flex; justify-content:center; align-items:flex-start; gap:clamp(10px,1.8vw,28px); }");   // spaced, no overlap
    expect(html).toContain(".lineup__kid:hover .lineup__pose--cheer, .lineup__kid:focus-visible .lineup__pose--cheer{ opacity:1; }");
    for (const k of ["chike", "zech", "yuna", "corey", "stacey", "kylah", "mateo", "averi"]) for (const p of ["wave", "cheer"]) {
      expect(existsSync(new URL("../assets/characters/poses/web/" + k + "-" + p + ".webp", import.meta.url))).toBe(true);
    }
  });
  it("sizes each friend by their own height, feet to head, with Zech, Corey and Averi shorter", () => {
    const table = html.split("const HOME_LINEUP = {")[1].split("};")[0];
    for (const k of ["zech", "corey", "averi"]) expect(table).toMatch(new RegExp(k + ":\\s+\\{ tall:\\.85,"));   // clearly shorter (owner asked twice)
    for (const k of ["chike", "yuna", "stacey", "kylah", "mateo"]) expect(table).toMatch(new RegExp(k + ":\\s+\\{ tall:1,"));
    expect(crew).toContain("style=\"height:calc(var(--body) * ' + kid.tall + ' * ' + kid[pose] + ')\"");
  });
});

describe("the home page's order", () => {
  it("hero, game shelf, books, newest episodes, finder, Art Space, then the featured Amazon book", () => {
    const at = (k) => home.indexOf('if (on("' + k + '"))');
    const seq = ["hero", "strip", "gravityfour", "videos", "finder", "newgame", "book"].map(at);
    seq.forEach(i => expect(i).toBeGreaterThan(0));
    expect(seq).toEqual(seq.slice().sort((a, b) => a - b));
  });
});

describe("even spacing on the home page", () => {
  it("every section under the hero, except the game shelf, has 80px above and below (less on a phone)", () => {
    expect(html).toContain("#main:has(> .hero) > section.section{ padding-top:clamp(52px,5.6vw,80px); padding-bottom:clamp(52px,5.6vw,80px); }");
    expect(shelf).not.toContain('class="gshelf band-grad section');   // the shelf isn't a .section, so it keeps its own room
  });
});

describe("the fade behind the corner avatars on phones", () => {
  it("is clear at the top and light paper at the bottom, full width above the bottom bar, and never catches a tap", () => {
    expect(html).toContain(`root.innerHTML = '<div class="corner-fade" aria-hidden="true"></div>'`);
    // clear above the avatars, solid paper by their bottom edge (the row sits 8px above the bar), solid to the bar's line
    expect(html).toContain("pointer-events:none; background:linear-gradient(180deg, rgba(250,244,230,0) 0%, var(--paper) calc(100% - 8px), var(--paper) 100%);");
    expect(html).toMatch(/\.corner-fade\{ display:none; \}\n@media \(max-width:767px\)\{/);   // phones only
    expect(html).toContain("height:80px; z-index:940;");   // under back to top (950) and the avatars (960)
  });
});

describe("no black dividers between sections", () => {
  it("public sections and the footer lose their top and bottom lines; the admin side keeps its own", () => {
    expect(html).toContain("body:not(.is-admin) #main > section, body:not(.is-admin) #main > .strip, body:not(.is-admin) .foot{ border-top:0 !important; border-bottom:0 !important; }");
  });
  it("the picture hero is plain paper, and the shelf under it is the site's branded gradient band", () => {
    expect(html).toContain(".hero--scene .hero__veil{ display:none; }");
    expect(shelf).toContain('<section class="gshelf band-grad" aria-label="Games">');
    expect(html).toContain(".gshelf{ position:relative; padding:30px 0 28px; }");   // no background of its own to fight .band-grad
  });
  it("the space above the posters matches the space below them, shadow included", () => {
    expect(html).toContain("list-style:none; margin:0; padding:8px 8px 14px 4px;");   // 30 + 8 above = 28 + (14 - 4) below
  });
});
