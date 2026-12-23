import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/* "make the play buttons Blue always" (owner, 2026-11-30): every game's Play and Play again button is the site's blue. */
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const GAMES = {
  "games/tell-time.html": ["bPlayNext", "bAgain"],
  "games/Doodle-Dash.html": ["bPlay", "bAgain"],
  "games/pathbuilder.html": ["bPlay", "bAgain"],
  "games/drop-2048.html": ["bPlay", "bAgain"],
  "games/sky-catch.html": ["bPlay", "bAgain", "bResume"],
  "games/dodge-storm.html": ["bPlay", "bAgain", "bResume"],
  "games/bounce-up.html": ["bPlay", "bAgain", "bResume"],
  "supabase/private-games/ribbon-road.html": ["bPlay", "bAgain", "bResume"],
  "supabase/private-games/block-smash.html": ["bPlay", "bAgain", "bResume"],
  "games/marble-maze.html": ["bPlay", "bAgain", "bResume"],
  "supabase/private-games/golden-door-dash.html": ["bPlay", "bAgain", "bResume"],
  "games/sky-hoops.html": ["bPlay", "bAgain", "bResume"],
  "games/kart-rally.html": ["bPlay", "bAgain", "bResume"],
  "games/summit-climb.html": ["bPlay", "bAgain", "bResume"],
  "games/matching-suits-view.html": ["bAgain"],
  "games/memory-match.html": ["replay-btn", "play-again-btn"],
  "games/air-hockey.html": ["again-btn"],
  "games/balloon-pop-math.html": ["again"],
  "supabase/private-games/star-catcher.html": ["go", "again"],
  "supabase/private-games/matching-suits.html": ["bAgain"],
  "supabase/private-games/chikes-gravity-four.html": ["wAgain"],
  "supabase/private-games/pic-pop-puzzle.html": ["again"],
  "supabase/private-games/bolt-course.html": ["playBtn", "againBtn", "startBtn", "nextBtn"],
  "supabase/private-games/hands-free-builder.html": ["win-again"],
};

describe("Play buttons are blue", () => {
  for (const [f, ids] of Object.entries(GAMES)) {
    it(f, () => {
      const s = read(f);
      const block = (s.match(/<style id="ccs-blue-play">([\s\S]*?)<\/style>/) || [])[1];
      expect(block, "blue block").toBeTruthy();
      expect(block).toContain(ids.map(i => "#" + i).join(",") + "{background:#1273B0 !important;color:#FFF6EE !important}");
      expect(s).not.toMatch(/style="background:var\(--(neon-)?sun\)">Play again/);
    });
  }
  it("a lesson's two start buttons: the one picked last time is blue, the other white (owner, 2026-12-20)", () => {
    const block = (read("games/lesson-player.html").match(/<style id="ccs-blue-play">([\s\S]*?)<\/style>/) || [])[1];
    expect(block).toContain(".startbtn.is-main,#bAgain{background:#1273B0 !important;color:#FFF6EE !important}");
    expect(block).toContain(".startbtn:not(.is-main){background:#fff !important}");
  });
  it("the site's own Play now buttons: the choice picked last time is blue (owner, 2026-12-20: Play now and Play with sound)", () => {
    const h = read("index.html");
    const f = h.slice(h.indexOf("function soundStartButtons("), h.indexOf("const soundNote"));
    expect(f).toContain(`'<button type="button" class="btn btn--' + (on ? "paper" : "cyan") + '" ' + attrs + ' data-sound="off">' + ic("play")`);
    expect(f).toContain(`'<button type="button" class="btn btn--' + (on ? "cyan" : "paper") + '" ' + attrs + ' data-sound="on">' + ic("volume-2")`);
    expect(h).toContain(`soundStartButtons('data-act="open-game" data-id="' + E(g.id) + '"', "Play now")`);
  });
});
