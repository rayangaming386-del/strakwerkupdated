// StrakWerk HQ: 3D-kantoor. Elke medewerker (agent) heeft een eigen kamer met een
// honingraatplafond van lampen, een cinewall met echt opgeleverd werk, een eigen tv met de
// live status uit HQ, een dik bureau met pc en twee schermen. Alles wat beweegt volgt de
// echte status uit de takenopslag: werkt een agent echt aan een taak, dan typt hij; staat er
// niets, dan zit hij rustig; niet gekoppeld = lege stoel. Er wordt niets gesimuleerd.
// Huisstijl: diepzwart, antraciet, metallic goud. Geen groen.
import * as THREE from "/hq/assets/vendor/three.module.min.js";
import { OrbitControls } from "/hq/assets/vendor/three-orbit.js";

const GOLD = 0xB9975B, GOLD_HI = 0xE2CA97, INK = 0x070708;
// Accentkleur per medewerker (das, pc-strip, naambord). Bewust geen groen.
export const AGENT_TINT = { scout: 0x7F9CC4, auditor: 0x9DAED0, sales: 0xE2CA97, rank: 0xC98A5E, content: 0xD9A07A, insights: 0xA9C3D6, builder: 0x9B8FE6, care: 0xE3B873, video: 0xB87333, publisher: 0xC9A96E, acquisitie: 0x8C9BD0 };
const STATUS = {
  bezig: { color: 0xE2CA97, label: "Aan het werk" },
  in_wachtrij: { color: 0xC9C2B4, label: "Taak staat klaar" },
  wacht_op_goedkeuring: { color: 0xE8B04A, label: "Wacht op jou" },
  gepauzeerd: { color: 0x9C958A, label: "Gepauzeerd" },
  mislukt: { color: 0xF08A8A, label: "Mislukt" },
  afgerond: { color: 0xA9C3D6, label: "Klaar" },
  beschikbaar: { color: 0xA9C3D6, label: "Beschikbaar" },
  niet_gekoppeld: { color: 0x4A4840, label: "Niet gekoppeld" },
};
// Echt opgeleverd werk voor de cinewalls (geen reviewbeelden).
const WORK = ["vagpro", "detak", "cartronic", "glow", "cartronic-dashboard", "glow-boeken", "detak-aanvraag", "vagpro-over", "glow-behandelingen", "detak-onderweg"].map(n => `/assets/work/${n}-800.webp`);
const SKIN = [0xE9D2B8, 0xC89A72, 0x8D5A3B, 0xF1DCC6, 0xB07A55, 0x6B4630, 0xDDB592, 0xA06C4A];
const HAIR = [0x1B1512, 0x2E2018, 0x0F0D0C, 0x5A3E2B, 0x1A1A1A, 0x3B2A1E, 0x8A6A45, 0x141110];

const ROOM_W = 6, ROOM_D = 6, ROOM_H = 3.4, GAP = 0.6, AISLE = 3.6;

function canvasTex(w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d"); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { tex: t, canvas: c, g };
}
const hex = (n) => `#${n.toString(16).padStart(6, "0")}`;
function wrap(g, text, x, y, maxW, lh, maxLines = 3) {
  const words = String(text || "").split(/\s+/); let line = "", n = 0;
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (g.measureText(t).width > maxW && line) { g.fillText(line, x, y + n * lh); line = w; if (++n >= maxLines - 1) { line = words.slice(words.indexOf(w)).join(" "); break; } }
    else line = t;
  }
  if (line) { while (g.measureText(line).width > maxW && line.length > 4) line = line.slice(0, -2); g.fillText(line === String(text) || n < maxLines - 1 ? line : `${line}…`, x, y + n * lh); }
}

/** Gouden hoekmarkeringen (beeldmerk) in een canvas. */
function marks(g, w, h, m = 18, s = 46, lw = 5) {
  g.strokeStyle = hex(GOLD); g.lineWidth = lw;
  g.beginPath(); g.moveTo(m, m + s); g.lineTo(m, m); g.lineTo(m + s, m); g.stroke();
  g.beginPath(); g.moveTo(w - m, h - m - s); g.lineTo(w - m, h - m); g.lineTo(w - m - s, h - m); g.stroke();
}

function glowTexture() {
  const { tex } = canvasTex(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, "rgba(255,241,214,.95)"); r.addColorStop(.25, "rgba(255,226,170,.45)"); r.addColorStop(1, "rgba(255,210,140,0)");
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  });
  return tex;
}

export function create3DOffice(container, { agents = [], onSelect = () => {}, reducedMotion = false } = {}) {
  const coarse = matchMedia("(pointer: coarse)").matches || innerWidth < 760;
  const renderer = new THREE.WebGLRenderer({ antialias: !coarse, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, coarse ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.25;
  renderer.domElement.setAttribute("role", "img");
  renderer.domElement.setAttribute("aria-label", "3D-kantoor van StrakWerk HQ. Klik op een kamer voor details; de lijstweergave toont hetzelfde als tekst.");
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(INK);
  scene.fog = new THREE.Fog(INK, 30, 70);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.32; controls.minDistance = 5; controls.maxDistance = 46;
  controls.screenSpacePanning = false;

  scene.add(new THREE.HemisphereLight(0xFFF3E0, 0x1A1712, coarse ? 1.9 : 1.15));
  scene.add(new THREE.AmbientLight(0xffffff, 0.28));
  const key = new THREE.DirectionalLight(0xFFE9C9, 1.1); key.position.set(-8, 18, 10); scene.add(key);

  const loader = new THREE.TextureLoader();
  const workTex = WORK.map(src => { const t = loader.load(src); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; });
  const glow = glowTexture();
  const disposables = [glow, ...workTex];

  // Gedeelde materialen.
  const M = {
    floor: new THREE.MeshStandardMaterial({ color: 0x0D0D10, roughness: 0.32, metalness: 0.35 }),
    roomFloor: new THREE.MeshStandardMaterial({ color: 0x24221F, roughness: 0.45, metalness: 0.15 }),
    wall: new THREE.MeshStandardMaterial({ color: 0x1A1A1E, roughness: 0.8 }),
    glass: new THREE.MeshStandardMaterial({ color: 0xB9C6D6, transparent: true, opacity: 0.09, roughness: 0.05, metalness: 0.1, depthWrite: false }),
    gold: new THREE.MeshStandardMaterial({ color: GOLD, roughness: 0.28, metalness: 0.85, emissive: 0x2A1E0C }),
    desk: new THREE.MeshStandardMaterial({ color: 0x1B1B20, roughness: 0.22, metalness: 0.4 }),
    deskSide: new THREE.MeshStandardMaterial({ color: 0x0F0F12, roughness: 0.4, metalness: 0.3 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x0A0A0C, roughness: 0.5, metalness: 0.4 }),
    leather: new THREE.MeshStandardMaterial({ color: 0x1D1714, roughness: 0.55 }),
    suit: new THREE.MeshStandardMaterial({ color: 0x23232A, roughness: 0.7 }),
    shirt: new THREE.MeshStandardMaterial({ color: 0xECE6DA, roughness: 0.8 }),
    hexLamp: new THREE.MeshBasicMaterial({ color: 0xFFF1D6 }),
    hexLampOff: new THREE.MeshBasicMaterial({ color: 0x3A3630 }),
  };
  disposables.push(...Object.values(M));

  // Vloer van het hele kantoor met een gouden looppad (hoekig, geen decoratieve streepjes).
  // Indeling: breed scherm = twee rijen naast elkaar; smal (telefoon) = twee kolommen onder elkaar.
  const n = Math.max(agents.length, 1);
  const narrow = (container.clientWidth || innerWidth) < 700;
  const cols = narrow ? Math.min(n > 8 ? 3 : 2, n) : Math.min(n, Math.max(2, Math.ceil(Math.sqrt(n * 1.8)))), rowsN = Math.ceil(n / cols);
  const span = cols * (ROOM_W + GAP), depth = rowsN * ROOM_D + (rowsN - 1) * AISLE;
  const base = new THREE.Mesh(new THREE.BoxGeometry(span + 6, 0.2, depth + 6), M.floor);
  base.position.y = -0.1; scene.add(base);

  const hexGeo = new THREE.TorusGeometry(0.36, 0.028, 4, 6); hexGeo.rotateX(Math.PI / 2);
  const hexFill = new THREE.CircleGeometry(0.3, 6); hexFill.rotateX(Math.PI / 2);
  disposables.push(hexGeo, hexFill);

  const rooms = new Map();
  let selected = null;

  function statusTexture(a) {
    const s = STATUS[a.status] || STATUS.beschikbaar;
    return canvasTex(1024, 576, (g, w, h) => {
      g.fillStyle = "#0B0B0D"; g.fillRect(0, 0, w, h);
      const grd = g.createRadialGradient(w * 0.85, 0, 0, w * 0.85, 0, w * 0.8);
      grd.addColorStop(0, "rgba(185,151,91,.22)"); grd.addColorStop(1, "rgba(185,151,91,0)"); g.fillStyle = grd; g.fillRect(0, 0, w, h);
      marks(g, w, h);
      g.fillStyle = "#C9A96E"; g.font = "600 30px 'Geist Mono', monospace"; g.fillText(String(a.title || "").toUpperCase().slice(0, 34), 64, 96);
      g.fillStyle = "#F3EFE7"; g.font = "700 92px Geist, system-ui, sans-serif"; g.fillText(a.name, 64, 196);
      g.fillStyle = hex(s.color); g.beginPath(); g.arc(80, 268, 14, 0, Math.PI * 2); g.fill();
      g.font = "600 44px Geist, system-ui, sans-serif"; g.fillText(a.statusLabel || s.label, 108, 284);
      g.fillStyle = "#C8C2B8"; g.font = "400 38px Geist, system-ui, sans-serif";
      const task = a.current ? a.current.title : a.last ? `Laatst: ${a.last.title}` : a.connection?.connected === false ? "Uitvoering nog niet aangesloten" : "Geen taak";
      wrap(g, task, 64, 362, w - 128, 50, 2);
      g.fillStyle = "#9C958A"; g.font = "500 30px 'Geist Mono', monospace";
      g.fillText(`WACHTRIJ ${a.queue || 0}   ·   ${a.xp?.xp || 0} XP`, 64, h - 64);
    });
  }
  function signTexture(a) {
    return canvasTex(1024, 192, (g, w, h) => {
      g.fillStyle = "#0A0A0C"; g.fillRect(0, 0, w, h);
      g.strokeStyle = hex(GOLD); g.lineWidth = 4; g.strokeRect(6, 6, w - 12, h - 12);
      g.fillStyle = "#F3EFE7"; g.font = "800 84px Geist, system-ui, sans-serif"; g.fillText(a.name.toUpperCase(), 48, 120);
      g.fillStyle = "#C9A96E"; g.font = "600 30px 'Geist Mono', monospace"; g.textAlign = "right"; g.fillText(String(a.title || "").toUpperCase().slice(0, 26), w - 48, 116);
    });
  }

  function person(i, tint) {
    const p = new THREE.Group();
    const skin = new THREE.MeshStandardMaterial({ color: SKIN[i % SKIN.length], roughness: 0.6 });
    const hair = new THREE.MeshStandardMaterial({ color: HAIR[(i * 3) % HAIR.length], roughness: 0.7 });
    const tie = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.4, metalness: 0.3 });
    disposables.push(skin, hair, tie);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.42, 6, 14), M.suit); torso.position.y = 1.08; torso.scale.z = 0.72;
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.02), M.shirt); collar.position.set(0, 1.26, 0.17);
    const tieM = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.26, 0.02), tie); tieM.position.set(0, 1.18, 0.185);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.1, 10), skin); neck.position.y = 1.45;
    const head = new THREE.Group(); head.position.y = 1.62;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 18), skin); skull.scale.set(0.92, 1.08, 0.98);
    const hairM = new THREE.Mesh(new THREE.SphereGeometry(0.178, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), hair); hairM.position.y = 0.03; hairM.rotation.x = -0.25;
    head.add(skull, hairM);
    const arm = (side) => {
      const g = new THREE.Group(); g.position.set(0.3 * side, 1.3, 0.02);
      const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.3, 4, 10), M.suit); upper.position.y = -0.17;
      const fore = new THREE.Group(); fore.position.y = -0.34;
      const lower = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.28, 4, 10), M.suit); lower.rotation.x = Math.PI / 2; lower.position.z = 0.17;
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), skin); hand.position.z = 0.36;
      fore.add(lower, hand); fore.rotation.x = -0.15; g.add(upper, fore); g.rotation.x = -0.55;
      g.userData.fore = fore;
      return g;
    };
    const armL = arm(-1), armR = arm(1);
    const legs = new THREE.Group();
    for (const s of [-1, 1]) {
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.36, 4, 10), M.suit); thigh.rotation.x = Math.PI / 2; thigh.position.set(0.12 * s, 0.68, 0.22);
      const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.4, 4, 10), M.suit); shin.position.set(0.12 * s, 0.38, 0.44);
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.26), M.dark); shoe.position.set(0.12 * s, 0.06, 0.52);
      legs.add(thigh, shin, shoe);
    }
    p.add(torso, collar, tieM, neck, head, armL, armR, legs);
    p.userData = { head, torso, armL, armR };
    p.traverse(o => { if (o.isMesh && o.geometry) disposables.push(o.geometry); });
    return p;
  }

  function buildRoom(a, i) {
    const tint = AGENT_TINT[a.key] ?? GOLD;
    const row = Math.floor(i / cols), col = i % cols;
    const g = new THREE.Group();
    // Twee rijen, allebei met de open kant naar de camera; de camera kijkt van schuin boven
    // over de achterwand van de voorste rij heen.
    const inRow = row === rowsN - 1 ? n - row * cols : cols; // laatste rij gecentreerd
    g.position.set((col - (inRow - 1) / 2) * (ROOM_W + GAP), 0, (row - (rowsN - 1) / 2) * (ROOM_D + AISLE));
    g.userData.roomKey = a.key;
    scene.add(g);
    const add = (geo, mat, x, y, z, parent = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); disposables.push(geo); return m; };

    add(new THREE.BoxGeometry(ROOM_W, 0.04, ROOM_D), M.roomFloor, 0, 0.02, 0);
    add(new THREE.BoxGeometry(ROOM_W, ROOM_H, 0.16), M.wall, 0, ROOM_H / 2, -ROOM_D / 2);
    // Glazen zijwanden en voorwand met deuropening; gouden stijlen.
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.05, ROOM_H, ROOM_D), M.glass, s * ROOM_W / 2, ROOM_H / 2, 0);
    add(new THREE.BoxGeometry(ROOM_W * 0.62, ROOM_H, 0.05), M.glass, -ROOM_W * 0.19, ROOM_H / 2, ROOM_D / 2);
    for (const [x, z] of [[-ROOM_W / 2, ROOM_D / 2], [ROOM_W / 2, ROOM_D / 2], [-ROOM_W / 2, -ROOM_D / 2], [ROOM_W / 2, -ROOM_D / 2], [ROOM_W * 0.12, ROOM_D / 2]]) add(new THREE.BoxGeometry(0.07, ROOM_H, 0.07), M.gold, x, ROOM_H / 2, z);
    const topFrame = add(new THREE.BoxGeometry(ROOM_W, 0.07, 0.07), M.gold, 0, ROOM_H, ROOM_D / 2);

    // Naambord boven de deur.
    const sign = signTexture(a); disposables.push(sign.tex);
    const signM = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.49), new THREE.MeshBasicMaterial({ map: sign.tex, toneMapped: false }));
    // Naambord op een kopband boven de achterwand (zweeft niet voor de kamer).
    add(new THREE.BoxGeometry(ROOM_W, 0.62, 0.16), M.wall, 0, ROOM_H + 0.31, -ROOM_D / 2);
    signM.position.set(0, ROOM_H + 0.31, -ROOM_D / 2 + 0.09); g.add(signM); disposables.push(signM.geometry, signM.material);

    // Cinewall: groot scherm op de achterwand met echt opgeleverd werk.
    add(new THREE.BoxGeometry(4.9, 2.2, 0.08), M.dark, 0, 1.95, -ROOM_D / 2 + 0.12);
    const cineMat = new THREE.MeshBasicMaterial({ map: workTex[i % workTex.length], toneMapped: false });
    const cine = new THREE.Mesh(new THREE.PlaneGeometry(4.7, 2.66 * 0.75), cineMat); cine.position.set(0, 1.95, -ROOM_D / 2 + 0.17); g.add(cine);
    disposables.push(cine.geometry, cineMat);
    for (const [x, y, w, h] of [[0, 3.07, 4.98, 0.04], [0, 0.83, 4.98, 0.04], [-2.47, 1.95, 0.04, 2.28], [2.47, 1.95, 0.04, 2.28]]) add(new THREE.BoxGeometry(w, h, 0.04), M.gold, x, y, -ROOM_D / 2 + 0.18);
    const cineGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xE2CA97, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending }));
    cineGlow.scale.set(7, 4, 1); cineGlow.position.set(0, 1.95, -ROOM_D / 2 + 0.5); g.add(cineGlow); disposables.push(cineGlow.material);

    // Eigen tv aan de zijwand: live status uit HQ.
    const st = statusTexture(a); disposables.push(st.tex);
    add(new THREE.BoxGeometry(0.06, 1.0, 1.72), M.dark, -ROOM_W / 2 + 0.2, 1.75, 0.4);
    const tvMat = new THREE.MeshBasicMaterial({ map: st.tex, toneMapped: false });
    const tv = new THREE.Mesh(new THREE.PlaneGeometry(1.62, 0.91), tvMat); tv.rotation.y = Math.PI / 2; tv.position.set(-ROOM_W / 2 + 0.24, 1.75, 0.4); g.add(tv);
    disposables.push(tv.geometry, tvMat);

    // Dikste bureau: zwart blad van 14 cm met gouden rand, massieve zijpanelen.
    const desk = new THREE.Group(); desk.position.set(0.3, 0, 0.55); g.add(desk);
    add(new THREE.BoxGeometry(2.9, 0.14, 1.25), M.desk, 0, 0.84, 0, desk);
    add(new THREE.BoxGeometry(2.92, 0.03, 0.03), M.gold, 0, 0.8, 0.63, desk);
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.16, 0.78, 1.2), M.deskSide, s * 1.33, 0.39, 0, desk);
    add(new THREE.BoxGeometry(2.5, 0.5, 0.06), M.deskSide, 0, 0.5, -0.5, desk);
    // PC met een lichtstrip in de status- of accentkleur.
    add(new THREE.BoxGeometry(0.26, 0.56, 0.56), M.dark, 1.0, 0.29, -0.1, desk);
    const stripMat = new THREE.MeshBasicMaterial({ color: tint }); disposables.push(stripMat);
    add(new THREE.BoxGeometry(0.02, 0.46, 0.02), stripMat, 0.86, 0.3, 0.18, desk);
    // Twee schermen met de status (zelfde bron als de tv).
    const scrMat = new THREE.MeshBasicMaterial({ map: st.tex, toneMapped: false }); disposables.push(scrMat);
    for (const s of [-1, 1]) {
      const mon = new THREE.Group(); mon.position.set(s * 0.52, 1.2, 0.3); mon.rotation.y = Math.PI + s * 0.22; desk.add(mon);
      add(new THREE.BoxGeometry(0.96, 0.56, 0.04), M.dark, 0, 0, 0, mon);
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.5), scrMat); scr.position.z = 0.022; mon.add(scr); disposables.push(scr.geometry);
      add(new THREE.BoxGeometry(0.05, 0.26, 0.05), M.gold, 0, -0.38, -0.02, mon);
    }
    add(new THREE.BoxGeometry(0.62, 0.02, 0.2), M.dark, 0, 0.92, -0.32, desk); // toetsenbord
    // Stoel.
    const chair = new THREE.Group(); chair.position.set(0.3, 0, -0.62); chair.rotation.y = Math.PI; g.add(chair);
    add(new THREE.BoxGeometry(0.6, 0.1, 0.56), M.leather, 0, 0.56, 0, chair);
    add(new THREE.BoxGeometry(0.6, 0.78, 0.09), M.leather, 0, 1.0, 0.27, chair);
    add(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 8), M.gold, 0, 0.28, 0, chair);
    add(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 5), M.dark, 0, 0.03, 0, chair);

    // Medewerker achter het bureau, gezicht naar voren (naar jou), cinewall erachter.
    const who = person(i, tint); who.position.set(0.3, 0, -0.5); g.add(who);

    // Honingraatplafond: zeshoekige lampen in een raat.
    const lamps = new THREE.Group(); lamps.position.set(0, ROOM_H - 0.05, 0); g.add(lamps);
    const r = 0.36, w = Math.sqrt(3) * r * 1.08, hgt = 1.5 * r * 1.08;
    const lampMeshes = [];
    for (let row2 = -3; row2 <= 3; row2++) for (let c = -4; c <= 4; c++) {
      const x = c * w + (row2 % 2 ? w / 2 : 0), z = row2 * hgt;
      // Raat boven het bureau en de cinewall; de voorkant blijft open zodat je naar binnen kijkt.
      if (Math.abs(x) > 2.5 || z < -ROOM_D / 2 + 0.5 || z > 0.9) continue;
      const ring = new THREE.Mesh(hexGeo, M.hexLamp); ring.position.set(x, 0, z); ring.rotation.y = Math.PI / 6; lamps.add(ring); lampMeshes.push(ring);
      const fill = new THREE.Mesh(hexFill, new THREE.MeshBasicMaterial({ color: 0xFFE7BF, transparent: true, opacity: 0.06, side: THREE.DoubleSide, depthWrite: false }));
      fill.position.set(x, -0.01, z); fill.rotation.y = Math.PI / 6; lamps.add(fill); disposables.push(fill.material);
    }
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xFFE3B0, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.scale.set(5.5, 2.2, 1); halo.position.set(0, ROOM_H - 0.4, -1); g.add(halo); disposables.push(halo.material);
    const light = coarse ? null : new THREE.PointLight(0xFFE6C0, 30, 9, 1.4);
    if (light) { light.position.set(0, ROOM_H - 0.5, 0.2); g.add(light); }

    // Statuslamp boven de kamer.
    const orbMat = new THREE.MeshBasicMaterial({ color: 0xffffff }); disposables.push(orbMat);
    const orb = add(new THREE.OctahedronGeometry(0.16, 0), orbMat, 1.65, ROOM_H + 0.31, -ROOM_D / 2 + 0.25);
    const orbGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
    orbGlow.scale.set(1.1, 1.1, 1); orb.add(orbGlow); disposables.push(orbGlow.material);

    const room = { a, g, who, chair, st, sign, signM, lamps, lampMeshes, halo, light, orb, orbMat, orbGlow, stripMat, topFrame, cine, cineMat, workIdx: i, phase: i * 1.7, tint };
    rooms.set(a.key, room);
    applyStatus(room, a);
    return room;
  }

  function applyStatus(room, a) {
    room.a = a;
    const s = STATUS[a.status] || STATUS.beschikbaar;
    const off = a.status === "niet_gekoppeld";
    room.who.visible = !off;
    room.orbMat.color.setHex(s.color); room.orbGlow.material.color.setHex(s.color);
    room.stripMat.color.setHex(off ? 0x2A2824 : a.status === "bezig" ? GOLD_HI : room.tint);
    for (const l of room.lampMeshes) l.material = off ? M.hexLampOff : M.hexLamp;
    room.halo.material.opacity = off ? 0.05 : 0.35;
    if (room.light) room.light.intensity = off ? 3 : 30;
    room.cineMat.color.setScalar(off ? 0.25 : 1);
    // Tekst van tv en schermen opnieuw tekenen (zelfde canvas).
    const fresh = statusTexture(a);
    room.st.g.drawImage(fresh.canvas, 0, 0); room.st.tex.needsUpdate = true; fresh.tex.dispose();
  }

  agents.forEach(buildRoom);
  // Lettertype geladen? Dan borden en schermen opnieuw tekenen (anders tijdelijk systeemletter).
  document.fonts?.ready.then(() => { if (!alive) return; for (const r of rooms.values()) { applyStatus(r, r.a); const f = signTexture(r.a); r.sign.g.drawImage(f.canvas, 0, 0); r.sign.tex.needsUpdate = true; f.tex.dispose(); } wake(); });

  // Overdracht: een gouden lichtbol vliegt van de ene kamer naar de andere (alleen echte events).
  const flights = [];
  function handoff(from, to) {
    const A = rooms.get(from), B = rooms.get(to);
    if (!A || !B) return;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: GOLD_HI, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    sp.scale.set(1.2, 1.2, 1); scene.add(sp);
    const p0 = A.orb.getWorldPosition(new THREE.Vector3()), p1 = B.orb.getWorldPosition(new THREE.Vector3());
    flights.push({ sp, p0, p1, t: 0 });
    if (reducedMotion) wake();
  }

  // Camera: eerst het hele kantoor, bij selectie zachtjes naar de kamer.
  // Startpositie: het hele kantoor in beeld, ook op een smal (staand) scherm.
  const home = { pos: new THREE.Vector3(), target: new THREE.Vector3(0, 0.4, 0.8) };
  let userMoved = false;
  function fitHome() {
    const vfov = THREE.MathUtils.degToRad(camera.fov), hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    const needW = span + 4, needD = depth * 0.86 + 4;
    const dist = Math.max(needW / (2 * Math.tan(hfov / 2)), needD / (2 * Math.tan(vfov / 2)) * 1.05) * 1.02;
    home.pos.copy(home.target).add(new THREE.Vector3(0, 0.8, 0.62).normalize().multiplyScalar(dist));
    controls.maxDistance = Math.max(46, dist * 1.3);
    scene.fog.near = dist * 1.1; scene.fog.far = dist * 2.6; camera.far = dist * 4; camera.updateProjectionMatrix();
    if (!userMoved && !fly) { camera.position.copy(home.pos); controls.target.copy(home.target); }
  }
  controls.addEventListener("start", () => { userMoved = true; });
  let fly = null;
  function focus(k) {
    const r = rooms.get(k); if (!r) return;
    const t = r.g.localToWorld(new THREE.Vector3(0, 1.1, -0.4));
    const p = r.g.localToWorld(new THREE.Vector3(2.4, 4.6, 8.2));
    fly = { from: camera.position.clone(), to: p, tf: controls.target.clone(), tt: t, k: 0 };
    wake();
  }
  function select(k, { move = false } = {}) {
    selected = k;
    for (const [key2, r] of rooms) { r.signM.scale.setScalar(key2 === k ? 1.08 : 1); r.topFrame.material = key2 === k ? selMat : M.gold; }
    if (move) focus(k);
    wake();
  }
  const selMat = new THREE.MeshBasicMaterial({ color: GOLD_HI }); disposables.push(selMat);

  // Klikken (zonder slepen) selecteert een kamer.
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  let down = null;
  const el = renderer.domElement;
  const roomAt = (e) => {
    const b = el.getBoundingClientRect();
    ptr.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    const hit = ray.intersectObjects([...rooms.values()].map(r => r.g), true)[0];
    let o = hit?.object;
    while (o && !o.userData.roomKey) o = o.parent;
    return o?.userData.roomKey || null;
  };
  el.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY }; });
  el.addEventListener("pointerup", (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
    const k = roomAt(e); if (k) { select(k, { move: true }); onSelect(k); }
  });
  el.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") el.style.cursor = roomAt(e) ? "pointer" : "grab"; });
  el.addEventListener("dblclick", () => { fly = { from: camera.position.clone(), to: home.pos.clone(), tf: controls.target.clone(), tt: home.target.clone(), k: 0 }; wake(); });
  controls.addEventListener("change", () => wake());

  // Afmetingen volgen de container.
  const ro = new ResizeObserver(() => {
    const w = container.clientWidth, h = container.clientHeight || 520;
    renderer.setSize(w, h, false); renderer.domElement.style.width = "100%"; renderer.domElement.style.height = `${h}px`;
    camera.aspect = w / h; camera.updateProjectionMatrix(); fitHome(); wake();
  });
  ro.observe(container);

  // Tekenlus: alleen zolang het kantoor zichtbaar is; bij "minder beweging" alleen bij wijzigingen.
  const clock = new THREE.Clock();
  let raf = 0, alive = true, idleFrames = 0, cineTimer = 0;
  let inFrame = false;
  // Eén geplande frame tegelijk: ook als de camera tijdens het tekenen een wijziging meldt.
  function wake() { idleFrames = 0; if (!raf && !inFrame && alive && !document.hidden) raf = requestAnimationFrame(frame); }
  function frame() {
    raf = 0; inFrame = true;
    try { tick(); } finally { inFrame = false; }
    if (!alive || document.hidden) return;
    if (!raf && (!reducedMotion || fly || flights.length || idleFrames < 20)) raf = requestAnimationFrame(frame);
  }
  function tick() {
    if (!alive) return;
    if (!container.isConnected) { destroy(); return; }
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    if (fly) {
      fly.k = Math.min(1, fly.k + dt / 1.1); const e = 1 - Math.pow(1 - fly.k, 3);
      camera.position.lerpVectors(fly.from, fly.to, e); controls.target.lerpVectors(fly.tf, fly.tt, e);
      if (fly.k >= 1) fly = null;
    }
    controls.update();
    if (!reducedMotion) {
      cineTimer += dt;
      if (cineTimer > 9) { cineTimer = 0; for (const r of rooms.values()) if (r.a.status !== "niet_gekoppeld") { r.workIdx = (r.workIdx + 1) % workTex.length; r.cineMat.map = workTex[r.workIdx]; } }
      for (const r of rooms.values()) {
        const ud = r.who.userData, st = r.a.status, ph = t + r.phase;
        ud.torso.scale.y = 1 + Math.sin(ph * 1.6) * 0.012; // ademen
        if (st === "bezig") {
          ud.armL.userData.fore.rotation.x = -0.15 + Math.sin(ph * 14) * 0.09;
          ud.armR.userData.fore.rotation.x = -0.15 + Math.sin(ph * 14 + 1.4) * 0.09;
          ud.head.rotation.x = 0.12 + Math.sin(ph * 1.3) * 0.03; ud.head.rotation.y = Math.sin(ph * 0.6) * 0.18;
          r.orb.rotation.y += dt * 2.4;
          r.orbGlow.material.opacity = 0.55 + Math.sin(t * 4) * 0.25;
        } else if (st === "wacht_op_goedkeuring") {
          ud.head.rotation.y = Math.PI * 0.18 * Math.sin(ph * 0.8); ud.head.rotation.x = -0.05;
          ud.armR.rotation.x = -1.9 + Math.sin(ph * 3) * 0.12; // hand omhoog: jouw beurt
          r.orbGlow.material.opacity = 0.4 + (Math.sin(t * 3) > 0 ? 0.4 : 0);
        } else {
          ud.armL.userData.fore.rotation.x = -0.15; ud.armR.userData.fore.rotation.x = -0.15; ud.armR.rotation.x = -0.55;
          ud.head.rotation.x = st === "mislukt" ? 0.32 : 0.06; ud.head.rotation.y = Math.sin(ph * 0.25) * 0.12;
          r.orbGlow.material.opacity = 0.5;
        }
      }
    }
    for (let i = flights.length - 1; i >= 0; i--) {
      const f = flights[i]; f.t += dt / 1.4;
      const k = Math.min(1, f.t);
      f.sp.position.lerpVectors(f.p0, f.p1, k); f.sp.position.y += Math.sin(k * Math.PI) * 3.5;
      if (f.t >= 1) { scene.remove(f.sp); f.sp.material.dispose(); flights.splice(i, 1); }
    }
    renderer.render(scene, camera);
    idleFrames++;
  }
  const onVis = () => { if (!document.hidden) wake(); };
  document.addEventListener("visibilitychange", onVis);
  wake();

  function update(list) {
    for (const a of list) { const r = rooms.get(a.key); if (r) applyStatus(r, a); }
    wake();
  }
  function destroy() {
    if (!alive) return;
    alive = false; cancelAnimationFrame(raf); ro.disconnect(); controls.dispose();
    document.removeEventListener("visibilitychange", onVis);
    for (const d of disposables) d.dispose?.();
    renderer.dispose(); renderer.forceContextLoss?.(); renderer.domElement.remove();
  }
  return { update, select, handoff, destroy, focus };
}

/** WebGL beschikbaar? (anders valt HQ terug op de plattegrond) */
export function webglAvailable() {
  try { const c = document.createElement("canvas"); return Boolean(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; }
}
