// Ribbon Road new look: cars of the same model share their merged and far shapes, and a swapped-out car gives its
// shapes back (review of 3D kit phase 1, 2026-12-26).
import { describe, it, expect, vi } from "vitest";

vi.mock("three", async () => await import("../assets/vendor/three/0.160.0/three.module.min.js"));
const THREE = await import("../assets/vendor/three/0.160.0/three.module.min.js");
const { mergeCarParts, buildFar, releaseCar, sharedCount } = await import("../games/ribbon-road/js/cars.js");

/* a small stand-in car: a painted body, a grey bumper and a tail lamp, made from shared shapes like a cloned model */
const box = new THREE.BoxGeometry(4, 1, 2), bump = new THREE.BoxGeometry(0.3, 0.4, 2), lampG = new THREE.BoxGeometry(0.1, 0.2, 0.4);
function standIn() {
  const tilt = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ name: "Paint_Body", color: "#ffffff" });
  const grey = new THREE.MeshStandardMaterial({ name: "Trim", color: "#444444", roughness: 0.6 });
  const tail = new THREE.MeshStandardMaterial({ name: "Lamp_Red", color: "#aa0000" });
  const a = new THREE.Mesh(box, paint), b = new THREE.Mesh(bump, grey), c = new THREE.Mesh(lampG, tail);
  b.position.x = 2.1; c.position.set(-2.05, 0.2, 0.6);
  tilt.add(a, b, c);
  return { tilt, paint: [paint], rims: [], calipers: [], leds: [], glass: [], tails: [tail], heads: [], wheels: [], id: "test", held: [] };
}
const geos = (tilt) => { const s = new Set(); tilt.traverse((o) => { if (o.isMesh && o.geometry.attributes.position && o.geometry.attributes.position.count) s.add(o.geometry); }); return s; };

describe("car shapes are shared and given back", () => {
  it("two cars of one model share their merged shapes", () => {
    const one = standIn(), two = standIn();
    mergeCarParts(one.tilt, [], new Set([...one.paint, ...one.tails]), new Set(), "test|body", one.held);
    mergeCarParts(two.tilt, [], new Set([...two.paint, ...two.tails]), new Set(), "test|body", two.held);
    const g1 = geos(one.tilt), g2 = geos(two.tilt);
    expect([...g1].every((g) => g2.has(g))).toBe(true);
    releaseCar(one); releaseCar(two);
  });

  it("far shapes are shared between paints, and the far car keeps the live paint", () => {
    const one = standIn(), two = standIn();
    one.paint[0].color.set("#C8323C"); two.paint[0].color.set("#2E8B57");
    const f1 = buildFar(one), f2 = buildFar(two);
    const s1 = new Set(f1.children.map((m) => m.geometry));
    expect(f2.children.every((m) => s1.has(m.geometry))).toBe(true);
    expect(f1.children.some((m) => m.material === one.paint[0])).toBe(true);
    one.far = f1; two.far = f2;
    releaseCar(one); releaseCar(two);
  });

  it("a car that is swapped out gives its shapes back, and they are freed when no car uses them", () => {
    const start = sharedCount();
    const one = standIn(), two = standIn();
    mergeCarParts(one.tilt, [], new Set([...one.paint, ...one.tails]), new Set(), "test|body", one.held);
    mergeCarParts(two.tilt, [], new Set([...two.paint, ...two.tails]), new Set(), "test|body", two.held);
    one.far = buildFar(one); two.far = buildFar(two);
    const used = [...geos(one.tilt)], freed = new Set();
    for (const g of used) g.addEventListener("dispose", () => freed.add(g));
    releaseCar(one);
    expect(freed.size).toBe(0);            /* the other car still uses them */
    releaseCar(two);
    expect(freed.size).toBe(used.length);
    expect(sharedCount()).toBe(start);
  });
});
