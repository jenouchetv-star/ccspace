// CCS 3D kit: the ?look=new and ?perf=1 switches, read by the kit and passed into sealed games by the site.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { readFlags } from "../games/kit3d/flags.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const body = (name) => html.split("function " + name + "(")[1].split("\nfunction ")[0];
const withFlags = new Function("return function withFlags(" + body("withFlags"))();

describe("3D kit flags", () => {
  it("reads flags from CCS_FLAGS first, then the address", () => {
    expect(readFlags({ CCS_FLAGS: { look: "new" }, location: { search: "" } })).toEqual({ look: "new", perf: false });
    expect(readFlags({ location: { search: "?look=new&perf=1" } })).toEqual({ look: "new", perf: true });
    expect(readFlags({ location: { search: "?look=old" } })).toEqual({ look: "old", perf: false });
    expect(readFlags({ location: { search: "" } })).toEqual({ look: "new", perf: false });   // on for everyone (owner, 2026-12-27)
    expect(readFlags({ CCS_FLAGS: { perf: true }, location: { search: "" } })).toEqual({ look: "new", perf: true });
    expect(readFlags({ CCS_FLAGS: { look: "old" }, location: { search: "" } })).toEqual({ look: "old", perf: false });
  });
  it("withFlags adds nothing without flags and strips a stale tag", () => {
    const page = "<!doctype html><html><head><title>x</title></head></html>";
    expect(withFlags(page, "")).toBe(page);
    expect(withFlags(page, "?look=new")).toContain('<head><script>window.CCS_FLAGS={"look":"new"};</script>');
    expect(withFlags(page, "?look=new&perf=1")).toContain('window.CCS_FLAGS={"look":"new","perf":true};');
    expect(withFlags(withFlags(page, "?look=new&perf=1"), "")).toBe(page);
  });
  it("the sealed game gets both settings", () => {
    expect(html).toMatch(/srcdoc: withFlags\(withSound\(g\.srcdoc, siteSoundOn\(\)\), location\.search\)/);
  });
});
