// Rendert een geanimeerde sketch (script → MP4 1080×1920, 30 fps) met:
//  - Nederlandse AI-stem per tekstregel (Piper, open source, lokaal; of een eigen opname),
//  - lipsync uit het volume van de stem,
//  - 3D-personages en decors (stage.js) frame voor frame in Chromium,
//  - meme-geluidseffecten (zelf gesynthetiseerd met ffmpeg, geen rechten van derden),
//  - TikTok-ondertitels (woord voor woord) in beeld.
// Draait op de render-machine (lokaal of GitHub Actions), niet in Cloudflare.
import http from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../..");
const FPS = 30;

function run(cmd, args, input) {
  return new Promise((res, rej) => {
    const p = spawn(cmd, args, { stdio: [input ? "pipe" : "ignore", "pipe", "pipe"] });
    let out = Buffer.alloc(0), err = "";
    p.stdout.on("data", d => (out = Buffer.concat([out, d])));
    p.stderr.on("data", d => (err = (err + d).slice(-3000)));
    p.on("error", rej);
    p.on("close", c => (c === 0 ? res(out) : rej(new Error(`${path.basename(cmd)} faalde (${c}): ${err.split("\n").filter(Boolean).slice(-2).join(" | ")}`))));
    if (input) { p.stdin.end(input); }
  });
}

/** Stem voor één regel: Piper (gratis, lokaal). Geeft wav-pad, duur en mondbeweging per frame. */
export async function voiceLine(text, { voice, out, speed = 1.0, piper = process.env.HQ_PIPER || "piper", voices = process.env.HQ_PIPER_VOICES, ffmpeg = "ffmpeg" }) {
  const model = path.join(voices, `${voice}.onnx`);
  if (!existsSync(model)) throw new Error(`Stem ${voice} ontbreekt in ${voices}.`);
  const raw = out.replace(/\.wav$/, ".raw.wav");
  await run(piper, ["-m", model, "-f", raw, "--length_scale", String(1 / speed), "--sentence_silence", "0.15"], Buffer.from(text));
  // Iets voller en luider (zoals TikTok-stemmen), 48 kHz.
  await run(ffmpeg, ["-y", "-loglevel", "error", "-i", raw, "-af", "highpass=f=80,acompressor=threshold=-18dB:ratio=3,volume=2.2,aresample=48000", out]);
  const pcm = await run(ffmpeg, ["-loglevel", "error", "-i", out, "-ac", "1", "-ar", "16000", "-f", "s16le", "-"]);
  const n = pcm.length / 2, per = 16000 / FPS, env = [];
  let peak = 1;
  for (let f = 0; f * per < n; f++) {
    let s = 0; const a = Math.floor(f * per), b = Math.min(n, Math.floor((f + 1) * per));
    for (let i = a; i < b; i++) { const v = pcm.readInt16LE(i * 2); s += v * v; }
    const rms = Math.sqrt(s / Math.max(1, b - a)); env.push(rms); peak = Math.max(peak, rms);
  }
  return { file: out, dur: n / 16000, env: env.map(v => Math.round(Math.min(1, (v / peak) * 1.4) * 100) / 100) };
}

/** Geluidseffecten, zelf gemaakt (geen samples van derden). */
const SFX = {
  boom: "sine=f=55:d=1.2,volume=6,afade=t=out:st=0.1:d=1.1",
  whoosh: "anoisesrc=d=0.45:c=pink:a=0.6,highpass=f=600,lowpass=f=5000,afade=t=in:d=0.2,afade=t=out:st=0.2:d=0.25",
  ding: "sine=f=1320:d=0.6,volume=0.8,afade=t=out:st=0.05:d=0.55",
  buzz: "sine=f=160:d=0.35,volume=0.9,tremolo=f=30:d=1",
  pop: "sine=f=900:d=0.08,volume=0.7,afade=t=out:st=0.02:d=0.06",
  scratch: "anoisesrc=d=0.35:c=white:a=0.5,bandpass=f=1800:w=900,vibrato=f=12:d=1,afade=t=out:st=0.15:d=0.2",
};

const PAGE = (scriptJson) => `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="/assets/fonts/fonts.css">
<style>
html,body{margin:0;width:720px;height:1280px;overflow:hidden;background:#070708}
canvas{display:block;width:720px;height:1280px}
#ov{position:absolute;left:40px;right:90px;top:0;bottom:0;pointer-events:none;display:flex;flex-direction:column;justify-content:center;gap:24px}
.cap{font:900 52px/1.08 Geist,system-ui,sans-serif;color:#fff;text-align:center;letter-spacing:-.01em;
  -webkit-text-stroke:7px #000;paint-order:stroke fill;text-transform:none}
.cap .hot{color:#E2CA97}
.cap.top{position:absolute;top:170px;left:0;right:0;font-size:50px;font-weight:900}
.cap.low{position:absolute;bottom:300px;left:0;right:0}
.cap.big{font-size:80px}
.cap.twist{font-size:74px;color:#E2CA97}
.cap.cta{position:absolute;bottom:330px;left:0;right:0;font-size:44px}
#flash{position:absolute;inset:0;background:#fff;opacity:0}
</style></head><body><canvas id="c" width="720" height="1280"></canvas><div id="ov"></div><div id="flash"></div>
<script type="module">
import { createStudio } from "/scripts/render/sketch/stage.js";
const script = ${scriptJson};
await document.fonts.ready;
window.studio = createStudio(document.getElementById("c"), script);
window.ready = true;
</script></body></html>`;

function serve(page) {
  const T = { ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".html": "text/html" };
  const srv = http.createServer(async (q, s) => {
    const u = decodeURIComponent(new URL(q.url, "http://x").pathname);
    if (u === "/stage.html") { s.writeHead(200, { "content-type": "text/html" }); return s.end(page); }
    const f = path.join(root, path.normalize(u));
    if (!f.startsWith(root) || !/^\/(hq\/assets\/vendor|scripts\/render\/sketch|assets\/fonts)\//.test(u)) { s.writeHead(404); return s.end(); }
    try { const b = await readFile(f); s.writeHead(200, { "content-type": T[path.extname(f)] || "application/octet-stream" }); s.end(b); } catch { s.writeHead(404); s.end(); }
  });
  return new Promise(r => srv.listen(0, "127.0.0.1", () => r(srv)));
}

/**
 * script = { title, cast:{id:look}, voices:{id:"nl_NL-ronnie-medium"}, lines:{key:{who,text,speed}}, shots:[...], end_card }
 * Shots met dur:"auto" krijgen de duur van hun tekst + marge.
 */
export async function renderSketch(script, { outDir, onStep = async () => {}, ffmpeg = "ffmpeg", chromium } = {}) {
  await mkdir(path.join(outDir, "frames"), { recursive: true });
  // 1. Stemmen
  await onStep("Stemmen inspreken (AI-stem)");
  const voice = {};
  for (const [key, l] of Object.entries(script.lines || {})) {
    voice[key] = await voiceLine(l.text, { voice: script.voices?.[l.who] || "nl_NL-ronnie-medium", speed: l.speed || 1.05, out: path.join(outDir, `v-${key}.wav`), ffmpeg });
  }
  // 2. Duur per shot
  for (const s of script.shots) {
    if (s.dur === "auto" || !s.dur) {
      const ends = (s.actors || []).filter(a => a.say).map(a => (a.sayAt || 0) + voice[a.say].dur);
      s.dur = Math.max(s.min || 1.2, ...ends.map(e => e + (s.pad ?? 0.35)));
    }
    s.dur = Math.round(s.dur * FPS) / FPS;
  }
  const total = script.shots.reduce((a, s) => a + s.dur, 0);
  const full = { ...script, voice: Object.fromEntries(Object.entries(voice).map(([k, v]) => [k, { env: v.env, dur: v.dur }])) };
  // 3. Beelden
  await onStep(`Beelden tekenen (${Math.round(total * FPS)} frames)`);
  const srv = await serve(PAGE(JSON.stringify(full)));
  const req = createRequire(path.join(root, "package.json"));
  const { chromium: cr } = req("playwright-core");
  const browser = await cr.launch({ executablePath: chromium || process.env.HQ_CHROMIUM_PATH || undefined, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 720, height: 1280 }, deviceScaleFactor: 1 });
    const errs = []; page.on("pageerror", e => errs.push(e.message));
    await page.goto(`http://127.0.0.1:${srv.address().port}/stage.html`);
    await page.waitForFunction(() => window.ready === true, null, { timeout: 30_000 }).catch(() => { throw new Error(`Studio start niet: ${errs.join(" | ")}`); });
    const n = Math.round(total * FPS);
    for (let i = 0; i < n; i++) {
      if (process.env.SKETCH_REUSE_FRAMES && existsSync(path.join(outDir, "frames", `f${String(i).padStart(5, "0")}.jpg`))) continue;
      await page.evaluate((t) => window.studio.renderAt(t), i / FPS);
      await page.screenshot({ path: path.join(outDir, "frames", `f${String(i).padStart(5, "0")}.jpg`), type: "jpeg", quality: 90 });
    }
  } finally { await browser.close(); srv.close(); }
  // 4. Geluid: stemmen en effecten op hun tijd
  await onStep("Geluid mixen");
  const starts = []; let acc = 0;
  for (const s of script.shots) { starts.push(acc); acc += s.dur; }
  const clips = [];
  script.shots.forEach((s, i) => {
    for (const a of s.actors || []) if (a.say) clips.push({ file: voice[a.say].file, at: starts[i] + (a.sayAt || 0), vol: 1 });
    for (const fx of s.sfx || []) clips.push({ sfx: fx.type, at: starts[i] + (fx.at || 0), vol: fx.vol || 1 });
  });
  const args = ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", path.join(outDir, "frames", "f%05d.jpg")];
  clips.forEach(c => { if (c.file) args.push("-i", c.file); else args.push("-f", "lavfi", "-i", SFX[c.sfx]); });
  args.push("-f", "lavfi", "-t", String(total), "-i", "anullsrc=r=48000:cl=stereo");
  const parts = clips.map((c, i) => `[${i + 1}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${c.vol},adelay=${Math.round(c.at * 1000)}|${Math.round(c.at * 1000)}[a${i}]`);
  const mix = `[${clips.length + 1}:a]${clips.map((_, i) => `[a${i}]`).join("")}amix=inputs=${clips.length + 1}:duration=first:normalize=0,alimiter=limit=0.9[aout]`;
  const vf = `[0:v]scale=1080:1920:flags=lanczos,format=yuv420p[vout]`;
  const video = path.join(outDir, "video.mp4");
  args.push("-filter_complex", [...parts, mix, vf].join(";"), "-map", "[vout]", "-map", "[aout]", "-t", String(total),
    "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p", "-r", String(FPS), "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", video);
  await run(ffmpeg, args);
  return { video, duration_s: Math.round(total * 100) / 100, bytes: (await stat(video)).size, shots: script.shots };
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  const [file, out] = process.argv.slice(2);
  const script = JSON.parse(await readFile(file, "utf8"));
  const t0 = Date.now();
  const r = await renderSketch(script, { outDir: out, onStep: async (m) => console.log(`· ${m} (${Math.round((Date.now() - t0) / 1000)} s)`) });
  console.log(`✓ ${r.video} · ${r.duration_s} s · ${(r.bytes / 1e6).toFixed(1)} MB · ${Math.round((Date.now() - t0) / 1000)} s`);
}
