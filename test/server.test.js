// Run: node --test test/server.test.js   (needs Node 22+ for the built-in WebSocket client)
const test = require("node:test");
const assert = require("node:assert");
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

process.env.UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "ridecrew-"));
const { server, rooms } = require("../server.js");

let base, wsBase;
test.before(async () => {
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  base = `http://127.0.0.1:${port}`; wsBase = `ws://127.0.0.1:${port}/ws`;
});
test.after(() => { server.close(); server.closeAllConnections?.(); setTimeout(() => process.exit(0), 50).unref(); });

const api = async (method, url, body, headers = {}) => {
  const r = await fetch(base + url, { method, body, headers });
  let data = null; try { data = await r.json(); } catch { /* not json */ }
  return { status: r.status, data };
};

function rider(code, name, cid) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsBase);
    const inbox = []; const waiters = [];
    const deliver = (m) => { const i = waiters.findIndex((w) => w.pred(m)); if (i >= 0) waiters.splice(i, 1)[0].res(m); else inbox.push(m); };
    ws.onmessage = (e) => deliver(JSON.parse(e.data));
    ws.onerror = reject;
    const api = {
      ws, send: (o) => ws.send(JSON.stringify(o)),
      next: (type, ms = 2000) => new Promise((res, rej) => {
        const pred = (m) => m.t === type;
        const i = inbox.findIndex(pred);
        if (i >= 0) return res(inbox.splice(i, 1)[0]);
        const t = setTimeout(() => rej(new Error("timeout waiting for " + type)), ms);
        waiters.push({ pred, res: (m) => { clearTimeout(t); res(m); } });
      }),
    };
    ws.onopen = () => { api.send({ t: "join", room: code, name, cid }); api.next("state").then((s) => resolve({ ...api, state: s })); };
  });
}

test("health and room lifecycle", async () => {
  assert.equal((await api("GET", "/health")).data.status, "ok");
  const c = await api("POST", "/api/rooms", JSON.stringify({ name: "Sunday <b>ride</b>" }));
  assert.equal(c.status, 201);
  assert.match(c.data.code, /^[A-Z2-9]{6}$/);
  assert.equal(c.data.name, "Sunday bride/b"); // < and > are stripped from names
  assert.equal((await api("GET", `/api/rooms/${c.data.code}`)).status, 200);
  assert.equal((await api("GET", "/api/rooms/ZZZZZZ")).status, 404);
});

test("riders see each other's live position, songs and destination", async () => {
  const { data: room } = await api("POST", "/api/rooms", JSON.stringify({ name: "Test" }));
  const a = await rider(room.code, "Asha", "cid-a-0000000001");
  const b = await rider(room.code, "Ravi", "cid-b-0000000002");
  assert.equal(b.state.members.length, 2);
  assert.notEqual(a.state.you, b.state.you);
  await a.next("member");

  a.send({ t: "pos", lat: 12.97, lng: 77.59, speed: 8.5, heading: 90, acc: 5 });
  const p = await b.next("pos");
  assert.equal(p.id, a.state.you);
  assert.equal(p.pos.lat, 12.97);

  a.send({ t: "pos", lat: 999, lng: 0 });            // invalid, must be ignored
  a.send({ t: "pos", lat: "x", lng: 0 });
  a.send({ t: "song", text: "Some song <script>" });
  const s = await b.next("song");
  assert.equal(s.text, "Some song script");           // < and > stripped
  assert.equal(b.state.you !== s.id, true);

  b.send({ t: "dest", dest: { lat: 13.0, lng: 77.6, label: "Nandi Hills" } });
  const d = await a.next("dest");
  assert.equal(d.dest.label, "Nandi Hills");

  const c = await rider(room.code, "Late joiner", "cid-c-0000000003");
  assert.equal(c.state.room.dest.label, "Nandi Hills");
  const asha = c.state.members.find((m) => m.name === "Asha");
  assert.equal(asha.pos.lat, 12.97);                 // newcomer immediately sees last position
  assert.equal(asha.song, "Some song script");
  [a, b, c].forEach((x) => x.ws.close());
});

test("stop-sharing clears the position for others", async () => {
  const { data: room } = await api("POST", "/api/rooms", "{}");
  const a = await rider(room.code, "A", "cid-a-1111111111");
  const b = await rider(room.code, "B", "cid-b-1111111111");
  a.send({ t: "pos", lat: 1, lng: 1 }); await b.next("pos");
  a.send({ t: "stop-sharing" });
  assert.equal((await b.next("pos")).pos, null);
  [a, b].forEach((x) => x.ws.close());
});

test("a room holds at most 12 riders", async () => {
  const { data: room } = await api("POST", "/api/rooms", "{}");
  const riders = [];
  for (let i = 0; i < 12; i++) riders.push(await rider(room.code, "R" + i, `cid-cap-${String(i).padStart(8, "0")}`));
  const extra = new WebSocket(wsBase);
  const err = await new Promise((res) => { extra.onopen = () => extra.send(JSON.stringify({ t: "join", room: room.code, name: "13th", cid: "cid-cap-extra0000" })); extra.onmessage = (e) => res(JSON.parse(e.data)); });
  assert.match(err.error, /full/i);
  riders.forEach((x) => x.ws.close());
});

test("unknown room and reconnect with the same identity", async () => {
  const bad = new WebSocket(wsBase);
  const err = await new Promise((res) => { bad.onopen = () => bad.send(JSON.stringify({ t: "join", room: "NOPE00", name: "x", cid: "cid-x-000000000" })); bad.onmessage = (e) => res(JSON.parse(e.data)); });
  assert.equal(err.t, "error");

  const { data: room } = await api("POST", "/api/rooms", "{}");
  const a = await rider(room.code, "A", "cid-same-00000000");
  const id1 = a.state.you; a.ws.close();
  await new Promise((r) => setTimeout(r, 100));
  const a2 = await rider(room.code, "A", "cid-same-00000000");
  assert.equal(a2.state.you, id1);                    // same rider id after reconnect
  assert.equal(a2.state.members.length, 1);
  a2.ws.close();
});

test("group call signalling reaches only call participants", async () => {
  const { data: room } = await api("POST", "/api/rooms", "{}");
  const a = await rider(room.code, "A", "cid-a-2222222222");
  const b = await rider(room.code, "B", "cid-b-2222222222");
  const c = await rider(room.code, "C", "cid-c-2222222222");
  a.send({ t: "call-join" });
  b.send({ t: "call-join" });
  const roster = await a.next("call"); assert.ok(roster.members.includes(a.state.you));
  // wait until A sees both
  let latest = roster; while (latest.members.length < 2) latest = await a.next("call");
  a.send({ t: "sig", to: b.state.you, data: { sdp: { type: "offer", sdp: "x" } } });
  const sig = await b.next("sig"); assert.equal(sig.from, a.state.you);
  a.send({ t: "sig", to: c.state.you, data: { cand: "nope" } });   // C is not in the call
  await new Promise((r) => setTimeout(r, 150));
  await assert.rejects(c.next("sig", 200));
  b.ws.close();                                                    // drops B from the call
  let after = await a.next("call"); while (after.members.length !== 1) after = await a.next("call");
  assert.deepEqual(after.members, [a.state.you]);
  [a, c].forEach((x) => x.ws.close());
});

test("media upload, listing, range download and validation", async () => {
  const { data: room } = await api("POST", "/api/rooms", "{}");
  const a = await rider(room.code, "Photog", "cid-a-3333333333");
  const bytes = Buffer.from(Array.from({ length: 5000 }, (_, i) => i % 251));
  const up = await api("POST", `/api/rooms/${room.code}/media`, bytes, { "Content-Type": "video/mp4", "X-Client-Id": "cid-a-3333333333" });
  assert.equal(up.status, 201); assert.equal(up.data.kind, "video"); assert.equal(up.data.byName, "Photog");
  const pushed = await a.next("media"); assert.equal(pushed.item.url, up.data.url);

  const full = await fetch(base + up.data.url); assert.equal((await full.arrayBuffer()).byteLength, 5000);
  const part = await fetch(base + up.data.url, { headers: { Range: "bytes=10-19" } });
  assert.equal(part.status, 206); assert.deepEqual(Buffer.from(await part.arrayBuffer()), bytes.subarray(10, 20));

  assert.equal((await api("POST", `/api/rooms/${room.code}/media`, bytes, { "Content-Type": "text/html", "X-Client-Id": "cid-a-3333333333" })).status, 415);
  assert.equal((await api("POST", `/api/rooms/${room.code}/media`, bytes, { "Content-Type": "image/png", "X-Client-Id": "stranger-000000000" })).status, 403);
  const late = await rider(room.code, "Late", "cid-b-3333333333");
  assert.equal(late.state.media.length, 1);
  [a, late].forEach((x) => x.ws.close());
});

test("static files are served and path traversal is blocked", async () => {
  assert.equal((await fetch(base + "/")).status, 200);
  assert.equal((await fetch(base + "/r/ABC123")).status, 200);
  assert.equal((await fetch(base + "/app.js")).status, 200);
  const raw = await new Promise((res) => {
    const r = http.request({ host: "127.0.0.1", port: server.address().port, path: "/..%2f..%2fserver.js", method: "GET" }, (x) => res(x.statusCode));
    r.end();
  });
  assert.ok(raw === 403 || raw === 404);
  assert.equal((await fetch(base + "/media/ABCDEF/../../server.js")).status === 200, false);
});

test("rooms limit members and rate-limit floods without crashing", async () => {
  const { data: room } = await api("POST", "/api/rooms", "{}");
  const a = await rider(room.code, "Flood", "cid-a-4444444444");
  for (let i = 0; i < 500; i++) a.send({ t: "pos", lat: 1, lng: 1 });
  a.send({ t: "garbage" }); a.ws.send("not json");
  await new Promise((r) => setTimeout(r, 200));
  assert.equal((await api("GET", "/health")).status, 200);
  a.ws.close();
});
