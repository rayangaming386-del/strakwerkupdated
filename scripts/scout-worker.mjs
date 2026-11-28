#!/usr/bin/env node
// Scout-worker: voert de ontdekrondes van Scout uit (OpenStreetMap via Overpass) buiten
// Cloudflare. Vanuit Cloudflare Workers zijn de openbare Overpass-servers vaak onbereikbaar
// (time-outs, HTTP 521); vanuit GitHub Actions of je eigen computer werkt het wel.
// Draait in .github/workflows/hq-scout.yml. Zolang deze worker een hartslag geeft
// (hq.settings 'scout_worker', laatste 30 uur), laat de Worker in Cloudflare de ontdekrondes
// aan hem over. De websitecontroles per bedrijf blijven gewoon in Cloudflare draaien.
//
//   DATABASE_URL=... npm run scout-worker
import path from "node:path";
import { hostname } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadEnvFile } from "./dev-server.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const SCOUT_FILTER = { only: ["scout"], kinds: ["ontdekken"] };

export async function heartbeat(extra = {}) {
  const { q } = await import("../api/_lib/db.js");
  await q(`insert into hq.settings (key, value, updated_at) values ('scout_worker', $1, now()) on conflict (key) do update set value=hq.settings.value || excluded.value, updated_at=now()`,
    [{ last_seen: new Date().toISOString(), host: process.env.GITHUB_ACTIONS ? "GitHub Actions" : hostname().slice(0, 40), ...extra }]);
}

export async function runScoutWorker({ budgetMs = 8 * 60_000, log = console.log } = {}) {
  const { runWorker } = await import("../api/_lib/worker.js");
  await heartbeat();
  const r = await runWorker({ source: process.env.GITHUB_ACTIONS ? "scout-gha" : "scout-lokaal", budgetMs, filter: SCOUT_FILTER });
  await heartbeat({ last_run: { at: new Date().toISOString(), processed: r.processed, reason: r.reason } });
  log(`${r.processed} ontdekronde(s) verwerkt (${r.reason}).`);
  return r;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  loadEnvFile(path.join(root, ".env.local"));
  if (!process.env.DATABASE_URL) { console.log("DATABASE_URL ontbreekt: niets te doen."); process.exit(0); }
  runScoutWorker().then(async () => {
    const { closePool } = await import("../api/_lib/db.js"); await closePool();
  }, (e) => { console.error(e.message); process.exit(1); });
}
