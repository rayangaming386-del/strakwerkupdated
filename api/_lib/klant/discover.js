// SCOUT (ontdekken): zoekt bedrijven via OpenStreetMap (Overpass API; gratis, open data
// onder ODbL, bronvermelding "© OpenStreetMap-bijdragers"). Per bedrijf: bron, datum,
// websitestatus (gevonden / alleen sociaal profiel / onzeker / geen eigen website gevonden
// na deze controles), activiteit en de reden waarom StrakWerk zou kunnen helpen.
// Geen scraping van sociale netwerken; die profielen worden alleen genoteerd.
import { q, one, tx } from "../db.js";
import { fetchPublic, robotsAllows, normalizeUrl } from "../agents/fetcher.js";
import { extract } from "../agents/html.js";
import { legalFromName, legalFromSite, LEGAL_FORMS, LEGAL_SOURCES } from "./legalform.js";
import { normalizeDomain, companyKey } from "../crm.js";
import { normEmail, normPhone } from "./contact.js";
import { enqueue } from "../queue.js";
import { isWorkers } from "../runtime.js";

// Meerdere openbare Overpass-servers (dezelfde OpenStreetMap-data): valt er één uit, dan de
// volgende. OVERPASS_URL mag een lijst zijn, gescheiden door komma's.
export const DEFAULT_OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
export const overpassServers = () => {
  const list = String(process.env.OVERPASS_URL || "").split(",").map(s => s.trim()).filter(s => /^https?:\/\//.test(s));
  return list.length ? list : DEFAULT_OVERPASS;
};
export const OSM_SOURCE = "OpenStreetMap (Overpass API) · © OpenStreetMap-bijdragers, ODbL";
const sourceOf = (via) => via === "Nominatim" ? "OpenStreetMap (Nominatim) · © OpenStreetMap-bijdragers, ODbL" : OSM_SOURCE;

export function overpassQuery(tags, city, limit = 40) {
  const sel = tags.map(t => Object.entries(t).map(([k, v]) => `["${k}"="${v}"]`).join("")).flatMap(f => [`node(area.a)${f};`, `way(area.a)${f};`]).join("");
  return `[out:json][timeout:18];area["name"="${city.replace(/"/g, "")}"]["boundary"="administrative"]->.a;(${sel});out center tags ${Math.min(limit, 100)};`;
}

export async function overpass(query, { budgetMs = 60_000 } = {}) {
  const deadline = Date.now() + budgetMs;
  const fails = [];
  let busy = false;
  for (const url of overpassServers()) {
    const left = deadline - Date.now();
    if (left < 3000) break;
    const host = (() => { try { return new URL(url).host; } catch { return url; } })();
    let res;
    try {
      res = await fetch(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "StrakWerkHQ/1.0 (+https://www.strakwerkk.nl)" }, body: new URLSearchParams({ data: query }), signal: AbortSignal.timeout(Math.min(25_000, left)) });
    } catch (e) { fails.push(`${host}: niet bereikbaar (${e.name})`); continue; }
    if (res.ok) {
      try { return (await res.json()).elements || []; } catch { fails.push(`${host}: onleesbaar antwoord`); continue; }
    }
    if (res.status === 400) throw Object.assign(new Error(`OpenStreetMap weigerde de zoekvraag (${host}: 400).`), { retryable: false });
    if (res.status === 429 || res.status === 504) busy = true;
    fails.push(`${host}: ${res.status}`);
  }
  // Alle servers mislukt: tijdelijk probleem, later opnieuw (nooit "geen bedrijven" verzinnen).
  throw Object.assign(new Error(`${busy ? "OpenStreetMap is druk" : "OpenStreetMap niet bereikbaar"} (${fails.join("; ") || "geen tijd meer"}). Later opnieuw.`), { retryable: true });
}

// Reserve: Nominatim (zoekdienst van OpenStreetMap, dezelfde open data) als geen enkele
// Overpass-server antwoordt; die is vanuit Cloudflare vaak wel bereikbaar. Gebruiksregels:
// hooguit 1 verzoek per seconde, herkenbare user-agent, geen massaal gebruik (enkele rondes per week).
const NOMINATIM = () => (process.env.NOMINATIM_URL || "https://nominatim.openstreetmap.org").trim().replace(/\/$/, "");
const PHRASE = { hairdresser: "hairdresser", beauty: "beauty salon", car_repair: "car repair", car: "car dealer", tyres: "tyre shop",
  electrician: "electrician", plumber: "plumber", painter: "painter", carpenter: "carpenter" };
const wait = (ms) => new Promise(r => setTimeout(r, ms));

/** Zoekt per OSM-tag via Nominatim en geeft elementen in dezelfde vorm als Overpass. */
export async function nominatimSearch(tags, city, limit = 40, { budgetMs = 18_000 } = {}) {
  const deadline = Date.now() + budgetMs;
  const out = new Map();
  let reached = false;
  const fails = [];
  for (const [i, t] of tags.entries()) {
    const [key, value] = Object.entries(t)[0] || [];
    if (!key) continue;
    if (Date.now() > deadline - 3000) break;
    if (i > 0) await wait(1100); // gebruiksregel: max. 1 verzoek per seconde
    const u = new URL(`${NOMINATIM()}/search`);
    u.search = new URLSearchParams({ q: `${PHRASE[value] || value.replace(/_/g, " ")} in ${city}`, format: "jsonv2", extratags: "1", addressdetails: "1", namedetails: "0", countrycodes: "nl", limit: String(Math.min(limit, 40)) }).toString();
    let res;
    try { res = await fetch(u, { headers: { "user-agent": "StrakWerkHQ/1.0 (+https://www.strakwerkk.nl)", "accept-language": "nl" }, signal: AbortSignal.timeout(Math.min(10_000, Math.max(2000, deadline - Date.now()))) }); }
    catch (e) { fails.push(`niet bereikbaar (${e.name})`); continue; }
    if (!res.ok) { fails.push(`HTTP ${res.status}`); continue; }
    reached = true;
    let rows = [];
    try { rows = await res.json(); } catch { continue; }
    for (const r of Array.isArray(rows) ? rows : []) {
      if (r.category !== key || r.type !== value || !r.osm_type || !r.osm_id) continue;
      const a = r.address || {}, x = r.extratags || {};
      const name = r.name || (r.display_name || "").split(",")[0];
      const type = { N: "node", W: "way", R: "relation", node: "node", way: "way", relation: "relation" }[r.osm_type] || r.osm_type;
      out.set(`${type}/${r.osm_id}`, { type, id: Number(r.osm_id), tags: {
        ...x, name, [key]: value,
        ...(a.road ? { "addr:street": a.road } : {}), ...(a.house_number ? { "addr:housenumber": a.house_number } : {}),
        ...(a.postcode ? { "addr:postcode": a.postcode } : {}), "addr:city": a.city || a.town || a.village || a.municipality || city,
      } });
    }
  }
  if (!reached) throw Object.assign(new Error(`Nominatim niet bereikbaar (${fails.join("; ") || "geen tijd meer"}).`), { retryable: true });
  return [...out.values()];
}

/** Bedrijven zoeken: eerst Overpass (alle servers), anders Nominatim. Geeft ook de gebruikte bron terug. */
export async function findBusinesses(tags, city, limit, { budgetMs = 20_000 } = {}) {
  const t0 = Date.now();
  try {
    return { elements: await overpass(overpassQuery(tags, city, limit), { budgetMs: Math.round(budgetMs * 0.45) }), via: "Overpass" };
  } catch (e) {
    if (e.retryable === false) throw e;
    try {
      return { elements: await nominatimSearch(tags, city, limit, { budgetMs: budgetMs - (Date.now() - t0) }), via: "Nominatim", overpass_error: e.message };
    } catch (e2) {
      throw Object.assign(new Error(`${e.message} Reserve: ${e2.message}`), { retryable: true });
    }
  }
}

const slug = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, "en").replace(/[^a-z0-9]+/g, "").slice(0, 40);

/** Websitestatus vaststellen met controleerbare stappen. Onzekerheid blijft zichtbaar. */
export async function websiteStatus({ name, city, website, social, budgetMs = 20_000 }) {
  const checks = [];
  const at = new Date().toISOString();
  const deadline = Date.now() + budgetMs;
  const tryUrl = async (url, label) => {
    // Tijd op (Workers: max. 30 s per taak): niet gokken, maar eerlijk "niet gecontroleerd".
    if (Date.now() > deadline - 4000) { checks.push({ controle: label, url, uitkomst: "niet gecontroleerd (tijd op); later opnieuw", at }); return { error: true }; }
    try {
      const u = normalizeUrl(url);
      const robots = await robotsAllows(u).catch(() => ({ allowed: true, note: "robots.txt niet te lezen" }));
      if (!robots.allowed) { checks.push({ controle: label, url: u.toString(), uitkomst: "niet bekeken: robots.txt staat het niet toe", at }); return { error: true }; }
      const p = await fetchPublic(u.toString(), { timeoutMs: 8000, maxBytes: 400_000 });
      const x = extract(p.body, p.url);
      const ok = p.status < 400;
      checks.push({ controle: label, url: p.url, uitkomst: ok ? `bereikbaar (HTTP ${p.status})${x.title ? `, titel "${x.title.slice(0, 80)}"` : ""}` : `HTTP ${p.status}`, at });
      return { ok, page: p, x };
    } catch (e) {
      checks.push({ controle: label, url, uitkomst: `niet bereikbaar (${String(e.message).slice(0, 80)})`, at });
      return { error: !/ENOTFOUND|EAI_AGAIN|bestaat niet|dns/i.test(String(e.message)) };
    }
  };
  if (website) {
    const r = await tryUrl(website, "Website uit OpenStreetMap");
    if (r.ok) return { status: "gevonden", website: r.page.url, checks, active: true, legal: legalFromSite(name, r.page.body) };
  } else checks.push({ controle: "Websitevelden in OpenStreetMap (website, contact:website, url)", uitkomst: "leeg", at });
  // Bedrijfsnaam met plaatsnaam als domein (vaak gebruikt door kleine ondernemers).
  let uncertain = false;
  const n = slug(name), c = slug(city);
  for (const d of [...new Set([`${n}.nl`, c && !n.endsWith(c) ? `${n}${c}.nl` : null].filter(Boolean))]) {
    if (n.length < 3) break;
    const r = await tryUrl(`https://${d}`, `Domein op bedrijfsnaam: ${d}`);
    if (r.ok) {
      const title = `${r.x.title || ""} ${r.x.h1.join(" ")}`.toLowerCase();
      const words = String(name).toLowerCase().split(/\s+/).filter(w => w.length > 3);
      if (words.some(w => title.includes(w))) return { status: "gevonden", website: r.page.url, checks: [...checks, { controle: "Naam op gevonden site", uitkomst: "komt overeen met bedrijfsnaam", at }], active: true, legal: legalFromSite(name, r.page.body) };
      checks.push({ controle: "Naam op gevonden site", uitkomst: "bedrijfsnaam niet herkend: waarschijnlijk een ander bedrijf", at });
    }
    if (r.error) uncertain = true;
  }
  if (social) checks.push({ controle: "Officieel bedrijfsprofiel", url: social, uitkomst: "profiel gevonden; links op het profiel zijn niet automatisch te controleren (platformvoorwaarden)", at });
  if (uncertain) return { status: "onzeker", website: null, checks, active: null };
  if (social) return { status: "alleen_sociaal", website: null, checks, active: null };
  return { status: "geen_gevonden", website: null, checks: [...checks, { controle: "Conclusie", uitkomst: "geen eigen website gevonden na deze controles", at }], active: null };
}

/** Prioriteit: aansluiting, concrete behoefte, interesse en beschikbare vervolgstap. */
export function scoreLead({ segmentActive = true, websiteStatus: ws, concrete = false, hasContact, active, interest = false }) {
  let s = 0; const why = [];
  if (segmentActive) { s += 25; why.push("past in een actief segment"); }
  if (ws === "geen_gevonden") { s += 30; why.push("geen eigen website gevonden (Starter €200 past)"); }
  else if (ws === "alleen_sociaal") { s += 25; why.push("alleen een sociaal profiel"); }
  else if (concrete) { s += 30; why.push("concreet probleem op de site"); }
  if (interest) { s += 30; why.push("toonde zelf interesse"); }
  if (hasContact) { s += 15; why.push("zakelijke contactmogelijkheid bekend"); } else why.push("geen contactmogelijkheid bekend");
  if (active === false) { s -= 40; why.push("lijkt niet actief"); } else if (active) { s += 10; why.push("lijkt actief"); }
  const priority = s >= 70 ? "hoog" : s >= 45 ? "middel" : "laag";
  return { score: Math.max(0, Math.min(100, s)), priority, reason: why.join("; ") };
}

/**
 * Eén ontdekronde voor één segment en plaats. Stap 1 (deze functie): OpenStreetMap bevragen,
 * dubbelen herkennen (zelfde OSM-object, domein of naam+plaats; bestaande gesprekken blijven
 * leidend) en nieuwe bedrijven vastleggen met bron en datum. Stap 2 (per bedrijf een eigen,
 * korte taak "websitestatus"): website controleren, prioriteit bepalen, eventueel Auditor.
 */
export async function discover({ segment, city, limit = 20, isTest = false, actorLabel = "agent:scout", inline = false }) {
  const seg = await one("select * from hq.segments where key=$1", [segment]);
  if (!seg) throw Object.assign(new Error("Onbekend segment."), { retryable: false });
  const found = await findBusinesses(seg.osm_tags, city, limit * 2, { budgetMs: isWorkers ? 21_000 : 90_000 });
  const els = found.elements;
  const out = { found: els.length, via: found.via, new: [], existing: [], skipped: [] };
  for (const el of els.slice(0, limit * 2)) {
    if (out.new.length >= limit) break;
    const t = el.tags || {};
    const name = t.name; if (!name) { out.skipped.push({ osm: `${el.type}/${el.id}`, reden: "geen naam" }); continue; }
    const osmId = `${el.type}/${el.id}`;
    const website = t.website || t["contact:website"] || t.url || null;
    const social = t["contact:facebook"] || t["contact:instagram"] || t.facebook || t.instagram || null;
    const email = normEmail(t.email || t["contact:email"]);
    const phone = normPhone(t.phone || t["contact:phone"]);
    const place = t["addr:city"] || city;
    const domain = normalizeDomain(website);
    const ex = await one(`select id, company, status from hq.leads where osm_id=$1 or (domain=$2 and $2 is not null) or (company_key=$3 and coalesce(city,'')=$4)`, [osmId, domain, companyKey(name), place]);
    if (ex) { out.existing.push({ id: ex.id, company: ex.company, status: ex.status, reden: "al in HQ" }); continue; }
    const closed = Object.keys(t).some(k => /^(disused|was|abandoned):/.test(k));
    const lead = await tx(async (db) => {
      // Openbaar bedrijfsadres (voor de bezoekroute), alleen als OpenStreetMap het heeft.
      const street = [t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(" ");
      const address = street ? [street, [t["addr:postcode"], t["addr:city"] || place].filter(Boolean).join(" ")].filter(Boolean).join(", ").slice(0, 200) : null;
      const r = (await db.query(`insert into hq.leads (company, company_key, website, domain, source, source_url, city, contact_email, contact_phone, status, segment, social_url, active_status, osm_id, notes, source_detail, is_test, priority_reason, address)
        values ($1,$2,$3,$4,'scout_osm',$5,$6,$7,$8,'nieuw',$9,$10,$11,$12,'',$13,$14,'Websitecontrole volgt',$15) on conflict do nothing returning *`,
        [name, companyKey(name), website, domain, `https://www.openstreetmap.org/${osmId}`, place, email, phone, segment, social, closed ? "gesloten" : (t.opening_hours ? "actief" : "onzeker"), osmId,
         { bron: sourceOf(found.via), onderzocht_op: new Date().toISOString(), osm: { website: website || null, social: social || null, openingstijden: t.opening_hours || null } }, isTest, address])).rows[0];
      if (r) {
        await db.query("insert into hq.lead_history (lead_id, actor_label, to_status, note) values ($1,$2,'nieuw',$3)", [r.id, actorLabel, `Gevonden via ${sourceOf(found.via)}`]);
        if (!inline) await enqueue(db, { agent: "scout", kind: "websitestatus", title: `Websitecontrole ${name}`, input: {}, leadId: r.id, idempotencyKey: `websitestatus:${r.id}`, timeoutS: 25 });
      }
      return r;
    });
    if (lead && inline) await checkLead(lead.id);
    if (lead) out.new.push({ id: lead.id, company: name });
  }
  return out;
}

/** Stap 2 voor één bedrijf: websitestatus met zichtbare controles, prioriteit, Auditor. */
export async function checkLead(leadId) {
  const l = await one("select * from hq.leads where id=$1", [leadId]);
  if (!l) throw Object.assign(new Error("Bedrijf bestaat niet meer."), { retryable: false });
  const seg = l.segment ? await one("select active from hq.segments where key=$1", [l.segment]) : null;
  const ws = await websiteStatus({ name: l.company, city: l.city, website: l.website, social: l.social_url });
  const closed = l.active_status === "gesloten";
  const active = closed ? false : ws.active ?? (l.active_status === "actief" ? true : null);
  const sc = scoreLead({ segmentActive: seg?.active ?? true, websiteStatus: ws.status, hasContact: Boolean(l.contact_email || l.contact_phone), active });
  const reason = ws.status === "geen_gevonden" ? "Geen eigen website gevonden na deze controles: een Starter-site kan helpen." : ws.status === "alleen_sociaal" ? "Alleen een sociaal profiel: een eigen site met contact en diensten kan helpen." : ws.status === "onzeker" ? "Websitestatus onzeker: handmatig controleren." : "Website gevonden: Auditor controleert de mobiele verkoopkans.";
  // Rechtsvorm (bepaalt of bellen mag): alleen bij een sterk signaal; een eerdere vaststelling blijft staan.
  const lf = legalFromName(l.company) || ws.legal || null;
  const known = l.legal_form && l.legal_form !== "onbekend";
  const checks = [...ws.checks, { controle: "Rechtsvorm (bepaalt of bellen mag)", at: new Date().toISOString(),
    uitkomst: known ? `${LEGAL_FORMS[l.legal_form].label} (al vastgelegd: ${LEGAL_SOURCES[l.legal_form_source] || "onbekende bron"})`
      : lf ? `${LEGAL_FORMS[lf.form].label} (${LEGAL_SOURCES[lf.source].toLowerCase()}: "${lf.evidence}")`
      : "niet herkend op naam of eigen site: controleer in het KvK-register voordat je belt (eenmanszaak, vof of maatschap niet ongevraagd bellen)" }];
  return tx(async (db) => {
    const r = (await db.query(`update hq.leads set website=$2, domain=coalesce($3, domain), website_status=$4, website_checks=$5, active_status=$6, fit_score=$7, priority=$8, priority_reason=$9,
        source_detail=source_detail || $10,
        legal_form=case when $11::text is not null and (legal_form is null or legal_form='onbekend') then $11 else legal_form end,
        legal_form_source=case when $11::text is not null and (legal_form is null or legal_form='onbekend') then $12 else legal_form_source end,
        legal_form_evidence=case when $11::text is not null and (legal_form is null or legal_form='onbekend') then $13 else legal_form_evidence end,
        legal_form_at=case when $11::text is not null and (legal_form is null or legal_form='onbekend') then now() else legal_form_at end,
        updated_at=now() where id=$1 returning *`,
      [leadId, ws.website || l.website, normalizeDomain(ws.website), ws.status, JSON.stringify(checks), active === false ? "gesloten" : active ? "actief" : "onzeker", sc.score, sc.priority, `${reason} (${sc.reason})`, { reden: reason },
        lf?.form || null, lf?.source || null, lf?.evidence || null])).rows[0];
    if (ws.status === "gevonden") await enqueue(db, { agent: "auditor", kind: "verkoopkans", title: `Verkoopkans ${l.company}`, input: { url: ws.website }, leadId, idempotencyKey: `verkoopkans:${leadId}:1`, timeoutS: 25 });
    return { lead: r, status: ws.status, priority: sc.priority };
  });
}
