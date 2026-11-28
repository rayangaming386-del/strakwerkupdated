-- Care, Insights, Rank en Builder zijn aangesloten (api/_lib/klant/team.js). Omschrijvingen
-- in lijn met wat ze echt doen. Builder bouwt zelf geen code.
update hq.agents set mission='Loopt elke ochtend de opgeleverde sites na (online, reviewverzoek, onderhoud) en zet taken op Vandaag. Verstuurt zelf niets.' where key='care';
update hq.agents set mission='Maakt elke maandag het weekrapport uit echte cijfers en benoemt onzekerheid bij weinig data.' where key='insights';
update hq.agents set mission='Controleert elke maandag de vindbaarheid van strakwerkk.nl en de live klantsites. Geen bulkproductie van pagina''s.' where key='rank';
update hq.agents set title='Bouwbriefing & Oplevercontrole', mission='Maakt na de intake de bouwbriefing met checklist en controleert de live site technisch vóór oplevering. Bouwt zelf geen code.' where key='builder';
