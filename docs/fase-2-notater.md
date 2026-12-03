# Notater til fase 2

Åpne spørsmål og avklaringer som må tas før/under fase 2.

## Grenser for oktober

- `thresholds` har i dag bare grenser for `natural_drop` i juni–september. `alcohol_wash` og `sugar_roll`
  har grenser i mai–oktober.
- Oktober er en viktig måned for å oppdage reinvasjon etter sensommerbehandling, men naturlig nedfall gir
  ingen farge da.
- Må avklares: grønn/rød grense for `natural_drop` i oktober (og ev. november), og om grensene skal
  fortsette å gjelde per måned for siste telling i vinduet.
- Fra november til april gir ingen metode farge, så kartet er grått. Bør forklaringen på kartet si dette
  eksplisitt utenfor sesong?

## Reinvasjonsflagg

- Kolonnen `reinvasion_flag` finnes allerede i `public_cell_status`, men returnerer alltid `false`.
- Regel fra CLAUDE.md for én bigård: etter `ended_on` for siste behandling finnes minst to `natural_drop`-tellinger
  der den siste er minst dobbelt så høy som den første og over grønn grense.
  Cellen flagges når minst 2 bigårder i cellen oppfyller dette.
- Må avklares:
  - Hvilken «grønn grense» som gjelder når siste telling er i en måned uten grenser (typisk oktober). Henger
    sammen med punktet over.
  - Om tellingene må ligge innenfor tidsvinduet (28 dager) eller kan strekke seg lenger tilbake etter
    behandlingen.
  - Om `treatment_drop` skal inngå (CLAUDE.md sier at den brukes til reinvasjonsflagget, men regelen over
    nevner bare `natural_drop`).
  - Om flagget bare skal vises i celler med minst 3 innmeldere (anbefalt, som resten av kartet).

## E-postpåminnelser

- Supabase Edge Functions kan ikke åpne utgående forbindelser på port 25 og 587. Påminnelsene (Edge Function +
  cron) må derfor sende via Brevos HTTP-API (transaksjonell e-post), ikke SMTP. Brevo-API-nøkkelen lagres som
  secret i Supabase (`supabase secrets set`), aldri i repoet.
- Supabase Auth (innloggingslenker) bruker egen SMTP-innstilling og påvirkes ikke av dette.
