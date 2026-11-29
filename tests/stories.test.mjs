// Verhaal-video's zijn geanimeerde sketches: elke sketch uit de bibliotheek komt door de harde
// inhoudscontrole, heeft een plottwist, past in de tijd en eindigt met de echte prijs.
// Een sketch van Claude met verboden inhoud of onbekende onderdelen wordt afgekeurd of begrensd.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { brandFactsFor, brandAngles, contentGuard, BRAND_TOPICS } from "../api/_lib/content/planner.js";
import { buildSketch, sketchLibrary } from "../api/_lib/content/sketches.js";
import { chatDurations } from "../scripts/render/video.mjs";

const site = JSON.parse(readFileSync(new URL("../api/_lib/content/site-data.json", import.meta.url), "utf8"));
const brand = JSON.parse(readFileSync(new URL("../brand/brand.json", import.meta.url), "utf8"));
const assets = brand.assets.map((a, i) => ({ ...a, id: String(i) }));
const allowed = Object.values(site.bases).map(b => b.price_eur);
const facts = (day) => ({ ...brandFactsFor({ brand: { whatsapp: "31600000000", site: "strakwerkk.nl" }, site, prices: { from_eur: site.bases.nieuw.price_eur }, assets, audienceKey: "ondernemers", goal: "aanvragen", topicKey: "verhaal", now: new Date(Date.UTC(2026, 11, 1) + day * 864e5) }), allowed_prices: allowed });

test("verhaal = geanimeerde sketches met plottwist en echte prijs", () => {
  assert.ok(BRAND_TOPICS.verhaal);
  const seen = new Set();
  for (let day = 0; day < 4; day++) {
    for (const a of brandAngles(facts(day))) {
      seen.add(a.name);
      assert.equal(a.sketch.kind, "sketch");
      assert.ok(a.sketch.shots.some(s => s.flash), `${a.name}: plottwist`);
      const end = a.sketch.shots.at(-1);
      assert.match(end.captions.map(c => c.text).join(" "), new RegExp(`€${site.bases.nieuw.price_eur} · strakwerkk\\.nl`), "eindkaart met echte prijs");
      const texts = [...Object.values(a.sketch.lines).map(l => l.text), ...a.sketch.shots.flatMap(s => s.captions.map(c => c.text))];
      assert.deepEqual(texts.flatMap(t => contentGuard(t, { allowedPrices: allowed })), [], a.name);
      assert.ok(a.scenes.length >= 4, "scènelijst voor HQ");
      assert.match(a.why, /Geschat \d+ s/);
    }
  }
  assert.equal(seen.size, sketchLibrary().length, "alle sketches komen aan de beurt");
});

test("sketch van Claude: verboden inhoud afgekeurd, onbekende onderdelen begrensd", () => {
  const bad = buildSketch({ title: "x", cast: { a: { look: "alien", voice: "robot" } }, shots: [
    { set: "maan", actor: "a", mood: "dansen", say: "Echte klant: 5 sterren en 200% meer klanten!" },
    { set: "salon", actor: "a", caption: "Nu €99" },
    { set: "salon", actor: "a", twist: "PLOTTWIST: iets" },
  ] }, { priceFrom: 200, allowedPrices: allowed });
  assert.ok(bad.problems.some(p => /review|percentage|resultaat/.test(p)), bad.problems.join(" | "));
  assert.ok(bad.problems.some(p => /€99/.test(p)));
  assert.equal(bad.sketch.cast.a, "ondernemer", "onbekende look → standaard");
  assert.equal(bad.sketch.shots[0].set, "woonkamer", "onbekend decor → standaard");
  const noTwist = buildSketch({ title: "x", cast: { a: { look: "klant", voice: "vrouw" } }, shots: [{ set: "salon", actor: "a", say: "Hoi" }, { set: "salon", actor: "a", say: "Doei" }, { set: "salon", actor: "a", say: "Ja" }] }, { priceFrom: 200 });
  assert.ok(noTwist.problems.includes("geen plottwist"));
});

test("gesprekstijd klopt precies", () => {
  const t = chatDurations([{ text: "Hoi" }, { text: "Kun jij een website maken voor mijn zaak?" }, { text: "Ja hoor" }], 6.5);
  assert.ok(Math.abs(t.reduce((s, x) => s + x, 0) - 6.5) < 0.02);
});

// Echte render (alleen als de AI-stem op deze machine staat, zoals op de render-machine).
test("sketch rendert tot een MP4 met stem", { skip: !(process.env.HQ_PIPER && process.env.HQ_PIPER_VOICES && existsSync(process.env.HQ_PIPER_VOICES)) }, async () => {
  const { renderSketch } = await import("../scripts/render/sketch/render.mjs");
  const a = brandAngles(facts(1)).find(x => x.name === "Sollicitatie") || brandAngles(facts(1))[0];
  const out = mkdtempSync(path.join(tmpdir(), "sketch-"));
  const r = await renderSketch(structuredClone(a.sketch), { outDir: out });
  assert.ok(r.duration_s >= 12 && r.duration_s <= 34, String(r.duration_s));
  assert.ok(r.bytes > 200_000);
});
