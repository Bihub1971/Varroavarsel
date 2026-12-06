// All user-facing text, Danish. Same keys as nb.ts (typed as Messages; i18n.test.ts compares the structure).
//
// Draft translation: to be proofread by a Danish beekeeper before launch (scripts/export-danish-texts.mjs
// writes all texts to one file). Text that depends on the country describes Denmark. Open points are marked
// [DA-PLASSHOLDER: …] (none left at launch, 2026-12-06); placeholders.test.ts lists them, and the launch check fails while any are left.

import type { Messages } from "./nb";

/** "2 tællinger og 1 behandling", "1 tælling" (treatments only when there are any). */
function importAmount(counts: number, treatments: number) {
  const c = `${counts} ${counts === 1 ? "tælling" : "tællinger"}`;
  const tr = `${treatments} ${treatments === 1 ? "behandling" : "behandlinger"}`;
  if (!treatments) return c;
  return counts ? `${c} og ${tr}` : tr;
}

export const da: Messages = {
  meta: {
    htmlLang: "da",
    locale: "da-DK",
    title: "Varroavarsel",
    description: "Varroavarsel – anonymt kort over varroatællinger fra biavlere.",
    mapNameFields: ["name:da", "name"],
  },

  common: {
    appName: "Varroavarsel",
    loading: "Indlæser …",
    save: "Gem",
    saving: "Gemmer …",
    cancel: "Annuller",
    edit: "Ret",
    delete: "Slet",
    readMore: "Læs mere",
    step: (n: number) => `Trin ${n}`,
    tryAgain: "Prøv igen.",
  },

  nav: {
    map: "Kort",
    report: "Indberet tælling",
    losses: "Indberet tab",
    apiaries: "Mine bigårde",
    mySide: "Min side",
    development: "Udvikling",
    about: "Om og privatliv",
    login: "Log ind",
    logout: "Log ud",
    openMenu: "Åbn menu",
    closeMenu: "Luk menu",
    menu: "Menu",
    language: "Sprog",
    languageNames: { nb: "Norsk", da: "Dansk" },
  },

  status: {
    labels: {
      green: "Lavt midetryk",
      orange: "Moderat midetryk",
      red: "Højt midetryk",
      insufficient: "For få indberetninger",
    },
    descriptions: {
      green: "Medianen af tællingerne i feltet ligger under den grønne grænse for perioden.",
      orange: "Medianen ligger mellem den grønne og den røde grænse.",
      red: "Medianen ligger over den røde grænse for perioden.",
      insufficient:
        "Færre end 3 forskellige biavlere har indberettet de seneste 4 uger. Feltet vises ikke for at beskytte dem, " +
        "der har indberettet.",
    },
  },

  reporters: {
    "3+": "3 eller flere biavlere",
    "5+": "5 eller flere biavlere",
    "10+": "10 eller flere biavlere",
    few: "Få indberettere. Alle har valgt at vise midetrykket på kortet.",
  },

  methods: {
    natural_drop: {
      label: "Naturligt nedfald",
      unit: "mider/døgn",
      help:
        "Læg en bundbakke (gerne med madolie eller vaseline) under netbunden i 3–7 døgn. " +
        "Tæl miderne, og del med antallet af døgn.",
    },
    alcohol_wash: {
      label: "Alkoholvask",
      unit: "% angreb",
      help:
        "Ryst ca. 300 bier (en halv deciliter) fra en yngeltavle – uden dronningen – i sprit eller sprinklervæske i et " +
        "minut. Tæl miderne. Procent = mider ÷ antal bier × 100 (med 300 bier: mider ÷ 3).",
    },
    sugar_roll: {
      label: "Flormelis",
      unit: "% angreb",
      help:
        "Som alkoholvask, men bierne rystes med to spiseskefulde flormelis i et glas med net og sættes tilbage i " +
        "stadet. Procent = mider ÷ antal bier × 100.",
    },
    co2: {
      label: "CO₂ (varroatester)",
      unit: "% angreb",
      help:
        "Bruger du en varroatester med CO₂, så vælg CO₂. Resultatet fordobles før farvelægningen, fordi CO₂ kun " +
        "løsner omtrent halvdelen af miderne (Danmarks Biavlerforening). Angiv den målte procent: mider ÷ antal " +
        "bier × 100.",
    },
    treatment_drop: {
      label: "Nedfald efter behandling",
      unit: "mider i alt",
      help:
        "Det samlede antal mider, der faldt ned efter en behandling. Bruges ikke i trafiklyset, men hjælper os med " +
        "at opdage reinvasion fra naboområder.",
    },
  },

  treatments: {
    formic: "Myresyre",
    oxalic_drip: "Oxalsyre – drypning",
    oxalic_sublimation: "Oxalsyre – fordampning",
    thymol: "Thymol",
    lactic: "Mælkesyre",
    brood_break: "Yngelstop",
    drone_brood_removal: "Udskæring af droneyngel",
    other: "Andet",
  },

  months: [
    "januar",
    "februar",
    "marts",
    "april",
    "maj",
    "juni",
    "juli",
    "august",
    "september",
    "oktober",
    "november",
    "december",
  ],

  legend: {
    title: "Forklaring",
    summary: "Seneste 4 uger. Hvert felt er ca. 6 km på tværs og vises kun, når mindst 3 biavlere har indberettet.",
    zoomHint: "Zoom ind for at se felterne. Områder uden farve har for få indberetninger.",
    reinvasion: "Mulig reinvasion",
    reinvasionLine: "⚠ = tegn på reinvasion: stigende nedfald efter behandling hos mindst 2 biavlere i feltet",
    co2:
      "CO₂-tællinger fordobles før farvelægningen, fordi CO₂ kun løsner omtrent halvdelen af miderne (Danmarks " +
      "Biavlerforening).",
  },

  treatmentFree: {
    basis:
      "Farverne bygger på grænser for bifamilier, der behandles mod varroa. De er ikke en anbefaling om at " +
      "behandle. Behandlingsfrie bifamilier kan udvikle sig anderledes.",
    definitionTitle: "Hvad betyder behandlingsfri drift?",
    definition:
      "Behandlingsfri drift betyder, at bigården ikke har fået nogen behandling med organiske syrer (myresyre, " +
      "oxalsyre, mælkesyre), thymol eller andre varroamidler de seneste 12 måneder, uanset hvad behandlingen var " +
      "rettet mod. Biotekniske tiltag som yngelstop og fjernelse af droneyngel regnes ikke som behandling.",
    changeNotice: (apiary: string, treatment: string, date: string) =>
      `«${apiary}» er registreret med behandlingsfri drift, men har fået ${treatment.toLowerCase()} (${date}). ` +
      "Så passer driftsformen «Behandler mod varroa» bedre, og vi foreslår, at du ændrer den. I statistikken regnes " +
      "bigården under alle omstændigheder ikke som behandlingsfri i 12 måneder fra behandlingen.",
    changeButton: "Skift til «Behandler mod varroa»",
    changed: (apiary: string) => `Driftsformen for «${apiary}» er ændret til «Behandler mod varroa».`,
    changeError: "Driftsformen kunne ikke ændres. Prøv igen fra Mine bigårde.",
    importBadge: "Bigården er markeret som behandlingsfri",
    linkShort: "Om varroa og behandling (varroa.dk)",
    articlesTitle: "Læs mere om behandlingsfri biavl:",
    articles: [
      {
        title: "Danmarks Biavlerforening om varroa (varroa.dk)",
        url: "https://www.varroa.dk/",
      },
    ],
  },

  csvImport: {
    title: "Importér tællinger",
    intro:
      "Har du tællinger i et regneark, kan du importere dem her. Filen læses kun på din computer, og du ser, hvad " +
      "der bliver gemt, før noget gemmes.",
    back: "Tilbage til Mine bigårde",
    template: "Hent skabelon (CSV)",
    templateFile: "varroavarsel-skabelon.csv",
    guideTitle: "Sådan udfylder du filen",
    guide: [
      "Kolonnenavnene og koderne er på norsk, så den samme fil virker i Norge og Danmark.",
      "Én række pr. stade og tælling. Rækker med samme bigård, dato og metode lægges sammen til én tælling, og " +
        "antallet af stader bliver antallet af bifamilier, der er talt.",
      "bigard: navnet på bigården, som det står under Mine bigårde. Passer det ikke, vælger du den rigtige bigård, " +
        "når filen er læst.",
      "dato, behandling_start og behandling_slutt: dd.mm.åååå, for eksempel 15.08.2026.",
      "metode: naturlig_nedfall (naturligt nedfald), alkoholvask, melisrulling (flormelis), co2 eller " +
        "nedfall_etter_behandling (nedfald efter behandling).",
      "Bruger du en varroatester med CO₂, så vælg co2. Resultatet fordobles før farvelægningen, fordi CO₂ kun " +
        "løsner omtrent halvdelen af miderne (Danmarks Biavlerforening). Udfyld den målte procent, eller midd og " +
        "antall_bier.",
      "Alkoholvask, flormelis og co2: udfyld prosent, eller midd (mider) og antall_bier (antal bier). Har alle " +
        "stader antall_bier, regnes procenten af summen af mider og bier; ellers bruges gennemsnittet af stadernes " +
        "procent.",
      "Naturligt nedfald: midd og nedfall_dager (antal døgn, bakken stod inde). Vi regner mider pr. døgn for hvert " +
        "stade og bruger gennemsnittet.",
      "Nedfald efter behandling: antal mider pr. stade. Vi gemmer gennemsnittet pr. stade. Står behandlingen ikke i " +
        "filen, får rækken en gul advarsel, men gemmes alligevel.",
      "behandling: maursyre (myresyre), oksalsyre_drypping, oksalsyre_fordamping, tymol, melkesyre, yngelstopp, " +
        "droneyngelfjerning eller annet. produkt og behandling_slutt kan være tomme. En række kan have kun behandling.",
      "Decimaltal skrives med komma eller punktum. Gem filen som CSV med semikolon i UTF-8 (i Excel: «CSV UTF-8»).",
      "Stadenavne bruges kun til at tælle stader og gemmes ikke. Tællinger, der findes i forvejen (samme bigård, " +
        "dato og metode), springes over.",
    ],
    step1Title: "Hent skabelon",
    step1Help: "Udfyld skabelonen i et regneark, og gem den som CSV. Du kan også bruge din egen fil med de samme kolonner.",
    step2Title: "Vælg fil",
    dropHint: "Træk CSV-filen hertil, eller",
    dropActive: "Slip filen her",
    chooseFile: "Vælg CSV-fil",
    chooseOther: "Vælg en anden fil",
    fileInfo: (name: string, rows: number) => `${name} · ${rows} ${rows === 1 ? "række" : "rækker"}`,
    step3Title: "Kontrollér og gem",
    step3Empty: "Vælg en fil i trin 2, så ser du her, hvad der bliver gemt.",
    reading: "Læser filen …",
    fileErrors: {
      empty: "Filen har ingen rækker under overskrifterne.",
      too_large: "Filen er for stor (maks. 1 MB).",
      too_many_rows: "Filen har for mange rækker (maks. 5000).",
      header: "Overskrifterne passer ikke med skabelonen.",
    },
    headerMissing: (cols: string) => `Mangler: ${cols}.`,
    headerUnknown: (cols: string) => `Ukendt: ${cols}.`,
    apiariesTitle: "Bigårde i filen",
    unknownApiary: (name: string) => `«${name}» findes ikke blandt dine bigårde.`,
    chooseApiary: "Vælg bigård …",
    skipApiary: "Spring disse rækker over",
    warnings: {
      treatment_missing: "Behandling mangler",
    },
    warningsTitle: (n: number) => `Advarsler (${n})`,
    warningsHelp:
      "Disse rækker gemmes, men tjek dem gerne. Nedfald efter behandling giver mest mening, når behandlingen er " +
      "registreret (kolonnen behandling eller i formularen).",
    blockedUnknown: (n: number) => `Vælg bigård for ${n} ${n === 1 ? "ukendt navn" : "ukendte navne"} først.`,
    errorsTitle: (n: number) => `Rækker med fejl (${n})`,
    errorsHelp: "En tælling, der indeholder en række med fejl, springes helt over. Ret filen, og importér igen.",
    line: (n: number) => `Række ${n}`,
    countsTitle: "Tællinger",
    treatmentsTitle: "Behandlinger",
    col: {
      apiary: "Bigård",
      date: "Dato",
      method: "Metode",
      value: "Værdi",
      colonies: "Stader",
      rows: "Rækker",
      treatment: "Behandling",
      period: "Periode",
      status: "Status",
    },
    status: {
      new: "Ny",
      duplicate: "Findes i forvejen – springes over",
      error: "Fejl i filen – springes over",
    },
    period: (from: string, to: string | null) => (to ? `${from} – ${to}` : `fra ${from}`),
    skippedApiaryRows: (n: number) => `${n} rækker springes over, fordi du valgte at springe bigården over.`,
    save: (counts: number, treatments: number) => `Gem ${importAmount(counts, treatments)}`,
    nothingNew: "Intet nyt at gemme: alt i filen findes i forvejen eller har fejl.",
    cancel: "Annuller",
    seeMySide: "Se på Min side",
    importAnother: "Importér en ny fil",
    saving: "Gemmer …",
    saved: (counts: number, treatments: number, skipped: number) =>
      `Gemt ${importAmount(counts, treatments)}.` + (skipped ? ` ${skipped} fandtes i forvejen og blev sprunget over.` : ""),
    saveError: "Noget gik galt. Intet blev gemt. Prøv igen.",
    errors: {
      apiary_missing: "Bigård mangler",
      date_missing: "Dato mangler",
      date_invalid: "Ugyldig dato (brug dd.mm.åååå)",
      date_future: "Datoen ligger i fremtiden",
      method_invalid: "Ukendt metode",
      number_invalid: "Ugyldigt tal",
      percent_range: "Procent kan ikke være over 100",
      bees_invalid: "Antal bier skal være et helt tal over 0",
      mites_exceed_bees: "Flere mider end bier",
      percent_missing: "Udfyld prosent, eller midd og antall_bier",
      mites_missing: "Mider mangler",
      days_missing: "nedfall_dager mangler",
      days_invalid: "nedfall_dager skal være over 0",
      treatment_invalid: "Ukendt behandling",
      treatment_missing: "Behandling mangler (produkt eller datoer er udfyldt)",
      start_missing: "behandling_start mangler",
      end_before_start: "Slut er før start",
      product_too_long: "Produkt er længere end 100 tegn",
      hive_twice: "Samme stade to gange for samme bigård, dato og metode",
      treatment_conflict: "Samme behandling har forskellig slutdato eller produkt i forskellige rækker",
    },
  },

  timeline: {
    label: "Tidslinje",
    now: "Nu",
    nowLong: "Nu (seneste 4 uger)",
    play: "Afspil månederne",
    pause: "Stop afspilningen",
    season: "Sæson",
    monthLegend: "Hele kalendermåneden. Hvert felt vises kun, når mindst 3 biavlere har indberettet i den måned.",
    historyTitle: "Status pr. måned",
    historyEmpty: "Ingen afsluttede måneder endnu i denne sæson.",
    insufficientMonth:
      "Færre end 3 forskellige biavlere indberettede i denne måned. Feltet vises ikke for at beskytte dem, der har " +
      "indberettet.",
  },

  development: {
    title: "Udvikling over tid",
    intro:
      "Andelen af grønne, orange og røde felter pr. måned. Hver måned beregnes kun på tællingerne i den måned, og et " +
      "felt tæller kun, når mindst 3 biavlere har indberettet. Grå felter er ikke med.",
    national: "Hele landet",
    county: "Pr. region",
    chooseCounty: "Vælg region",
    dkWeekNote: "Naturligt midenedfald farves kun i uge 24–26, som i Danmarks Biavlerforenings midetællegruppe.",
    countyNote: (n: number) =>
      `En måned vises kun, når der er mindst ${n} farvede felter. Felterne placeres i den region, hvor midtpunktet ` +
      "ligger. Større felter (ca. 16 og 45 km, hvor der er få indberettere) tæller som ét felt hver og kan krydse " +
      "regionsgrænser.",
    tooLittle: "For lidt data",
    cells: (n: number) => `${n} farvede felter`,
    cellsHeader: "Farvede felter",
    noMonths: "Ingen afsluttede måneder endnu. Udviklingen vises, når den første måned i sæsonen er slut.",
    management: {
      title: "Bigårde, der behandles, og behandlingsfrie bigårde (hele landet)",
      intro:
        "Median af tællingerne pr. måned og metode. Tallene vises kun, når mindst 10 behandlingsfrie og mindst 10 " +
        "andre biavlere har indberettet i samme måned, og aldrig pr. felt eller region.",
      empty: "Ikke nok indberetninger endnu til at sammenligne driftsformerne.",
      month: "Måned",
      method: "Metode",
      treated: "Behandles",
      treatmentFree: "Behandlingsfri",
      lossTitle: "Tab i procent",
      lossPeriod: "Periode",
    },
    tableTitle: "Vis som tabel",
    month: "Måned",
    share: (pct: string, n: number) => `${pct} % (${n})`,
    tooltip: (label: string, pct: string, n: number) => `${label}: ${pct} % (${n} felter)`,
    chartLabel: (place: string) => `Andel felter pr. status og måned, ${place}`,
    loadError: "Data kunne ikke hentes. Prøv at genindlæse siden.",
  },

  counties: {
    "03": "Oslo",
    "11": "Rogaland",
    "15": "Møre og Romsdal",
    "18": "Nordland",
    "31": "Østfold",
    "32": "Akershus",
    "33": "Buskerud",
    "34": "Innlandet",
    "39": "Vestfold",
    "40": "Telemark",
    "42": "Agder",
    "46": "Vestland",
    "50": "Trøndelag",
    "55": "Troms",
    "56": "Finnmark",
    "DK-81": "Region Nordjylland",
    "DK-82": "Region Midtjylland",
    "DK-83": "Region Syddanmark",
    "DK-84": "Region Hovedstaden",
    "DK-85": "Region Sjælland",
  },

  mapInfo: {
    sparse:
      "Kortet fyldes efterhånden, som flere indberetter. Et felt får først farve, når mindst 3 biavlere i samme " +
      "område har indberettet – så kan ingen se tallene for en enkelt biavler. Del varroavarsel.org med biavlere i " +
      "nærheden!",
    offseason:
      "Kortet viser midetrykket i sæsonen (maj–oktober). Brug tidslinjen for at se tidligere måneder.",
    close: "Luk",
  },

  map: {
    ariaLabel: "Kort over varroastatus",
    loadError: "Kortdata kunne ikke hentes. Prøv at genindlæse siden.",
    reinvasion: "Tegn på reinvasion efter behandling",
    largerArea: "Større område – for få indberetninger til at vise lokalt",
    noThresholdDk: "Ingen dansk tærskel for denne periode",
    fallbackMonth: (month: string) => `Ingen nye tællinger de seneste 4 uger. Viser ${month}, seneste måned med data.`,
    lastCount: (date: string) => `Seneste tælling: ${date}`,
  },

  consent: {
    title: "Samtykke",
    intro: "Før du kan indberette, skal du acceptere privatlivspolitikken.",
    acceptPrefix: "Jeg har læst og accepterer ",
    policyLink: "privatlivspolitikken",
    acceptSuffix: ".",
    continue: "Fortsæt",
    saveError: "Samtykket kunne ikke gemmes. Prøv igen.",
  },

  login: {
    title: "Log ind eller opret dig",
    intro:
      "Du får et login-link og en sekscifret kode på e-mail. Du skal ikke bruge adgangskode. Nye brugere oprettes " +
      "automatisk.",
    email: "E-mailadresse",
    consentSuffix: ". Mine bigårdes placering er kun synlig for mig, og kortet viser kun anonyme felter.",
    sendError: "Linket kunne ikke sendes. Tjek adressen, og prøv igen om lidt.",
    send: "Send login-link",
    sending: "Sender …",
    sentTitle: "Tjek din e-mail",
    sentPrefix: "Vi har sendt et login-link og en kode til ",
    sentSuffix: ". Åbn linket på denne enhed for at logge ind. Linket og koden er gyldige i en time.",
    otherEmail: "Brug en anden e-mailadresse",
    codeHint: "Kan du ikke logge ind med linket? Skriv i stedet den sekscifrede kode fra e-mailen.",
    codeLabel: "Sekscifret kode",
    codeSubmit: "Log ind med kode",
    codeChecking: "Logger ind …",
    codeInvalid:
      "Koden er forkert eller udløbet. Tjek, at du har skrevet den rigtigt, og brug koden fra den nyeste e-mail. " +
      "Virker den stadig ikke, kan du få en ny e-mail.",
    codeError: "Noget gik galt. Prøv igen om lidt.",
    resend: "Send ny e-mail",
    resending: "Sender …",
    resent: "Ny e-mail er sendt. Brug linket eller koden i den nye e-mail.",
    resendWait: "Vent et minut, før du beder om en ny e-mail.",
  },

  apiaries: {
    title: "Mine bigårde",
    intro:
      "Placeringen er kun synlig for dig. På det offentlige kort indgår bigården i ét felt: på ca. 6 km, når mindst 3 " +
      "biavlere har indberettet der, ellers i et større område på ca. 16 eller 45 km. Hvor der er få indberettere, " +
      "kan du for hver bigård vælge at vise midetrykket i området på ca. 45 km, selv om færre end 3 har indberettet " +
      "(fra som standard).",
    loadError: "Dine bigårde kunne ikke hentes.",
    none: "Du har ingen bigårde endnu.",
    importLink: "Importér tællinger fra CSV",
    unnamed: "Uden navn",
    colonies: (n: number) => `${n} ${n === 1 ? "bifamilie" : "bifamilier"}`,
    report: "Indberet",
    add: "Tilføj bigård",
    newTitle: "Ny bigård",
    editTitle: "Ret bigård",
    clickMap: "Klik på kortet, hvor bigården står",
    useMyLocation: "Brug min placering",
    name: "Navn (valgfrit, kun for dig)",
    colonyCount: "Antal bifamilier",
    management: "Driftsform",
    managementOptions: {
      treated: "Behandler mod varroa",
      treatment_free: "Behandlingsfri drift",
    },
    managementHelp:
      "Kun synlig for dig. Bigården tæller med i midetrykket på kortet under alle omstændigheder, og driftsformen " +
      "vises aldrig pr. felt. Den styrer, hvilke påmindelser du kan få, og bruges i statistik for hele landet, når " +
      "mindst 10 behandlingsfrie og 10 andre biavlere har indberettet.",
    showSparse:
      "Vis midetrykket i mit felt på kortet, selv om der er få indberettere. Naboer kan så se midetrykket i " +
      "feltet, og i områder med få biavlere kan de gætte, hvem det er. Bigårdens placering og præcise tal vises " +
      "aldrig. Du kan slå det fra når som helst.",
    showSparseHelp:
      "Gælder kun, hvor der er for få indberetninger også i det største område (ca. 45 km på tværs), og kun hvis " +
      "alle bigårde med tællinger der har slået det til. Det gælder midetrykket, ikke tabskortet.",
    showSparseSince: (date: string) => `Slået til ${date}.`,
    pickFirst: "Klik på kortet for at placere bigården.",
    saveError: "Bigården kunne ikke gemmes. Prøv igen.",
    outsideCountries: "Placeringen ligger uden for de områder, tjenesten dækker (Norge og Danmark).",
    deleteConfirm: (name: string | null) =>
      `Slet «${name || "bigården"}» og alle tællinger, der hører til? Det kan ikke fortrydes.`,
    deleteError: "Bigården kunne ikke slettes.",
    locationError: "Fik ikke adgang til din placering. Klik på kortet i stedet.",
  },

  report: {
    title: "Indberet tælling",
    needApiary: "Du skal tilføje en bigård, før du kan indberette.",
    saved:
      "Tællingen er gemt og vises på Min side. På kortet vises den, når mindst 3 biavlere i området har indberettet.",
    seeMySide: "Gå til Min side",
    apiary: "Bigård",
    apiaryFallback: (n: number) => `Bigård ${n}`,
    date: "Dato",
    method: "Metode",
    value: (unit: string) => `Værdi (${unit})`,
    coloniesCounted: "Antal bifamilier talt",
    averageHint: "Angiv gennemsnittet for de bifamilier, du har talt.",
    collapsed: "Bifamilien er kollapset eller blevet røvet",
    treatmentToggle: "Registrér behandling (valgfrit)",
    treatmentFreeHint:
      "Bigården er registreret med behandlingsfri drift. Her kan du alligevel føre f.eks. yngelstop eller " +
      "fjernelse af droneyngel.",
    treatment: "Behandling",
    started: "Startet",
    ended: "Afsluttet (tom, hvis den er i gang)",
    product: "Produkt (valgfrit)",
    productPlaceholder: "F.eks. MAQS eller Oxuvar",
    note: "Note (valgfri, kun for dig)",
    submit: "Gem tælling",
    steps: {
      where: "Hvor og hvornår",
      method: "Metode",
      result: "Resultat",
      treatment: "Behandling (valgfrit)",
      save: "Gem",
    },
    valueRange: (max: number) => `Værdien skal være et tal mellem 0 og ${max}.`,
    valueMin: "Værdien skal være et tal på 0 eller mere.",
    endBeforeStart: "Slutdatoen for behandlingen kan ikke være før startdatoen.",
    saveError: "Tællingen kunne ikke gemmes. Prøv igen.",
    treatmentError: "Tællingen er gemt, men behandlingen kunne ikke gemmes.",
  },

  mySide: {
    title: "Min side",
    intro: "Her ser du dine egne tællinger. Ingen andre kan se dem.",
    apiary: "Bigård",
    noCounts: "Ingen tællinger for denne bigård endnu.",
    reportCount: "Indberet tælling",
    area: {
      title: "Dit område",
      help: "Dit felt (markeret) og de 6 nabofelter på det offentlige kort, seneste 4 uger.",
      own: "Dit felt",
      neighbours: "Nabofelterne",
      neighbourSummary: (parts: string[]) => parts.join(", "),
      count: (n: number, label: string) => `${n} ${label.toLowerCase()}`,
      reinvasionNearby: "Tegn på reinvasion i området",
      ownLargerArea:
        "Der er for få indberetninger til at vise dit 6 km-felt alene, så farven gælder et større område omkring dig.",
      ownGrey:
        "Dit felt er gråt, fordi der endnu er for få indberetninger i området. Del varroavarsel.org med biavlere i " +
        "nærheden.",
      historyTitle: "Dit felt pr. måned",
      historyHelp: "Farven på det offentlige kort for hele kalendermåneder i denne sæson.",
    },
    reinvasion: {
      title: "Stigende nedfald efter behandling",
      body: (ended: string, first: string, firstValue: string, latest: string, latestValue: string) =>
        `Behandlingen blev afsluttet ${ended}. Nedfaldet er steget fra ${firstValue} (${first}) til ${latestValue} ` +
        `(${latest}) mider/døgn. Det kan betyde, at der kommer mider ind fra nabobigårde eller vilde bifamilier. ` +
        "Tæl igen om 1–2 uger.",
    },
    chart: {
      title: (method: string, unit: string) => `${method} (${unit})`,
      zones: "Baggrunden viser grænserne for hver periode: grøn, orange og rød zone.",
      treatment: "Behandling",
      ongoing: "i gang",
      ariaLabel: (method: string) => `Graf over ${method.toLowerCase()} over tid`,
      tooltip: (date: string, value: string, unit: string) => `${date}: ${value} ${unit}`,
      adjustedTitle: (method: string, unit: string) => `${method}, justeret × 2 (${unit})`,
    },
    table: {
      title: "Alle tællinger",
      date: "Dato",
      method: "Metode",
      value: "Værdi",
      adjusted: (measured: string, adjusted: string) => `målt ${measured} · justeret ${adjusted}`,
    },
    treatmentsTitle: "Behandlinger",
    treatmentWithProduct: (method: string, product: string) => `${method} (${product})`,
    treatmentPeriod: (method: string, from: string, to: string | null) =>
      to ? `${method}: ${from} – ${to}` : `${method}: fra ${from} (i gang)`,
    treatmentDrop: {
      title: "Nedfald efter behandling",
      byCountry: {
        NO: {
          help:
            "Tolkning efter Norbi (Norges Birøkterlag) af det samlede nedfald efter oxalsyrebehandling, for bigårde i " +
            "Norge. Bruges ikke i trafiklyset på kortet.",
          levels: {
            low: "Under 250 mider: lavt angreb.",
            medium:
              "250–1000 mider: moderat angreb. Over 500 mider kan betyde, at behandlingen ikke har virket godt nok, " +
              "især hvis der stadig var forseglet yngel i bifamilien. Overvej strategien.",
            high: "Over 1000 mider: behandlingerne har ikke været tilstrækkelige, og strategien bør ændres.",
          },
        },
        DK: {
          help:
            "Tolkning af det samlede nedfald under behandlingen. Kilde: Varroa – den bæredygtige strategi, 2026. " +
            "Bruges ikke i trafiklyset på kortet.",
          levels: {
            low: "December (oxalsyre), under 200 mider: lavt.",
            high: "December (oxalsyre), 200 mider eller flere: højt.",
            highSummer: "Under sommerbehandlingen, over 1000 mider: højt.",
            noLimit: "Under sommerbehandlingen, 1000 mider eller færre: kilden angiver ingen grænse for dette.",
          },
        },
      },
      noInterpretation: "Kilden har ingen tolkning for denne måned.",
      value: (n: string, date: string) => `${n} mider (${date})`,
    },
  },

  reminders: {
    title: "Påmindelser på e-mail",
    body:
      "Få en påmindelse på e-mail om at tælle naturligt nedfald 3 uger efter, at en behandling er afsluttet, og " +
      "derefter hver 3. uge til og med oktober. Påmindelsen gælder bigårde, hvor du har registreret en afsluttet " +
      "behandling.",
    consent:
      "Jeg giver samtykke til, at Varroavarsel bruger min e-mailadresse til at sende sådanne påmindelser. " +
      "E-mailen sendes via Brevo SAS, Frankrig (EU). Jeg kan til enhver tid framelde mig.",
    on: "Påmindelser er slået til.",
    since: (date: string) => `Slået til ${date}.`,
    turnOn: "Slå påmindelser til",
    turnOff: "Slå påmindelser fra",
    saveError: "Indstillingen kunne ikke gemmes. Prøv igen.",
    monthly: "Månedlig påmindelse for behandlingsfrie bigårde",
    monthlyHelp:
      "Den 1. i hver måned fra maj til oktober, hvis bigården ikke er talt de seneste 14 dage. Påmindelser efter " +
      "behandling sendes ikke for behandlingsfrie bigårde.",
    monthlyNeedsOn: "Slå påmindelser til først for at vælge månedlig påmindelse.",
  },

  unsubscribe: {
    title: "Frameld påmindelser",
    body: "Tryk på knappen for at stoppe med at få påmindelser på e-mail om varroatælling.",
    confirm: "Frameld mig",
    done: "Du er frameldt. Du får ikke flere påmindelser. Du kan slå dem til igen på Min side.",
    invalid: "Linket er ugyldigt.",
    error: "Noget gik galt. Prøv igen senere.",
  },

  periods: {
    autumn: "efterårstab",
    winter: "vintertab",
    autumnTitle: "Efterårstab",
    winterTitle: "Vintertab",
    label: (period: "autumn" | "winter", season: string) =>
      `${period === "autumn" ? "Efterårstab" : "Vintertab"} ${season}`,
  },

  losses: {
    title: "Indberet tab",
    intro:
      "Indberet efterårs- og vintertab pr. bigård. Definitionerne følger COLOSS, den internationale standard for " +
      "undersøgelser af vintertab. Tabskortet vises endnu ikke for Danmark; det kommer senere.",
    closed: (next: string, opens: string) => `Indberetningen er lukket nu. Næste periode er ${next}, som åbner ${opens}.`,
    windows: "Efterårstab indberettes 1. oktober–31. december, vintertab 1. marts–31. maj.",
    openUntil: (label: string, closes: string) => `${label} kan indberettes til og med ${closes}.`,
    existing: "Du har allerede indberettet for denne bigård. Ændringer gemmes oven i den forrige.",
    apiary: "Bigård",
    coloniesStart: {
      autumn: "Antal bifamilier ved periodens start",
      winter: "Antal bifamilier ved indvintring",
    },
    coloniesStartHelp: {
      autumn: "Efter afsluttet sommerbehandling eller træk.",
      winter: "Efter eventuelle sammenlægninger i efteråret.",
    },
    prefilled: "Udfyldt på forhånd fra den forrige indberetning. Ret, hvis det ikke passer.",
    nucs: "Heraf indvintret som aflæggere",
    lostDead: "Døde bifamilier eller tomme stader",
    lostQueen: "Dronningeløse eller med ægglæggende arbejdere, som ikke kunne reddes",
    lostDisaster: "Tabt ved naturskade",
    lostDisasterHelp: "For eksempel storm, oversvømmelse, brand, dyr eller hærværk.",
    merged: "Slået sammen med andre bifamilier",
    mergedHelp: "Sammenlagte bifamilier tælles ikke som tab.",
    result: (pct: string, lost: number, start: number) => `Tab: ${pct} % – ${lost} af ${start} bifamilier`,
    resultEmpty: "Udfyld antal bifamilier ved start, så ser du tabet her.",
    steps: {
      apiary: "Bigård og periode",
      loss: "Tab",
      signs: "Hvad fandt du i staderne?",
      causes: "Hvad tror du er årsagen?",
      save: "Note og gem",
    },
    checkAll: "Sæt kryds ved alt, der passer.",
    note: "Note (valgfri, kun for dig)",
    submit: "Gem tab",
    saved: "Tak! Tabene er gemt.",
    tooMany: "Tabte og sammenlagte bifamilier kan ikke være flere end antallet ved start.",
    startPositive: "Antal bifamilier ved start skal være mindst 1.",
    saveError: "Kunne ikke gemmes. Prøv igen.",
    periodClosed: "Indberetningsperioden er lukket.",
    deleted: "Indberetningen er slettet.",
    deleteReport: "Slet indberetningen",
  },

  lossSigns: {
    dead_bees_head_in_cells: {
      label: "Døde bier med hovedet ned i cellerne",
      help: "Typisk tegn på sult, ofte med lidt eller intet foder nær vinterklyngen.",
    },
    empty_hive_few_bees: {
      label: "Tomt stade eller meget få bier",
      help: "Bierne er forsvundet. Almindeligt ved højt midetryk og virus.",
    },
    deformed_wings: {
      label: "Deforme vinger",
      help: "Bier med krøllede vinger. Tegn på deformeret vinge-virus, som spredes af varroa.",
    },
    dysentery: {
      label: "Ekskrementer på tavler og stade",
      help:
        "Kan skyldes dårligt vinterfoder, lang tid uden renselsesflugt eller nosema. Nosema kan kun påvises i mikroskop.",
    },
    mites_on_bottom: {
      label: "Mange mider på bundbakken",
      help: "Mange døde mider på bunden tyder på højt midetryk.",
    },
    stores_left: {
      label: "Foder tilbage i stadet",
      help: "Der var foder tilbage, så sult er mindre sandsynlig.",
    },
  },

  lossCauses: {
    varroa_virus: { label: "Varroa/virus", help: "Højt midetryk, deforme vinger eller tomt stade." },
    starvation: { label: "Sult", help: "Lidt foder, bier med hovedet ned i cellerne." },
    nosema: { label: "Nosema", help: "Påvist i mikroskop, eller stærk mistanke." },
    queen: { label: "Dronningeproblemer", help: "Dronningeløs, ægglæggende arbejdere eller dårlig dronning." },
    robbing: { label: "Røveri", help: "Foderet er røvet af andre bier eller hvepse." },
    weather: { label: "Vejr og klima", help: "Lang vinter, kulde, fugt eller vind." },
    unknown: { label: "Ved ikke", help: "Ingen tydelig årsag." },
    other: { label: "Andet", help: "Beskriv gerne i noten." },
  },

  lossMap: {
    layerTitle: "Vis på kortet",
    mites: "Varroa",
    layerSoon: (date: string) => `Tab (vises fra ${date})`,
    statusLabels: {
      green: "Under 10 % tab",
      orange: "10–20 % tab",
      red: "Over 20 % tab",
      insufficient: "For få indberetninger",
    },
    summary: "Tab i procent af alle indberettede bifamilier i feltet. Vises kun, når mindst 3 biavlere har indberettet.",
    lossPct: (pct: string) => `Tab: ${pct} %`,
    varroaShare: (pct: number) => `Andel indberetninger med mistanke om varroa/virus: ${pct} %`,
    insufficient: "Færre end 3 biavlere har indberettet tab i dette felt for perioden.",
  },

  footer: {
    support: "Støt arbejdet",
  },
  feedback: {
    title: "Har du input til Varroavarsel?",
    intro: "Forslag, fejl du har fundet, eller spørgsmål om privatliv. Vi læser alt.",
    category: "Kategori (valgfri)",
    noCategory: "Vælg kategori",
    categories: { suggestion: "Forslag", bug: "Fejl", privacy: "Privatliv", other: "Andet" },
    message: "Input",
    counter: (n: number, max: number) => `${n} / ${max} tegn`,
    privacyNote:
      "Dit input læses kun af den dataansvarlige og sendes på e-mail med din adresse som svaradresse, så vi kan " +
      "svare dig.",
    submit: "Send input",
    sending: "Sender …",
    sent: "Tak! Dit input er sendt.",
    limit: "Du kan højst sende 5 input pr. døgn. Prøv igen senere, eller skriv til kontakt@varroavarsel.org.",
    error: "Noget gik galt, og dit input blev ikke sendt. Prøv igen.",
  },
  about: {
    title: "Om Varroavarsel",
    betaNote:
      "Den danske version er ny. Ser du ord, der lyder forkert, så skriv til os via input-formularen på Min side " +
      "eller kontakt@varroavarsel.org.",
    intro:
      "Varroavarsel er en gratis tjeneste uden reklamer, hvor biavlere frivilligt indberetter varroatællinger. Målet " +
      "er at give alle et billede af midetrykket i nærområdet og gøre det lettere at opdage reinvasion.",
    colorsTitle: "Hvad farverne betyder – og ikke betyder",
    colorsNote:
      "Varroavarsel viser kun tællinger, som biavlere selv har indberettet. Farverne er ingen anbefaling om " +
      "behandling. Grænserne er hentet fra faglige råd for bifamilier, der behandles mod varroa, og bruges her kun " +
      "til at vise, om midetrykket i et område er lavt, moderat eller højt. Behandlingsfrie bifamilier kan " +
      "udvikle sig anderledes.",
    tocTitle: "Indhold",
    timelineLossTitle: "Tidslinje og tabskort",
    treatmentFreeTitle: "Behandlingsfri drift",
    contactTitle: "Kontakt",
    howTitle: "Sådan virker kortet",
    how:
      "Landet er inddelt i sekskantede felter på ca. 6 km på tværs (ca. 36 km²). For hvert felt beregner vi " +
      "medianen af tællingerne de seneste 4 uger, pr. metode, og sammenligner med grænserne nedenfor. Giver " +
      "metoderne forskellig farve, vises den værste. Nedfald efter behandling bruges ikke i farverne. Har et felt " +
      "for få indberettere, lægges tællingerne sammen i et større område på ca. 16 km og derefter ca. 45 km, indtil " +
      "der er mindst 3 indberettere. Hver tælling bruges kun i ét område, det mindste, der har nok indberettere.",
    table: {
      method: "Metode",
      months: "Periode",
      greenBelow: "Grøn",
      redAbove: "Rød",
      below: (value: string) => `under ${value}`,
      above: (value: string) => `over ${value}`,
      weeks: (from: number, to: number) => `uge ${from}–${to}`,
      orMore: (value: string) => `${value} eller mere`,
    },
    tableNote:
      "Kilde: Danmarks Biavlerforening, «Varroa – den bæredygtige strategi», 2026, s. 15–16 (varroa.dk). Mængden af " +
      "yngel i bifamilien påvirker biprøven, fordi en del af miderne sidder i de forseglede yngelceller. Uden for " +
      "disse perioder giver metoden ingen farve. Månederne for grænsen på 3 % (maj–oktober) er Varroavarsels valg, " +
      "indtil varroa.dk har bekræftet dem.",
    noModerate: "Hvor den grønne og den røde grænse er ens, findes der ingen orange (moderat) zone.",
    countryDifference:
      "Bigårde i Norge vurderes efter norske grænser. For procentmetoderne er præcis 3,0 % moderat i Norge, og " +
      "først over 3 % er højt, mens 3 % eller mere er højt i Danmark. Naturligt nedfald giver farve i Norge i " +
      "juni–oktober (med egne grænser for juni–juli og for august–oktober), i Danmark kun i uge 24–26.",
    co2:
      "CO₂-tællinger (varroatester) fordobles før farvelægningen, fordi CO₂ kun løsner omtrent halvdelen af miderne " +
      "(Danmarks Biavlerforening). Den målte værdi gemmes uændret og vises på Min side sammen med den justerede.",
    reinvasionTitle: "Reinvasion (⚠)",
    reinvasion:
      "En bigård har tegn på reinvasion, når der efter den seneste afsluttede behandling findes mindst to tællinger " +
      "af naturligt nedfald, og den seneste er mindst dobbelt så høj som den første og over den grønne grænse. Et " +
      "felt får ⚠, når det gælder bigårde hos mindst 2 forskellige biavlere i feltet, og den seneste tælling er fra " +
      "de seneste 4 uger. I Danmark findes der kun en grænse for naturligt nedfald i uge 24–26, så tegnet kan kun " +
      "vises der.",
    lossTitle: "Tabskortet",
    loss:
      "Efterårstab indberettes 1. oktober–31. december og vintertab 1. marts–31. maj, de samme perioder som i Norge. " +
      "Perioderne er Varroavarsels valg, indtil varroa.dk har bekræftet dem. Tabskortet vises først, når indberetningen er lukket " +
      "(efterårstab fra 1. januar, vintertab fra 1. juni). Tab i procent er tabte bifamilier delt med alle " +
      "indberettede bifamilier i feltet; sammenlagte bifamilier regnes ikke som tab. Tabskortet vises endnu " +
      "ikke for Danmark; det kommer senere. Vi viser også andelen af indberetninger med mistanke om varroa/virus, afrundet til " +
      "nærmeste 10 %. Også her kræves mindst 3 forskellige biavlere pr. felt, og felter med for få indberettere " +
      "lægges sammen i større områder på samme måde som for midetrykket.",
    timelineTitle: "Tidslinje og udvikling",
    timeline:
      "Med tidslinjen på kortet kan du se hver afsluttet måned i sæsonen. Så beregnes farven kun på tællingerne i den " +
      "kalendermåned, med de samme grænser og det samme krav om mindst 3 biavlere pr. felt og måned. Siden " +
      "«Udvikling» viser andelen af grønne, orange og røde felter pr. måned for hele landet og pr. region (kun " +
      "måneder med mindst 5 farvede felter). Regionsgrænserne er fra Natural Earth (offentlig ejendom).",
    remindersTitle: "Påmindelser på e-mail",
    reminders:
      "Slår du påmindelser til på Min side, får du en e-mail om at tælle naturligt nedfald 3 uger efter, at en " +
      "behandling er afsluttet, og derefter hver 3. uge til og med oktober. Du får ingen påmindelse, mens en " +
      "behandling er i gang, eller hvis du allerede har talt. For bigårde med behandlingsfri drift sendes disse " +
      "påmindelser ikke; der kan du i stedet vælge en påmindelse den 1. i hver måned fra maj til oktober (ikke hvis " +
      "bigården er talt de seneste 14 dage). Hver e-mail har et link til at framelde sig.",
    privacyTitle: "Privatliv",
    policyUpdate: {
      title: "Privatlivspolitikken er opdateret",
      languageText:
        "Varroavarsel findes nu også på dansk og for bigårde i Danmark. Det sprog, du vælger (norsk eller dansk), " +
        "gemmes i browseren og på din profil, så e-mailene kommer på det rigtige sprog.",
      text:
        "Hvor der er få indberettere, lægger kortet felter sammen til større områder, og du kan vælge at vise " +
        "midetrykket i et " +
        "stort område med få indberettere (fra som standard). Du kan også angive driftsform for dine bigårde " +
        "(behandler mod varroa eller behandlingsfri drift); den er kun synlig for dig og bruges kun i statistik for " +
        "hele landet. Input, du sender fra Min side, læses kun af den dataansvarlige. Du behøver ikke at acceptere " +
        "noget på ny.",
      read: "Læs privatlivspolitikken",
      close: "OK",
    },
    version: (v: string) => `Version ${v}`,
    storedTitle: "Hvad vi gemmer",
    stored: [
      "Din e-mailadresse, til login med engangslink.",
      "Bigårdenes placering, navn, antal bifamilier og driftsform (behandler mod varroa eller behandlingsfri drift).",
      "Tællinger, behandlinger og noter, du indberetter.",
      "Efterårs- og vintertab, du indberetter, med tegn og formodede årsager.",
      "Om du vil have påmindelser på e-mail (også månedlig påmindelse), hvornår du slog dem til, og hvilke " +
        "påmindelser der er sendt (bigård og dato).",
      "Input, du sender fra Min side (tekst, kategori og tidspunkt).",
      "Tidspunktet, hvor du accepterede denne privatlivspolitik.",
    ],
    storedLanguage:
      "Det sprog, du har valgt (norsk eller dansk), i browseren og på din profil, så e-mailene kommer på det " +
      "rigtige sprog.",
    visibleTitle: "Hvem der ser hvad",
    visible: [
      "Den præcise placering og navnet på dine bigårde er kun synlig for dig.",
      "Driftsformen er kun synlig for dig og vises aldrig pr. felt eller region. Behandlingsfrie bigårde tæller i " +
        "midetrykket på kortet som alle andre. Driftsformen bruges kun i statistik for hele landet, og kun når " +
        "mindst 10 behandlingsfrie og mindst 10 andre biavlere har indberettet.",
      "Offentligt vises kun felter på ca. 6 km (eller større områder på ca. 16 eller 45 km, hvor der er få " +
        "indberettere) med farve, «3+», «5+» eller «10+» biavlere og dato for seneste tælling. Ingen navne, " +
        "e-mailadresser eller bigårde vises nogen steder.",
      "Et felt vises kun, når mindst 3 forskellige biavlere har indberettet. Har et felt på ca. 6 km for få, lægges " +
        "det sammen med nabofelterne i et område på ca. 16 km og derefter ca. 45 km. Hver tælling bruges kun i ét " +
        "område, så ingen kan regne sig frem til tællinger fra færre end 3 biavlere. Ellers forbliver feltet gråt.",
      "Undtagelse, kun for midetrykket: et område på ca. 45 km med færre end 3 indberettere kan vises, hvis alle, " +
        "der har tællinger der, har sat kryds ved «Vis midetrykket i mit felt på kortet, selv om der er få " +
        "indberettere» for deres bigård. Det er slået fra som standard, du kan slå det fra når som helst, og vi " +
        "gemmer, hvornår du slog det til. Så vises «Få indberettere» uden antal. Naboer kan se midetrykket i " +
        "området, og hvor der er få biavlere, kan de gætte, hvem det er. Samtykket gælder aldrig mindre felter " +
        "eller tabskortet.",
      "Tabskortet viser pr. felt kun tab i procent, «3+», «5+» eller «10+» biavlere og andelen af indberetninger " +
        "med mistanke om varroa/virus (afrundet), også her med mindst 3 biavlere, og først når indberetningen er " +
        "lukket.",
      "Input læses kun af den dataansvarlige. Det sendes på e-mail til kontakt@varroavarsel.org med din " +
        "e-mailadresse som svaradresse, så vi kan svare dig. Det vises aldrig offentligt og slettes sammen med din " +
        "konto.",
      "Vi bruger ikke analyseværktøjer, sporing eller annoncer.",
    ],
    whereTitle: "Hvor data gemmes",
    where:
      "Data gemmes hos Supabase i EU (Irland). E-mail (login-links og påmindelser) sendes via Brevo SAS, 17 rue de " +
      "Salneuve, 75017 Paris, Frankrig (RCS Paris 498 019 298), som behandler din e-mailadresse og indholdet i " +
      "e-mailen på vores vegne (også input, du sender). Påmindelser indeholder det navn, du har givet bigården. " +
      "Baggrundskortet hentes fra OpenFreeMap, som så ser din IP-adresse, sådan som alle kortfliser kræver.",
    rightsTitle: "Dine rettigheder",
    rights:
      "Du kan til enhver tid selv slette din konto og alle data, lige herunder. Du kan også bede om indsigt eller " +
      "rettelse ved at kontakte os. Du kan klage til Datatilsynet i Danmark (datatilsynet.dk). Bor du i Norge, kan du " +
      "klage til Datatilsynet i Norge (datatilsynet.no).",
    controllerTitle: "Dataansvarlig og kontakt",
    reportTitle: "Meld fejl eller spørgsmål om privatliv",
    reportText: "Alle kan melde fejl eller spørgsmål om privatliv, også uden at logge ind. Send en e-mail til ",
    reportSuffix: ". Er du logget ind, kan du også bruge formularen til input nederst på Min side.",
    deleteTitle: "Slet konto",
    deleteLoginFirst: "Log ind for at slette din konto og alle data.",
    deleteWarningPrefix:
      "Sletter din konto, alle bigårde, tællinger, behandlinger, tabstal, påmindelser, input og dine samtykker for " +
      "altid. Det kan ikke fortrydes. Skriv ",
    deleteWarningSuffix: " for at bekræfte.",
    deleteWord: "SLET",
    deleteConfirmLabel: "Skriv SLET for at bekræfte",
    deleteButton: "Slet konto og alle data",
    deleting: "Sletter …",
    deleteError: "Noget gik galt. Prøv igen, eller kontakt os.",
    showSupport: false,
    supportTitle: "Vil du støtte?",
    support: [
      "Varroavarsel er gratis og uden reklamer. Drift af database, e-mail og domæne koster omkring 3 500 norske " +
        "kroner om året, og udviklingen sker frivilligt.",
      "Der findes endnu ingen dansk måde at støtte på.",
      "Helt frivilligt, og alle får nøjagtig den samme tjeneste. Alt, hvad der kommer ind, går til driften.",
    ],
  },
};
