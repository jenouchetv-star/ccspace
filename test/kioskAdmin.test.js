// Admin -> Kiosks and QR-scan counting in index.html (game kiosk; owner, 2026-12-17). Each restaurant's kiosk: on/off,
// All games or Free games only ("make sure to add a toggle from all games to free games only"), its embed code with
// Copy, "Share this code" (the owner presses Yes, send it), and plays / QR scans / emails.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const index = readFileSync(new URL("../index.html", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const fnBody = (name) => {
  const i = index.search(new RegExp("(?:async )?function " + name + "\\("));
  expect(i, name).toBeGreaterThan(-1);
  let depth = 0;
  for (let k = index.indexOf("{", i); k < index.length; k++){
    if (index[k] === "{") depth++; else if (index[k] === "}" && --depth === 0) return index.slice(i, k + 1);
  }
  return "";
};
const kioskScanParams = new Function(fnBody("kioskScanParams") + "\nreturn kioskScanParams;")();

describe("Admin -> Kiosks", () => {
  it("is an admin-only collection with its own page, right after Card requests", () => {
    expect(index).toMatch(/const ADMIN_ONLY_COLLECTIONS = \[[^\]]*"kiosks"/);
    expect(index).toMatch(/\{ hash:"#\/admin\/card-requests"[^\n]*\n\s*\{ hash:"#\/admin\/kiosks",\s*label:"Kiosks",\s*icon:"tablet",\s*col:"kiosks" \}/);
    expect(index).toMatch(/else if \(section === "kiosks"\) body = adminKiosks\(\);/);
  });
  it("shows each restaurant's switches, embed code, sharing and counts", () => {
    const page = fnBody("adminKiosks") + fnBody("adminKioskCard") + fnBody("loadKioskCounts");
    for (const w of ["Kiosks", "Add a restaurant", "Copy", "Share this code", "Plays", "QR scans", "Emails", "Last 30 days", "All time",
      "All games", "Free games only", "Turn off", "Turn on"]) expect(page).toContain(w);
    expect(page).toContain('sb.rpc("kiosk_counts")');
    expect(page).toContain("KioskLib.embedCode(");
    expect(index.match(/<iframe src="https:\/\/www\.chikescreativespace\.com\/kiosk/g)).toBeNull();   // the code comes from KioskLib only
  });
  it("saves a new restaurant with a checked, unused code", () => {
    const add = index.slice(index.indexOf('if (act === "kiosk-add-save")'), index.indexOf('if (act === "kiosk-share-yes")'));
    expect(add).toContain("KioskLib.isCode(code)");
    expect(add).toMatch(/db\.find\("kiosks", "kiosk-" \+ code\)/);
    expect(add).toMatch(/db\.add\("kiosks", \{ id: "kiosk-" \+ code, name: name, code: code, on: true, show: "all", sharedLog: \[\] \}\)/);
  });
  it("switches a kiosk on or off, and between All games and Free games only", () => {
    expect(index).toMatch(/"kiosk-toggle": \(el\) => \{[^}]*db\.update\("kiosks", el\.getAttribute\("data-id"\), \{ on: el\.getAttribute\("data-on"\) === "1" \}\)/);
    expect(index).toMatch(/"kiosk-show": \(el\) => \{[^}]*db\.update\("kiosks", el\.getAttribute\("data-id"\), \{ show: el\.getAttribute\("data-show"\) === "free" \? "free" : "all" \}\)/);
  });
  it("shares the code only when the owner presses Yes, send it", () => {
    expect(fnBody("openKioskShare")).toContain("Yes, send it");
    const send = index.slice(index.indexOf('if (act === "kiosk-share-yes")'));
    expect(send.slice(0, 1500)).toMatch(/sb\.functions\.invoke\("kiosk", \{ body: \{ action: "share", code: code, to: to, note: note \} \}\)/);
  });
});

describe("QR scans from a kiosk", () => {
  it("reads the kiosk code from a scanned link, and keeps the rest of the address", () => {
    expect(kioskScanParams("?k=joes-diner&from=qr&x=1")).toEqual({ code: "joes-diner", rest: "?x=1" });
    expect(kioskScanParams("?from=qr&k=joes-diner")).toEqual({ code: "joes-diner", rest: "" });
    expect(kioskScanParams("?k=joes-diner")).toBeNull();
    expect(kioskScanParams("?k=Bad Code&from=qr")).toBeNull();
    expect(kioskScanParams("")).toBeNull();
  });
  it("counts the scan once and takes k and from out of the address bar", () => {
    const log = fnBody("logKioskScan");
    expect(log).toContain("history.replaceState(");
    expect(log).toMatch(/sb\.functions\.invoke\("kiosk", \{ body: \{ action: "event", code: p\.code, kind: "qr", item: location\.pathname \} \}\)/);
    expect(fnBody("boot")).toContain("logKioskScan();");
  });
});
