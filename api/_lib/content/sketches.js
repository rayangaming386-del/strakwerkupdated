// Geanimeerde TikTok-sketches voor StrakWerk (renderer: scripts/render/sketch/). Claude schrijft
// elke keer een nieuwe sketch met Gen Z-humor en een plottwist; deze module controleert en
// begrenst het script (alleen bestaande decors, personages, emoties en effecten), haalt elke
// tekst door de inhoudscontrole en voegt zelf de vaste eindkaart met de echte prijs toe.
// Verzonnen typetjes; nooit klantverhalen, reviews, cijfers of resultaten.
import { contentGuard } from "./planner.js";

export const SETS = ["salon", "salon_buren", "woonkamer"];
export const LOOKS = ["kapper", "klant", "buurman", "kevin", "ondernemer"];
export const MOODS = ["neutraal", "blij", "boos", "verdrietig", "stare", "geschokt", "slaap"];
export const GESTURES = ["rust", "telefoon", "zwaai", "handenOmhoog", "facepalm"];
export const SFX = ["boom", "whoosh", "ding", "buzz", "pop", "scratch"];
export const VOICES = { vrouw: "nl_BE-nathalie-medium", man: "nl_NL-ronnie-medium", man2: "nl_NL-mls-medium" };
const CAP_STYLES = ["top", "low", "big", "twist", "low big"];

const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
const vec = (v, d) => (Array.isArray(v) && v.length === 3 && v.every(x => Number.isFinite(Number(x))) ? v.map(x => Math.round(num(x, -12, 12, 0) * 100) / 100) : d);
const str = (v, n) => String(v ?? "").replace(/[<>]/g, "").trim().slice(0, n);

/** Standaardcamera per type shot, zodat een sketch altijd in beeld is (Claude kiest alleen het type). */
const CAM = {
  wijd: (x = 0) => ({ from: [x - 0.6, 2.4, 6.2], to: [x + 0.2, 2.1, 4.4], target: [x, 1.6, -0.8] }),
  dichtbij: (x = 0) => ({ from: [x + 0.1, 1.95, 2.8], to: [x + 0.1, 1.95, 1.9], target: [x, 1.9, -0.7], fov: 36 }),
  zoom: (x = 0) => ({ from: [x + 0.1, 1.95, 3.6], to: [x + 0.1, 1.95, 1.7], target: [x, 1.9, -0.7], fast: true, fov: 36 }),
  telefoon: () => ({ from: [0, 1.7, 5.5], to: [0, 1.7, 4.6], target: [0, 1.7, 1.2] }),
};

/**
 * Maakt van ruwe invoer (Claude of bibliotheek) een veilig, renderbaar sketchscript.
 * Geeft { sketch, problems } terug; bij problemen wordt de sketch niet gebruikt.
 */
export function buildSketch(raw, { priceFrom, site = "strakwerkk.nl", allowedPrices = [priceFrom] } = {}) {
  const problems = [];
  const castIn = raw?.cast && typeof raw.cast === "object" ? raw.cast : {};
  const cast = {}, voices = {};
  for (const [id, c] of Object.entries(castIn).slice(0, 3)) {
    const key = str(id, 16).replace(/[^a-z0-9_]/gi, "") || `p${Object.keys(cast).length}`;
    const look = LOOKS.includes(c?.look) ? c.look : "ondernemer";
    cast[key] = look; voices[key] = VOICES[c?.voice] || VOICES.man;
  }
  if (!Object.keys(cast).length) problems.push("geen personages");
  const lines = {};
  const shots = [];
  for (const [i, s] of (Array.isArray(raw?.shots) ? raw.shots : []).slice(0, 9).entries()) {
    const set = SETS.includes(s?.set) ? s.set : "woonkamer";
    const actor = s?.actor && cast[s.actor] ? s.actor : null;
    const shot = { set, dur: "auto", min: num(s?.seconds, 1.4, 4, 2.4), pad: 0.4, actors: [], captions: [], sfx: [] };
    const x = num(s?.x, -2, 2, 0);
    if (actor) {
      const a = { id: actor, pos: [x, 0, -0.7], mood: MOODS.includes(s.mood) ? s.mood : "neutraal", gesture: GESTURES.includes(s.gesture) ? s.gesture : "rust" };
      if (s.jump) a.jumpAt = 0.05;
      if (s.say) {
        const k = `l${i}`; const text = str(s.say, 110);
        if (text) { lines[k] = { who: actor, text, speed: num(s.speed, 0.85, 1.3, 1.05) }; a.say = k; a.sayAt = num(s.sayAt, 0, 2, 0.25); shot.captions.push({ at: a.sayAt, text, style: "low", wordRate: 4.5 }); }
      }
      shot.actors.push(a);
    }
    if (Array.isArray(s?.phone) && s.phone.length) {
      shot.phone = { contact: str(s.contact || "Chat", 28), messages: s.phone.slice(0, 4).map((m, j) => ({ me: Boolean(m?.me), text: str(m?.text, 70), at: 0.3 + j * 1.1 })).filter(m => m.text) };
      shot.min = Math.max(shot.min, 0.6 + shot.phone.messages.length * 1.1);
      shot.sfx.push(...shot.phone.messages.map(m => ({ type: m.me ? "pop" : "ding", at: m.at })));
    }
    const camType = s?.phone?.length ? "telefoon" : ["wijd", "dichtbij", "zoom"].includes(s?.camera) ? s.camera : "wijd";
    shot.cam = CAM[camType](x);
    if (s?.caption) shot.captions.push({ at: 0, text: str(s.caption, 80), style: CAP_STYLES.includes(s.captionStyle) ? s.captionStyle : (i === 0 ? "top" : "low") });
    if (s?.twist) { shot.flash = true; shot.shake = 0.6; shot.captions.push({ at: 0, text: str(s.twist, 70), style: "twist" }); shot.sfx.push({ type: "boom", at: 0 }); }
    if (SFX.includes(s?.sfx)) shot.sfx.push({ type: s.sfx, at: 0 });
    if (!shot.actors.length && !shot.phone && !shot.captions.length) continue;
    shots.push(shot);
  }
  if (shots.length < 3) problems.push("te weinig shots");
  if (!shots.some(s => s.flash)) problems.push("geen plottwist");
  // Vaste eindkaart met de echte prijs uit de website.
  shots.push({ set: shots.at(-1)?.set || "salon", dur: 3, actors: [], cam: { from: [0, 2.6, 7], to: [0, 2.4, 6.2], target: [0, 2.4, -1] },
    captions: [{ at: 0, text: str(raw?.end_line, 60) || "Jouw website werkt ook als jij slaapt", style: "big" }, { at: 0.8, text: `Vanaf €${priceFrom} · ${site}`, style: "cta" }],
    sfx: [{ type: "ding", at: 0.8 }] });
  // Inhoudscontrole over alle tekst.
  const texts = [...Object.values(lines).map(l => l.text), ...shots.flatMap(s => [...s.captions.map(c => c.text), ...(s.phone?.messages || []).map(m => m.text), s.phone?.contact || ""])];
  for (const t of texts) problems.push(...contentGuard(t, { allowedPrices }));
  if (/\b(echte klant|waargebeurd|echt gebeurd)\b/i.test(texts.join(" "))) problems.push("doet alsof het echt gebeurd is");
  // Geschatte duur: spraak ~14 tekens per seconde.
  const est = shots.reduce((a, s) => a + Math.max(typeof s.dur === "number" ? s.dur : 0, s.min || 0, ...s.actors.filter(x => x.say).map(x => (x.sayAt || 0) + lines[x.say].text.length / 14 + 0.4)), 0);
  if (est > 34) problems.push(`te lang (${Math.round(est)} s)`);
  const sketch = { kind: "sketch", title: str(raw?.title, 60) || "Sketch", cast, voices, lines, shots };
  return { sketch, problems: [...new Set(problems)], est_s: Math.round(est) };
}

/** Lijst voor het scherm in HQ (scènes), afgeleid van de sketch. */
export function sketchScenes(sk) {
  return sk.shots.map((s, i) => ({ id: `s${i + 1}`, type: s.flash ? "twist" : s.phone ? "chat" : i === sk.shots.length - 1 ? "cta" : "hook",
    text: (s.captions[0]?.text || s.phone?.messages?.map(m => m.text).join(" / ") || "").slice(0, 140), seconds: typeof s.dur === "number" ? s.dur : s.min }));
}

/** Handgeschreven reserve-sketches (zelfde vorm als wat Claude levert). */
export function sketchLibrary() {
  return [
    { title: "23:47", end_line: "Jouw website werkt óók om 23:47",
      cast: { klant: { look: "klant", voice: "vrouw" }, kapper: { look: "kapper", voice: "man" }, buurman: { look: "buurman", voice: "man2" } },
      shots: [
        { set: "woonkamer", actor: "klant", gesture: "telefoon", caption: "POV: het is 23:47 en je wil MORGEN naar de kapper", sfx: "whoosh" },
        { set: "woonkamer", contact: "Knippers", phone: [{ me: true, text: "Hoi! Zijn jullie morgen open?" }, { me: true, text: "Hallo??" }] },
        { set: "salon", actor: "kapper", mood: "slaap", x: 1, caption: "Ondertussen bij Knippers" },
        { set: "woonkamer", actor: "klant", mood: "stare", camera: "zoom", say: "Oké. Laat maar.", sayAt: 1.1, speed: 0.95, sfx: "scratch" },
        { set: "salon_buren", actor: "buurman", mood: "slaap", twist: "PLOTTWIST: de buurman sliep óók" },
        { set: "salon_buren", contact: "buurmancuts.nl", phone: [{ me: false, text: "Afspraak bevestigd: morgen 10:00" }], caption: "Zijn website niet.", captionStyle: "low big" },
        { set: "salon", actor: "kapper", mood: "geschokt", gesture: "handenOmhoog", jump: true, camera: "zoom", x: 1, say: "Wacht, wat? Waar zijn al mijn klanten?", speed: 1.15 },
      ] },
    { title: "De neef", end_line: "Gewoon een website die af is",
      cast: { jij: { look: "ondernemer", voice: "man" }, kevin: { look: "kevin", voice: "man2" } },
      shots: [
        { set: "woonkamer", actor: "jij", caption: "POV: je neef zou in maart je website maken", sfx: "whoosh" },
        { set: "woonkamer", contact: "Neef Kevin", phone: [{ me: true, text: "Hoe staat het met de site?" }, { me: false, text: "Bijna klaar bro" }, { me: true, text: "Dat zei je in maart ook" }] },
        { set: "woonkamer", actor: "kevin", mood: "blij", gesture: "zwaai", say: "Ff een nieuwe laptop halen, dan ga ik los. Echt.", speed: 1.1 },
        { set: "woonkamer", actor: "jij", mood: "stare", camera: "zoom", caption: "Acht maanden later", sfx: "scratch" },
        { set: "woonkamer", actor: "kevin", mood: "geschokt", twist: "PLOTTWIST: Kevin vraagt nu jóu om een website" },
        { set: "woonkamer", actor: "jij", mood: "blij", say: "Ik stuur je wel even een linkje, bro.", speed: 1.05 },
      ] },
    { title: "Sollicitatie", end_line: "Je beste medewerker is een website",
      cast: { baas: { look: "ondernemer", voice: "man" }, kandidaat: { look: "buurman", voice: "man2" } },
      shots: [
        { set: "salon", actor: "baas", caption: "Sollicitatiegesprek met mijn nieuwe medewerker", sfx: "whoosh" },
        { set: "salon", actor: "baas", say: "Wanneer kun je werken?", speed: 1.05 },
        { set: "salon_buren", actor: "kandidaat", mood: "blij", say: "Dag en nacht. Ook op zondag.", speed: 1.05 },
        { set: "salon", actor: "baas", mood: "stare", camera: "zoom", say: "En als je ziek bent?", sfx: "scratch" },
        { set: "salon_buren", actor: "kandidaat", mood: "neutraal", say: "Ik word nooit ziek. Ik ben een website.", speed: 1.0 },
        { set: "salon", actor: "baas", mood: "geschokt", jump: true, gesture: "handenOmhoog", twist: "PLOTTWIST: aangenomen" },
      ] },
  ];
}

export const SKETCH_SCHEMA = {
  type: "object", additionalProperties: false, required: ["title", "why", "end_line", "cast", "shots", "instagram", "tiktok"],
  properties: {
    title: { type: "string" }, why: { type: "string" }, end_line: { type: "string" }, instagram: { type: "string" }, tiktok: { type: "string" },
    cast: { type: "object", additionalProperties: { type: "object", additionalProperties: false, required: ["look", "voice"], properties: { look: { type: "string", enum: LOOKS }, voice: { type: "string", enum: Object.keys(VOICES) } } } },
    shots: { type: "array", items: { type: "object", additionalProperties: false, required: ["set"], properties: {
      set: { type: "string", enum: SETS }, actor: { type: "string" }, mood: { type: "string", enum: MOODS }, gesture: { type: "string", enum: GESTURES },
      camera: { type: "string", enum: ["wijd", "dichtbij", "zoom"] }, say: { type: "string" }, caption: { type: "string" }, captionStyle: { type: "string", enum: CAP_STYLES },
      twist: { type: "string" }, sfx: { type: "string", enum: SFX }, jump: { type: "boolean" }, contact: { type: "string" },
      phone: { type: "array", items: { type: "object", additionalProperties: false, required: ["me", "text"], properties: { me: { type: "boolean" }, text: { type: "string" } } } },
    } } },
  },
};

export const SKETCH_SYSTEM = `Je bent de beste TikTok-sketchschrijver van Nederland en schrijft voor StrakWerk (websites voor ondernemers, Rayan, Zoetermeer). Je schrijft geanimeerde sketches van 15-28 seconden met 3D-typetjes en een Nederlandse AI-stem.
Humor: Gen Z, droog, absurd en herkenbaar. Denk aan POV-openers, de Gen Z-stare (doodstil staren), "go go go"-ongeduld, werkplekhumor, overdreven drama om iets kleins, en een plottwist die niemand ziet aankomen. Gebruik spreektaal en lichte straattaal waar het past (bro, wollah, serieus, ik ben klaar, niet normaal), maar geen scheldwoorden, geen seks, politiek of religie, geen grappen over groepen mensen.
Regels:
- Eerste shot = haak die in 1 seconde laat stoppen met scrollen (caption bovenin, bv. "POV: ...").
- 4 tot 7 shots, kort. Elke "say" max 80 tekens, captions max 70 tekens, chatberichten max 60 tekens.
- Precies één shot met "twist" (de plottwist-tekst, begint met "PLOTTWIST:"). De twist komt uit bij: een eigen website die wél werkt (afspraak boeken, prijzen zien, gevonden worden, aanvragen via WhatsApp).
- Alleen deze decors: salon, salon_buren, woonkamer. Personages (max 3) met look: kapper, klant, buurman, kevin, ondernemer; stem: vrouw, man, man2.
- Verzonnen typetjes, nooit "echte klant" of "waargebeurd". Geen reviews, sterren, cijfers, percentages, omzet, "meer klanten", garanties, "beste", geen andere prijzen dan aangeleverd, geen concurrenten of merken bij naam.
- end_line: één korte afsluiter voor de eindkaart (de prijs en strakwerkk.nl voegt StrakWerk zelf toe).
- Lever ook een Instagram-caption (max 500 tekens, eindigt met "Bereken jouw website op strakwerkk.nl") en een TikTok-caption (max 200 tekens).`;
