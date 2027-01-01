// Art Space "Bring in a drawing" keeps only the lines (owner, 2026-12-31): the photo becomes line art on the device and
// only that is stored in the picture, so the original photo is never saved or sent to the cloud.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../assets/apps/art-studio.html", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const body = (name) => "function " + name + "(" + html.split("function " + name + "(")[1].split("\nfunction ")[0];
const ink = html.match(/const LINE_INK = \[[^\]]+\];/)[0];
const { lineArt, LINE_INK } = new Function(ink + "\n" + body("lineArt") + "\nreturn { lineArt, LINE_INK };")();

/* a fake photo: paper lit unevenly (bright on the left, a shadow on the right), a dark pen line and a pale pencil line,
   and a colored patch of "something else" in the corner */
function photo(w, h){
  const a = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){
    const q = (y * w + x) * 4, paper = 235 - Math.round(70 * x / w);   // a soft shadow across the page
    let r = paper, g = paper - 4, b = paper - 10;
    if (Math.abs(x - 40) <= 1) { r = 30; g = 30; b = 40; }                       // pen line
    if (Math.abs(y - 60) <= 1) { r = paper - 45; g = paper - 45; b = paper - 45; } // pencil line, in the shadow too
    if (x > 150 && y > 100) { r = 200; g = 120; b = 90; }                         // a colored patch (skin, a toy...)
    a[q] = r; a[q + 1] = g; a[q + 2] = b; a[q + 3] = 255;
  }
  return a;
}
const W = 180, H = 120;
const src = photo(W, H), art = lineArt(src, W, H);
const alpha = (x, y) => art.data[(y * W + x) * 4 + 3];

describe("Art Space: a brought-in photo becomes line art on the device", () => {
  it("keeps the pen line dark and the pencil line, even in the shadow", () => {
    expect(alpha(40, 20)).toBeGreaterThan(200);
    expect(alpha(20, 60)).toBeGreaterThan(120);
    expect(alpha(130, 60)).toBeGreaterThan(120);   // pencil in the darker part of the page
  });
  it("turns the paper clear, lit or shaded", () => {
    expect(alpha(10, 10)).toBe(0);
    expect(alpha(120, 30)).toBe(0);
    expect(alpha(175, 10)).toBe(0);
  });
  it("keeps no color from the photo: every pixel is the same pencil ink, only its strength changes", () => {
    for (let q = 0; q < art.data.length; q += 4){
      expect(art.data[q]).toBe(LINE_INK[0]); expect(art.data[q + 1]).toBe(LINE_INK[1]); expect(art.data[q + 2]).toBe(LINE_INK[2]);
    }
    expect(alpha(170, 115)).toBe(0);   // the inside of the colored patch is gone
  });
  it("counts the line pixels, so a photo with no lines can be turned away", () => {
    expect(art.count).toBeGreaterThan(0);
    const blank = new Uint8ClampedArray(W * H * 4).fill(240);
    expect(lineArt(blank, W, H).count).toBe(0);
  });
  it("doesn't change the photo it was given (the caller wipes it)", () => {
    expect(src[(20 * W + 40) * 4]).toBe(30);
  });
});

describe("Art Space: only the line art is stored", () => {
  const load = body("loadDrawing");
  it("the import stores a PNG of the line art, never the photo", () => {
    expect(load).toContain("art = lineArt(px.data, W, H)");
    expect(load).toContain("px.data.fill(0); x.clearRect(0, 0, c.width, c.height);");
    expect(load.indexOf("x.clearRect(0, 0, c.width, c.height);")).toBeLessThan(load.indexOf("c.toDataURL("));
    expect(load).toContain('const src = c.toDataURL("image/png");');
    expect(load).not.toContain('toDataURL("image/jpeg"');
    expect(load).toContain("lines:true");
  });
  it("swapping the drawing also keeps only line art", () => {
    expect(load).toContain("Object.assign(old, { src, iw:W, ih:H, h: old.w * H / W, lines:true, paper:true });");
  });
  it("the saved picture keeps the lines flag, and a lines layer is always see-through", () => {
    expect(html).toContain("paper:!!l.lines || l.paper !== false, lines:!!l.lines");
  });
  it("line-art layers have no 'show the paper' switch, and the import says to photograph the paper only", () => {
    expect(html).toContain('(o.lines ? "" : sect("Paper"');
    expect(html).toContain("Take the photo of the paper only.");
  });
  it("the cloud copy still leaves out the trace picture and the owner", () => {
    expect(html).toContain("const forCloud = p => { const k = Object.assign({}, p); delete k.trace; delete k.owner; return k; };");
  });
});
