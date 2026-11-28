// Welke agents echt zijn aangesloten, welke tools ze mogen gebruiken en wat er ontbreekt.
// Een agent heet pas "actief"/beschikbaar als zijn uitvoering hier is aangesloten.
import { env } from "../env.js";
import { llmConfigured } from "./llm.js";
import * as scout from "./scout.js";
import * as auditor from "./auditor.js";
import * as sales from "./sales.js";
import * as content from "./content.js";
import * as publisher from "./publisher.js";
import * as acquisitie from "../klant/acquisition.js";
import { runDiscover, runSalesCheck, runCheckLead } from "../klant/agents.js";
import { runPreviewTask } from "../klant/preview.js";
import { runBriefingTask } from "../klant/calls.js";
import { missingIg } from "../content/instagram.js";
import { mailConfigured, mailRoute, missingMail } from "../klant/mail.js";
import { careX, insightsX, rankX, builderX } from "../klant/team.js";

// "video" heeft hier bewust geen uitvoerder: renders draaien in de render-worker
// (scripts/render-worker.mjs) met ffmpeg en Chromium, niet in een Vercel-functie.
// Scout en Auditor kiezen per taaksoort: ontdekken (OpenStreetMap) en verkoopkans (mobiele klantroute).
const scoutX = { run: (a) => (a.task.kind === "ontdekken" ? runDiscover(a) : a.task.kind === "websitestatus" ? runCheckLead(a) : scout.run(a)) };
const auditorX = { run: (a) => (a.task.kind === "verkoopkans" ? runSalesCheck(a) : auditor.run(a)) };
const salesX = { run: (a) => (a.task.kind === "voorbeeldsite" ? runPreviewTask(a) : a.task.kind === "belcoach" ? runBriefingTask(a) : sales.run(a)) };
export const EXECUTORS = { scout: scoutX, auditor: auditorX, sales: salesX, content, publisher, acquisitie, care: careX, insights: insightsX, rank: rankX, builder: builderX };

export const TOOLS = {
  scout:   ["OpenStreetMap (Overpass API, open data)", "web.get (alleen publieke homepage + robots.txt)", "crm.lezen (lead)"],
  auditor: ["web.get (publieke pagina's, geen scans)", "pagespeed.api (Google, optioneel)", "taalmodel (optioneel, zonder tools)"],
  sales:   ["taalmodel (optioneel, zonder tools)", "crm.lezen (goedgekeurd onderzoek)"],
  content: ["projectgegevens + vrijgegeven beelden (lezen)", "pakketprijzen (hq.packages) en actie uit CONFIG", "taalmodel (optioneel, zonder tools)"],
  video:   ["Chromium (scènes tekenen)", "ffmpeg (montage)", "opslag (Supabase Storage of lokaal)"],
  acquisitie: ["contactregels (toestemming, afmeldingen, frequentie)", "e-mail vanaf het StrakWerk-adres via de Gmail API (alleen als jij de route activeert)"],
  publisher: ["Instagram API (officieel, professioneel account)", "opslag (tijdelijke link voor Instagram)"],
  care:     ["projecten en berichten (lezen)", "web.get (live klantsites: bereikbaar?)", "taken op Vandaag (aanmaken)"],
  insights: ["bezoekers, aanvragen, offertes, betalingen en AI-kosten (lezen)"],
  rank:     ["web.get (homepage, robots.txt, sitemap, steekproef pagina's)"],
  builder:  ["project, offerte en intake (lezen)", "web.get (live site: technische controle)"],
};

export function connection(key) {
  const llm = llmConfigured();
  if (!env.databaseUrl) return { connected: false, missing: ["DATABASE_URL"], note: "Geen takenopslag." };
  switch (key) {
    case "scout":
      return { connected: true, partial: !llm, missing: llm ? [] : ["ANTHROPIC_API_KEY"],
        note: llm ? "Controleert ingevoerde leads via hun eigen website en beoordeelt relevantie met Claude."
                  : "Controleert ingevoerde leads via hun eigen website. Zonder ANTHROPIC_API_KEY geen inhoudelijke relevantiebeoordeling. Bedrijven zoeken gaat via OpenStreetMap (gratis, open data)." };
    case "auditor":
      return { connected: true, partial: !llm, missing: llm ? [] : ["ANTHROPIC_API_KEY"],
        note: llm ? "Meet de website en laat Claude de metingen interpreteren (gescheiden van de feiten)."
                  : "Meet de website (feiten) en geeft regelgebaseerde interpretaties. Met ANTHROPIC_API_KEY komen er inhoudelijke interpretaties bij." };
    case "sales":
      return { connected: true, partial: !llm, missing: llm ? [] : ["ANTHROPIC_API_KEY"],
        note: llm ? "Schrijft persoonlijke berichtconcepten met Claude, uitsluitend op basis van goedgekeurd onderzoek."
                  : "Maakt een sjabloonconcept uit goedgekeurde metingen (duidelijk gemarkeerd). Met ANTHROPIC_API_KEY wordt het concept persoonlijk geschreven." };
    case "content":
      return { connected: true, partial: !llm, missing: llm ? [] : ["ANTHROPIC_API_KEY"],
        note: llm ? "Maakt drie verkoophoeken; Claude schrijft de teksten binnen vaste regels."
                  : "Maakt drie verkoophoeken uit vaste sjablonen met echte projectinformatie. Met ANTHROPIC_API_KEY schrijft Claude de teksten." };
    case "video":
      return { connected: true, partial: true, missing: [],
        note: "Rendert op een aparte machine (render-worker met ffmpeg en Chromium): lokaal met npm run render-worker of via GitHub Actions." };
    case "publisher": {
      const m = missingIg();
      return { connected: true, partial: m.length > 0, missing: m,
        note: m.length ? "Instagram-koppeling niet ingesteld: publicaties worden als export (MP4, cover, caption) klaargezet. TikTok: altijd export." : "Plaatst op Instagram via de officiële API; TikTok via export." };
    }
    case "acquisitie": {
      const ok = mailConfigured();
      return { connected: true, partial: !ok, missing: missingMail(),
        note: ok ? `Verstuurt alleen toegestane berichten (${mailRoute() === "gmail_api" ? "Gmail API" : "SMTP"}) als jij de e-mailroute live zet; anders proefstand.` : "Zonder mailkoppeling: berichten klaarzetten met kopieerknop (proefstand). Contactregels gelden altijd." };
    }
    case "care":
      return { connected: true, missing: [], note: "Loopt elke ochtend de opgeleverde sites na: online?, reviewverzoek verstuurd?, tijd voor onderhoud? Zet taken op Vandaag. Verstuurt zelf niets." };
    case "insights":
      return { connected: true, missing: [], note: "Maakt elke maandag het weekrapport uit echte cijfers: bezoekers, aanvragen, offertes, betaald en AI-kosten per betalende klant." };
    case "rank":
      return { connected: true, missing: [], note: "Controleert elke maandag de vindbaarheid van strakwerkk.nl en de live klantsites (titel, omschrijving, sitemap, robots.txt, werkende pagina's)." };
    case "builder":
      return { connected: true, partial: true, missing: [], note: "Maakt na de intake de bouwbriefing met checklist en doet de technische oplevercontrole. Bouwt zelf geen code: dat doe jij met Claude Code." };
    // Deze rollen draaien als vaste stappen in de verkoopstroom (geen eigen wachtrijtaak).
    case "conversie":
      return { connected: true, missing: [], note: "Maakt elke maandag voorstellen voor conversie en vindbaarheid uit echte bezoekersdata (met steekproefgrootte). Wijzigingen aan de site keur jij goed." };
    case "project":
      return { connected: true, missing: [], note: "Maakt bij akkoord het project, stuurt de intake-link en herinneringen, en zet na een complete intake de bouwbriefing klaar (met Builder)." };
    case "vertrouwen":
      return { connected: true, missing: [], note: "Legt alleen echte bewijzen vast met bron en toegestaan gebruik, zet na oplevering een reviewverzoek als concept klaar (nooit met beloning) en beheert verwijslinks." };
    case "teamleider": case "groei":
      return { connected: true, partial: !llm, missing: [], note: "Ochtendoverleg en acties uit gewone code; hooguit één AI-samenvatting met bevestigd tegoed." };
    default:
      return { connected: false, missing: [], note: "Uitvoering nog niet aangesloten. Deze rol is ingericht, maar draait nog niet." };
  }
}
