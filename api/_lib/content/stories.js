// Verhaal-video's voor StrakWerk: korte sketches (humor, herkenbare ondernemerssituaties) die
// met een plottwist uitkomen bij een website van StrakWerk. Het zijn verzonnen sketches met
// typetjes, géén klantverhalen: nooit "echte klant", geen reviews, cijfers of resultaten.
// Elke sketch eindigt met de echte prijzen uit de website en de oproep tot actie.
// Opbouw: haak (1 s om te stoppen met scrollen) → escalatie (vaak een chat) → plottwist →
// prijzen of configurator → oproep. Claude schrijft er per keer een nieuwe bij (planner.js).

/** f = feiten uit brandFactsFor; h = hulpfuncties (prices, cta, screen, total) uit brandAngles. */
export function storyLibrary(f, h) {
  const st = f.packages[0], pr = f.packages[1];
  const hook = (kicker, text, sub, seconds = 3) => ({ type: "hook", kicker, text, ...(sub ? { sub } : {}), seconds });
  const chat = (text, messages, seconds = 6.5, kicker = "") => ({ type: "chat", ...(kicker ? { kicker } : {}), text, messages, seconds });
  const twist = (text, sub, seconds = 3.6) => ({ type: "twist", kicker: "Plottwist", text, ...(sub ? { sub } : {}), seconds });
  const me = (text, name = "Jij") => ({ from: "me", name, text });
  const them = (name, text) => ({ from: "them", name, text });
  return [
    { key: "neef", name: "De neef die 'ook wel websites maakt'", why: "Herkenbaar: iedereen kent iemand die de site 'even' zou maken. Twist draait de rollen om.",
      scenes: [
        hook("Maart", "Mijn neef zou **mijn website** maken.", "Hij had er 'echt verstand van'."),
        chat("Acht maanden later", [me("Hoe staat het met de site?"), them("Neef Kevin", "Bijna klaar!"), me("Dat zei je in maart ook"), them("Neef Kevin", "Ff een nieuwe laptop halen, dan ga ik los")]),
        twist("Kevin begint nu een eigen bedrijf. Raad eens wie **zijn website** maakt.", "Juist. Niet Kevin."),
        h.prices("Vaste prijs, **vooraf bekend**"), h.cta(),
      ] },
    { key: "date", name: "De eerste date", why: "Grappige opbouw als date, twist: het was een klant die je niet kon vinden.",
      scenes: [
        hook("Zaterdag, 20:00", "Eerste date. Ze vroeg: **wat doe jij?**"),
        chat("Na het eten", [them("Sanne", "Leuk! Wat is je website?"), me("Eh… ik heb een Facebookpagina"), them("Sanne", "Die uit 2016?"), me("…ja")]),
        hook("Maandag", "Ze googelde me. **Niks.**", null, 2.6),
        twist("Het was geen date. Ze zocht **iemand voor haar verbouwing.**", "Ze koos het bedrijf dat ze wél kon vinden."),
        h.cta(),
      ] },
    { key: "nacht", name: "23:47", why: "Laat zien dat een site werkt als jij slaapt, zonder resultaten te beloven.",
      scenes: [
        hook("23:47", "Iemand wil **morgen** bij je langskomen."),
        chat("Jouw telefoon, op stil", [them("Onbekend nummer", "Hoi! Zijn jullie morgen open?"), them("Onbekend nummer", "Hallo?"), them("Onbekend nummer", "Laat maar, ik zoek wel verder")], 6),
        twist("Jij sliep. **Je website niet.**", "Openingstijden, prijzen en een WhatsApp-knop: altijd te vinden."),
        h.prices(`Een eigen site vanaf **€${st.price_eur}**`), h.cta(),
      ] },
    { key: "detective", name: "De verdwenen klant", why: "Detectiveverhaal met een twist bij de buren: speels, zonder claims.",
      scenes: [
        hook("Dossier 017", "Er is een klant **verdwenen.**", "Laatst gezien: zoekend op zijn telefoon."),
        hook("Spoor 1", "Zoekterm: '**kapper in de buurt**'.", "Jouw zaak: nergens te bekennen.", 3),
        twist("Gevonden. Bij de buren. **Die hebben een website.**", "Zaak gesloten."),
        h.prices("Zorg dat ze **jou** vinden"), h.cta(),
      ] },
    { key: "sollicitatie", name: "Sollicitatiegesprek", why: "Website als 'medewerker': grappig gesprek, twist onthult het Starter-pakket met echte prijs.",
      scenes: [
        hook("Sollicitatiegesprek", "Ik sprak vandaag mijn **nieuwe medewerker.**"),
        chat("Het gesprek", [me("Wanneer kun je werken?"), them("Kandidaat", "Dag en nacht. Ook in het weekend."), me("En als je ziek bent?"), them("Kandidaat", "Ik ben een website."), me("Salaris?"), them("Kandidaat", `Eenmalig €${st.price_eur}.`)], 7.5),
        twist("Aangenomen. **Het was mijn website.**", `${st.name}-pakket bij StrakWerk.`),
        h.cta(),
      ] },
    { key: "mama", name: "Mama doet de marketing", why: "Familiehumor, herkenbaar voor starters; twist: mama als marketingafdeling.",
      scenes: [
        hook("POV", "Je moeder vertelt **iedereen** over je zaak."),
        chat("Familie-app", [them("Mama", "Wat is je website? Dan zet ik hem in de groep"), me("Heb ik niet"), them("Mama", "Dan zet ik je nummer erin"), them("Mama", "Tante Ria belt je morgen om 7 uur")], 7),
        twist("Mama is nu **je marketingafdeling.**", "Misschien tijd voor een eigen website?"),
        h.prices(), h.cta(),
      ] },
    { key: "offertecircus", name: "Het offertecircus", why: "Contrast met bureaus die de prijs pas na drie gesprekken noemen; eindigt in de configurator.",
      scenes: [
        hook("Dag 1", "Ik vroeg een prijs voor **een simpele website.**"),
        chat("Het bureau", [them("Bureau", "Bedankt! We plannen eerst een kennismaking."), me("Wat kost het ongeveer?"), them("Bureau", "Dat bespreken we in het gesprek."), them("Bureau", "En in het tweede gesprek.")], 6.5),
        twist("Bij StrakWerk zie je de prijs **voordat je belt.**"),
        h.screen("Kies je pakket en zie **direct je totaal**", "pakketten", 6), h.cta(3.4),
      ] },
    { key: "visitekaartje", name: "Het visitekaartje", why: "Iedereen zoekt je op na een kennismaking; twist: je website is je visitekaartje.",
      scenes: [
        hook("Netwerkborrel", "Ik gaf iemand **mijn visitekaartje.**"),
        chat("Een dag later", [them("Mark", "Ik zocht je even op"), them("Mark", "Ik vond een Instagram met 3 posts en een kat"), me("Dat is mijn kat"), them("Mark", "Mooie kat. Maar wat doe je nou precies?")], 7),
        twist("Je visitekaartje is tegenwoordig **je website.**", `Bij StrakWerk vanaf €${st.price_eur}, of ${pr.name} voor €${pr.price_eur}.`),
        h.cta(),
      ] },
  ];
}

/** Drie sketches voor vandaag: elke dag een andere combinatie, zodat het niet herhaalt. */
export function pickStories(list, seed = 0) {
  const n = list.length, out = [];
  for (let j = 0; out.length < Math.min(3, n); j++) { const s = list[(seed * 3 + j) % n]; if (!out.includes(s)) out.push(s); }
  return out;
}

/** Schema voor een nieuwe sketch van Claude (alleen haak, chat en plottwist; prijzen en oproep komen uit code). */
export const STORY_SCHEMA = {
  type: "object", additionalProperties: false, required: ["key", "naam", "waarom", "scenes", "instagram", "tiktok"],
  properties: {
    key: { type: "string" }, naam: { type: "string" }, waarom: { type: "string" },
    scenes: { type: "array", items: { type: "object", additionalProperties: false, required: ["type", "text"], properties: {
      type: { type: "string", enum: ["hook", "chat", "twist"] }, kicker: { type: "string" }, text: { type: "string" }, sub: { type: "string" },
      messages: { type: "array", items: { type: "object", additionalProperties: false, required: ["from", "text"], properties: { from: { type: "string", enum: ["me", "them"] }, name: { type: "string" }, text: { type: "string" } } } },
    } } },
    instagram: { type: "string" }, tiktok: { type: "string" },
  },
};

export const STORY_SYSTEM = `Je bent de creatief schrijver van StrakWerk (websites voor ondernemers, Rayan, Zoetermeer). Je schrijft verticale video-sketches van 15-25 seconden voor TikTok en Instagram die NIET aanvoelen als reclame of als generieke AI-content.
Regels voor een goede sketch:
- Eerste scène: een haak die in 1 seconde laat stoppen met scrollen (herkenbare situatie, POV, tijdstip, conflict). Geen vraag als "Wist je dat...".
- Daarna escalatie: liefst een chatgesprek (3-5 korte berichten, spreektaal, droog Nederlands, typetjes met een voornaam).
- Dan een echte plottwist die je niet ziet aankomen en die logisch uitkomt bij een eigen website.
- Humor: droog, zelfspot, herkenbaar voor ondernemers (kappers, garages, bouw, horeca, zzp). Geen flauwe woordgrappen, geen emoji, geen hashtags in de scènes.
- Het is een verzonnen sketch: nooit "echte klant" of "waargebeurd". Geen reviews, sterren, cijfers, percentages, omzet, "meer klanten/aanvragen", garanties, "beste", oude websites of voor-en-na.
- Noem geen andere prijzen dan de aangeleverde pakketprijzen. Noem geen concurrenten bij naam.
- Kort: scènetekst max 70 tekens, chatbericht max 80 tekens, ondertitel max 90 tekens. Gebruik **dubbele sterretjes** voor hooguit één woordgroep goud per scène.
- 3 of 4 scènes (haak, chat, eventueel nog een haak, plottwist). Prijzen en oproep tot actie voegt StrakWerk zelf toe.`;
