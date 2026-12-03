# Varroavarsel – byggebeskrivelse for Claude Code

Legg denne filen i rotmappen til et nytt repo som `CLAUDE.md`, og start Claude Code med:
«Les CLAUDE.md og bygg fase 1. Spør meg før du tar valg som ikke står her.»

## Hva vi bygger

En frittstående, gratis og reklamefri nettjeneste der birøktere frivillig melder inn varroatellinger.
Offentlig vises bare et anonymt kart med sekskantruter (~5 km) farget grønn / oransje / rød.
Brukergrensesnitt på norsk (bokmål). Kode, tabellnavn og kommentarer på engelsk.

## Teknologi

- Frontend: React + TypeScript + Vite, Tailwind
- Kart: MapLibre GL JS med OpenStreetMap-basert bakgrunnskart, `h3-js` for rutenett
- Backend: Supabase (Postgres, Auth med e-post/magisk lenke, Row Level Security, Edge Functions)
- Supabase-prosjekt i EU-region
- Hosting: Vercel eller Netlify

## Absolutte personvernregler (aldri brudd på disse)

1. Nøyaktig posisjon (`lat`, `lng`) lagres kun i `apiaries` og er aldri lesbar for andre enn eieren (RLS).
2. Offentlige data hentes KUN fra viewet/funksjonen `public_cell_status`, som bare returnerer celle-id og aggregater.
3. En celle vises bare hvis minst 3 ulike brukere har tellinger i tidsvinduet (`MIN_REPORTERS = 3`).
   Ellers returneres status `insufficient`.
4. Ingen navn, e-post eller bigårds-id i noe offentlig endepunkt eller eksport.
5. Brukeren kan slette konto og alle data selv (kaskadesletting).

## Datamodell (Supabase / Postgres)

```sql
create table apiaries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text,                         -- kun synlig for eier
  lat double precision not null,     -- kun synlig for eier
  lng double precision not null,
  h3_cell text not null,             -- H3 resolusjon 6 (~36 km², ~6 km på tvers). Beregnes ved lagring.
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
```

- RLS på alle tre tabeller: eier kan lese/skrive egne rader, ingen andre har tilgang.
- `h3_cell` beregnes i frontend med `h3-js` (`latLngToCell(lat, lng, 6)`) og valideres i en trigger eller Edge Function.
  Bekreft resolusjon med meg før bygging: res 6 ≈ 6 km på tvers, res 7 ≈ 2,5 km.

## Offentlig aggregat

Lag en `security definer`-funksjon `public_cell_status(window_days int default 28)` som returnerer:

| kolonne | innhold |
| --- | --- |
| h3_cell | celle-id |
| status | `green` / `orange` / `red` / `insufficient` |
| reporters | antall ulike brukere (vises bare som «3+», «5+», «10+») |
| reinvasion_flag | true hvis minst 2 bigårder i cellen har stigende nedfall etter avsluttet behandling |
| updated_at | siste telling i vinduet |

Statusberegning: median per metode innen vinduet, sammenlignet med terskler fra en konfigurasjonstabell `thresholds`
(måned × metode × grønn/oransje-grense × oransje/rød-grense). Startverdier (foreløpige):

| metode | måneder | grønn under | rød over |
| --- | --- | --- | --- |
| natural_drop (midd/døgn) | 6–7 | 2 | 5 |
| natural_drop (midd/døgn) | 8–9 | 1 | 2 |
| alcohol_wash / sugar_roll (%) | 5–10 | 1 | 3 |

Hvis metodene gir ulik status i samme celle, brukes den verste. `treatment_drop` brukes ikke i trafikklyset,
bare til reinvasjonsflagget.

Reinvasjonsflagg for én bigård: etter `ended_on` for siste behandling finnes minst to `natural_drop`-tellinger
der den siste er minst dobbelt så høy som den første og over grønn grense.

## Sider

1. **Kart (offentlig, forside):** H3-celler farget etter status, grå for `insufficient`. Klikk på celle viser status,
   «3+ birøktere», reinvasjonsflagg og dato. Ingen innlogging nødvendig. Forklaring av fargene.
2. **Logg inn / registrer:** magisk lenke på e-post, samtykke til personvernerklæring (avkrysning, lagres med tidspunkt).
3. **Mine bigårder:** legg til bigård ved å klikke på kart (posisjon vises bare for eier), antall bifolk.
4. **Meld inn telling:** dato, metode, verdi, ev. behandling. Hjelpetekst for hver metode. Mobilvennlig, maks 1 skjerm.
5. **Min side:** egne tellinger som graf over tid, egen celles status og nabocellene.
6. **Om og personvern:** hvordan anonymisering og farger fungerer, kontakt, slett konto.

## Faser

**Fase 1 (bygg nå):** datamodell + RLS, auth, bigård, innmelding, `public_cell_status`, kartside, om/personvern.
**Fase 2:** påminnelser på e-post (Edge Function + cron) 3 uker etter behandling og hver 3. uke ut oktober,
reinvasjonsflagg, min side med graf.
**Fase 3:** API for journalsystemer (f.eks. Bihub) med API-nøkkel per bruker, anonymisert CSV-eksport for forskere
(kun celle, måned, metode, verdi).

## Akseptansekriterier fase 1

- En anonym besøkende kan ikke via Supabase-klienten hente noe fra `apiaries`, `treatments` eller `mite_counts`
  (skriv test som prøver med anon-nøkkel).
- En celle med 2 innmeldere vises grå; med 3 vises farge.
- Kartet laster på mobil på under 3 sekunder med 500 celler.
- All tekst i UI er på norsk.

## Arbeidsmåte

- Lag Supabase-migrasjoner i `supabase/migrations`, ikke klikk i dashbordet.
- Skriv tester for terskelberegning og RLS.
- Commit små steg med tydelige meldinger.
- Ikke legg inn analyseverktøy, sporing eller annonser.
