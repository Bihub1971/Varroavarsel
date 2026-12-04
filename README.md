# Varroavarsel

Gratis og reklamefri nettjeneste der birøktere frivillig melder inn varroatellinger. Offentlig vises bare et
anonymt kart med H3-ruter (oppløsning 6, ca. 6–7 km) farget grønn / oransje / rød. Se `CLAUDE.md` for full
beskrivelse.

## Arkitektur (fase 1)

| Del | Hvor |
| --- | --- |
| Datamodell, RLS, `public_cell_status`, `delete_my_account` | `supabase/migrations/` |
| Lagring av bigård med validering av H3-celle og land | `supabase/functions/save-apiary/` |
| Landgrenser NO/DK (generert) | `supabase/functions/_shared/`, `scripts/build-country-polygons.mjs` |
| UI-tekster (nb) og landvalg | `src/i18n/`, `src/config.ts` |
| Frontend (React, Vite, Tailwind, MapLibre, h3-js) | `src/` |
| Tester | `src/**/*.test.ts` (enhet), `tests/` (database/RLS mot lokal Supabase) |

Viktige valg:

- **H3-validering i Edge Function.** Supabase har ikke H3-utvidelsen i Postgres. Klienter har derfor ikke
  INSERT/UPDATE-rettighet på `apiaries.lat/lng/h3_cell`. `save-apiary` regner ut cellen på nytt og avviser
  avvik. Navn og antall bifolk kan oppdateres direkte.
- **Celler under 3 innmeldere returneres ikke** fra `public_cell_status`. Kartet tegner alle andre ruter grå
  (fra zoom 7). En grå rute avslører dermed ikke at noen i området deltar.
- `reporters` returneres bare som `3+`, `5+` eller `10+`. `window_days` begrenses til 7–90 dager.
- Beregningen ligger i `private.cell_status(window_days, as_of)` slik at den kan testes for vilkårlig dato.
  `public_cell_status` er en tynn innpakning med `current_date`.
- Statusen bruker grensene for måneden til siste telling per metode. Måneder uten grenser (nov–apr) gir ingen
  farge.
- Samtykke lagres i `consents` (bruker, versjon, tidspunkt).
- **Land (NO/DK)** lagres per bigård og per terskel. `save-apiary` avgjør landet med innebygde polygoner
  (aldri ekstern geokoding) og avviser posisjoner utenfor Norge og Danmark. Natural Earth mangler mange
  kystøyer, så polygonene har 50 km (NO) / 20 km (DK) buffer mot havet, mens nabolandenes landområder er
  trukket fra igjen (2 km toleranse langs landegrensen). Danmark har ingen terskler ennå.
- **Språk:** all UI-tekst ligger i `src/i18n/nb.ts`. Se «Språk og land» i `CLAUDE.md` for hvordan dansk legges til.
- Bakgrunnskart fra OpenFreeMap (`VITE_MAP_STYLE_URL`).

## Lokal utvikling

Krever Docker og Supabase CLI.

```sh
npm install
supabase start                 # lokal Supabase (Postgres, Auth, Edge Functions, Mailpit)
cp .env.example .env           # sett VITE_SUPABASE_URL=http://127.0.0.1:54321 og ANON_KEY fra `supabase status`
npm run dev                    # http://localhost:5173
```

Innloggingslenker havner i Mailpit lokalt: http://127.0.0.1:54324

## Tester

```sh
npm test          # enhetstester (frontend, språkfil-vakt, landbestemmelse)
npm run test:db   # RLS-, Edge Function- og terskeltester mot LOKAL Supabase
```

`test:db` oppretter brukere og data og nekter å kjøre mot noe annet enn localhost.

Etter hver migrasjon:

```sh
supabase db advisors --type all --level warn
```

## Skyprosjektet (Irland, eu-west-1)

Prosjekt-ref: `ygpwfsxhevsjiozjprqj`. Migrasjoner og `save-apiary` er deployet 2026-12-03.
Oppdatering etter nye migrasjoner eller endret funksjon:

```sh
supabase link --project-ref ygpwfsxhevsjiozjprqj
supabase db push --remote                     # kjører nye migrasjoner (uten --remote: lokal database)
supabase functions deploy save-apiary
supabase db advisors --remote --type all      # Security Advisor
```

I Supabase-dashbordet → Authentication → URL Configuration: sett Site URL og redirect-URL til domenet på
Vercel. Velg Pro-plan før lansering (gratisprosjekter pauses).

## Vercel

Miljøvariabler: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_MAP_STYLE_URL`.
`service_role`-nøkkelen skal aldri inn i Vercel eller frontend.

## Før lansering

- Koble egen SMTP til Supabase Auth (se under).
- Gå gjennom personvernteksten og tersklene (foreløpige).

## Demodata lokalt

```sh
node scripts/seed-local-demo.mjs           # 5 testbirøktere ved Mandal/Kristiansand, databasedato 2026-09-25
node scripts/seed-local-demo.mjs --date 2026-12-04  # hele sesongen avsluttet: tidslinje mai–oktober, Utvikling-siden
node scripts/seed-local-demo.mjs --remove  # fjern demodata og tilbakestill datoen
```

Skriptet kjører bare mot den lokale Supabase-stakken. Datoen ligger i `private.dev_clock`, som er tom i produksjon.
Testbrukerne (`demo1@example.test` … `demo5@example.test`) logger inn med magisk lenke via Mailpit (http://127.0.0.1:54324).

## E-postpåminnelser i skyen (fase 2)

Gjøres én gang per miljø, etter `supabase db push` og `supabase functions deploy send-reminders`:

1. Supabase secrets (Dashboard → Edge Functions → Secrets, eller `supabase secrets set`):
   `BREVO_API_KEY`, `REMINDERS_CRON_SECRET` (lang tilfeldig streng), `REMINDERS_SENDER_EMAIL` (verifisert
   avsender i Brevo) og `SITE_URL=https://varroavarsel.org`.
2. Vault (SQL Editor), med samme hemmelighet som over:
   ```sql
   select vault.create_secret('https://<ref>.supabase.co/functions/v1/send-reminders', 'reminders_function_url');
   select vault.create_secret('<REMINDERS_CRON_SECRET>', 'reminders_cron_secret');
   ```
3. Kjør `npm run test:prod` (skrivebeskyttet sjekk av at testdatoen er av i skyen).

### Ukentlig Brevo-keepalive

Brevo deaktiverer API-nøkler som ikke er brukt på 90 dager. `brevo-keepalive` gjør et lesekall
(`GET /v3/smtp/templates?limit=1`, innenfor nøkkelens eneste tilgang «Transactional email»; sender ingenting) hver mandag kl. 07 UTC (pg_cron, samme Vault-oppføringer som påminnelsene). Resultatet lagres i
`public.service_checks`. Feiler kallet, logges det (`BREVO KEEPALIVE FAILED`) og det sendes e-post til
behandlingsansvarlig via Brevo SMTP (port 465, TLS), som bruker en egen SMTP-nøkkel og derfor virker selv om
API-nøkkelen er utløpt. Ekstra Supabase secrets: `BREVO_SMTP_LOGIN` og `BREVO_SMTP_KEY` (Brevo → SMTP & API → SMTP).
Valgfritt: `ALERT_EMAIL` (standard er kontaktadressen på Om-siden).
