import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PLACES, isHere, projectHref, projectHere } from "../places.ts";

const at = (path: string) => { const [pathname, query] = path.split("?"); return PLACES.filter((p) => isHere(p, pathname, new URLSearchParams(query))).map((p) => p.id); };

describe("places", () => {
  it("knows one current place for each address", () => {
    assert.deepEqual(at("/dashboard"), ["home"]);
    assert.deepEqual(at("/dashboard/optimization"), ["studio"]);
    assert.deepEqual(at("/dashboard/history?id=5"), ["history"]);
    assert.deepEqual(at("/dashboard/analytics?view=trends"), ["analytics"]);
    assert.deepEqual(at("/dashboard/billing?status=succeeded"), ["billing"]);
    assert.deepEqual(at("/dashboard/unknown"), []);
  });

  it("tells the prompt library from a project on the same page", () => {
    assert.deepEqual(at("/dashboard/library"), ["library"]);
    assert.deepEqual(at("/dashboard/library?id=3"), ["library"]);
    assert.deepEqual(at("/dashboard/library?project=p1"), ["context"]);
  });

  it("a project is current for its own id only", () => {
    const params = new URLSearchParams("project=p1&note=n2");
    assert.equal(projectHere("p1", "/dashboard/library", params), true);
    assert.equal(projectHere("p2", "/dashboard/library", params), false);
    assert.equal(projectHere("p1", "/dashboard/history", params), false);
    assert.equal(projectHere(null, "/dashboard/library", new URLSearchParams("project=general")), true);
    assert.equal(projectHref(null), "/dashboard/library?project=general");
    assert.equal(projectHref("a b"), "/dashboard/library?project=a%20b");
  });

  it("is the only list: sidebar, phone and account menu get their pages from it", () => {
    const inside = (where: "sidebar" | "phone" | "account") => PLACES.filter((p) => p.in.includes(where)).map((p) => p.label);
    assert.deepEqual(inside("sidebar"), ["Home", "Studio", "History", "Library", "Analytics"]);
    assert.deepEqual(inside("phone"), ["Home", "History", "Library", "Context"]);
    assert.deepEqual(inside("account"), ["Settings", "Plans and billing", "Help"]);
  });
});
