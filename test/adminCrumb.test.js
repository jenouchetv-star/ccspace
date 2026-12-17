// The admin breadcrumb names the menu group too, so it matches the navigation (owner, 2026-12-17:
// "It should be Admin: Newsletter/ Subscribers").
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const navSrc = html.split("const ADMIN_NAV = [")[1].split("\n];")[0];
const ADMIN_NAV = new Function("return [" + navSrc + "\n];")();
const groupSrc = html.slice(html.indexOf("function adminNavGroup("), html.indexOf("\n}\n", html.indexOf("function adminNavGroup(")) + 2);
const adminNavGroup = new Function("ADMIN_NAV", groupSrc + "\nreturn adminNavGroup;")(ADMIN_NAV);

describe("admin breadcrumb", () => {
  it("finds the group a page sits under in the menu", () => {
    expect(adminNavGroup("#/admin/subscribers")).toBe("Newsletter");
    expect(adminNavGroup("#/admin/kiosks")).toBe("Kiosks");
    expect(adminNavGroup("#/admin/games")).toBe("Content");
    expect(adminNavGroup("#/admin/revenue")).toBe("Business");
    expect(adminNavGroup("#/admin")).toBe("");          // Dashboard sits above every group
    expect(adminNavGroup("#/admin/nowhere")).toBe("");
  });
  it("shows Admin / group / page in the top bar", () => {
    expect(html).toContain(`'<div class="admin-topbar__crumb">Admin<span aria-hidden="true">/</span>'`);
    expect(html).toMatch(/const crumbGroup = current\.hash \? adminNavGroup\(current\.hash\) : "";/);
    expect(html).toContain(`(crumbGroup ? E(crumbGroup) + '<span aria-hidden="true">/</span>' : '')`);
  });
});
