# Varroavarsel – byggebeskrivelse for Claude Code

Legg denne filen i rotmappen til et nytt repo som `CLAUDE.md`, og start Claude Code med:
«Les CLAUDE.md og bygg fase 1. Spør meg før du tar valg som ikke står her.»

## Hva vi bygger

En frittstående, gratis og reklamefri nettjeneste der birøktere frivillig melder inn varroatellinger.
Offentlig vises bare et anonymt kart med sekskantruter (~5 km) farget grønn / oransje / rød.
Brukergrensesnitt på norsk (bokmål) og dansk (bryter NO/DA). Kode, tabellnavn og kommentarer på engelsk.
Dansk og Danmark er bygget (grenen `dansk`, 2026-12-06), men dansk vises ikke i produksjon før språkvask og
plassholdere er ferdige. Se «Språk og land».

## Teknologi

- Frontend: React + TypeScript + Vite, Tailwind
- Kart: MapLibre GL JS med OpenStreetMap-basert bakgrunnskart, `h3-js` for rutenett
- Backend: Supabase (Postgres, Auth med e-post/magisk lenke, Row Level Security, Edge Functions)
- Supabase-prosjekt i EU-region
- Hosting: Vercel eller Netlify

## Absolutte personvernregler (aldri brudd på disse)

1. Nøyaktig posisjon (`lat`, `lng`) lagres kun i `apiaries` og er aldri lesbar for andre enn eieren (RLS).
2. Offentlige data hentes KUN fra viewet/funksjonen `public_cell_status`, som bare returnerer celle-id og aggregater.
3. En rute vises bare hvis minst 3 ulike innmeldere har tellinger i tidsvinduet (`MIN_REPORTERS = 3`).
   Ruter med for få slås sammen til foreldreruta på oppløsning 5, deretter 4 (`private.assign_cells`); hver
   bigård/telling brukes i høyst én vist rute. Unntak (besluttet 2026-12-05): en sammenslått rute på største nivå
   (oppløsning 4) kan vises med færre enn 3 hvis ALLE innmelderne i ruta aktivt har samtykket
   (`apiaries.show_sparse`, tidspunkt i `show_sparse_consented_at`). Samtykke gjelder aldri oppløsning 5 eller 6 og
   aldri tapskartet. Av som standard, kan trekkes tilbake når som helst, forklart i personvernerklæringen.
4. Ingen navn, e-post eller bigårds-id i noe offentlig endepunkt eller eksport.
5. Brukeren kan slette konto og alle data selv (kaskadesletting).
6. Posisjoner sendes aldri til eksterne tjenester (f.eks. geokoding). Land avgjøres med polygoner som ligger i koden.

## Datamodell (Supabase / Postgres)

```sql
create table apiaries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text,                         -- kun synlig for eier
  lat double precision not null,     -- kun synlig for eier
  lng double precision not null,
  h3_cell text not null,             -- H3 resolusjon 6 (~36 km², ~6 km på tvers). Beregnes ved lagring.
  country text not null default 'NO' check (country in ('NO','DK')),  -- utledes av posisjon i save-apiary
  colony_count int,
  created_at timestamptz default now()
);

create table treatments (
  id uuid primary key default gen_random_uuid(),
  apiary_id uuid not null references apiaries(id) on delete cascade,
  method text not null check (method in ('formic','oxalic_drip','oxalic_sublimation','thymol','lactic','brood_break','drone_brood_removal','other')),
  started_on date not null,
  ended_on date
);

create table mite_counts (
  id uuid primary key default gen_random_uuid(),
  apiary_id uuid not null references apiaries(id) on delete cascade,
  counted_on date not null,
  method text not null check (method in ('natural_drop','alcohol_wash','sugar_roll','treatment_drop')),
  value numeric not null,            -- natural_drop: midd/døgn; wash/roll: % angrep; treatment_drop: totalt antall
  colonies_counted int default 1,
  colony_collapsed_or_robbed boolean default false,
  note text,
  created_at timestamptz default now()
);

-- Høst- og vintertap. Definisjoner følger COLOSS slik at data kan sammenlignes med
-- Norges Birøkterlags vintertapsundersøkelse.
create table colony_losses (
  id uuid primary key default gen_random_uuid(),
  apiary_id uuid not null references apiaries(id) on delete cascade,
  season text not null,               -- f.eks. '2026/2027'
  period text not null check (period in ('autumn','winter')),
  -- autumn: fra avsluttet sommerbehandling/trekk til innvintring
  -- winter: fra innvintring til første rengjøringsflukt / vårgjennomgang
  colonies_start int not null,        -- antall bifolk ved periodens start
  colonies_wintered_as_nucs int default 0,
  lost_dead_or_empty int not null default 0,
  lost_queen_problems int not null default 0,  -- dronningløs/dronelegger som ikke kunne reddes
  lost_natural_disaster int not null default 0,
  merged int not null default 0,      -- sammenslått, telles IKKE som tap
  suspected_causes text[] default '{}', -- 'varroa_virus','starvation','nosema','queen','robbing','weather','unknown','other'
  signs text[] default '{}',          -- 'dead_bees_head_in_cells','empty_hive_few_bees','deformed_wings','dysentery','mites_on_bottom','stores_left'
  note text,
  reported_at timestamptz default now(),
  unique (apiary_id, season, period)
);

-- Terskler for trafikklyset, per land, metode og måned.
create table thresholds (
  country text not null check (country in ('NO','DK')),   -- ingen default: hver rad må angi land
  method text not null check (method in ('natural_drop','alcohol_wash','sugar_roll')),
  month int not null check (month between 1 and 12),
  green_below numeric not null,       -- grønn hvis median < green_below
  red_above numeric not null,         -- rød hvis median > red_above, ellers oransje
  primary key (country, method, month)
);
```

- Tap i prosent = (lost_dead_or_empty + lost_queen_problems + lost_natural_disaster) / colonies_start.
  Sammenslåtte bifolk er ikke tap, men colonies_start for vinter er antall etter sammenslåing.
- Skjemaet åpner for høsttap 1. oktober–31. desember og for vintertap 1. mars–31. mai. Utenfor vinduet avviser
  databasen nye innmeldinger og endringer (trigger, hint `loss_period_closed`); sletting er alltid lov.
- Fase 2 la også til: `loss_thresholds` (tapsgrenser per land), `reminder_settings` (opt-in, samtykketidspunkt
  satt av databasen, tilfeldig `unsubscribe_token`), `reminder_log` (sendte påminnelser, bare service_role) og
  `private.dev_clock` (testdato, se Arbeidsmåte). «I dag» er alltid `private.today()` (norsk dato).
### Row Level Security (skal stå i første migrasjon)

```sql
-- Slå på RLS på alle tabeller. En tabell uten policy er da stengt for alle unntatt service_role.
alter table apiaries      enable row level security;
alter table treatments    enable row level security;
alter table mite_counts   enable row level security;
alter table colony_losses enable row level security;
alter table thresholds    enable row level security;

-- Anonyme brukere skal ikke ha noen tabelltilgang i det hele tatt.
revoke all on apiaries, treatments, mite_counts, colony_losses from anon;

-- apiaries: kun eier
create policy apiaries_select on apiaries for select to authenticated
  using (owner_id = (select auth.uid()));
create policy apiaries_insert on apiaries for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy apiaries_update on apiaries for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy apiaries_delete on apiaries for delete to authenticated
  using (owner_id = (select auth.uid()));

-- Barnetabeller: tilgang bare hvis bigården tilhører innlogget bruker.
-- Gjenta for treatments, mite_counts og colony_losses (select/insert/update/delete).
create policy mite_counts_owner on mite_counts for all to authenticated
  using (exists (select 1 from apiaries a
                 where a.id = mite_counts.apiary_id and a.owner_id = (select auth.uid())))
  with check (exists (select 1 from apiaries a
                 where a.id = mite_counts.apiary_id and a.owner_id = (select auth.uid())));

-- thresholds: alle kan lese, ingen kan skrive via API
create policy thresholds_read on thresholds for select to anon, authenticated using (true);

create index on apiaries (owner_id);
create index on mite_counts (apiary_id, counted_on);
```

Regler:
- Offentlige data går KUN gjennom `security definer`-funksjoner med `set search_path = ''`, fullt kvalifiserte
  tabellnavn, og `revoke execute ... from public` + `grant execute ... to anon, authenticated`. Funksjonene
  returnerer aldri rader under MIN_REPORTERS.
- `security definer`-funksjonene ligger i skjemaet `private` (ikke eksponert i API-et). API-endepunktene i `public`
  (`public_cell_status`, senere `public_cell_losses`, `delete_my_account`) er tynne `security invoker`-innpakninger
  som kaller dem. Da gir Security Advisor ingen advarsler, og anonyme kan ikke velge f.eks. dato selv.
- Ikke bruk vanlige views mot tabellene for offentlige data (de omgår RLS). Hvis view trengs: `with (security_invoker = true)`.
- `service_role`-nøkkelen brukes bare i Edge Functions og aldri i frontend eller repo. Bruk `.env` og `.gitignore`.
- Kjør Supabase Security Advisor etter hver migrasjon og rett alle advarsler.
- Testdato (`private.dev_clock`, brukt av `scripts/seed-local-demo.mjs`) virker bare når en superbruker har satt
  `varroavarsel.dev_clock_allowed = on` på databasenivå, noe som bare er mulig lokalt. Kjør `npm run test:prod`
  (skrivebeskyttet) etter hver `db push`; den feiler hvis testdatoen er aktiv eller har innhold i skyen.
- Test (obligatorisk): med anon-nøkkel gir `select` mot hver tabell 0 rader eller feil; med bruker A er bruker
  B sine bigårder usynlige; insert med fremmed `apiary_id` avvises.

- `h3_cell` beregnes i frontend med `h3-js` (`latLngToCell(lat, lng, 6)`, resolusjon 6 er bekreftet) og valideres i
  Edge Function `save-apiary` (Supabase Postgres har ikke H3-utvidelsen). Klienter har ikke INSERT/UPDATE på
  `apiaries.lat/lng/h3_cell/country`; bare `name` og `colony_count` kan oppdateres direkte.
- `country` utledes i `save-apiary` med polygoner i `supabase/functions/_shared/countryPolygons.ts` (Natural Earth,
  generert av `scripts/build-country-polygons.mjs`). Posisjoner utenfor Norge og Danmark avvises
  (`outside_supported_countries`).
- Supabase-prosjektet ligger i Irland (eu-west-1, ref `ygpwfsxhevsjiozjprqj`), besluttet 2026-12-03. Ikke Stockholm:
  regional kjøring av Edge Functions finnes ikke der.
- Bruk betalt plan (Pro) før lansering: gratisprosjekter pauses ved lav aktivitet, og tjenesten er sesongbasert.

## Offentlig aggregat

Lag en `security definer`-funksjon `public_cell_status(window_days int default 28)` som returnerer:

| kolonne | innhold |
| --- | --- |
| h3_cell | celle-id |
| status | `green` / `orange` / `red` / `insufficient` |
| reporters | antall ulike brukere (vises bare som «3+», «5+», «10+») |
| reinvasion_flag | true hvis minst 2 bigårder i cellen har stigende nedfall etter avsluttet behandling |
| updated_at | siste telling i vinduet |

Statusberegning: median per metode innen vinduet, sammenlignet med terskler fra konfigurasjonstabellen `thresholds`
(land × måned × metode × grønn/oransje-grense × oransje/rød-grense). Hver bigård vurderes mot tersklene for
landet den står i (`apiaries.country`). Tellinger fra land uten terskler for måneden teller verken i fargen eller
som innmeldere. Startverdier for Norge (foreløpige; Danmark har ingen terskler ennå):

| metode | måneder | grønn under | rød over |
| --- | --- | --- | --- |
| natural_drop (midd/døgn) | 6–7 | 2 | 5 |
| natural_drop (midd/døgn) | 8–9 | 1 | 2 |
| alcohol_wash / sugar_roll (%) | 5–10 | 1 | 3 |

Hvis metodene gir ulik status i samme celle, brukes den verste. `treatment_drop` brukes ikke i trafikklyset,
bare til reinvasjonsflagget.

Danske terskler (Danmarks Biavlerforening, «Varroa – den bæredygtige strategi», 2026, s. 15–16; besluttet
2026-12-06): naturlig nedfall bare i ISO-uke 24–26 (`thresholds.week_from/week_to`): lav under 2, moderat 2 til og
med 8, høy over 8. Prosentmetoder: under 3 % lav, 3 % eller mer høy, ingen moderat (like grenser i
`private.severity` = ingen moderat sone; grønn ≤ rød sjekkes). Månedene for 3 %-grensen (mai–oktober, som de
norske) og tapsperiodene (som i Norge) er Varroavarsels valg til varroa.dk bekrefter dem. Kirchhain-tabellen brukes
ikke. Danske tapsgrenser: ikke satt; tapskartet vises ikke for Danmark ennå (kommer senere). All bruk av
terskler går via `private.threshold_for(country, method, dag)`.

CO₂ (varroatester) er egen metode `co2` (% angrep): råverdien lagres uendret og dobles før fargelegging i begge
land (`private.colour_value`, `CO2_FACTOR` i `src/lib/methods.ts`, test sjekker at de er like). Samme grenser som
alkoholvask. Nedfall etter behandling tolkes på Min side etter bigårdens land: Norbi i Norge; i Danmark desember
(oksalsyre) under 200 lav, 200 eller mer høy, sommer (juni–september) over 1000 høy. Aldri handlingsråd.

### Tapskart (sesongvis)

Lag `public_cell_losses(season text, period text)` som returnerer per celle: tap i prosent (samlet for alle
innmeldte bifolk i cellen), antall innmeldere som «3+/5+/10+», og andel med mistenkt årsak varroa/virus.
Samme regel: minst 3 ulike brukere per celle, ellers `insufficient`. Vises først når innmeldingsperioden er
avsluttet (høsttap fra 1. januar, vintertap fra 1. juni), slik at tidlige innmeldinger ikke gir et skjevt bilde.
Fargeskala for tap: under 10 % grønn, 10–20 % oransje, over 20 % rød (foreløpig).

Reinvasjonsflagg for én bigård: etter `ended_on` for siste behandling finnes minst to `natural_drop`-tellinger
der den siste er minst dobbelt så høy som den første og over grønn grense. Cellen flagges når flaggede bigårder
tilhører minst 2 ulike birøktere og siste telling er innenfor vinduet (4 uker). Oktober har egne grenser for
`natural_drop` (som august–september). `treatment_drop` vises bare på Min side med Norbis-tolkning
(< 250 lavt, 250–1000 moderat, > 1000 endre strategi) og brukes aldri i trafikklyset.

### Tilpassede rutestørrelser
- `private.h3_parent(cell, res)` regner foreldreruta fra H3-bitene (Supabase har ikke H3), testet mot `h3-js`.
- `private.assign_cells` fordeler bigårder nedenfra og opp (6 → 5 → 4). Brukes av `cell_status` (Nå og tidslinjen)
  og `cell_losses`. `reporters` er `3+`/`5+`/`10+`, eller `few` for en samtykkerute på oppløsning 4.
- Kartet tegner store ruter under små, og popupen sier «Større område – for få innmeldinger til å vise lokalt».
  Min side og månedsstripen slår opp stedet via `shownCellFor` (6 km, ellers foreldreruta).

### Utvikling over tid
- `public_cell_status_history(season_year)` (tynn innpakning av `private.current_cell_status_history`) gir
  trafikklyset per avsluttet kalendermåned: `private.cell_status` med vinduet satt til nøyaktig én måned, så
  MIN_REPORTERS (3 ulike brukere per rute og måned), terskler og reinvasjonsflagg gjelder per måned. Bare hele,
  avsluttede måneder i år 2026..i dag; ingen frie datoer.
- Kartet har en tidslinje (glidebryter + avspilling) med sesongmånedene (måneder med terskler) og «Nå». Popupen og
  Min side viser status per måned for ruta. Siden «Utvikling» (`/utvikling`) viser andel grønne/oransje/røde ruter
  per måned for landet og per fylke, beregnet i nettleseren fra de offentlige dataene; en måned vises bare med minst
  5 fargede ruter. Fylke etter rutas midtpunkt, med Kartverkets fylkesinndeling 2024 (CC BY 4.0, kreditert på
  Om-siden) i `src/lib/countyPolygons.ts`, generert av `scripts/build-county-polygons.mjs`.

### CSV-import av tellinger
- Siden «Importer tellinger» (`/mine-bigarder/importer`) leser CSV i nettleseren (`src/lib/csvImport.ts`): semikolon,
  UTF-8 med/uten BOM, desimalkomma/-punktum, `dd.mm.åååå`. Kolonner: bigard;dato;metode;kube;midd;antall_bier;prosent;
  nedfall_dager;behandling;produkt;behandling_start;behandling_slutt. Mal og veiledning på siden.
- Rader med samme bigård, dato og metode slås sammen (én rad = én kube, antall bifolk = antall kuber): vask/rulling =
  sum midd / sum bier når alle har antall_bier, ellers snitt av prosent; naturlig nedfall = snitt av midd/nedfall_dager;
  nedfall etter behandling = sum midd / antall kuber. En gruppe med en feilrad hoppes over helt. Kubenavn lagres ikke.
- Lagring via `public.import_counts(payload)` (security invoker, én transaksjon, RLS gjelder). Dubletter (samme bigård,
  dato, metode / samme behandling og start) hoppes over og rapporteres. `treatments.product` (maks 100 tegn).

### Behandlingsfri drift
- `apiaries.management` (`treated` standard, `treatment_free`), valgt i bigårdsskjemaet, bare synlig for eier. Lagres via
  `save-apiary`; eier kan også endre kolonnen direkte.
- Behandlingsfrie bigårder teller i trafikklyset som alle andre. Driftsform skal aldri inngå i noe offentlig resultat per
  rute eller fylke (test: å bytte driftsform på alle bigårder gir identiske offentlige resultater).
- Nasjonal statistikk: `public_management_counts(season_year)` (median per måned og metode) og
  `public_management_losses(season, period)`, bare per land og bare når minst 10 ulike behandlingsfrie OG minst 10
  ulike behandlende birøktere har meldt inn. Ingen antall returneres. Vises på «Utvikling».
- Påminnelser etter behandling sendes ikke for behandlingsfrie bigårder. Valgfri månedlig påminnelse
  (`reminder_settings.monthly_counts`): den 1. i mai–oktober, ikke hvis bigården er talt de siste 14 dagene.
- Fargene bygger på grenser for bifolk som behandles og er ingen anbefaling om behandling (tegnforklaring og Om-side,
  med lenker til bikunnskap.org). En test sperrer formuleringer som gir råd om behandling.
- Personvernerklæring 2026-12-04: ny versjon uten nytt samtykke. Eldre godtatte versjoner står i
  `ACCEPTED_CONSENT_VERSIONS`; de som har godtatt en eldre versjon får en kort melding (`PolicyNotice`) én gang.

### E-postpåminnelser
- Opt-in med eget samtykke på Min side. Plan per bigård: 3 uker etter siste avsluttede behandling, deretter hver
  3. uke til og med 31. oktober. Ikke mens en behandling pågår, og ikke hvis bigården er talt fra 3 dager før.
- pg_cron kjører `private.run_send_reminders()` kl. 06 UTC, som kaller Edge Function `send-reminders` med en delt
  hemmelighet. URL og hemmelighet ligger i Vault (`reminders_function_url`, `reminders_cron_secret`).
- `send-reminders` sender via Brevo HTTP API (Edge Functions kan ikke bruke SMTP-porter). Supabase secrets:
  `BREVO_API_KEY`, `REMINDERS_CRON_SECRET`, `REMINDERS_SENDER_EMAIL`, `SITE_URL`. Aldri i koden eller repoet.
  Lokalt brukes Mailpit (`supabase/functions/.env`, git-ignorert); uten nøkkel blir det tørrkjøring.
- Avmelding: lenke til `/avmeld?token=…` (krever et klikk) og `List-Unsubscribe`-header.
- Ukentlig `brevo-keepalive` (mandag 07 UTC) holder API-nøkkelen aktiv med `GET /v3/smtp/templates?limit=1` (nøkkelen
  har bare «Transactional email», og det skal den fortsatt ha). Varsel: 401 = må fornyes, 403 permission_denied =
  mangler tilgang, ellers mulig midlertidig feil. Resultat i `service_checks`; ved feil
  e-post til behandlingsansvarlig via Brevo SMTP port 465 (`BREVO_SMTP_LOGIN`, `BREVO_SMTP_KEY`), ikke via API-et.

### Innspill fra brukerne
- Skjema nederst på Min side (`FeedbackForm`): tekst (maks 2000 tegn), valgfri kategori (`suggestion`, `bug`,
  `privacy`, `other`). Tabellen `feedback`: innloggede kan bare sette inn egne rader, ingen kan lese via API-et
  (bare service_role). Maks 5 per bruker per 24 timer (trigger, hint `feedback_rate_limit`). Slettes med kontoen.
- Edge Function `notify-feedback` (kalles av nettsiden med brukerens JWT) sender brukerens usendte innspill til
  kontakt@varroavarsel.org via Brevo-API-et og setter `notified_at`. Brukerens e-post bare som svaradresse, aldri i
  emnet. Om-siden har en mailto-lenke for feil og personvern uten innlogging.

## Språk og land

- All tekst i brukergrensesnittet ligger i `src/i18n/nb.ts` og `src/i18n/da.ts` (typet som `Messages`, samme
  nøkler; `i18n.test.ts` sammenligner strukturen). Komponenter bruker `t.…` fra `src/i18n`, aldri tekst direkte i
  JSX. En test feiler hvis norske/danske bokstaver eller JSX-tekst dukker opp utenfor `src/i18n`.
- Språkvalg (`src/i18n/lang.ts`): `?lang=da|nb` > valg lagret i nettleseren (localStorage, try/catch) > profilen
  (`user_metadata.lang`, synkes etter innlogging) > nettleserspråket (dansk hvis `da`, ellers norsk). Bryteren
  NO/DA står i toppmenyen; bytte lagrer og laster siden på nytt (`t` er en konstant). `?lang=` fremfor `/da`
  fordi rutene har norske navn. `hreflang` og `og:locale:alternate` legges inn av `vite.config.ts` bare når
  dansk er slått på.
- Dansk er av i produksjon til `VITE_ENABLE_DANISH=true` settes (alltid på i utvikling). Før det:
  `npm run check:danish` må bestå (ingen `[DA-PLASSHOLDER: …]` igjen), og `npm run export:danish` lager
  `oversettelse/dansk-tekster.csv` til språkvask.
- Når dansk er av, nevner banneret og «Hva vi lagrer» ikke språkvalget (`policyUpdate.languageText`,
  `storedLanguage`), og innloggingen lagrer ikke `lang` på profilen. Ved dansk lansering: øk
  `PRIVACY_POLICY_VERSION` til lanseringsdatoen (og legg forrige versjon i `ACCEPTED_CONSENT_VERSIONS`) samtidig som
  `VITE_ENABLE_DANISH=true` settes i Production, slik at alle får banneret med språksetningen.
- Landet følger språket (`APP_COUNTRY` i `src/config.ts`): startutsnitt, terskler på Om-siden og land på
  Utvikling. Hver bigård vurderes likevel etter sitt eget land (`apiaries.country`).
- Utvikling: Norge per fylke (Kartverket), Danmark per region (Natural Earth, `src/lib/regionPolygons.ts`, laget
  av `scripts/build-region-polygons.mjs`). «Hele landet» = ruter med midtpunkt i landet (samme landgrenser som
  `save-apiary`).
- E-post: innloggingsmalen (`supabase/templates/magic_link.html`) og emnet velger språk med
  `{{ if eq .Data.lang "da" }}`; `signInWithOtp` sender `data.lang` for nye brukere. Påminnelser
  (`reminderEmail(…, lang)`) bruker `user_metadata.lang`. Innspill-e-posten til oss er alltid norsk.
- Ordlydstesten gjelder begge språk, også danske handlingsråd fra kilden («straks», «sæt ind», «overvej (at)
  behandle», «hold øje med», «skadetærskel»).
- «Vil du bidra?» skjules på dansk (`about.showSupport`) til det finnes en dansk løsning.

## Sider

1. **Kart (offentlig, forside):** H3-celler farget etter status, grå for `insufficient`. Klikk på celle viser status,
   «3+ birøktere», reinvasjonsflagg og dato. Ingen innlogging nødvendig. Forklaring av fargene.
2. **Logg inn / registrer:** magisk lenke på e-post, samtykke til personvernerklæring (avkrysning, lagres med tidspunkt).
3. **Mine bigårder:** legg til bigård ved å klikke på kart (posisjon vises bare for eier), antall bifolk.
4. **Meld inn telling:** dato, metode, verdi, ev. behandling. Hjelpetekst for hver metode. Mobilvennlig, maks 1 skjerm.
5. **Meld inn tap:** høsttap (okt–des) og vintertap (mars–mai) per bigård. Forhåndsutfyll colonies_start
   fra forrige innmelding. Enkle avkrysninger for tegn og mistenkt årsak, med hjelpetekst og bilder av typiske
   funn i døde kuber.
6. **Min side:** egne tellinger som graf over tid, egen celles status og nabocellene, og egen rute per måned.
6b. **Utvikling:** andel grønne/oransje/røde ruter per måned for landet og per fylke.
7. **Om og personvern:** hvordan anonymisering og farger fungerer, kontakt, slett konto.

## Faser

**Fase 1 (bygg nå):** datamodell + RLS, auth, bigård, innmelding, `public_cell_status`, kartside, om/personvern.
**Fase 2:** innmelding av høst- og vintertap med eget tapskart per sesong, påminnelser på e-post (Edge Function + cron) 3 uker etter behandling og hver 3. uke ut oktober,
reinvasjonsflagg, min side med graf. Bygget på grenen `fase-2` (2026-12-03), ikke lansert ennå.
**Danmark:** dansk språkfil, danske terskler, regioner og e-post bygget 2026-12-06 (grenen `dansk`); lanseres
etter språkvask og når plassholderne er løst. Eget dansk domene (og dansk delingsbilde) senere.
**Fase 3:** API for journalsystemer (f.eks. Bihub) med API-nøkkel per bruker, anonymisert CSV-eksport for forskere
(kun celle, måned, metode, verdi, og tap per celle og sesong). Driftsform tas med slik: rader med driftsform får
fylke i stedet for rute, og fylket bare når det har minst 3 behandlingsfrie birøktere – ellers bare landsnivå. Eksporten kobler middtellinger i aug–okt
med påfølgende vintertap per anonym bigård (tilfeldig id per eksport), slik at forskere kan teste sammenhengen.

## Akseptansekriterier fase 1

- En anonym besøkende kan ikke via Supabase-klienten hente noe fra `apiaries`, `treatments` eller `mite_counts`
  (skriv test som prøver med anon-nøkkel).
- En celle med 2 innmeldere vises grå; med 3 vises farge.
- Kartet laster på mobil på under 3 sekunder med 500 celler.
- All tekst i UI er på norsk, og ligger i språkfilen `src/i18n/nb.ts`.

## Arbeidsmåte

- Lag Supabase-migrasjoner i `supabase/migrations`, ikke klikk i dashbordet.
- Skriv tester for terskelberegning (også per land), landbestemmelse og RLS.
- Commit små steg med tydelige meldinger.
- Før hver push til main: `npm run build` (inkludert typesjekk, `tsc -b`) og hele testsuiten (`npx vitest run`) kjøres
  lokalt og er grønne. Push aldri uten det (besluttet 2026-12-06, etter et Vercel-bygg som feilet på en typefeil).
- Ikke legg inn analyseverktøy, sporing eller annonser.
