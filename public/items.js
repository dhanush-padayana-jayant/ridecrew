"use strict";
/**
 * Character catalog and renderer, shared by the server (validation, unlock rules) and the browser (drawing).
 * Each slot starts with 5 items. Every finished ride unlocks the next item of UNLOCKS, in order.
 */
(function (root) {
  const SLOTS = [
    { id: "bike", label: "Bike", icon: "🏍️" },
    { id: "paint", label: "Paint", icon: "🎨" },
    { id: "helmet", label: "Helmet", icon: "⛑️" },
    { id: "jacket", label: "Jacket", icon: "🧥" },
    { id: "plate", label: "Plate", icon: "🔢" },
  ];

  // bike p: wr wheel radius, wb wheelbase, seat height above the axle line, bar handlebar height above the seat,
  //         th tank height, tl tank length, lean rider lean, fair fairing, scoot scooter body, long long front fork
  // Body styles the extra bikes are drawn from. The brand names are labels only: bikes are drawn as generic body styles, not replicas of real models.
  const BODY = {
    commuter: { wr: 27, wb: 118, seat: 40, bar: 30, th: 14, tl: 46, lean: 10 },
    sport: { wr: 27, wb: 112, seat: 44, bar: 18, th: 20, tl: 52, lean: 26, fair: true },
    super: { wr: 27, wb: 114, seat: 45, bar: 16, th: 22, tl: 56, lean: 30, fair: true },
    naked: { wr: 27, wb: 114, seat: 42, bar: 24, th: 18, tl: 46, lean: 14 },
    cafe: { wr: 28, wb: 120, seat: 42, bar: 14, th: 19, tl: 50, lean: 24 },
    retro: { wr: 29, wb: 122, seat: 38, bar: 30, th: 17, tl: 48, lean: 6 },
    cruiser: { wr: 29, wb: 136, seat: 30, bar: 38, th: 18, tl: 52, lean: -2, long: true },
    chopper: { wr: 30, wb: 150, seat: 26, bar: 42, th: 14, tl: 40, lean: -8, long: true },
    adv: { wr: 33, wb: 130, seat: 56, bar: 36, th: 22, tl: 54, lean: 6, fair: true },
    tourer: { wr: 29, wb: 140, seat: 36, bar: 36, th: 20, tl: 56, lean: 2, fair: true, tour: true },
    scrambler: { wr: 32, wb: 124, seat: 50, bar: 34, th: 17, tl: 44, lean: 8 },
    dirt: { wr: 33, wb: 128, seat: 58, bar: 40, th: 16, tl: 40, lean: 6, dirt: true },
    scooter: { wr: 21, wb: 104, seat: 38, bar: 36, th: 0, tl: 0, lean: 2, scoot: true },
  };
  const NEW_BIKES = [
    ["Royal Enfield", "Classic 350", "retro"], ["Royal Enfield", "Hunter 350", "naked"], ["Royal Enfield", "Himalayan", "adv"], ["Royal Enfield", "Interceptor 650", "cafe"],
    ["KTM", "390 Duke", "naked"], ["KTM", "RC 390", "sport"], ["KTM", "390 Adventure", "adv"], ["KTM", "450 Rally", "dirt"],
    ["Yamaha", "R15", "sport"], ["Yamaha", "MT-15", "naked"], ["Yamaha", "FZ", "commuter"], ["Yamaha", "R1", "super"],
    ["Honda", "Activa", "scooter"], ["Honda", "CB350", "retro"], ["Honda", "CBR650R", "sport"], ["Honda", "Africa Twin", "adv"],
    ["Bajaj", "Pulsar NS200", "naked"], ["Bajaj", "Dominar 400", "tourer"],
    ["TVS", "Apache RTR 160", "naked"], ["TVS", "Jupiter", "scooter"],
    ["Kawasaki", "Ninja 300", "sport"], ["Kawasaki", "Ninja ZX-10R", "super"], ["Kawasaki", "Z900", "naked"], ["Kawasaki", "Versys 650", "tourer"],
    ["Ducati", "Panigale V4", "super"], ["Ducati", "Monster", "naked"], ["Ducati", "Scrambler Icon", "retro"], ["Ducati", "DesertX", "adv"],
    ["BMW Motorrad", "R 1250 GS", "adv"], ["BMW Motorrad", "S 1000 RR", "super"], ["BMW Motorrad", "R 18", "cruiser"],
    ["Harley-Davidson", "Iron 883", "cruiser"], ["Harley-Davidson", "Fat Boy", "chopper"], ["Harley-Davidson", "Road King", "tourer"],
    ["Triumph", "Speed Twin", "cafe"], ["Triumph", "Street Triple", "naked"], ["Triumph", "Tiger 900", "adv"],
    ["Suzuki", "Hayabusa", "super"], ["Suzuki", "Gixxer SF", "sport"], ["Suzuki", "Access 125", "scooter"],
    ["Vespa", "Primavera", "scooter"], ["Hero", "Splendor", "commuter"], ["Yezdi", "Roadster", "retro"],
    // the rest of the Royal Enfield range
    ["Royal Enfield", "Bullet 350", "retro"], ["Royal Enfield", "Meteor 350", "cruiser"], ["Royal Enfield", "Goan Classic 350", "cruiser"],
    ["Royal Enfield", "Scram 411", "scrambler"], ["Royal Enfield", "Scram 440", "scrambler"], ["Royal Enfield", "Guerrilla 450", "naked"],
    ["Royal Enfield", "Continental GT 650", "cafe"], ["Royal Enfield", "Super Meteor 650", "cruiser"], ["Royal Enfield", "Shotgun 650", "cruiser"],
    ["Royal Enfield", "Bear 650", "scrambler"], ["Royal Enfield", "Classic 650", "retro"], ["Royal Enfield", "Bullet 650", "retro"],
  ].map(([brand, model, body]) => ({ id: (brand + "-" + model).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), brand, name: model, p: BODY[body] }));

  const ITEMS = {
    bike: [
      { id: "commuter", name: "Commuter", p: { wr: 27, wb: 118, seat: 40, bar: 30, th: 14, tl: 46, lean: 10 } },
      { id: "sport", name: "Sport", p: { wr: 27, wb: 112, seat: 44, bar: 18, th: 20, tl: 52, lean: 26, fair: true } },
      { id: "cruiser", name: "Cruiser", p: { wr: 29, wb: 136, seat: 30, bar: 38, th: 18, tl: 52, lean: -2, long: true } },
      { id: "scrambler", name: "Scrambler", p: { wr: 32, wb: 124, seat: 50, bar: 34, th: 17, tl: 44, lean: 8 } },
      { id: "scooter", name: "Scooter", p: { wr: 21, wb: 104, seat: 38, bar: 36, th: 0, tl: 0, lean: 2, scoot: true } },
      { id: "cafe", name: "Cafe racer", p: { wr: 28, wb: 120, seat: 42, bar: 14, th: 19, tl: 50, lean: 24 } },
      { id: "adventure", name: "Adventure", p: { wr: 33, wb: 130, seat: 56, bar: 36, th: 22, tl: 54, lean: 6, fair: true } },
      { id: "superbike", name: "Superbike", p: { wr: 27, wb: 114, seat: 45, bar: 16, th: 22, tl: 56, lean: 30, fair: true } },
      ...NEW_BIKES,
    ],
    paint: [
      { id: "orange", name: "Sunset orange", p: { c: "#f97316" } },
      { id: "blue", name: "Ocean blue", p: { c: "#2563eb" } },
      { id: "red", name: "Racing red", p: { c: "#dc2626" } },
      { id: "black", name: "Matte black", p: { c: "#1f2937" } },
      { id: "white", name: "Pearl white", p: { c: "#e5e7eb" } },
      { id: "neon", name: "Neon lime", p: { c: "#84cc16" } },
      { id: "gold", name: "Gold", p: { c: "#d4a017", c2: "#fde68a" } },
      { id: "chrome", name: "Chrome", p: { c: "#9ca3af", c2: "#f3f4f6" } },
      { id: "flame", name: "Flame", p: { c: "#ea580c", c2: "#fbbf24", stripe: "#fde047" } },
      { id: "candy", name: "Candy red", p: { c: "#be123c", c2: "#fb7185" } },
      { id: "midnight", name: "Midnight blue", p: { c: "#1e3a8a", c2: "#0f172a" } },
      { id: "teal", name: "Teal", p: { c: "#0d9488" } },
      { id: "violet", name: "Violet", p: { c: "#7c3aed" } },
      { id: "pink", name: "Hot pink", p: { c: "#ec4899" } },
      { id: "sunrise", name: "Sunrise", p: { c: "#f97316", c2: "#ec4899" } },
      { id: "aurora", name: "Aurora", p: { c: "#22d3ee", c2: "#a78bfa" } },
      { id: "copper", name: "Copper", p: { c: "#b45309", c2: "#fcd34d" } },
      { id: "racing-green", name: "Racing green", p: { c: "#166534", stripe: "#fde047" } },
      { id: "army", name: "Army green", p: { c: "#4d5d2a" } },
      { id: "sand", name: "Desert sand", p: { c: "#d6c08f" } },
      { id: "graphite", name: "Graphite", p: { c: "#374151", stripe: "#f97316" } },
      { id: "mint", name: "Mint", p: { c: "#6ee7b7" } },
      { id: "candy-blue", name: "Candy blue", p: { c: "#0284c7", c2: "#7dd3fc" } },
      { id: "tricolour", name: "Tri-colour", p: { c: "#f97316", c2: "#16a34a", stripe: "#f8fafc" } },
    ],
    helmet: [
      { id: "red", name: "Red", p: { c: "#dc2626" } },
      { id: "blue", name: "Blue", p: { c: "#2563eb" } },
      { id: "black", name: "Black", p: { c: "#111827" } },
      { id: "white", name: "White", p: { c: "#f3f4f6" } },
      { id: "yellow", name: "Yellow", p: { c: "#facc15" } },
      { id: "stripe", name: "Racing stripe", p: { c: "#dc2626", stripe: "#f9fafb" } },
      { id: "retro", name: "Retro open-face", p: { c: "#92400e", open: true } },
      { id: "gold", name: "Gold", p: { c: "#d4a017", stripe: "#7c2d12" } },
      { id: "orange", name: "Orange", p: { c: "#f97316" } },
      { id: "green", name: "Green", p: { c: "#16a34a" } },
      { id: "pink", name: "Pink", p: { c: "#ec4899" } },
      { id: "silver", name: "Silver", p: { c: "#cbd5e1" } },
      { id: "black-orange", name: "Black and orange", p: { c: "#111827", stripe: "#f97316" } },
      { id: "tricolour", name: "Tri-colour", p: { c: "#f8fafc", stripe: "#f97316" } },
      { id: "carbon", name: "Carbon", p: { c: "#1f2937", stripe: "#6b7280" } },
      { id: "teal", name: "Teal", p: { c: "#0d9488" } },
      { id: "open-black", name: "Open-face black", p: { c: "#111827", open: true } },
      { id: "samurai", name: "Samurai", p: { c: "#b91c1c", stripe: "#facc15" } },
    ],
    jacket: [
      { id: "black", name: "Black", p: { c: "#1f2937" } },
      { id: "leather", name: "Brown leather", p: { c: "#7c4a21" } },
      { id: "blue", name: "Blue", p: { c: "#1d4ed8" } },
      { id: "red", name: "Red", p: { c: "#b91c1c" } },
      { id: "olive", name: "Olive", p: { c: "#4d5d2a" } },
      { id: "hivis", name: "Hi-vis", p: { c: "#d9f01c", stripe: "#e5e7eb" } },
      { id: "white", name: "Track white", p: { c: "#e5e7eb", stripe: "#dc2626" } },
      { id: "night", name: "Night purple", p: { c: "#5b21b6", stripe: "#c4b5fd" } },
      { id: "grey", name: "Grey", p: { c: "#6b7280" } },
      { id: "tan", name: "Tan", p: { c: "#b08968" } },
      { id: "camo", name: "Camo olive", p: { c: "#3f4a22", stripe: "#a3a860" } },
      { id: "orange", name: "Orange", p: { c: "#ea580c", stripe: "#1f2937" } },
      { id: "teal", name: "Teal", p: { c: "#0f766e" } },
      { id: "pink", name: "Pink", p: { c: "#db2777" } },
      { id: "denim", name: "Denim", p: { c: "#3b5b8c" } },
      { id: "race-yellow", name: "Racing yellow", p: { c: "#eab308", stripe: "#111827" } },
      { id: "red-black", name: "Red and black", p: { c: "#991b1b", stripe: "#111827" } },
      { id: "reflective", name: "Reflective silver", p: { c: "#cbd5e1", stripe: "#475569" } },
    ],
    plate: [
      { id: "white", name: "White", p: { bg: "#f9fafb", fg: "#111827" } },
      { id: "yellow", name: "Yellow", p: { bg: "#facc15", fg: "#111827" } },
      { id: "green", name: "Green (EV)", p: { bg: "#16a34a", fg: "#f9fafb" } },
      { id: "black", name: "Black", p: { bg: "#111827", fg: "#facc15" } },
      { id: "blue", name: "Blue", p: { bg: "#1d4ed8", fg: "#f9fafb" } },
      { id: "gold", name: "Gold", p: { bg: "#d4a017", fg: "#3b2300" } },
      { id: "neon", name: "Neon", p: { bg: "#0b1326", fg: "#84cc16" } },
      { id: "carbon", name: "Carbon", p: { bg: "#374151", fg: "#f9fafb" } },
      { id: "orange", name: "Orange", p: { bg: "#f97316", fg: "#1a0f05" } },
      { id: "red", name: "Red", p: { bg: "#b91c1c", fg: "#f9fafb" } },
      { id: "pink", name: "Pink", p: { bg: "#ec4899", fg: "#1f0a14" } },
      { id: "teal", name: "Teal", p: { bg: "#0d9488", fg: "#f0fdfa" } },
      { id: "silver", name: "Silver", p: { bg: "#cbd5e1", fg: "#0f172a" } },
      { id: "midnight", name: "Midnight", p: { bg: "#1e1b4b", fg: "#a5b4fc" } },
    ],
  };

  const STARTERS = 5; // first 5 of each slot are free
  // Ride 1 unlocks UNLOCKS[0], ride 2 unlocks UNLOCKS[1], and so on.
  const UNLOCKS = [
    ["paint", "neon"], ["helmet", "stripe"], ["jacket", "hivis"], ["plate", "gold"],
    ["bike", "cafe"], ["paint", "gold"], ["helmet", "retro"], ["jacket", "white"],
    ["plate", "neon"], ["bike", "adventure"], ["paint", "chrome"], ["helmet", "gold"],
    ["jacket", "night"], ["plate", "carbon"], ["paint", "flame"], ["bike", "superbike"],
  ];
  // The new items follow the first 16, mixed across slots (bikes are the biggest group, so they come most often).
  (function addNewUnlocks() {
    const have = new Set(UNLOCKS.map((u) => u.join("/")));
    const q = {};
    for (const sl of SLOTS) q[sl.id] = ITEMS[sl.id].slice(STARTERS).filter((it) => !have.has(sl.id + "/" + it.id)).map((it) => [sl.id, it.id]);
    const order = ["bike", "paint", "bike", "helmet", "bike", "jacket", "bike", "plate"];
    let left = Object.values(q).reduce((n, a) => n + a.length, 0), i = 0;
    while (left > 0) { const slot = order[i++ % order.length]; if (q[slot].length) { UNLOCKS.push(q[slot].shift()); left--; } }
  })();
  const DEFAULT_LOOK = { bike: "commuter", paint: "orange", helmet: "red", jacket: "black", plate: "white", plateText: "RIDE 01" };

  const find = (slot, id) => (ITEMS[slot] || []).find((x) => x.id === id) || null;
  /** 0 = free from the start; N = unlocked by finishing ride number N; -1 = not an item */
  function unlockRide(slot, id) {
    const list = ITEMS[slot] || [];
    const i = list.findIndex((x) => x.id === id);
    if (i < 0) return -1;
    if (i < STARTERS) return 0;
    const u = UNLOCKS.findIndex(([s, x]) => s === slot && x === id);
    return u < 0 ? -1 : u + 1;
  }
  const isUnlocked = (slot, id, rides) => { const n = unlockRide(slot, id); return n >= 0 && n <= rides; };
  const cleanPlate = (t) => String(t == null ? "" : t).toUpperCase().replace(/[^A-Z0-9 .-]/g, "").replace(/\s+/g, " ").trim().slice(0, 13);

  /** Returns a clean look, or {error}. Every chosen item must exist and be unlocked for `rides` finished rides. */
  function validateLook(input, rides) {
    const look = {};
    for (const s of SLOTS) {
      const id = input && input[s.id];
      if (!find(s.id, id)) return { error: `Unknown ${s.label.toLowerCase()} item.` };
      if (!isUnlocked(s.id, id, rides)) return { error: `That ${s.label.toLowerCase()} is still locked.` };
      look[s.id] = id;
    }
    look.plateText = cleanPlate(input.plateText) || DEFAULT_LOOK.plateText;
    return { look };
  }
  const withDefaults = (look) => ({ ...DEFAULT_LOOK, ...(look || {}) });

  // ------------------------------------------------------------------ drawing (browser only)
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  let uidCounter = 0;
  function riderSvg(lookIn) {
    const look = withDefaults(lookIn);
    const bike = (find("bike", look.bike) || ITEMS.bike[0]).p, paint = (find("paint", look.paint) || ITEMS.paint[0]).p;
    const helmet = (find("helmet", look.helmet) || ITEMS.helmet[0]).p, jacket = (find("jacket", look.jacket) || ITEMS.jacket[0]).p;
    const plate = (find("plate", look.plate) || ITEMS.plate[0]).p;
    const uid = "g" + (uidCounter++);
    const ground = 196, wr = bike.wr, rx = 122, ry = ground - wr, fx = rx + bike.wb, fy = ry;
    const sx = rx + bike.wb * 0.3, sy = ry - bike.seat + 8;          // seat centre
    const bx = fx - bike.wb * (bike.long ? 0.2 : 0.16), by = sy - bike.bar; // handlebar grip
    const fill = paint.c2 ? `url(#${uid})` : paint.c;
    const defs = paint.c2 ? `<linearGradient id="${uid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${paint.c2}"/><stop offset=".55" stop-color="${paint.c}"/><stop offset="1" stop-color="${paint.c2}"/></linearGradient>` : "";
    const wheel = (cx, cy) => `<circle cx="${cx}" cy="${cy}" r="${wr}" fill="#0b0f19" stroke="#111827" stroke-width="7"/><circle cx="${cx}" cy="${cy}" r="${wr - 8}" fill="none" stroke="#9ca3af" stroke-width="2"/><circle cx="${cx}" cy="${cy}" r="4" fill="#d1d5db"/>`;
    let s = "";
    s += `<ellipse cx="${(rx + fx) / 2}" cy="${ground + 2}" rx="${bike.wb / 2 + wr + 10}" ry="6" fill="rgba(0,0,0,.35)"/>`;
    s += wheel(rx, ry) + wheel(fx, fy);
    // exhaust, engine, swingarm
    s += `<path d="M ${sx + 10} ${sy + 22} L ${rx - 18} ${ry + wr * 0.35}" stroke="#9ca3af" stroke-width="7" stroke-linecap="round" fill="none"/>`;
    s += `<line x1="${rx}" y1="${ry}" x2="${sx + 6}" y2="${sy + 18}" stroke="#374151" stroke-width="6" stroke-linecap="round"/>`;
    if (!bike.scoot) s += `<rect x="${sx + 6}" y="${sy + 10}" width="${bike.wb * 0.3}" height="26" rx="6" fill="#374151"/><rect x="${sx + 14}" y="${sy + 14}" width="14" height="10" rx="3" fill="#6b7280"/>`;
    // fork and headlight
    s += `<line x1="${fx}" y1="${fy}" x2="${bx + 4}" y2="${by + 6}" stroke="#cbd5e1" stroke-width="${bike.long ? 5 : 6}" stroke-linecap="round"/>`;
    // body
    if (bike.scoot) {
      s += `<path d="M ${rx - 24} ${sy - 4} Q ${rx - 26} ${sy + 30} ${rx + 14} ${ry + 12} L ${sx + 30} ${ry + 18} L ${sx + 34} ${sy + 6} Q ${sx + 6} ${sy + 4} ${sx - 22} ${sy - 12} Z" fill="${fill}"/>`;
      s += `<path d="M ${fx - 10} ${fy - 6} L ${bx + 2} ${by + 14} L ${bx - 16} ${by + 20} L ${fx - 36} ${ry + 14} Z" fill="${fill}"/>`;
      s += `<rect x="${sx + 20}" y="${ry + 16}" width="${fx - sx - 52}" height="7" rx="3" fill="#1f2937"/>`;
    } else {
      s += `<path d="M ${sx + 18} ${sy - 2} L ${sx + 22 + bike.tl * 0.15} ${sy - bike.th} Q ${sx + 24 + bike.tl * 0.6} ${sy - bike.th - 6} ${sx + 18 + bike.tl} ${sy - bike.th + 6} L ${sx + 8 + bike.tl} ${sy + 16} L ${sx + 14} ${sy + 12} Z" fill="${fill}"/>`;
      if (paint.stripe) s += `<path d="M ${sx + 26} ${sy - 4} L ${sx + 30 + bike.tl * 0.12} ${sy - bike.th + 2} L ${sx + 14 + bike.tl * 0.55} ${sy - bike.th - 1} L ${sx + 10 + bike.tl * 0.5} ${sy + 8} Z" fill="${paint.stripe}"/>`;
      s += `<path d="M ${sx - 38} ${sy - 4} Q ${sx - 40} ${sy - 12} ${sx - 54} ${sy - 6} L ${rx - 20} ${ry - wr * 0.5} L ${sx - 20} ${sy + 8} Z" fill="${fill}"/>`;
      if (bike.fair) s += `<path d="M ${fx - 6} ${fy - 20} L ${bx + 6} ${by + 8} Q ${bx - 20} ${by + 6} ${bx - 34} ${by + 34} L ${fx - 40} ${fy - 6} Z" fill="${fill}" stroke="rgba(0,0,0,.25)" stroke-width="1"/>`;
    }
    if (bike.tour) s += `<rect x="${sx - 66}" y="${sy - 30}" width="38" height="26" rx="6" fill="${fill}" stroke="rgba(0,0,0,.35)" stroke-width="1.5"/>`;   // top box
    if (bike.dirt) s += `<path d="M ${fx - wr - 4} ${fy - wr * 0.25} Q ${fx - wr * 0.1} ${fy - wr - 16} ${fx + wr + 6} ${fy - wr * 0.5}" stroke="${paint.c}" stroke-width="6" fill="none" stroke-linecap="round"/>`; // high front fender
    s += `<rect x="${sx - 38}" y="${sy - 7}" width="62" height="9" rx="4" fill="#111827"/>`;                       // seat
    s += `<line x1="${bx + 2}" y1="${by + 4}" x2="${bx - 14}" y2="${by - 2}" stroke="#111827" stroke-width="5" stroke-linecap="round"/>`; // bar
    s += `<circle cx="${bx + 14}" cy="${by + 20}" r="6.5" fill="#fde68a" stroke="#92400e" stroke-width="1.5"/>`; // headlight
    // number plate under the tail
    const px = rx - wr - 8, py = ry - wr * 0.55 + 4;
    const pl = look.plateText.length, pw = Math.max(58, pl * 5.4 + 14);
    s += `<g transform="translate(${px - pw + 16} ${py}) rotate(-6)"><rect width="${pw}" height="22" rx="4" fill="${plate.bg}" stroke="#0b0f19" stroke-width="1.5"/><text x="${pw / 2}" y="15" text-anchor="middle" font-family="monospace" font-weight="700" font-size="${pl > 8 ? 8.5 : 11}" fill="${plate.fg}">${esc(look.plateText)}</text></g>`;
    // rider
    const hip = { x: sx - 8, y: sy - 8 }, sh = { x: hip.x + 14 + bike.lean, y: hip.y - 42 };
    const hand = { x: bx - 8, y: by - 2 }, knee = { x: hip.x + 34, y: hip.y + 4 }, foot = { x: sx + bike.wb * 0.26, y: ry + (bike.scoot ? 14 : 2) };
    const limb = (a, b, w, c) => `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
    s += limb(hip, knee, 14, "#1e3a5f") + limb(knee, foot, 12, "#1e3a5f") + `<rect x="${foot.x - 6}" y="${foot.y - 4}" width="19" height="9" rx="4" fill="#0b0f19"/>`;
    s += limb(hip, sh, 24, jacket.c);
    if (jacket.stripe) s += `<line x1="${hip.x + 8}" y1="${hip.y - 10}" x2="${sh.x + 8}" y2="${sh.y + 10}" stroke="${jacket.stripe}" stroke-width="5" opacity=".9"/>`;
    s += limb({ x: sh.x + 2, y: sh.y + 4 }, hand, 10, jacket.c);
    if (jacket.stripe) s += `<line x1="${(sh.x + hand.x) / 2 - 1}" y1="${(sh.y + hand.y) / 2 - 4}" x2="${(sh.x + hand.x) / 2 + 3}" y2="${(sh.y + hand.y) / 2 + 5}" stroke="${jacket.stripe}" stroke-width="4"/>`;
    s += `<circle cx="${hand.x}" cy="${hand.y}" r="6" fill="#0b0f19"/>`;
    const head = { x: sh.x + 6 + bike.lean * 0.15, y: sh.y - 20 };
    if (helmet.open) {
      s += `<circle cx="${head.x + 2}" cy="${head.y + 1}" r="11" fill="#f1c9a0"/><path d="M ${head.x - 14} ${head.y + 2} A 15 15 0 0 1 ${head.x + 14} ${head.y - 1} L ${head.x + 12} ${head.y - 4} L ${head.x - 12} ${head.y - 2} Z" fill="${helmet.c}"/>`;
      s += `<rect x="${head.x + 6}" y="${head.y - 3}" width="14" height="6" rx="3" fill="#111827"/>`;                 // goggles
    } else {
      s += `<circle cx="${head.x}" cy="${head.y}" r="15" fill="${helmet.c}"/>`;
      if (helmet.stripe) s += `<path d="M ${head.x - 12} ${head.y - 8} Q ${head.x} ${head.y - 20} ${head.x + 12} ${head.y - 8}" stroke="${helmet.stripe}" stroke-width="4" fill="none"/>`;
      s += `<path d="M ${head.x + 2} ${head.y - 4} L ${head.x + 15} ${head.y - 3} Q ${head.x + 14} ${head.y + 8} ${head.x + 4} ${head.y + 9} Z" fill="#0f172a" opacity=".92"/>`; // visor
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 220" role="img" aria-label="Your rider"><defs>${defs}</defs>${s}</svg>`;
  }

  const brands = () => [...new Set(ITEMS.bike.map((b) => b.brand || "RideCrew"))];
  const api = { SLOTS, ITEMS, brands, UNLOCKS, STARTERS, DEFAULT_LOOK, find, unlockRide, isUnlocked, validateLook, cleanPlate, withDefaults, riderSvg };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.RC_ITEMS = api;
})(typeof self !== "undefined" ? self : this);
