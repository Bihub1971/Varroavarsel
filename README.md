# Varroavarsel

Gratis og reklamefri nettjeneste der birøktere frivillig melder inn varroatellinger. Offentlig vises bare et
anonymt kart med H3-ruter (oppløsning 6, ca. 6–7 km) farget grønn / oransje / rød. Se `CLAUDE.md` for full
beskrivelse.

## Arkitektur (fase 1)

| Del | Hvor |
| --- | --- |
| Datamodell, RLS, `public_cell_status`, `delete_my_account` | `supabase/migrations/` |
| Lagring av bigård med validering av H3-celle | `supabase/functions/save-apiary/` |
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
npm test          # enhetstester (frontend)
npm run test:db   # RLS-, Edge Function- og terskeltester mot LOKAL Supabase
```

`test:db` oppretter brukere og data og nekter å kjøre mot noe annet enn localhost.

Etter hver migrasjon:

```sh
supabase db advisors --type all --level warn
```

## Koble til skyprosjektet (Frankfurt, eu-central-1)

```sh
supabase link --project-ref <project-ref>
supabase db push                              # kjører migrasjonene
supabase functions deploy save-apiary
supabase db advisors --remote --type all      # Security Advisor
```

I Supabase-dashbordet → Authentication → URL Configuration: sett Site URL og redirect-URL til domenet på
Vercel. Velg Pro-plan før lansering (gratisprosjekter pauses).

## Vercel

Miljøvariabler: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_MAP_STYLE_URL`.
`service_role`-nøkkelen skal aldri inn i Vercel eller frontend.

## Før lansering

- Fyll inn behandlingsansvarlig og kontakt i `src/pages/AboutPage.tsx` (`[NAVN]`, `[E-POST]`).
- Gå gjennom personvernteksten og tersklene (foreløpige).
