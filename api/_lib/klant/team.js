// Care, Insights, Rank en Builder: vier rollen die echt werk doen met echte gegevens, zonder
// AI-kosten (gewone code). Ze verzinnen niets: wat niet te meten is, staat er als "onbekend".
//   Care      nazorg_ronde    opgeleverde sites bewaken, reviewverzoek en onderhoud op tijd
//   Insights  weekrapport     bezoekers, aanvragen, offertes, betaald, AI-kosten per klant
//   Rank      seo_check       vindbaarheid van strakwerkk.nl en de live klantsites
//   Builder   bouwbriefing    briefing + checklist na intake (bouwt zelf geen code)
//             oplevercontrole technische controle van de live site vóór oplevering
import { q, one, tx } from "../db.js";
import { fetchPublic } from "../agents/fetcher.js";
import { extract } from "../agents/html.js";
import { isWorkers, bindings } from "../runtime.js";
import { completeness, buildBriefing } from "./project.js";

export const OWN_SITE = "https://www.strakwerkk.nl/";
const amsDay = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam" }).format(d);
const days = (from, to = new Date()) => Math.floor((to - new Date(from)) / 864e5);
const eur = (c) => `€${Math.round((c || 0) / 100)}`;

/** Pagina ophalen. De eigen site loopt in Cloudflare via de eigen binding (geen omweg via internet). */
export async function getPage(url, { maxBytes = 400_000, timeoutMs = 8000 } = {}) {
  const u = new URL(url);
  const self = bindings().SELF;
  if (isWorkers && self && /(^|\.)strakwerkk\.nl$/.test(u.hostname)) {
    const r = await self.fetch(new Request(u.toString(), { headers: { "user-agent": "StrakWerkHQ/1.0 (rank)" }, redirect: "manual" }));
    return { status: r.status, body: r.status < 300 ? (await r.text()).slice(0, maxBytes) : "", url: u.toString(), headers: { location: r.headers.get("location") } };
  }
  const r = await fetchPublic(u.toString(), { maxBytes, timeoutMs });
  return { status: r.status, body: r.body || "", url: r.url };
}

/** Taak voor Vandaag (één per dag per onderwerp). */
async function addAction(db, { key, title, reason, next_step, expected, lead_id = null, rank = 40, department, is_test = false }) {
  await db.query(`insert into hq.actions (day, rank, department, title, reason, expected, next_step, lead_id, source_key, is_test)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict (day, source_key) do nothing`,
    [amsDay(), rank, department, title.slice(0, 200), reason.slice(0, 600), expected, next_step.slice(0, 300), lead_id, key, is_test]);
}

// ── Rank: vindbaarheid ─────────────────────────────────────────────────────
/** Controleert één site op de basis van vindbaarheid. Alleen feiten uit de pagina zelf. */
export async function seoSite(url, { deadline = Date.now() + 20_000, sample = 4 } = {}) {
  const issues = [], ok = [];
  const base = new URL(url);
  let home;
  try { home = await getPage(base.toString()); } catch (e) { return { url: base.toString(), reachable: false, issues: [{ ernst: "hoog", punt: `Homepage niet bereikbaar (${String(e.message).slice(0, 80)})` }], ok }; }
  if (home.status >= 400) return { url: base.toString(), reachable: false, issues: [{ ernst: "hoog", punt: `Homepage geeft HTTP ${home.status}` }], ok };
  const x = extract(home.body, home.url);
  const add = (cond, good, bad, ernst = "middel") => (cond ? ok.push(good) : issues.push({ ernst, punt: bad }));
  add(home.url.startsWith("https://"), "https", "Geen https", "hoog");
  add(Boolean(x.title) && x.title.length >= 10 && x.title.length <= 65, `Titel (${x.title?.length || 0} tekens)`, x.title ? `Titel is ${x.title.length} tekens (beter 10-65): "${x.title.slice(0, 80)}"` : "Geen paginatitel", x.title ? "laag" : "hoog");
  add(Boolean(x.description) && x.description.length >= 50 && x.description.length <= 165, "Omschrijving voor Google", x.description ? `Omschrijving is ${x.description.length} tekens (beter 50-160)` : "Geen omschrijving (meta description)", x.description ? "laag" : "middel");
  add(x.h1Count === 1, "Eén hoofdkop", x.h1Count ? `${x.h1Count} hoofdkoppen (h1); beter precies één` : "Geen hoofdkop (h1)", "laag");
  add(Boolean(x.viewport), "Geschikt voor mobiel (viewport)", "Geen viewport: slecht op mobiel", "hoog");
  add(!/noindex/i.test(x.robotsMeta || ""), "Mag in Google", "Homepage staat op noindex (niet in Google)", "hoog");
  add(Boolean(x.lang), `Taal ingesteld (${x.lang})`, "Geen taal ingesteld (lang)", "laag");
  add(Boolean(x.canonical), "Canonieke link", "Geen canonieke link", "laag");
  add(x.imgNoAlt === 0, "Alle afbeeldingen met alt-tekst", `${x.imgNoAlt} van ${x.imgCount} afbeeldingen zonder alt-tekst`, "laag");
  // robots.txt en sitemap
  let sitemapUrl = new URL("/sitemap.xml", base).toString();
  if (Date.now() < deadline - 4000) {
    try {
      const r = await getPage(new URL("/robots.txt", base).toString(), { maxBytes: 50_000 });
      if (r.status < 400) {
        ok.push("robots.txt aanwezig");
        if (/^\s*disallow:\s*\/\s*$/im.test(r.body) && /user-agent:\s*\*/i.test(r.body)) issues.push({ ernst: "hoog", punt: "robots.txt blokkeert de hele site" });
        const sm = r.body.match(/^\s*sitemap:\s*(\S+)/im);
        if (sm) sitemapUrl = sm[1]; else issues.push({ ernst: "laag", punt: "Geen sitemap genoemd in robots.txt" });
      } else issues.push({ ernst: "laag", punt: `Geen robots.txt (HTTP ${r.status})` });
    } catch { issues.push({ ernst: "laag", punt: "robots.txt niet te lezen" }); }
  }
  const pages = [];
  if (Date.now() < deadline - 4000) {
    try {
      const r = await getPage(sitemapUrl, { maxBytes: 300_000 });
      const locs = r.status < 400 ? [...r.body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map(m => m[1]) : [];
      if (locs.length) ok.push(`Sitemap met ${locs.length} pagina's`); else issues.push({ ernst: "middel", punt: r.status < 400 ? "Sitemap is leeg" : `Geen sitemap (HTTP ${r.status})` });
      // Steekproef: werken de pagina's uit de sitemap?
      for (const loc of locs.slice(0, sample)) {
        if (Date.now() > deadline - 3000) { pages.push({ url: loc, uitkomst: "niet gecontroleerd (tijd op)" }); continue; }
        try {
          const p = await getPage(loc, { maxBytes: 120_000, timeoutMs: 5000 });
          const px = p.status < 400 ? extract(p.body, p.url) : null;
          pages.push({ url: loc, status: p.status, titel: px?.title || null, noindex: /noindex/i.test(px?.robotsMeta || "") });
          if (p.status >= 400) issues.push({ ernst: "hoog", punt: `Pagina uit de sitemap geeft HTTP ${p.status}: ${loc}` });
          else if (px && /noindex/i.test(px.robotsMeta || "")) issues.push({ ernst: "middel", punt: `Pagina in de sitemap staat op noindex: ${loc}` });
        } catch (e) { pages.push({ url: loc, uitkomst: `niet bereikbaar (${String(e.message).slice(0, 60)})` }); }
      }
    } catch { issues.push({ ernst: "laag", punt: "Sitemap niet te lezen" }); }
  }
  const order = { hoog: 0, middel: 1, laag: 2 };
  issues.sort((a, b) => order[a.ernst] - order[b.ernst]);
  return { url: base.toString(), reachable: true, title: x.title, issues, ok, pages };
}

export async function runSeoCheck({ task, ctx }) {
  const deadline = Date.now() + (isWorkers ? 21_000 : 60_000);
  const urls = task.input?.url ? [task.input.url]
    : [OWN_SITE, ...(await q("select live_url from hq.projects where live_url is not null and status in ('opgeleverd','nazorg') and not is_test order by delivered_at desc nulls last limit 2")).rows.map(r => r.live_url)];
  const sites = [];
  for (const [i, u] of urls.entries()) {
    if (Date.now() > deadline - 5000) { sites.push({ url: u, overgeslagen: "tijd op; volgende ronde" }); continue; }
    await ctx.step(`Vindbaarheid controleren: ${u}`);
    const share = Math.floor((deadline - Date.now()) / (urls.length - i));
    sites.push(await seoSite(u, { deadline: Date.now() + share, sample: i === 0 ? 4 : 2 }));
  }
  const own = sites.find(s => s.url === OWN_SITE);
  const high = own?.issues?.filter(x => x.ernst === "hoog") || [];
  if (high.length) await tx((db) => addAction(db, { key: "rank:eigen-site", department: "groei", rank: 5, title: "Vindbaarheid strakwerkk.nl: probleem gevonden", reason: high.map(x => x.punt).join(" | "), expected: "Site blijft vindbaar in Google", next_step: "Laat het herstellen (Claude Code) en draai de controle opnieuw" }));
  const n = sites.reduce((s, x) => s + (x.issues?.length || 0), 0);
  return { status: "afgerond", result: { sites, gecontroleerd_op: new Date().toISOString() }, message: `${sites.length} site(s) gecontroleerd: ${n} verbeterpunt(en)${high.length ? `, ${high.length} belangrijk op strakwerkk.nl` : ""}.` };
}

// ── Insights: weekrapport ──────────────────────────────────────────────────
export async function weekReport({ now = new Date(), env = "productie" } = {}) {
  const T = env === "test";
  const end = now, start = new Date(now - 7 * 864e5), prev = new Date(now - 14 * 864e5);
  const per = async (sql) => {
    const [a, b] = await Promise.all([q(sql, [start, end]), q(sql, [prev, start])]);
    return { deze_week: a.rows[0].n, vorige_week: b.rows[0].n };
  };
  const visitors = await per(`select coalesce(sum(visitors),0)::int n from hq.analytics_daily where env='production' and day >= $1::date and day < $2::date`);
  const leads = await per(`select count(distinct lead_id)::int n from hq.interactions where kind='aanvraag' and is_test=${T} and at >= $1 and at < $2`);
  const checks = await per(`select count(*)::int n from hq.site_checks where created_at >= $1 and created_at < $2 and is_test=${T}`);
  const quotes = await per(`select count(*)::int n from hq.quotes where sent_at >= $1 and sent_at < $2 and is_test=${T}`);
  const accepted = await per(`select count(*)::int n from hq.quotes where accepted_at >= $1 and accepted_at < $2 and is_test=${T}`);
  const paid = await per(`select count(distinct lead_id)::int n from hq.payments where created_at >= $1 and created_at < $2 and is_test=${T}`);
  const revenue = await per(`select coalesce(sum(amount_cents),0)::int n from hq.payments where created_at >= $1 and created_at < $2 and is_test=${T}`);
  const ai = await per(`select coalesce(round(sum(cost_usd)::numeric, 2),0)::float n from hq.task_runs where started_at >= $1 and started_at < $2`);
  const channels = (await q(`select coalesce(l.campaign_via, case when l.referral_partner_id is not null then 'partner' when l.referral_lead_id is not null then 'klant_verwijzing' when l.source='scout_osm' then 'acquisitie' when l.source is not null then l.source else 'onbekend' end) as via,
      count(*)::int as aanvragen, count(*) filter (where exists (select 1 from hq.payments p where p.lead_id=l.id))::int as betalend
    from hq.leads l where l.is_test=${T} and exists (select 1 from hq.interactions i where i.lead_id=l.id and i.kind='aanvraag' and i.at >= $1) group by 1 order by 2 desc`, [start])).rows;
  const ai90 = (await q("select coalesce(sum(cost_usd),0)::float s from hq.task_runs where started_at > now() - interval '90 days'")).rows[0].s;
  const paid90 = (await q(`select count(distinct lead_id)::int n from hq.payments where created_at > now() - interval '90 days' and is_test=${T}`)).rows[0].n;
  const notes = [];
  if (leads.deze_week + leads.vorige_week < 10) notes.push("Te weinig aanvragen om conclusies te trekken; dit zijn de ruwe aantallen.");
  if (!visitors.deze_week && !visitors.vorige_week) notes.push("Nog geen bezoekersaantallen berekend (eigen meting vult dit dagelijks).");
  return {
    periode: { van: start.toISOString().slice(0, 10), tot: end.toISOString().slice(0, 10) },
    bezoekers: visitors, aanvragen: leads, websitechecks: checks, offertes_verstuurd: quotes, akkoord: accepted, betaald: paid,
    omzet_cents: revenue, ai_kosten_usd: ai, kanalen: channels,
    ai_per_betalende_klant_90d: paid90 ? Math.round((ai90 / paid90) * 100) / 100 : null,
    notities: notes,
  };
}

export async function runWeekReport({ task, ctx }) {
  await ctx.step("Cijfers van deze en vorige week verzamelen");
  const r = await weekReport({ env: task.input?.is_test ? "test" : "productie" });
  await q(`insert into hq.settings (key, value, updated_at) values ('insights_week', $1, now()) on conflict (key) do update set value=excluded.value, updated_at=now()`, [r]);
  const a = r.aanvragen, b = r.betaald;
  return { status: "afgerond", result: r, message: `Week ${r.periode.van} t/m ${r.periode.tot}: ${a.deze_week} aanvraag/aanvragen (vorige week ${a.vorige_week}), ${b.deze_week} betaald (${eur(r.omzet_cents.deze_week)}), AI $${r.ai_kosten_usd.deze_week}.` };
}

// ── Care: nazorg ───────────────────────────────────────────────────────────
export async function runCareRound({ task, ctx }) {
  const T = Boolean(task.input?.is_test);
  const deadline = Date.now() + (isWorkers ? 20_000 : 60_000);
  const projects = (await q(`select p.*, l.company, l.id as lid from hq.projects p left join hq.leads l on l.id=p.lead_id
    where p.status in ('opgeleverd','nazorg') and p.is_test=$1 order by p.delivered_at nulls last limit 12`, [T])).rows;
  const found = [];
  await ctx.step(`${projects.length} opgeleverde site(s) nalopen`);
  for (const p of projects) {
    const name = p.company || p.name;
    // 1. Staat de site nog online?
    if (p.live_url && Date.now() < deadline - 6000) {
      let down = null;
      try { const r = await getPage(p.live_url, { maxBytes: 60_000, timeoutMs: 6000 }); if (r.status >= 400) down = `HTTP ${r.status}`; } catch (e) { down = String(e.message).slice(0, 80); }
      if (down) {
        found.push({ project: name, punt: `Site niet bereikbaar (${down})` });
        await tx((db) => addAction(db, { key: `care:offline:${p.id}`, department: "sales", rank: 1, lead_id: p.lid, is_test: T, title: `Site van ${name} is niet bereikbaar`, reason: `${p.live_url} gaf ${down} bij de nazorgcontrole.`, expected: "Klant blijft tevreden; probleem opgelost voordat de klant het merkt", next_step: "Controleer hosting/domein en laat de klant weten dat je ermee bezig bent" }));
      }
    }
    const since = p.delivered_at ? days(p.delivered_at) : null;
    // 2. Reviewverzoek klaargezet maar na 3 weken nog niet verstuurd.
    const rv = await one("select id, status, created_at from hq.outreach where project_id=$1 and kind='review_verzoek' order by created_at desc limit 1", [p.id]);
    if (rv?.status === "concept" && days(rv.created_at) >= 21) {
      found.push({ project: name, punt: "Reviewverzoek staat al 3 weken klaar" });
      await tx((db) => addAction(db, { key: `care:review:${p.id}`, department: "sales", rank: 30, lead_id: p.lid, is_test: T, title: `Reviewverzoek ${name} versturen (of verwijderen)`, reason: "Het concept staat al 3 weken klaar. Een eerlijke review helpt nieuwe klanten kiezen; nooit met een beloning.", expected: "Echte review voor StrakWerk", next_step: "Open de klantkaart en verstuur of verwijder het concept" }));
    }
    // 3. Na 5-7 maanden: onderhoud of uitbreiding aanbieden (als er nog niets over is gestuurd).
    if (since !== null && since >= 150 && since <= 210 && p.lid) {
      const sent = await one("select 1 from hq.outreach where lead_id=$1 and kind='onderhoud' and created_at > now() - interval '180 days'", [p.lid]);
      if (!sent) {
        found.push({ project: name, punt: `${since} dagen live: onderhoud aanbieden` });
        await tx((db) => addAction(db, { key: `care:onderhoud:${p.id}`, department: "sales", rank: 35, lead_id: p.lid, is_test: T, title: `Onderhoud aanbieden aan ${name}`, reason: `De site staat ${since} dagen live. Een korte check (teksten, prijzen, openingstijden) houdt hem actueel.`, expected: "Vervolgopdracht of tevreden klant", next_step: "Kantoor › Bestaande klanten › Onderhoud klaarzetten, of bel even" }));
      }
    }
  }
  return { status: "afgerond", result: { projecten: projects.length, punten: found }, message: projects.length ? `${projects.length} site(s) nagelopen: ${found.length ? found.map(f => `${f.project}: ${f.punt}`).join("; ") : "alles in orde"}.` : "Nog geen opgeleverde sites om na te lopen." };
}

// ── Builder: briefing en oplevercontrole ───────────────────────────────────
export async function runBuildBriefing({ task, ctx }) {
  const p = await one("select * from hq.projects where id=$1", [task.input?.project_id]);
  if (!p) throw Object.assign(new Error("Project niet gevonden."), { retryable: false });
  await ctx.step(`Bouwbriefing voor ${p.name}`);
  const c = completeness(p.intake || {}, p.scope || {});
  const briefing = p.briefing?.text ? p.briefing : buildBriefing(p);
  const parts = (p.scope?.onderdelen || []).map(o => ({ taak: `${o.name}${o.qty > 1 ? ` (${o.qty}×)` : ""}`, klaar: false }));
  const checklist = [
    ...parts,
    { taak: "Mobiel eerst: elke pagina getest op 360 px", klaar: false },
    { taak: "Bel-, WhatsApp- en mailknoppen werken", klaar: false },
    { taak: "Titel en omschrijving per pagina, sitemap en robots.txt", klaar: false },
    { taak: "Alt-teksten bij alle afbeeldingen", klaar: false },
    { taak: "Geen verzonnen reviews, cijfers of resultaten", klaar: false },
    { taak: "https en domein ingesteld", klaar: false },
  ];
  await q("update hq.projects set briefing=coalesce(briefing, $2), briefing_at=coalesce(briefing_at, now()), updated_at=now() where id=$1", [p.id, briefing]);
  await q("insert into hq.project_history (project_id, actor_label, to_status, note) values ($1,'agent:builder',$2,$3)", [p.id, p.status, c.complete ? "Bouwbriefing en checklist klaar." : `Bouwbriefing klaar; intake mist nog: ${c.missing.join(", ")}`]);
  return { status: "afgerond", result: { briefing: briefing.text, checklist, intake: { compleet: c.complete, ontbreekt: c.missing } }, message: c.complete ? `Bouwbriefing en checklist (${checklist.length} punten) klaar voor ${p.name}.` : `Briefing klaar, maar de intake mist nog: ${c.missing.join(", ")}.` };
}

const PLACEHOLDER = /lorem ipsum|placeholder|voorbeeldtekst|\[(?:naam|bedrijf|telefoon)\]|xxx-?xxx|example\.com/i;
export async function runDeliveryCheck({ task, ctx }) {
  const p = await one("select * from hq.projects where id=$1", [task.input?.project_id]);
  const url = task.input?.url || p?.live_url;
  if (!url) throw Object.assign(new Error("Geen live adres om te controleren."), { retryable: false });
  await ctx.step(`Technische oplevercontrole: ${url}`);
  const seo = await seoSite(url, { deadline: Date.now() + (isWorkers ? 14_000 : 40_000), sample: 3 });
  const extra = [];
  if (seo.reachable) {
    try {
      const home = await getPage(url);
      const x = extract(home.body, home.url);
      if (PLACEHOLDER.test(x.textSample)) extra.push({ ernst: "hoog", punt: "Er staat nog voorbeeldtekst op de homepage" });
      if (!x.tel.length && !x.whatsapp && !x.mail.length) extra.push({ ernst: "hoog", punt: "Geen bel-, WhatsApp- of mailknop op de homepage" });
      if (x.copyrightYear && x.copyrightYear < new Date().getFullYear()) extra.push({ ernst: "laag", punt: `Jaartal in de voettekst is ${x.copyrightYear}` });
      const nf = await getPage(new URL("/deze-pagina-bestaat-niet-" + Date.now().toString(36), url).toString(), { maxBytes: 20_000, timeoutMs: 5000 }).catch(() => null);
      if (nf && nf.status === 200) extra.push({ ernst: "laag", punt: "Onbekende pagina's geven 200 in plaats van 404" });
    } catch {}
  }
  const issues = [...extra, ...(seo.issues || [])];
  const blocking = issues.filter(i => i.ernst === "hoog");
  if (p) await q("insert into hq.project_history (project_id, actor_label, to_status, note) values ($1,'agent:builder',$2,$3)", [p.id, p.status, blocking.length ? `Technische controle: eerst oplossen: ${blocking.map(b => b.punt).join(" | ").slice(0, 600)}` : `Technische controle: geen blokkerende punten (${issues.length} kleine verbeterpunt(en)).`]);
  return { status: "afgerond", result: { url, issues, ok: seo.ok, pagina_s: seo.pages }, message: blocking.length ? `${blocking.length} punt(en) eerst oplossen vóór oplevering.` : `Geen blokkerende punten; ${issues.length} kleine verbeterpunt(en).` };
}

export const careX = { run: (a) => runCareRound(a) };
export const insightsX = { run: (a) => runWeekReport(a) };
export const rankX = { run: (a) => runSeoCheck(a) };
export const builderX = { run: (a) => (a.task.kind === "oplevercontrole" ? runDeliveryCheck(a) : runBuildBriefing(a)) };
