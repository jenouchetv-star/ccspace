/* Chike's Creative Space - Bolt's Obstacle Course: the logic (owner spec 2026-11-28,
   Downloads/Bolts_Obstacle_Course_Spec.md; physics revision 2026-11-30). No drawing here: the course, Bolt's moves,
   the physics and the program runner, so they can be tested on their own (test/boltCourse.test.js,
   test/boltPhysics.test.js) and the game file only plays back what this decides.

   Three layers, as the spec asks:
   - the interpreter: run(blocks) is a generator that hands out one action at a time (pausable, steppable), with the
     safety caps (500 steps, 50 loops for "repeat until", 8 deep for My blocks);
   - the simulation: a World built from a level's data, and perform(block, world) that moves Bolt by the rules;
   - the renderer lives in the game file.

   The course is a side view on a grid. 1 tile = 1 ft. y grows downward; the bottom row is ground (unless a gap
   removes it).

   PHYSICS (owner, 2026-11-30: "Bolt sometimes lands in mid-air ... treat this as a physics-correctness problem").
   Every move is simulated at a fixed 60 Hz (never tied to the frame rate): Bolt is a box (0.56 wide, 0.9 tall) that
   collides with the tiles, one axis at a time. Gravity always applies, except while the propeller is lifting him or
   while he holds a ladder. Every block ends with Bolt standing on something solid (or on top of a ladder): nothing
   leaves him hanging in the air for the next block. A move returns its path, sampled 60 times a second
   (world.path: { x, y, ph } with x the middle of Bolt and y his feet, in tiles, and ph the phase: crouch, rise,
   fall, land, walk, bump, fly, hover, drift, descend, dash, skid, stair, climb, mode, pit). The game draws exactly
   that path, so what you see is where the rules put him.

   Movement rules (spec section 4):
   - Walk: one tile. Something solid in the way: he walks up to it and bumps ("Something's in my way!"). Off an edge
     he falls to whatever is below; into a pit he pops back where he stood.
   - Jump: a real arc, a small crouch first, rising at most 2 ft; he lands on the first solid top he comes down on,
     up to 2 tiles ahead (onto a 2 ft step, across a 1 ft gap). A wall too tall stops him and he drops back
     ("My jump only goes 2 feet. What else can I try?"); a low ceiling bonks his head.
   - Fly up 1-5 (1 battery a foot): the propeller lifts him straight up. If there is a ledge ahead, higher than where
     he started and no higher than he flew, he drifts onto it; otherwise he comes back down when the block ends.
   - Rocket burst (1 battery): a dash forward that stops cleanly on the next tile, or carries him across a 1 ft gap
     to the tile after it. A wider gap: he drops in.
   - Wheels and legs: one mode at a time; wheels can't climb stairs; legs can't climb ramps (owner, 2026-11-29).
   - Stairs (legs only): up one step per block. Ladder up/down: the whole ladder in one block.
   - Falling off the bottom is a friendly failure, never a game over: he pops back where he stood and the child fixes
     the program and tries again.

   Classic script: sets window.BoltCourse (the game carries a copy, refreshed by scripts/bolt-course-build.mjs). */
(function (root) {
  const MAX_STEPS = 500;          // the whole program, as the spec's global safety cap
  const DEFAULT_MAX_LOOPS = 50;   // "repeat until"
  const MAX_CALL_DEPTH = 8;       // My blocks calling My blocks
  const BATTERY_FULL = 10, BATTERY_PICKUP = 3, BATTERY_LOW = 3;
  const JUMP_FT = 2, FLY_MAX = 5;

  /* ---------- physics constants (tiles and seconds) ---------- */
  const HZ = 60, DT = 1 / HZ;
  const HW = 0.28, BH = 0.9;                   // Bolt's box: half width, height
  const G_UP = 34, G_DOWN = 48, HANG_V = 2.4, HANG_K = 0.5, MAX_FALL = 20;   // faster rise, a hang at the top, faster fall
  const JUMP_RISE = 2.12, JUMP_REACH = 2, JUMP_LEAN = 3;   // rise just over 2 ft; reach 2 tiles; push off upward first
  const CROUCH_TICKS = 8, SETTLE_TICKS = 8;
  const WALK_TIME = { legs: 0.6, wheels: 0.38 }, DASH_TIME = 0.42, STAIR_TIME = 0.6, MODE_TIME = { wheels: 0.85, legs: 0.7 };
  const FLY_SPEED = 3.2, PROP_G = 14, PROP_MAX_FALL = 3.2, HOVER_TICKS = 12;
  const EPS = 1e-6;

  /* vertical motion under the jump's gravity */
  const gravityFor = (vy) => (vy < 0 ? G_UP : G_DOWN) * (Math.abs(vy) < HANG_V ? HANG_K : 1);
  /* the take-off speed that rises exactly JUMP_RISE, and the ticks to land back at the same height */
  const JUMP = (() => {
    const riseOf = (v0) => { let vy = -v0, y = 0, top = 0; for (let i = 0; i < 600; i++) { vy += gravityFor(vy) * DT; y += vy * DT; top = Math.min(top, y); if (vy > 0 && y >= 0) break; } return -top; };
    let lo = 1, hi = 30; for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (riseOf(m) < JUMP_RISE) lo = m; else hi = m; }
    const v0 = hi; let vy = -v0, y = 0, ticks = 0, apex = 0;
    for (; ticks < 600; ticks++) { vy += gravityFor(vy) * DT; y += vy * DT; if (vy < 0) apex = ticks + 1; if (vy > 0 && y >= 0) { ticks++; break; } }
    /* forward speed builds up after the push-off (he springs up first, then leans in): ramp^JUMP_LEAN until the apex */
    const ramp = (t) => Math.min(1, t / apex) ** JUMP_LEAN;
    let sum = 0; for (let t = 1; t <= ticks; t++) sum += ramp(t) * DT;
    return { v0, ticks, apex, ramp, vx: JUMP_REACH / sum };
  })();

  class KidFriendlyError extends Error {
    constructor(reason, blockId, message) { super(message); this.reason = reason; this.blockId = blockId; }
  }
  const fail = (reason, message) => ({ ok: false, reason, message });
  const OK = { ok: true };

  /* ---------- the world ---------- */
  class World {
    constructor(level) {
      this.level = level;
      const g = level.grid || { width: 14, height: 8 };
      this.w = g.width; this.h = g.height;
      this.solid = new Set(); this.kind = new Map();
      this.ground = new Set();
      for (let x = 0; x < this.w; x++) this.ground.add(x);
      this.ramps = new Map();      // "x,y" -> the ramp's rise direction (+1 right): where Bolt stands on a ramp tile
      this.slopes = [];            // each ramp's slope line { x0, y0, x1, y1 } (feet positions, in tiles)
      this.stairs = new Set();     // "x,y" stair step tiles
      this.ladders = [];           // { x, top, bottom }
      for (const o of level.obstacles || []) this.place(o);
      for (const x of this.ground) this.put(x, this.h - 1, "ground");
      this.x = level.start.x; this.y = level.start.y;
      this.facing = level.start.facing === "left" ? -1 : 1;
      this.mode = level.start.mode === "wheels" ? "wheels" : "legs";
      this.battery = level.start.battery == null ? BATTERY_FULL : level.start.battery;
      this.state = "grounded";     // "grounded" or "ladder": the only ways a move may end
      this.pickups = (level.pickups || []).map((p) => ({ type: p.type, x: p.x, y: p.y, taken: false }));
      this.path = [];              // the last move's path, 60 samples a second
      this.events = [];            // the last move's events: { tick, kind } (takeoff, land, bonk, pit, respawn)
      this.dropToRest();
    }
    key(x, y) { return x + "," + y; }
    put(x, y, kind) { this.solid.add(this.key(x, y)); this.kind.set(this.key(x, y), kind); }
    place(o) {
      if (o.type === "gap") { for (let i = 0; i < (o.width || 1); i++) this.ground.delete(o.x + i); return; }
      if (o.type === "wall" || o.type === "crate") { for (let i = 0; i < (o.heightFt || 1); i++) this.put(o.x, o.y - i, o.type); return; }
      if (o.type === "stairs") {
        const dir = o.dir === "left" ? -1 : 1;
        for (let i = 0; i < (o.steps || 3); i++) for (let j = 0; j <= i; j++) { this.put(o.x + i * dir, o.y - j, "stairs"); this.stairs.add(this.key(o.x + i * dir, o.y - j)); }
        return;
      }
      if (o.type === "ramp") {
        const dir = o.dir === "left" ? -1 : 1;
        /* tile i of the ramp is i + 1 ft high: Bolt stands on it at o.y - (i + 1) */
        for (let i = 0; i < (o.length || 3); i++) { for (let j = 0; j <= i; j++) this.put(o.x + i * dir, o.y - j, "ramp"); this.ramps.set(this.key(o.x + i * dir, o.y - i - 1), dir); }
        /* the slope Bolt rolls on (and the game draws): from the middle of the tile before it to the middle of its last tile */
        const L = o.length || 3;
        this.slopes.push({ x0: o.x + 0.5 - dir, y0: o.y + 1, x1: o.x + 0.5 + dir * (L - 1), y1: o.y + 1 - L });
        return;
      }
      if (o.type === "ladder") { this.ladders.push({ x: o.x, bottom: o.y, top: o.y - (o.heightFt || 3) + 1 }); return; }
    }
    isSolid(x, y) { return this.solid.has(this.key(x, y)); }
    kindAt(x, y) { return this.kind.get(this.key(x, y)) || ""; }
    inside(x) { return x >= 0 && x < this.w; }
    supported(x, y) { return y + 1 >= this.h ? false : this.isSolid(x, y + 1) || this.ladderAt(x, y + 1); }
    ladderAt(x, y) { return this.ladders.some((l) => l.x === x && y >= l.top && y <= l.bottom); }
    /** true when Bolt is somewhere a move may end: standing on something, or holding the top of a ladder */
    atRest() { return this.supported(this.x, this.y) && !this.isSolid(this.x, this.y); }
    /** used once, at the start: put Bolt on the ground under his start tile */
    dropToRest() { while (!this.supported(this.x, this.y) && this.y < this.h - 1) this.y++; this.collect(); }
    collect() {
      for (const p of this.pickups) if (!p.taken && p.x === this.x && p.y === this.y) {
        p.taken = true;
        if (p.type === "battery") this.battery = Math.min(BATTERY_FULL, this.battery + BATTERY_PICKUP);
      }
    }
    moveTo(x, y) { this.x = x; this.y = y; this.collect(); }
    atGoal() { const g = this.level.goal; return !!g && this.x === g.x && this.y === g.y; }
    /** the sensor conditions for "if" and "repeat until" */
    check(cond) {
      const ax = this.x + this.facing, y = this.y;
      switch (cond) {
        case "wall_ahead": return this.inside(ax) && this.isSolid(ax, y) && this.kindAt(ax, y) !== "crate" && !this.stairs.has(this.key(ax, y));
        case "crate_ahead": return this.kindAt(ax, y) === "crate";
        case "gap_ahead": { if (!this.inside(ax)) return false; for (let yy = y; yy < this.h; yy++) if (this.isSolid(ax, yy)) return false; return true; }
        case "stairs_ahead": return this.stairs.has(this.key(ax, y));
        case "ramp_ahead": return this.ramps.has(this.key(ax, y - 1)) || this.ramps.has(this.key(ax, y));
        case "ladder_ahead": return this.ladderAt(ax, y) || this.ladderAt(this.x, y);
        case "switch_ahead": return false;   // switches arrive with the Switch Factory levels
        case "at_goal": return this.atGoal();
        case "battery_low": return this.battery <= BATTERY_LOW;
        default: return false;
      }
    }
    /** a copy for searching (the level solver): same course, Bolt's own state copied */
    clone() {
      const c = Object.create(World.prototype);
      Object.assign(c, this);
      c.pickups = this.pickups.map((p) => Object.assign({}, p));
      c.path = []; c.events = [];
      return c;
    }
    snapshot() { return { x: this.x, y: this.y, facing: this.facing, mode: this.mode, battery: this.battery, state: this.state }; }
  }

  /* ---------- the physics engine ---------- */
  /** a solid cell for the physics: the course's tiles, plus the two sides of the course as walls */
  function solidCell(w, tx, ty) {
    if (ty >= w.h) return false;                 // below the course is open air: a pit
    if (tx < 0 || tx >= w.w) return ty >= -50;   // the sides are walls
    if (ty < 0) return true;                     // the top of the course is a ceiling: nobody stands above the screen
    return w.isSolid(tx, ty);
  }
  /** the first solid cell Bolt's box overlaps at (cx, fy), or null */
  function boxHit(w, cx, fy) {
    const x0 = Math.floor(cx - HW + EPS), x1 = Math.floor(cx + HW - EPS), y0 = Math.floor(fy - BH + EPS), y1 = Math.floor(fy - EPS);
    for (let tx = x0; tx <= x1; tx++) for (let ty = y0; ty <= y1; ty++) if (solidCell(w, tx, ty)) return { tx, ty };
    return null;
  }
  /** a running body: position (middle, feet), velocity, and the samples it leaves */
  function body(w, x, y) { return { w, cx: x + 0.5, fy: y + 1, vx: 0, vy: 0, samples: w.path, events: w.events }; }
  const sample = (b, ph) => b.samples.push({ x: b.cx, y: b.fy, ph });
  const event = (b, kind) => b.events.push({ tick: b.samples.length, kind });
  /** one physics tick, x then y (axis by axis), with gravity g; returns what it hit */
  function tick(b, g) {
    const hit = { side: false, head: false, land: false };
    b.vy = Math.min(MAX_FALL, b.vy + g * DT);
    if (b.vx) {
      const nx = b.cx + b.vx * DT, c = boxHit(b.w, nx, b.fy);
      if (c) { b.cx = b.vx > 0 ? c.tx - HW - 1e-4 : c.tx + 1 + HW + 1e-4; b.vx = 0; hit.side = c; } else b.cx = nx;
    }
    if (b.vy) {
      const ny = b.fy + b.vy * DT, c = boxHit(b.w, b.cx, ny);
      if (c && b.vy > 0) { b.fy = c.ty; b.vy = 0; hit.land = true; }
      else if (c && b.vy < 0) { b.fy = c.ty + 1 + BH; b.vy = 0; hit.head = true; }
      else b.fy = ny;
    }
    return hit;
  }
  /** the tile Bolt stands on after landing: the column under his middle, or the solid one his box is over */
  function restTile(w, cx, fy) {
    const ty = Math.round(fy) - 1, under = Math.floor(cx);
    if (w.supported(under, ty) && !w.isSolid(under, ty)) return { x: under, y: ty };
    for (const tx of [Math.floor(cx - HW + EPS), Math.floor(cx + HW - EPS)]) if (w.supported(tx, ty) && !w.isSolid(tx, ty)) return { x: tx, y: ty };
    return { x: under, y: ty };
  }
  /** after touching down: snap the feet to the top and slide to the middle of the tile (momentum stopping cleanly) */
  function settleOnto(b, t) {
    event(b, "land");
    const fromX = b.cx, toX = t.x + 0.5;
    b.fy = t.y + 1; b.vx = 0; b.vy = 0;
    for (let i = 1; i <= SETTLE_TICKS; i++) { const q = 1 - (1 - i / SETTLE_TICKS) ** 2; b.cx = fromX + (toX - fromX) * q; sample(b, "land"); }
    b.cx = toX;
  }
  /** fall with gravity until he lands (returns the tile) or drops out of the course (returns null) */
  function fall(b, g, maxFall, ph) {
    for (let i = 0; i < 900; i++) {
      b.vy = Math.min(maxFall || MAX_FALL, b.vy);
      const hit = tick(b, g);
      sample(b, ph || "fall");
      if (hit.land) return restTile(b.w, b.cx, b.fy);
      if (b.fy > b.w.h + 1.6) { event(b, "pit"); return null; }
    }
    return null;
  }
  /** is there something under Bolt's box (a solid top or a ladder's top) with his feet at fy and his middle at cx? */
  function footing(w, cx, fy) {
    const ty = Math.round(fy);
    for (let tx = Math.floor(cx - HW + EPS); tx <= Math.floor(cx + HW - EPS); tx++) if (solidCell(w, tx, ty) || w.ladderAt(tx, ty)) return true;
    return false;
  }
  /** walked off an edge: fall with gravity, still moving forward at his walking speed until he is over the middle of
      the next tile (so he lands where the step was going), then straight down */
  function fallToward(b, tx) {
    for (let i = 0; i < 900; i++) {
      const left = tx - b.cx;
      if (Math.abs(left) < 1e-9) b.vx = 0;
      else if (Math.abs(b.vx * DT) >= Math.abs(left)) b.vx = left * HZ;   // the last bit of the step, exactly to the middle
      const hit = tick(b, G_DOWN);
      sample(b, "fall");
      if (hit.land) return restTile(b.w, b.cx, b.fy);
      if (b.fy > b.w.h + 1.6) { event(b, "pit"); return null; }
    }
    return null;
  }
  /** the end of a move into a pit: he pops back where he stood before it (the checkpoint) */
  function respawn(w, from) {
    w.x = from.x; w.y = from.y;
    w.events.push({ tick: w.path.length, kind: "respawn" });
    w.path.push({ x: from.x + 0.5, y: from.y + 1, ph: "pit" });
    return FELL(w, gapAhead(w, from));
  }
  /** an eased straight move of the body over `seconds`, sampled */
  function glideTo(b, x, y, seconds, ph, easing) {
    const n = Math.max(1, Math.round(seconds * HZ)), x0 = b.cx, y0 = b.fy;
    for (let i = 1; i <= n; i++) {
      const q = easing ? easing(i / n) : i / n;
      b.cx = x0 + (x - x0) * q; b.fy = y0 + (y - y0) * q; sample(b, ph);
    }
  }
  const easeInOut = (q) => q < 0.5 ? 2 * q * q : 1 - 2 * (1 - q) * (1 - q);
  const easeOut = (q) => 1 - (1 - q) ** 3;
  const hold = (b, ticks, ph) => { for (let i = 0; i < ticks; i++) sample(b, ph); };

  /* ---------- Bolt's moves ---------- */
  const DIRS = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1], "up-left": [-1, -1], "up-right": [1, -1], "down-left": [-1, 1], "down-right": [1, 1] };
  /* Bolt only suggests moves this level has unlocked (owner OK'd the mockup, 2026-11-28: no "fly" before Fly opens) */
  function blockedMessage(level) {
    const has = (t) => !level || !level.allowedBlocks || level.allowedBlocks.includes(t);
    const ways = [has("jump") && "jump", (has("fly") || has("propeller")) && "fly"].filter(Boolean);   /* the Fly up block is "fly" */
    if (!ways.length && has("ladder")) return "Something's in my way! Can I climb a ladder?";
    return "Something's in my way!" + (ways.length ? " Can I " + ways.join(" or ") + " over it?" : "");
  }
  /* falling: suggest only this level's ways over a gap (no jump on the rocket level) */
  function fellMessage(level, width) {
    const has = (t) => !level || !level.allowedBlocks || level.allowedBlocks.includes(t);
    if (width >= 2) return "Whoops, I fell! That gap is " + width + " feet wide." + (has("jump") ? " A jump from higher up goes further." : "");
    const ways = [has("jump") && "a jump", has("rocket") && "a rocket burst"].filter(Boolean);
    return "Whoops, I fell!" + (ways.length ? " Try " + ways.join(" or ") + " over the gap." : "");
  }
  /* how many tiles of nothing lie ahead of where Bolt stood (the gap he fell into) */
  function gapAhead(w, from) {
    const d = w.facing === "left" ? -1 : 1, row = from.y + 1;
    let n = 0;
    for (let x = from.x + d; x >= 0 && x < w.w && n < 6; x += d) { if (w.isSolid(x, row)) break; let any = false; for (let y = row; y < w.h; y++) if (w.isSolid(x, y)) { any = true; break; } if (any) break; n++; }
    return n;
  }
  /* legs on a ramp: suggest Wheels when this level has them */
  function rampMessage(level) {
    const wheels = !level || !level.allowedBlocks || level.allowedBlocks.includes("mode");
    return "My legs can't climb a ramp." + (wheels ? " Can I roll up it with Wheels?" : "");
  }
  const FELL = (w, width) => fail("fell", fellMessage(w && w.level, width));

  /** after a move: stand where the body ended (or pop back from a pit) */
  function finishOn(w, b, t, from) {
    if (!t) return respawn(w, from);
    w.moveTo(t.x, t.y); w.state = "grounded";
    return OK;
  }

  /** Do one primitive block. Returns { ok } or a kid-friendly { ok:false, reason, message }; world.path holds the move. */
  function perform(block, w) {
    w.path = []; w.events = [];
    const from = { x: w.x, y: w.y };
    const b = body(w, w.x, w.y);
    sample(b, "stand");
    if (w.state === "ladder" && block.type !== "ladder" && block.type !== "walk") w.state = "grounded";
    switch (block.type) {
      case "walk": {
        const dx = block.dir === "left" ? -1 : 1;
        w.facing = dx;
        const nx = w.x + dx;
        if (!w.inside(nx)) { bump(b, dx); return fail("edge", "That's the end of the course!"); }
        const rampUp = w.ramps.has(w.key(nx, w.y - 1));
        if (rampUp && w.mode === "legs") { bump(b, dx); return fail("ramp_legs", rampMessage(w.level)); }   // only wheels roll up a ramp
        if (rampUp) { glideTo(b, nx + 0.5, w.y, WALK_TIME.wheels, "walk", easeInOut); w.moveTo(nx, w.y - 1); w.state = "grounded"; return OK; }
        if (w.isSolid(nx, w.y)) {
          bump(b, dx);
          if (w.stairs.has(w.key(nx, w.y))) return fail("stairs_ahead", w.mode === "wheels" ? "Wheels can't climb stairs. Switch to legs!" : "Stairs! Use the Climb stairs block.");
          return fail("blocked", blockedMessage(w.level));
        }
        /* a step along the ground; the moment his box is past the edge (nothing under it), gravity takes over and he
           carries his walking speed into the fall: an arc, never a stride on thin air (owner, 2026-11-30, Level 5) */
        const n = Math.max(1, Math.round(WALK_TIME[w.mode] * HZ)), x0 = b.cx, tx = nx + 0.5;
        let offEdge = false;
        for (let i = 1; i <= n; i++) {
          const x = x0 + (tx - x0) * easeInOut(i / n);
          if (!footing(w, x, b.fy)) { b.vx = (x - b.cx) * HZ; offEdge = true; break; }
          b.cx = x; sample(b, "walk");
        }
        if (!offEdge) { w.moveTo(nx, w.y); w.state = "grounded"; return OK; }
        event(b, "takeoff");
        const t = fallToward(b, tx);   // stepped off an edge: gravity takes him down
        if (t) settleOnto(b, t);
        return finishOn(w, b, t, from);
      }
      case "jump": {
        const [dx] = DIRS[block.dir] || DIRS.right;
        if (dx) w.facing = dx;
        hold(b, CROUCH_TICKS, "crouch");               // a small crouch before take-off
        event(b, "takeoff");
        b.vy = -JUMP.v0;
        let bonkSide = false, bonkHead = false, t = null;
        for (let i = 1; i < 900; i++) {
          b.vx = dx * JUMP.vx * JUMP.ramp(i);
          if (bonkSide) b.vx = 0;
          const hit = tick(b, gravityFor(b.vy));
          /* a block hanging overhead (nothing under it down to his floor) is a ceiling, not a wall too tall */
          if (hit.side){ bonkSide = true; event(b, "bonk"); if (!solidCell(w, hit.side.tx, from.y)) bonkHead = true; }
          if (hit.head) { bonkHead = true; event(b, "bonk"); }
          sample(b, b.vy < 0 ? "rise" : "fall");
          if (hit.land) { t = restTile(w, b.cx, b.fy); break; }
          if (b.fy > w.h + 1.6) { event(b, "pit"); break; }
        }
        if (t) settleOnto(b, t);
        const r = finishOn(w, b, t, from);
        if (!r.ok) return r;
        if (w.x === from.x && w.y === from.y && dx) {
          if (bonkHead) return fail("ceiling", "Ouch, something's above me!");
          if (bonkSide) return fail(w.inside(from.x + dx) ? "jump_too_short" : "edge", w.inside(from.x + dx) ? "My jump only goes 2 feet. What else can I try?" : "That's the end of the course!");
        }
        return OK;
      }
      case "fly": {
        const feet = Math.max(1, Math.min(FLY_MAX, Math.floor(block.feet) || 1));
        if (w.battery < feet) return fail("low_battery", "My battery is too low!");
        w.battery -= feet;
        event(b, "takeoff");
        /* the propeller lifts him straight up, stopping under anything above */
        let top = w.y;
        for (let i = 0; i < feet; i++) { if (top - 1 < 0 || w.isSolid(w.x, top - 1)) break; top--; }
        if (top !== w.y) glideTo(b, b.cx, top + 1, (w.y - top) / FLY_SPEED + 0.15, "fly", easeOut);
        if (w.y - top < feet) event(b, "bonk");   // something above stopped the climb early
        hold(b, HOVER_TICKS, "hover");
        /* a ledge ahead, higher than where he started and no higher than he flew: he drifts onto it */
        const ax = w.x + w.facing;
        let ledge = null;
        if (w.inside(ax) && !w.isSolid(ax, top)) for (let y = top; y < w.y; y++) { if (w.isSolid(ax, y)) break; if (w.supported(ax, y)) { ledge = { x: ax, y }; break; } }
        if (ledge) {
          glideTo(b, ax + 0.5, top + 1, 0.4, "drift", easeInOut);
          b.vx = 0; b.vy = 0;
          const t = fall(b, PROP_G, PROP_MAX_FALL, "descend");
          if (t) settleOnto(b, t);
          return finishOn(w, b, t, from);
        }
        const t = fall(b, PROP_G, PROP_MAX_FALL, "descend");   // no ledge: back down when the block ends
        if (t) settleOnto(b, t);
        return finishOn(w, b, t, from);
      }
      case "rocket": {
        if (w.battery < 1) return fail("low_battery", "My battery is too low!");
        const dx = w.facing, n1 = w.x + dx, n2 = w.x + 2 * dx;
        if (!w.inside(n1) || w.isSolid(n1, w.y)) { bump(b, dx); return fail(w.inside(n1) ? "blocked" : "edge", w.inside(n1) ? "Something's in my way!" : "That's the end of the course!"); }
        w.battery -= 1;
        event(b, "takeoff");
        /* the burst stops on the next tile if it can stand there, or carries him over a 1 ft gap to the one after */
        const across = !w.supported(n1, w.y) && w.inside(n2) && !w.isSolid(n2, w.y);
        const target = across ? n2 : n1;
        glideTo(b, target + 0.5, b.fy, DASH_TIME * (across ? 1.5 : 1), "dash", easeOut);
        if (w.supported(target, w.y)) { hold(b, 6, "skid"); w.moveTo(target, w.y); w.state = "grounded"; return OK; }
        const t = fall(b, G_DOWN, MAX_FALL, "fall");
        if (t) settleOnto(b, t);
        return finishOn(w, b, t, from);
      }
      case "mode": {
        const mode = block.mode === "wheels" ? "wheels" : "legs";
        /* already in that mode: nothing changes, and the game says so (owner, 2026-11-30: "yes add the wheels message") */
        if (mode === w.mode) return { ok: true, same: true };
        hold(b, Math.round(MODE_TIME[mode] * HZ), "mode");
        w.mode = mode; return OK;
      }
      case "stairs": {
        if (w.mode !== "legs") return fail("wheels_on_stairs", "Wheels can't climb stairs. Switch to legs!");
        const nx = w.x + w.facing;
        if (!w.stairs.has(w.key(nx, w.y)) || w.isSolid(nx, w.y - 1)) return fail("no_stairs", "There are no stairs here.");
        /* lift the foot, then step forward onto the stair */
        const n = Math.round(STAIR_TIME * HZ), x0 = b.cx, y0 = b.fy;
        for (let i = 1; i <= n; i++) { const q = i / n; b.cx = x0 + q; b.fy = y0 - easeOut(Math.min(1, q / 0.6)); sample(b, "stair"); }
        w.moveTo(nx, w.y - 1); w.state = "grounded";
        return OK;
      }
      case "ladder": {
        const l = w.ladders.find((L) => (L.x === w.x || L.x === w.x + w.facing) && w.y >= L.top - 1 && w.y <= L.bottom + 1);
        if (!l) return fail("no_ladder", "There's no ladder here.");
        if (l.x !== w.x) glideTo(b, l.x + 0.5, b.fy, 0.35, "climb", easeInOut);
        if (block.dir === "down") {
          glideTo(b, l.x + 0.5, l.bottom + 1, 0.5 * Math.abs(l.bottom - w.y), "climb");
          w.moveTo(l.x, l.bottom); w.state = "grounded";
          return OK;
        }
        glideTo(b, l.x + 0.5, l.top, 0.5 * Math.abs(w.y - (l.top - 1)), "climb");
        w.moveTo(l.x, l.top - 1); w.state = "ladder";   // standing on the top of the ladder: an allowed place to end
        return OK;
      }
      case "wait": return OK;
      default: return fail("not_yet", "Bolt doesn't know that move yet.");
    }
  }
  /** walk up to whatever is in the way until his box touches it, a small knock back, and back to the middle */
  function bump(b, dx) {
    const x0 = b.cx, reach = 0.5 - HW - 0.01;
    glideTo(b, x0 + dx * reach, b.fy, 0.25, "bump", easeOut);
    event(b, "bonk");
    glideTo(b, x0 + dx * reach * 0.6, b.fy, 0.12, "bump");
    glideTo(b, x0, b.fy, 0.25, "bump", easeInOut);
  }

  /** Where Bolt is `seconds` into a move's path, between two physics samples (the game draws with this, at any
      frame rate; the physics itself never depends on it). */
  function sampleAt(path, seconds) {
    if (!path || !path.length) return null;
    const f = Math.max(0, seconds * HZ), i = Math.min(path.length - 1, Math.floor(f)), j = Math.min(path.length - 1, i + 1), q = Math.min(1, f - i);
    const a = path[i], c = path[j];
    return { x: a.x + (c.x - a.x) * q, y: a.y + (c.y - a.y) * q, ph: (q < 0.5 ? a : c).ph, i };
  }
  /** Is a path sample resting on something (feet exactly on a solid top, on a ladder's top, or on a ramp's slope)? */
  function onSurface(w, s) {
    for (const r of w.slopes || []) {
      if (s.x < Math.min(r.x0, r.x1) - EPS || s.x > Math.max(r.x0, r.x1) + EPS) continue;
      if (Math.abs(r.y0 + (r.y1 - r.y0) * (s.x - r.x0) / (r.x1 - r.x0) - s.y) < 1e-3) return true;
    }
    const fy = Math.round(s.y);
    if (Math.abs(s.y - fy) > 1e-3) return false;
    for (const tx of [Math.floor(s.x - HW + EPS), Math.floor(s.x), Math.floor(s.x + HW - EPS)]) if (solidCell(w, tx, fy) || w.ladderAt(tx, fy)) return true;
    return false;
  }

  /* ---------- the interpreter ---------- */
  /** One step at a time: { kind:"highlight", blockId } for loops, ifs and My blocks, and { kind:"action", block } for a
      move (the caller performs it and sends the result back with next(result)). */
  function* run(blocks, program, world, counter, depth) {
    counter = counter || { steps: 0 };
    depth = depth || 0;
    for (const block of blocks || []) {
      if (++counter.steps > MAX_STEPS) throw new KidFriendlyError("too_many_steps", block.id, "Bolt got tired! Try a shorter program or use a loop.");
      switch (block.type) {
        case "repeat": {
          yield { kind: "highlight", blockId: block.id };
          for (let i = 0; i < (block.times | 0); i++) yield* run(block.body, program, world, counter, depth);
          break;
        }
        case "repeat_until": {
          yield { kind: "highlight", blockId: block.id };
          const cap = block.maxLoops || DEFAULT_MAX_LOOPS;
          let loops = 0;
          while (!world.check(block.cond)) {
            if (++loops > cap) throw new KidFriendlyError("loop_never_ends", block.id, "This loop never stopped. What should Bolt look for to stop?");
            yield* run(block.body, program, world, counter, depth);
          }
          break;
        }
        case "if": {
          yield { kind: "highlight", blockId: block.id };
          yield* run(world.check(block.cond) ? block.then : (block.else || []), program, world, counter, depth);
          break;
        }
        case "call": {
          if (depth >= MAX_CALL_DEPTH) throw new KidFriendlyError("too_deep", block.id, "My block is calling itself too much!");
          const body = program && program.myBlocks && program.myBlocks[block.name];
          if (!body) throw new KidFriendlyError("missing_block", block.id, "I can't find that My block.");
          yield { kind: "highlight", blockId: block.id };
          yield* run(body, program, world, counter, depth + 1);
          break;
        }
        default: {
          const result = yield { kind: "action", block };
          if (result && !result.ok) throw new KidFriendlyError(result.reason, block.id, result.message);
        }
      }
    }
  }

  /** Run a whole program on a fresh world from the level (for tests and the "solve" check). Returns
      { state:"won"|"failed", world, error, actions } and is the same every time for the same level and program.
      Each action carries its path and events, so the game plays exactly what happened. */
  function runAll(level, program) {
    const world = new World(level);
    const gen = run(program.main, program, world);
    const actions = [];
    let result, error = null;
    try {
      for (let step = gen.next(); !step.done; step = gen.next(result)) {
        result = undefined;
        if (step.value.kind === "action") {
          result = perform(step.value.block, world);
          actions.push({ id: step.value.block.id, type: step.value.block.type, ok: result.ok, same: !!result.same, at: world.snapshot(), path: world.path, events: world.events });
        }
      }
    } catch (e) { error = e instanceof KidFriendlyError ? e : new KidFriendlyError("oops", null, "Something went wrong. Try again!"); }
    return { state: !error && world.atGoal() ? "won" : "failed", world, error, actions };
  }

  /** How many blocks a program uses (loops count as one, plus what they hold), for the "few blocks" star. */
  function countBlocks(blocks) {
    let n = 0;
    for (const b of blocks || []) { n++; if (b.body) n += countBlocks(b.body); if (b.then) n += countBlocks(b.then); if (b.else) n += countBlocks(b.else); }
    return n;
  }

  /* ---------- the Python preview (Inventors) ---------- */
  const PY_NAMES = { walk: (b) => "walk_" + (b.dir || "right") + "()", jump: (b) => "jump(\"" + (b.dir || "right") + "\")", fly: (b) => "fly_up(" + (b.feet || 1) + ")",
    rocket: () => "rocket_burst()", mode: (b) => b.mode + "_on()", stairs: () => "climb_stairs()", ladder: (b) => "climb_ladder_" + (b.dir || "up") + "()",
    grab: () => "grab_switch()", magnet: (b) => "magnet_" + (b.on ? "on" : "off") + "()", shrink: (b) => (b.on ? "shrink" : "grow") + "()",
    glide: () => "glide()", push: () => "push()", pull: () => "pull()", float: (b) => "float_" + (b.on ? "on" : "off") + "()", scan: () => "scan()",
    wait: (b) => "wait(" + (b.ticks || 1) + ")", call: (b) => (b.name || "my_block") + "()" };
  /** Read-only Python for the blocks, one line per block, with the block id for each line (to highlight the running one). */
  function toPython(program) {
    const lines = [];
    const emit = (blocks, ind) => {
      if (!blocks || !blocks.length) { lines.push({ text: ind + "pass", id: null }); return; }
      for (const b of blocks) {
        if (b.type === "repeat") { lines.push({ text: ind + "for i in range(" + (b.times | 0) + "):", id: b.id }); emit(b.body, ind + "    "); }
        else if (b.type === "repeat_until") { lines.push({ text: ind + "while not " + b.cond + "():", id: b.id }); emit(b.body, ind + "    "); }
        else if (b.type === "if") { lines.push({ text: ind + "if " + b.cond + "():", id: b.id }); emit(b.then, ind + "    "); if (b.else && b.else.length) { lines.push({ text: ind + "else:", id: b.id }); emit(b.else, ind + "    "); } }
        else lines.push({ text: ind + (PY_NAMES[b.type] ? PY_NAMES[b.type](b) : b.type + "()"), id: b.id });
      }
    };
    for (const name of Object.keys((program && program.myBlocks) || {})) { lines.push({ text: "def " + name + "():", id: null }); emit(program.myBlocks[name], "    "); lines.push({ text: "", id: null }); }
    emit(program && program.main, "");
    return lines;
  }

  root.BoltCourse = { World, perform, run, runAll, countBlocks, toPython, KidFriendlyError,
    MAX_STEPS, DEFAULT_MAX_LOOPS, MAX_CALL_DEPTH, BATTERY_FULL, JUMP_FT, FLY_MAX,
    sampleAt, onSurface, PHYSICS: { HZ, HW, BH, JUMP_RISE, JUMP_REACH, jump: JUMP, AIRBORNE_OK: ["fly", "hover", "drift", "descend", "climb"] } };
})(typeof window !== "undefined" ? window : globalThis);
