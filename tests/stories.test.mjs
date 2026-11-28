// Verhaal-video's: elke sketch uit de bibliotheek komt door de harde inhoudscontrole en door de
// controle van de videomaker (lengte, scènes, berichten), en eindigt bij de echte prijzen of de oproep.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { brandFactsFor, brandAngles, contentGuard, BRAND_TOPICS } from "../api/_lib/content/planner.js";
import { storyLibrary, pickStories } from "../api/_lib/content/stories.js";
import { validateScript, chatDurations } from "../scripts/render/video.mjs";

const site = JSON.parse(readFileSync(new URL("../api/_lib/content/site-data.json", import.meta.url), "utf8"));
const brand = JSON.parse(readFileSync(new URL("../brand/brand.json", import.meta.url), "utf8"));
const assets = brand.assets.map((a, i) => ({ ...a, id: String(i) }));
const allowed = Object.values(site.bases).map(b => b.price_eur);
const facts = (day) => brandFactsFor({ brand: { whatsapp: "31600000000", site: "strakwerkk.nl" }, site, prices: { from_eur: site.bases.nieuw.price_eur }, assets, audienceKey: "ondernemers", goal: "aanvragen", topicKey: "verhaal", now: new Date(Date.UTC(2026, 11, 1) + day * 864e5) });

test("elke sketch: controle, lengte, plottwist en eindigt bij StrakWerk", () => {
  assert.ok(BRAND_TOPICS.verhaal);
  const seen = new Set();
  for (let day = 0; day < 8; day++) {
    for (const a of brandAngles(facts(day))) {
      seen.add(a.key);
      const texts = a.scenes.flatMap(s => [s.kicker, s.text, s.sub, ...(s.messages || []).map(m => m.text)]).filter(Boolean);
      assert.deepEqual(texts.flatMap(t => contentGuard(t, { allowedPrices: allowed })), [], a.key);
      assert.deepEqual([a.captions.instagram, a.captions.tiktok].flatMap(t => contentGuard(t, { allowedPrices: allowed })), [], `${a.key} captions`);
      const dur = validateScript({ scenes: a.scenes });
      assert.ok(dur >= 15 && dur <= 25, `${a.key}: ${dur}`);
      assert.ok(a.scenes.some(s => s.type === "twist"), `${a.key}: plottwist`);
      assert.equal(a.scenes.at(-1).type, "cta", `${a.key}: eindigt met de oproep`);
      assert.doesNotMatch(JSON.stringify(a.scenes), /echte klant|waargebeurd/i);
    }
  }
  assert.equal(seen.size, storyLibrary(facts(0), { prices: () => ({}), cta: () => ({}), screen: () => ({}), total: () => ({}) }).length, "alle sketches komen aan de beurt");
});

test("elke dag een andere combinatie, gesprekstijd klopt precies", () => {
  const list = [1, 2, 3, 4, 5, 6, 7, 8];
  assert.notDeepEqual(pickStories(list, 0), pickStories(list, 1));
  assert.equal(new Set(pickStories(list, 5)).size, 3);
  const t = chatDurations([{ text: "Hoi" }, { text: "Kun jij een website maken voor mijn zaak?" }, { text: "Ja hoor" }], 6.5);
  assert.equal(t.length, 3);
  assert.ok(Math.abs(t.reduce((s, x) => s + x, 0) - 6.5) < 0.02);
  assert.ok(t.every(x => x >= 0.6));
});
