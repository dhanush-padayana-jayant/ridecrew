"use strict";
/**
 * RideCrew server. Zero dependencies: only Node.js built-ins (>= 18).
 *  - HTTP: static files, room API, media upload/download (with Range support for video)
 *  - WebSocket (RFC 6455, implemented below): live positions, destination, now-playing,
 *    and signalling for WebRTC group voice calls
 * State is in memory. Uploads live on disk under ./uploads and are deleted with the room.
 */
const http = require("http");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, "public");
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, "uploads");
const LIMITS = {
  rooms: 300, members: 12, mediaPerRoom: 60, uploadBytes: 40 * 1024 * 1024,
  wsPayload: 64 * 1024, msgsPerSec: 25, roomIdleMs: 12 * 3600 * 1000,
  offlineKeepMs: 10 * 60 * 1000,
};
const COLORS = ["#ef4444", "#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899",
  "#14b8a6", "#f97316", "#6366f1", "#84cc16", "#06b6d4", "#e11d48"];
const MEDIA_TYPES = {
  "image/jpeg": ["jpg", "image"], "image/png": ["png", "image"], "image/webp": ["webp", "image"],
  "image/gif": ["gif", "image"], "image/heic": ["heic", "image"],
  "video/mp4": ["mp4", "video"], "video/webm": ["webm", "video"], "video/quicktime": ["mov", "video"],
};
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".png": "image/png",
  ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".ico": "image/x-icon",
  ".jpg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".heic": "image/heic",
  ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime",
};
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** @type {Map<string, any>} */
const rooms = new Map();

// ---------- helpers ----------
const clean = (s, max) =>
  String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, max);
const isNum = (v, lo, hi) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const newCode = () => {
  for (;;) {
    let c = "";
    for (let i = 0; i < 6; i++) c += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
    if (!rooms.has(c)) return c;
  }
};
const validDest = (d) =>
  d && isNum(d.lat, -90, 90) && isNum(d.lng, -180, 180)
    ? { lat: d.lat, lng: d.lng, label: clean(d.label, 120) } : null;

function createRoom(name, dest) {
  if (rooms.size >= LIMITS.rooms) return null;
  const code = newCode();
  const room = {
    code, name: clean(name, 40) || "Ride", dest: validDest(dest), created: Date.now(),
    lastActive: Date.now(), members: new Map(), media: [], call: new Set(),
  };
  rooms.set(code, room);
  return room;
}

const publicMember = (m) => ({
  id: m.pid, name: m.name, color: m.color, online: !!m.ws, song: m.song, pos: m.pos,
});
const publicRoom = (r) => ({ code: r.code, name: r.name, dest: r.dest });

function send(ws, obj) {
  if (ws && ws.writable && !ws.destroyed) ws.sendText(JSON.stringify(obj));
}
function broadcast(room, obj, exceptPid) {
  const data = JSON.stringify(obj);
  for (const m of room.members.values()) {
    if (m.ws && m.pid !== exceptPid && m.ws.writable) m.ws.sendText(data);
  }
}

function removeFromCall(room, pid) {
  if (room.call.delete(pid)) broadcast(room, { t: "call", members: [...room.call] });
}

function dropRoom(room) {
  rooms.delete(room.code);
  for (const m of room.members.values()) if (m.ws) m.ws.end();
  fs.rm(path.join(UPLOAD_DIR, room.code), { recursive: true, force: true }, () => {});
}

setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    for (const [cid, m] of room.members) {
      if (!m.ws && now - m.lastSeen > LIMITS.offlineKeepMs) {
        room.members.delete(cid);
        broadcast(room, { t: "left", id: m.pid });
      }
    }
    const anyone = [...room.members.values()].some((m) => m.ws);
    if (!anyone && now - room.lastActive > LIMITS.roomIdleMs) dropRoom(room);
  }
}, 60 * 1000).unref();

// ---------- WebSocket (RFC 6455, minimal) ----------
function acceptUpgrade(req, socket) {
  const key = req.headers["sec-websocket-key"];
  if (!key || (req.headers.upgrade || "").toLowerCase() !== "websocket") {
    socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
    return null;
  }
  const accept = crypto.createHash("sha1")
    .update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
  socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`);
  socket.setNoDelay(true);
  socket.sendText = (str) => socket.write(encodeFrame(0x1, Buffer.from(str)));
  return socket;
}

function encodeFrame(opcode, payload) {
  const len = payload.length;
  let header;
  if (len < 126) header = Buffer.from([0x80 | opcode, len]);
  else if (len < 65536) { header = Buffer.alloc(4); header[0] = 0x80 | opcode; header[1] = 126; header.writeUInt16BE(len, 2); }
  else { header = Buffer.alloc(10); header[0] = 0x80 | opcode; header[1] = 127; header.writeBigUInt64BE(BigInt(len), 2); }
  return Buffer.concat([header, payload]);
}

/** Parses client frames from a socket and calls onMessage(text). Handles fragmentation, ping, close. */
function frameReader(socket, onMessage) {
  let buf = Buffer.alloc(0);
  let fragments = [];
  let fragLen = 0;
  socket.on("data", (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      if (buf.length < 2) return;
      const fin = (buf[0] & 0x80) !== 0;
      const opcode = buf[0] & 0x0f;
      const masked = (buf[1] & 0x80) !== 0;
      let len = buf[1] & 0x7f;
      let off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) {
        if (buf.length < 10) return;
        const big = buf.readBigUInt64BE(2);
        if (big > BigInt(LIMITS.wsPayload)) return socket.destroy();
        len = Number(big); off = 10;
      }
      if (!masked || len > LIMITS.wsPayload) return socket.destroy(); // clients must mask
      if (buf.length < off + 4 + len) return;
      const mask = buf.subarray(off, off + 4);
      const data = Buffer.from(buf.subarray(off + 4, off + 4 + len));
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4];
      buf = buf.subarray(off + 4 + len);
      if (opcode === 0x8) { socket.end(encodeFrame(0x8, Buffer.alloc(0))); return; }
      if (opcode === 0x9) { socket.write(encodeFrame(0xa, data)); continue; }
      if (opcode === 0xa) continue;
      if (opcode === 0x1 || opcode === 0x0 || opcode === 0x2) {
        fragLen += data.length;
        if (fragLen > LIMITS.wsPayload) return socket.destroy();
        fragments.push(data);
        if (fin) {
          const msg = Buffer.concat(fragments).toString("utf8");
          fragments = []; fragLen = 0;
          onMessage(msg);
        }
      }
    }
  });
}

function handleSocket(socket) {
  let room = null;
  let me = null;
  let tokens = LIMITS.msgsPerSec;
  const refill = setInterval(() => { tokens = LIMITS.msgsPerSec; }, 1000);
  const pinger = setInterval(() => {
    if (socket.writable) socket.write(encodeFrame(0x9, Buffer.alloc(0)));
  }, 25000);

  frameReader(socket, (text) => {
    if (--tokens < 0) return;
    let msg;
    try { msg = JSON.parse(text); } catch { return; }
    if (!msg || typeof msg.t !== "string") return;

    if (msg.t === "join") {
      if (me) return;
      const r = rooms.get(clean(msg.room, 8).toUpperCase());
      const cid = clean(msg.cid, 64);
      const name = clean(msg.name, 24);
      if (!r || !cid || !name) { send(socket, { t: "error", error: "Room not found or name missing" }); return socket.end(); }
      let m = r.members.get(cid);
      if (!m) {
        if (r.members.size >= LIMITS.members) { send(socket, { t: "error", error: "Room is full" }); return socket.end(); }
        m = { cid, pid: crypto.randomBytes(5).toString("hex"), name, song: "", pos: null,
          color: COLORS[r.members.size % COLORS.length], ws: null, lastSeen: Date.now() };
        r.members.set(cid, m);
      } else {
        m.name = name;
        if (m.ws && m.ws !== socket) m.ws.end(); // newer connection replaces the old one
      }
      m.ws = socket; m.lastSeen = Date.now();
      room = r; me = m; r.lastActive = Date.now();
      send(socket, {
        t: "state", you: m.pid, room: publicRoom(r),
        members: [...r.members.values()].map(publicMember),
        media: r.media, call: [...r.call],
      });
      broadcast(r, { t: "member", member: publicMember(m) }, m.pid);
      return;
    }
    if (!room || !me) return;
    room.lastActive = Date.now(); me.lastSeen = Date.now();

    switch (msg.t) {
      case "pos":
        if (!isNum(msg.lat, -90, 90) || !isNum(msg.lng, -180, 180)) return;
        me.pos = {
          lat: msg.lat, lng: msg.lng, ts: Date.now(),
          heading: isNum(msg.heading, 0, 360) ? msg.heading : null,
          speed: isNum(msg.speed, 0, 200) ? msg.speed : null,
          acc: isNum(msg.acc, 0, 100000) ? msg.acc : null,
        };
        broadcast(room, { t: "pos", id: me.pid, pos: me.pos }, me.pid);
        break;
      case "song":
        me.song = clean(msg.text, 80);
        broadcast(room, { t: "song", id: me.pid, text: me.song });
        break;
      case "dest": {
        const d = msg.dest === null ? null : validDest(msg.dest);
        if (msg.dest !== null && !d) return;
        room.dest = d;
        broadcast(room, { t: "dest", dest: d, by: me.pid });
        break;
      }
      case "stop-sharing":
        me.pos = null;
        broadcast(room, { t: "pos", id: me.pid, pos: null });
        break;
      case "call-join":
        room.call.add(me.pid);
        broadcast(room, { t: "call", members: [...room.call] });
        break;
      case "call-leave":
        removeFromCall(room, me.pid);
        break;
      case "sig": {
        if (!room.call.has(me.pid) || JSON.stringify(msg.data || "").length > 16000) return;
        const target = [...room.members.values()].find((m) => m.pid === msg.to);
        if (target && target.ws && room.call.has(target.pid)) send(target.ws, { t: "sig", from: me.pid, data: msg.data });
        break;
      }
      case "leave":
        room.members.delete(me.cid);
        removeFromCall(room, me.pid);
        broadcast(room, { t: "left", id: me.pid });
        me.ws = null; me = null;
        socket.end();
        break;
    }
  });

  const close = () => {
    clearInterval(refill); clearInterval(pinger);
    if (room && me && me.ws === socket) {
      me.ws = null; me.lastSeen = Date.now();
      removeFromCall(room, me.pid);
      broadcast(room, { t: "presence", id: me.pid, online: false });
    }
  };
  socket.on("close", close);
  socket.on("error", () => socket.destroy());
}

// ---------- HTTP ----------
function json(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(obj));
}
function readJson(req, max = 4096) {
  return new Promise((resolve, reject) => {
    let size = 0; const parts = [];
    req.on("data", (c) => { size += c.length; if (size > max) { reject(new Error("too large")); req.destroy(); } else parts.push(c); });
    req.on("end", () => { try { resolve(JSON.parse(Buffer.concat(parts).toString() || "{}")); } catch (e) { reject(e); } });
    req.on("error", reject);
  });
}

function serveFile(req, res, file, { cacheSeconds = 0 } = {}) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end("Not found"); }
    const type = MIME[path.extname(file).toLowerCase()] || "application/octet-stream";
    const headers = { "Content-Type": type, "Accept-Ranges": "bytes", "X-Content-Type-Options": "nosniff",
      "Cache-Control": cacheSeconds ? `public, max-age=${cacheSeconds}` : "no-cache" };
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
    if (range && (range[1] || range[2])) {
      let start = range[1] ? Number(range[1]) : st.size - Number(range[2]);
      let end = range[1] && range[2] ? Number(range[2]) : st.size - 1;
      start = Math.max(0, start); end = Math.min(end, st.size - 1);
      if (start > end) { res.writeHead(416, { "Content-Range": `bytes */${st.size}` }); return res.end(); }
      res.writeHead(206, { ...headers, "Content-Range": `bytes ${start}-${end}/${st.size}`, "Content-Length": end - start + 1 });
      return fs.createReadStream(file, { start, end }).pipe(res);
    }
    res.writeHead(200, { ...headers, "Content-Length": st.size });
    fs.createReadStream(file).pipe(res);
  });
}

function handleUpload(req, res, room) {
  const cid = clean(req.headers["x-client-id"], 64);
  const member = room.members.get(cid);
  if (!member) return json(res, 403, { error: "Join the room first" });
  const ctype = (req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
  const info = MEDIA_TYPES[ctype];
  if (!info) return json(res, 415, { error: "Only JPG, PNG, WebP, GIF, HEIC, MP4, WebM or MOV files" });
  if (room.media.length >= LIMITS.mediaPerRoom) return json(res, 409, { error: "Room media limit reached" });
  const declared = Number(req.headers["content-length"] || 0);
  if (declared > LIMITS.uploadBytes) return json(res, 413, { error: "File too large (max 40 MB)" });

  const dir = path.join(UPLOAD_DIR, room.code);
  fs.mkdirSync(dir, { recursive: true });
  const id = crypto.randomBytes(8).toString("hex");
  const file = `${id}.${info[0]}`;
  const out = fs.createWriteStream(path.join(dir, file));
  let size = 0, aborted = false;
  req.on("data", (c) => {
    size += c.length;
    if (size > LIMITS.uploadBytes && !aborted) {
      aborted = true; out.destroy(); req.destroy();
      fs.rm(path.join(dir, file), { force: true }, () => {});
    }
  });
  req.pipe(out);
  out.on("finish", () => {
    if (aborted || size === 0) { fs.rm(path.join(dir, file), { force: true }, () => {}); return json(res, 400, { error: "Empty or oversized upload" }); }
    const item = { id, by: member.pid, byName: member.name, kind: info[1], url: `/media/${room.code}/${file}`, ts: Date.now() };
    room.media.push(item);
    room.lastActive = Date.now();
    broadcast(room, { t: "media", item });
    json(res, 201, item);
  });
  out.on("error", () => json(res, 500, { error: "Could not save file" }));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const p = decodeURIComponent(url.pathname);
  res.setHeader("Permissions-Policy", "geolocation=(self), microphone=(self), camera=(self)");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Content-Security-Policy",
    "default-src 'self'; script-src 'self' https://unpkg.com; style-src 'self' 'unsafe-inline' https://unpkg.com; " +
    "img-src 'self' data: blob: https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://unpkg.com; media-src 'self' blob:; " +
    "connect-src 'self' ws: wss: https://nominatim.openstreetmap.org https://router.project-osrm.org; manifest-src 'self'; frame-ancestors 'none'");
  try {
    if (p === "/health") return json(res, 200, { status: "ok", rooms: rooms.size });

    if (req.method === "POST" && p === "/api/rooms") {
      const body = await readJson(req);
      const room = createRoom(body.name, body.dest);
      return room ? json(res, 201, publicRoom(room)) : json(res, 503, { error: "Server is busy, try later" });
    }
    let m = /^\/api\/rooms\/([A-Za-z0-9]{4,8})$/.exec(p);
    if (req.method === "GET" && m) {
      const room = rooms.get(m[1].toUpperCase());
      return room ? json(res, 200, { ...publicRoom(room), riders: room.members.size }) : json(res, 404, { error: "Room not found" });
    }
    m = /^\/api\/rooms\/([A-Za-z0-9]{4,8})\/media$/.exec(p);
    if (req.method === "POST" && m) {
      const room = rooms.get(m[1].toUpperCase());
      return room ? handleUpload(req, res, room) : json(res, 404, { error: "Room not found" });
    }
    m = /^\/media\/([A-Z0-9]{6})\/([a-f0-9]{16}\.[a-z0-9]{3,4})$/.exec(p);
    if (req.method === "GET" && m) return serveFile(req, res, path.join(UPLOAD_DIR, m[1], m[2]), { cacheSeconds: 3600 });

    if (req.method === "GET" || req.method === "HEAD") {
      // /r/CODE opens the app with the code filled in
      const target = /^\/r\/[A-Za-z0-9]{4,8}$/.test(p) ? "/index.html" : p === "/" ? "/index.html" : p;
      const file = path.normalize(path.join(PUBLIC_DIR, target));
      if (!file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(403); return res.end(); }
      return serveFile(req, res, file);
    }
    json(res, 404, { error: "Not found" });
  } catch (e) {
    json(res, 400, { error: "Bad request" });
  }
});

server.on("upgrade", (req, socket) => {
  if (new URL(req.url, "http://x").pathname !== "/ws") return socket.destroy();
  const ws = acceptUpgrade(req, socket);
  if (ws) handleSocket(ws);
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`RideCrew running on http://localhost:${PORT}`));
}
module.exports = { server, rooms, LIMITS };
