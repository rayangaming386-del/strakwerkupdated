// Sketch-studio: tekent één frame van een geanimeerde TikTok-sketch (1080×1920) op tijdstip t.
// Draait in Chromium (render-worker). Alles is deterministisch: hetzelfde script + t geeft
// hetzelfde beeld, zodat de video frame voor frame gerenderd kan worden.
// Personages zijn eigen, gestileerde 3D-figuren (geen echte personen, geen merken).
import * as THREE from "/hq/assets/vendor/three.module.min.js";

const W = 1080, H = 1920;
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => (k < 0 ? 0 : k > 1 ? 1 : k * k * (3 - 2 * k));
const clamp01 = (k) => Math.max(0, Math.min(1, k));

function canvasTex(w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d"); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return { tex: t, canvas: c, g };
}

// ── Personages ────────────────────────────────────────────────────────────────
const LOOKS = {
  kapper:  { skin: 0xC89A72, hair: 0x1B1512, top: 0x2B2B33, accent: 0xE2CA97, hairStyle: "fade" },
  klant:   { skin: 0xF1DCC6, hair: 0x8A5A2B, top: 0xB86B4B, accent: 0xF3EFE7, hairStyle: "bun" },
  buurman: { skin: 0x8D5A3B, hair: 0x0F0D0C, top: 0x3B4C6B, accent: 0xE2CA97, hairStyle: "curly" },
  kevin:   { skin: 0xE9D2B8, hair: 0xC9A36A, top: 0x6B3B8A, accent: 0xF3EFE7, hairStyle: "cap" },
  ondernemer: { skin: 0xDDB592, hair: 0x2E2018, top: 0x14141A, accent: 0xB9975B, hairStyle: "fade" },
};

function makeCharacter(look) {
  const L = LOOKS[look] || LOOKS.ondernemer;
  const M = (c, r = 0.6, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  const skin = M(L.skin), hair = M(L.hair, 0.8), top = M(L.top, 0.85), dark = M(0x111114, 0.7), white = M(0xffffff, 0.3), accent = M(L.accent, 0.5);
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.5, 8, 18), top); torso.position.y = 1.15; torso.scale.z = 0.75; body.add(torso);
  const strings = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.02), accent); strings.position.set(0.06, 1.32, 0.26); body.add(strings);
  const strings2 = strings.clone(); strings2.position.x = -0.06; body.add(strings2);
  const head = new THREE.Group(); head.position.y = 1.86; body.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.33, 32, 24), skin); skull.scale.set(0.95, 1.05, 0.95); head.add(skull);
  // Haar
  if (L.hairStyle === "fade") { const h = new THREE.Mesh(new THREE.SphereGeometry(0.335, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.42), hair); h.position.y = 0.06; head.add(h); }
  if (L.hairStyle === "bun") { const h = new THREE.Mesh(new THREE.SphereGeometry(0.34, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), hair); h.position.y = 0.04; head.add(h); const b = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), hair); b.position.set(0, 0.36, -0.08); head.add(b); }
  if (L.hairStyle === "curly") { for (let i = 0; i < 22; i++) { const a = (i / 22) * Math.PI * 2; const s = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), hair); s.position.set(Math.cos(a) * 0.25, 0.24 + Math.sin(i * 1.7) * 0.04, Math.sin(a) * 0.25 - 0.03); head.add(s); } const t = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), hair); t.position.y = 0.3; head.add(t); }
  if (L.hairStyle === "cap") { const c = new THREE.Mesh(new THREE.SphereGeometry(0.345, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.45), M(0x14141A, 0.6)); c.position.y = 0.05; head.add(c); const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 24, 1, false, 0, Math.PI), M(0x14141A, 0.6)); brim.rotation.y = Math.PI / 2; brim.position.set(0, 0.16, 0.28); head.add(brim); }
  // Gezicht: ogen, pupillen, wenkbrauwen, mond
  const eyes = [], pupils = [], lids = [], brows = [];
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.075, 18, 14), white); e.position.set(0.11 * s, 0.05, 0.28); e.scale.z = 0.5; head.add(e); eyes.push(e);
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.038, 14, 10), dark); p.position.set(0.11 * s, 0.05, 0.315); head.add(p); pupils.push(p);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.078, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), skin); lid.position.set(0.11 * s, 0.05, 0.28); lid.scale.set(1, 1, 0.55); head.add(lid); lids.push(lid);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.025, 0.03), hair); b.position.set(0.11 * s, 0.16, 0.3); head.add(b); brows.push(b);
  }
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.07, 18, 12), M(0x3A1414, 0.5)); mouth.position.set(0, -0.14, 0.29); mouth.scale.set(1, 0.18, 0.4); head.add(mouth);
  // Armen
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(0.42 * s, 1.5, 0); body.add(sh);
    const up = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.42, 6, 12), top); up.position.y = -0.27; sh.add(up);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 10), skin); hand.position.y = -0.56; sh.add(hand);
    sh.rotation.z = 0.12 * s; arms.push(sh);
  }
  // Benen
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(0.16 * s, 0.72, 0); body.add(hip);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.5, 6, 12), M(0x1C1C22, 0.8)); leg.position.y = -0.35; hip.add(leg);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.34), white); shoe.position.set(0, -0.68, 0.06); hip.add(shoe);
    legs.push(hip);
  }
  root.userData = { body, torso, head, eyes, pupils, lids, brows, mouth, arms, legs, look };
  return root;
}

/** Pose van een personage op tijd t. a = { mood, talk (0..1 mondopening), look:[x,y], blink } */
function pose(ch, t, a) {
  const u = ch.userData, mood = a.mood || "neutraal";
  const breathe = Math.sin(t * 2.2 + (a.seed || 0)) * 0.015;
  u.torso.scale.y = 1 + breathe; u.head.position.y = 1.86 + breathe * 0.6;
  // Ogen en oogleden
  const blink = mood === "slaap" ? 1 : (Math.sin(t * 0.9 + (a.seed || 0) * 3) > 0.985 ? 1 : 0);
  const lidY = mood === "stare" ? 0.45 : mood === "geschokt" ? 0 : 0.15 + blink * 0.85;
  for (const l of u.lids) { l.rotation.x = -Math.PI / 2 + lidY * Math.PI * 0.5; l.visible = lidY > 0.02; }
  const [lx, ly] = a.lookAt || [0, 0];
  u.pupils.forEach((p, i) => { p.position.x = (i ? 0.11 : -0.11) + lx * 0.03; p.position.y = 0.05 + ly * 0.03; p.scale.setScalar(mood === "geschokt" ? 0.7 : 1); });
  // Wenkbrauwen
  const browUp = { geschokt: 0.07, blij: 0.03, boos: -0.02, stare: -0.01, slaap: -0.02 }[mood] || 0;
  const browTilt = { boos: 0.35, verdrietig: -0.3, stare: 0 }[mood] || 0;
  u.brows.forEach((b, i) => { b.position.y = 0.16 + browUp; b.rotation.z = (i ? -1 : 1) * browTilt; });
  // Mond: praten via de stem (talk), anders per stemming
  const open = Math.max(a.talk || 0, mood === "geschokt" ? 0.9 : 0);
  u.mouth.scale.set(mood === "blij" ? 1.5 : mood === "stare" ? 0.8 : 1, 0.15 + open * 0.85, 0.4);
  // Hoofd
  u.head.rotation.x = mood === "slaap" ? 0.45 + Math.sin(t * 1.2) * 0.04 : (a.nod || 0);
  u.head.rotation.z = mood === "slaap" ? 0.25 : (a.tilt || 0);
  u.head.rotation.y = a.turn || 0;
  // Armen
  const g = a.gesture || "rust";
  u.arms.forEach((arm, i) => {
    const s = i ? 1 : -1;
    if (g === "telefoon" && i === 1) { arm.rotation.set(-1.3, 0, 0.5); }
    else if (g === "zwaai") { arm.rotation.set(0, 0, s * (2.4 + Math.sin(t * 10) * 0.3)); }
    else if (g === "handenOmhoog") { arm.rotation.set(0, 0, s * 2.7); }
    else if (g === "facepalm" && i === 1) { arm.rotation.set(-2.2, 0, 0.4); }
    else if (a.talk > 0.05) { arm.rotation.set(-0.3 + Math.sin(t * 5 + i) * 0.25, 0, s * 0.25); }
    else arm.rotation.set(0, 0, s * 0.12);
  });
  // Lopen
  if (a.walk) { u.legs.forEach((l, i) => { l.rotation.x = Math.sin(t * 9 + i * Math.PI) * 0.6; }); u.body.position.y = Math.abs(Math.sin(t * 9)) * 0.05; }
  else { u.legs.forEach(l => (l.rotation.x = 0)); u.body.position.y = a.jump ? Math.max(0, Math.sin(clamp01(a.jump) * Math.PI)) * 0.45 : 0; }
}

// ── Decors ────────────────────────────────────────────────────────────────────
function neon(text, color) {
  return canvasTex(1024, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.font = "900 150px Geist, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.shadowColor = color; g.shadowBlur = 40; g.fillStyle = color; g.fillText(text, w / 2, h / 2);
    g.shadowBlur = 0; g.fillStyle = "#fff"; g.globalAlpha = 0.75; g.fillText(text, w / 2, h / 2);
  });
}

function buildSet(scene, name) {
  const grp = new THREE.Group(); scene.add(grp);
  const M = (c, r = 0.7, m = 0, e = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, emissive: e });
  const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); grp.add(m); return m; };
  if (name === "salon" || name === "salon_buren") {
    const wall = name === "salon" ? 0x2A1F24 : 0x1E2430;
    box(16, 0.1, 12, M(0x16161A, 0.35, 0.2), 0, -0.05, 0);
    box(16, 7, 0.2, M(wall, 0.9), 0, 3.5, -3);
    // tegelvloer (hoekig ruitpatroon)
    for (let i = -6; i <= 6; i++) for (let j = -2; j <= 4; j++) if ((i + j) % 2 === 0) box(1, 0.012, 1, M(0x24242A, 0.4), i, 0.006, j);
    // spiegel met gouden lijst
    box(2.2, 2.8, 0.06, M(0x9DAED0, 0.05, 0.9), 0, 2.6, -2.85);
    for (const [x, y, w, h] of [[0, 4.05, 2.4, 0.12], [0, 1.15, 2.4, 0.12], [-1.15, 2.6, 0.12, 3], [1.15, 2.6, 0.12, 3]]) box(w, h, 0.1, M(0xB9975B, 0.3, 0.8), x, y, -2.8);
    // kappersstoel
    box(1.1, 0.18, 1, M(0x111114, 0.4, 0.3), 0, 0.95, -1.2);
    box(1.1, 1.1, 0.16, M(0x111114, 0.4, 0.3), 0, 1.55, -1.65);
    box(0.12, 0.85, 0.12, M(0xB9975B, 0.3, 0.8), 0, 0.45, -1.2);
    // neonbord
    const n = neon(name === "salon" ? "KNIPPERS" : "BUURMAN CUTS", name === "salon" ? "#FF7AB6" : "#7FB0FF");
    const s = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.1), new THREE.MeshBasicMaterial({ map: n.tex, transparent: true, toneMapped: false }));
    s.position.set(0, 5.4, -2.88); grp.add(s);
    const l = new THREE.PointLight(name === "salon" ? 0xFF7AB6 : 0x7FB0FF, 18, 10, 1.6); l.position.set(0, 5, -1.5); grp.add(l);
  }
  if (name === "woonkamer") {
    box(16, 0.1, 12, M(0x1F1A17, 0.6), 0, -0.05, 0);
    box(16, 7, 0.2, M(0x2B2540, 0.9), 0, 3.5, -3);
    // raam met nacht
    box(3, 2.2, 0.06, M(0x0B1430, 0.2, 0, 0x0A1840), -3.2, 3.2, -2.85);
    const moon = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 12), new THREE.MeshBasicMaterial({ color: 0xF3EFE7 })); moon.position.set(-2.5, 3.7, -2.8); grp.add(moon);
    // bank
    box(3.6, 0.6, 1.3, M(0x6B4E8A, 0.9), 0.4, 0.5, -1.6);
    box(3.6, 1, 0.35, M(0x6B4E8A, 0.9), 0.4, 1.2, -2.2);
    box(0.4, 0.9, 1.3, M(0x5A3F78, 0.9), -1.4, 0.75, -1.6);
    box(0.4, 0.9, 1.3, M(0x5A3F78, 0.9), 2.2, 0.75, -1.6);
    const lamp = new THREE.PointLight(0xFFB36B, 22, 9, 1.5); lamp.position.set(3, 3, 0); grp.add(lamp);
  }
  return grp;
}

/** Telefoon met een chatscherm (generiek, geen app-logo). */
function makePhone() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.2, 0.1), new THREE.MeshStandardMaterial({ color: 0x0B0B0C, roughness: 0.3, metalness: 0.6 }));
  g.add(body);
  const scr = canvasTex(540, 1080, () => {});
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 2.0), new THREE.MeshBasicMaterial({ map: scr.tex, toneMapped: false }));
  plane.position.z = 0.051; g.add(plane);
  g.userData = { scr, last: "" };
  return g;
}
function drawChat(phone, { contact, messages, typing }) {
  const key = JSON.stringify([contact, messages, typing]);
  if (phone.userData.last === key) return;
  phone.userData.last = key;
  const { g, canvas, tex } = phone.userData.scr, w = canvas.width, h = canvas.height;
  g.fillStyle = "#101014"; g.fillRect(0, 0, w, h);
  g.fillStyle = "#1B1B22"; g.fillRect(0, 0, w, 130);
  g.fillStyle = "#F3EFE7"; g.font = "700 40px Geist, system-ui"; g.fillText(contact || "", 40, 85);
  let y = 200;
  g.font = "500 34px Geist, system-ui";
  for (const m of messages) {
    const lines = []; let line = "";
    for (const word of m.text.split(" ")) { const t = line ? `${line} ${word}` : word; if (g.measureText(t).width > 360 && line) { lines.push(line); line = word; } else line = t; }
    lines.push(line);
    const bh = 30 + lines.length * 42, bw = Math.min(420, Math.max(...lines.map(l => g.measureText(l).width)) + 44);
    const x = m.me ? w - bw - 30 : 30;
    g.fillStyle = m.me ? "#B9975B" : "#2A2A32"; g.fillRect(x, y, bw, bh);
    g.fillStyle = m.me ? "#14100A" : "#F3EFE7"; lines.forEach((l, i) => g.fillText(l, x + 22, y + 50 + i * 42));
    y += bh + 22;
  }
  if (typing) { g.fillStyle = "#2A2A32"; g.fillRect(30, y, 150, 60); g.fillStyle = "#9C958A"; g.fillText("• • •", 62, y + 42); }
  tex.needsUpdate = true;
}

// ── Studio ────────────────────────────────────────────────────────────────────
export function createStudio(canvas, script) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(script.width || 720, script.height || 1280, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x070708);
  const camera = new THREE.PerspectiveCamera(42, 9 / 16, 0.1, 100);
  scene.add(new THREE.HemisphereLight(0xFFF1DE, 0x1A1418, 1.1));
  const key = new THREE.DirectionalLight(0xFFE9C9, 1.4); key.position.set(3, 8, 6); scene.add(key);
  const sets = {}; for (const s of new Set(script.shots.map(x => x.set).filter(Boolean))) { sets[s] = buildSet(scene, s); sets[s].visible = false; }
  const cast = {}; for (const [id, look] of Object.entries(script.cast || {})) { cast[id] = makeCharacter(look); cast[id].visible = false; scene.add(cast[id]); }
  const phone = makePhone(); phone.visible = false; scene.add(phone);
  const zzz = neon("Z z z", "#C8C2B8"); const zz = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.35), new THREE.MeshBasicMaterial({ map: zzz.tex, transparent: true, toneMapped: false })); zz.visible = false; scene.add(zz);

  // Start- en eindtijd per shot
  let acc = 0;
  const shots = script.shots.map(s => { const o = { ...s, start: acc }; acc += s.dur; o.end = acc; return o; });
  const total = acc;
  const envAt = (track, t) => { // mondopening uit het stemvolume (vooraf berekend per 1/30 s)
    if (!track) return 0; const i = Math.floor(t * 30); return track[i] || 0;
  };

  function renderAt(t) {
    const shot = shots.find(s => t >= s.start && t < s.end) || shots[shots.length - 1];
    const lt = t - shot.start, k = clamp01(lt / shot.dur);
    for (const [n, s] of Object.entries(sets)) s.visible = n === shot.set;
    for (const c of Object.values(cast)) c.visible = false;
    zz.visible = false;
    for (const a of shot.actors || []) {
      const c = cast[a.id]; if (!c) continue;
      c.visible = true;
      const p0 = a.pos || [0, 0, 0], p1 = a.to || p0;
      const kk = a.moveAt ? ease((lt - a.moveAt[0]) / (a.moveAt[1] - a.moveAt[0])) : ease(k);
      c.position.set(lerp(p0[0], p1[0], kk), lerp(p0[1], p1[1], kk), lerp(p0[2], p1[2], kk));
      c.rotation.y = a.rot || 0;
      const sayTrack = a.say ? script.voice?.[a.say]?.env : null;
      const sayStart = a.sayAt || 0;
      const talk = sayTrack && lt >= sayStart ? envAt(sayTrack, lt - sayStart) : 0;
      const jump = a.jumpAt != null ? (lt - a.jumpAt) / 0.4 : null;
      pose(c, t, { ...a, talk, jump: jump != null && jump >= 0 && jump <= 1 ? jump : 0, walk: a.walk && (!a.moveAt || (lt > a.moveAt[0] && lt < a.moveAt[1])), seed: a.id.length });
      if (a.mood === "slaap") { zz.visible = true; zz.position.set(c.position.x + 0.7, 2.6 + Math.sin(t * 2) * 0.1 + (lt % 1.5) * 0.2, c.position.z + 0.3); zz.material.opacity = 1 - (lt % 1.5) / 1.5; }
    }
    // Telefoon in beeld
    if (shot.phone) {
      phone.visible = true;
      const n = shot.phone.messages.filter(m => lt >= (m.at || 0)).length;
      const next = shot.phone.messages[n];
      drawChat(phone, { contact: shot.phone.contact, messages: shot.phone.messages.slice(0, n), typing: next && !next.me && lt >= (next.at || 0) - 0.9 });
      const buzz = shot.phone.buzz && shot.phone.messages.some(m => lt >= m.at && lt < m.at + 0.35) ? Math.sin(t * 90) * 0.03 : 0;
      phone.position.set(buzz, 1.7, 1.2); phone.rotation.set(-0.05, 0, buzz * 2);
    } else phone.visible = false;
    // Camera: van → naar, plus schudden en zoompunch
    const c0 = shot.cam?.from || [0, 2, 7], c1 = shot.cam?.to || c0, tg = shot.cam?.target || [0, 1.6, 0];
    const ck = shot.cam?.fast ? ease(Math.min(1, lt / 0.25)) : ease(k);
    camera.position.set(lerp(c0[0], c1[0], ck), lerp(c0[1], c1[1], ck), lerp(c0[2], c1[2], ck));
    const shake = (shot.shake && lt < shot.shake) ? (1 - lt / shot.shake) * 0.12 : 0;
    camera.position.x += Math.sin(t * 73) * shake; camera.position.y += Math.cos(t * 61) * shake;
    camera.lookAt(tg[0], tg[1], tg[2]);
    camera.fov = shot.cam?.fov || 42; camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    // Overlay: ondertitels en tekst (HTML), flits
    const ov = document.getElementById("ov");
    const cap = (shot.captions || []).filter(c => lt >= c.at && lt < (c.until ?? shot.dur));
    ov.innerHTML = cap.map(c => {
      const words = c.text.split(" "), shown = c.wordRate ? Math.min(words.length, 1 + Math.floor((lt - c.at) * c.wordRate)) : words.length;
      return `<div class="cap ${c.style || ""}">${words.slice(0, shown).map((w, i) => `<span class="${i === shown - 1 && c.wordRate ? "hot" : ""}">${w}</span>`).join(" ")}</div>`;
    }).join("");
    const fl = document.getElementById("flash"); fl.style.opacity = shot.flash && lt < 0.18 ? String(1 - lt / 0.18) : "0";
    return { shot: shots.indexOf(shot), total };
  }
  return { renderAt, total, shots };
}
