const test = require("node:test");
const assert = require("node:assert");
const R = require("../public/items.js");

test("catalog: five starter items per slot, every unlock exists, one new item per ride", () => {
  for (const s of R.SLOTS) assert.ok(R.ITEMS[s.id].length >= R.STARTERS, s.id);
  assert.strictEqual(R.SLOTS.length, 5);
  R.UNLOCKS.forEach(([slot, id], i) => { assert.ok(R.find(slot, id), `${slot}/${id}`); assert.strictEqual(R.unlockRide(slot, id), i + 1); });
  assert.strictEqual(new Set(R.UNLOCKS.map((u) => u.join("/"))).size, R.UNLOCKS.length, "no duplicates");
  for (const s of R.SLOTS) for (const it of R.ITEMS[s.id]) assert.ok(R.unlockRide(s.id, it.id) >= 0, `${s.id}/${it.id} is reachable`);
  for (const s of R.SLOTS) R.ITEMS[s.id].slice(0, R.STARTERS).forEach((it) => assert.strictEqual(R.unlockRide(s.id, it.id), 0));
});

test("validateLook enforces unlocks and cleans the plate; the default look is valid with no rides", () => {
  assert.ok(R.validateLook(R.DEFAULT_LOOK, 0).look);
  assert.match(R.validateLook({ ...R.DEFAULT_LOOK, paint: "neon" }, 0).error, /locked/);
  assert.ok(R.validateLook({ ...R.DEFAULT_LOOK, paint: "neon" }, 1).look);
  assert.strictEqual(R.validateLook({ ...R.DEFAULT_LOOK, plateText: "  ab<1>2  x" }, 0).look.plateText, "AB12 X");
  assert.strictEqual(R.validateLook({ ...R.DEFAULT_LOOK, plateText: "" }, 0).look.plateText, R.DEFAULT_LOOK.plateText);
});

test("riderSvg produces an svg for every item and escapes the plate text", () => {
  for (const s of R.SLOTS) for (const it of R.ITEMS[s.id]) assert.match(R.riderSvg({ [s.id]: it.id }), /^<svg[\s\S]*<\/svg>$/);
  assert.ok(!R.riderSvg({ plateText: '<script>"x"' }).includes("<script>"));
});

test("plate text allows a full 13-character registration and trims anything longer", () => {
  assert.strictEqual(R.cleanPlate("ka 01 ab 1234"), "KA 01 AB 1234");
  assert.strictEqual(R.cleanPlate("KA01.AB-1234567890"), "KA01.AB-12345");
});
