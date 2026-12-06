// All user-facing text, Norwegian (bokmål).
//
// Danish is in da.ts (typed as Messages, so TypeScript requires exactly the same keys; i18n.test.ts also
// compares the structure). Keep keys in English; only values are translated. Text that depends on the country
// (thresholds, sources, privacy) describes the country of the language: Norway here, Denmark in da.ts.

import type { ApiaryManagement, CellStatus, CountMethod, LossCause, LossSign, TreatmentMethod } from "../lib/types";
import type { Lang } from "./lang";
import type { ErrorCode as ImportErrorCode, WarningCode as ImportWarningCode } from "../lib/csvImport";

type MethodText = { label: string; unit: string; help: string };

/** "2 tellinger og 1 behandling", "1 telling" (treatments only when there are any). */
function importAmount(counts: number, treatments: number) {
  const c = `${counts} ${counts === 1 ? "telling" : "tellinger"}`;
  const tr = `${treatments} ${treatments === 1 ? "behandling" : "behandlinger"}`;
  if (!treatments) return c;
  return counts ? `${c} og ${tr}` : tr;
}

export const nb = {
  meta: {
    htmlLang: "nb",
    /** BCP 47 locale for dates and numbers */
    locale: "nb-NO",
    title: "Varroavarsel",
    description: "Varroavarsel – anonymt kart over varroatellinger fra birøktere.",
    /** Vector tile name fields for map labels, in order of preference */
    mapNameFields: ["name:nb", "name:no", "name"],
  },

  common: {
    appName: "Varroavarsel",
    loading: "Laster …",
    save: "Lagre",
    saving: "Lagrer …",
    cancel: "Avbryt",
    edit: "Endre",
    delete: "Slett",
    readMore: "Les mer",
    step: (n: number) => `Steg ${n}`,
    tryAgain: "Prøv igjen.",
  },

  nav: {
    map: "Kart",
    report: "Meld inn telling",
    losses: "Meld inn tap",
    apiaries: "Mine bigårder",
    mySide: "Min side",
    development: "Utvikling",
    about: "Om og personvern",
    login: "Logg inn",
    logout: "Logg ut",
    openMenu: "Åpne meny",
    closeMenu: "Lukk meny",
    menu: "Meny",
    language: "Språk",
    languageNames: { nb: "Norsk", da: "Dansk" } satisfies Record<Lang, string>,
  },

  status: {
    labels: {
      green: "Lavt middtrykk",
      orange: "Moderat middtrykk",
      red: "Høyt middtrykk",
      insufficient: "For få innmeldinger",
    } satisfies Record<CellStatus, string>,
    descriptions: {
      green: "Medianen av tellingene i ruta ligger under grønn grense for måneden.",
      orange: "Medianen ligger mellom grønn og rød grense.",
      red: "Medianen ligger over rød grense for måneden.",
      insufficient:
        "Færre enn 3 ulike birøktere har meldt inn de siste 4 ukene. Ruta vises ikke for å beskytte dem som har meldt inn.",
    } satisfies Record<CellStatus, string>,
  },

  reporters: {
    "3+": "3 eller flere birøktere",
    "5+": "5 eller flere birøktere",
    "10+": "10 eller flere birøktere",
    few: "Få innmeldere. Alle har valgt å vise middtrykket på kartet.",
  } as Record<string, string>,

  methods: {
    natural_drop: {
      label: "Naturlig nedfall",
      unit: "midd/døgn",
      help:
        "Legg et nedfallsbrett (gjerne med matolje eller vaselin) under nettingbunnen i 3–7 døgn. " +
        "Tell middene og del på antall døgn.",
    },
    alcohol_wash: {
      label: "Alkoholvask",
      unit: "% angrep",
      help:
        "Rist ca. 300 bier (en halv desiliter) fra en yngelramme – uten dronningen – i sprit eller spylervæske i ett minutt. " +
        "Tell middene. Prosent = midd ÷ antall bier × 100 (med 300 bier: midd ÷ 3).",
    },
    sugar_roll: {
      label: "Melisrulling",
      unit: "% angrep",
      help:
        "Som alkoholvask, men bierne ristes med to spiseskjeer melis i et glass med netting og slippes tilbake i kuben. " +
        "Prosent = midd ÷ antall bier × 100.",
    },
    co2: {
      label: "CO₂ (varroatester)",
      unit: "% angrep",
      help:
        "Bruker du varroatester med CO₂, velg CO₂. Resultatet dobles før fargelegging, fordi CO₂ bare løsner " +
        "omtrent halvparten av middene (Danmarks Biavlerforening). Oppgi målt prosent: midd ÷ antall bier × 100.",
    },
    treatment_drop: {
      label: "Nedfall etter behandling",
      unit: "midd totalt",
      help:
        "Totalt antall midd som falt ned etter en behandling. Brukes ikke i trafikklyset, " +
        "men hjelper oss å oppdage reinvasjon fra naboområder.",
    },
  } satisfies Record<CountMethod, MethodText>,

  treatments: {
    formic: "Maursyre",
    oxalic_drip: "Oksalsyre – drypping",
    oxalic_sublimation: "Oksalsyre – fordamping",
    thymol: "Tymol",
    lactic: "Melkesyre",
    brood_break: "Yngelstopp",
    drone_brood_removal: "Utskjæring av droneyngel",
    other: "Annet",
  } satisfies Record<TreatmentMethod, string>,

  months: [
    "januar",
    "februar",
    "mars",
    "april",
    "mai",
    "juni",
    "juli",
    "august",
    "september",
    "oktober",
    "november",
    "desember",
  ],

  legend: {
    title: "Forklaring",
    summary: "Siste 4 uker. Hver rute er ca. 6 km på tvers og vises bare når minst 3 birøktere har meldt inn.",
    zoomHint: "Zoom inn for å se rutenettet. Områder uten farge har for få innmeldinger.",
    reinvasion: "Mulig reinvasjon",
    reinvasionLine: "⚠ = tegn på reinvasjon: stigende nedfall etter behandling hos minst 2 birøktere i ruten",
    co2:
      "CO₂-tellinger dobles før fargelegging, fordi CO₂ bare løsner omtrent halvparten av middene (Danmarks " +
      "Biavlerforening).",
  },

  treatmentFree: {
    basis:
      "Fargene bygger på grenser for bifolk som behandles mot varroa. De er ikke en anbefaling om å behandle. " +
      "Behandlingsfrie bifolk kan ha andre forløp.",
    definitionTitle: "Hva betyr behandlingsfri drift?",
    definition:
      "Behandlingsfri drift betyr at bigården ikke har fått noen behandling med organiske syrer (maursyre, " +
      "oksalsyre, melkesyre), tymol eller andre varroamidler de siste 12 månedene, uansett hva behandlingen var " +
      "ment mot. Biotekniske tiltak som yngelstopp og fjerning av droneyngel regnes ikke som behandling.",
    changeNotice: (apiary: string, treatment: string, date: string) =>
      `«${apiary}» er registrert med behandlingsfri drift, men har fått ${treatment.toLowerCase()} (${date}). ` +
      "Da passer driftsformen «Behandler mot varroa» bedre, og vi foreslår at du endrer den. I statistikken regnes " +
      "bigården uansett ikke som behandlingsfri i 12 måneder fra behandlingen.",
    changeButton: "Endre til «Behandler mot varroa»",
    changed: (apiary: string) => `Driftsformen for «${apiary}» er endret til «Behandler mot varroa».`,
    changeError: "Kunne ikke endre driftsformen. Prøv igjen fra Mine bigårder.",
    importBadge: "Bigården er merket behandlingsfri",
    linkShort: "Om behandlingsfrie bifolk (bikunnskap.org)",
    articlesTitle: "Les mer om behandlingsfrie bifolk på bikunnskap.org:",
    articles: [
      {
        title: "Behandlingsfrie bifolk – hva virker, hva virker ikke og hva forskningen sier",
        url: "https://bikunnskap.org/artikler/behandlingsfrie-bifolk-hva-virker-hva-virker-ikke-og-hva-forskningen-sier",
      },
      {
        title: "Behandlingsfrie bier – hva sier forskningen om varroaresistens",
        url: "https://bikunnskap.org/artikler/behandlingsfrie-bier-hva-sier-forskningen-om-varroaresistens",
      },
    ],
  },

  csvImport: {
    title: "Importer tellinger",
    intro:
      "Har du tellinger i et regneark, kan du importere dem her. Filen leses bare på din maskin, og du ser hva som " +
      "blir lagret før noe lagres.",
    back: "Tilbake til Mine bigårder",
    template: "Last ned mal (CSV)",
    templateFile: "varroavarsel-mal.csv",
    guideTitle: "Slik fyller du ut filen",
    guide: [
      "Én rad per kube og telling. Rader med samme bigård, dato og metode slås sammen til én telling, og antall " +
        "kuber blir antall bifolk som er talt.",
      "bigard: navnet på bigården slik det står under Mine bigårder. Stemmer det ikke, velger du riktig bigård " +
        "etter at filen er lest.",
      "dato, behandling_start og behandling_slutt: dd.mm.åååå, for eksempel 15.08.2026.",
      "metode: naturlig_nedfall, alkoholvask, melisrulling, co2 eller nedfall_etter_behandling.",
      "Bruker du varroatester med CO₂, velg co2. Resultatet dobles før fargelegging, fordi CO₂ bare løsner " +
        "omtrent halvparten av middene (Danmarks Biavlerforening). Fyll ut målt prosent, eller midd og antall_bier.",
      "Alkoholvask, melisrulling og co2: fyll ut prosent, eller midd og antall_bier. Har alle kubene antall_bier, regnes " +
        "prosenten av summen av midd og bier; ellers brukes snittet av kubenes prosent.",
      "Naturlig nedfall: midd og nedfall_dager (antall døgn brettet sto inne). Vi regner midd per døgn for hver " +
        "kube og bruker snittet.",
      "Nedfall etter behandling: antall midd per kube. Vi lagrer snittet per kube. Står ikke behandlingen i filen, får raden en gul advarsel, men lagres likevel.",
      "behandling: maursyre, oksalsyre_drypping, oksalsyre_fordamping, tymol, melkesyre, yngelstopp, " +
        "droneyngelfjerning eller annet. produkt og behandling_slutt kan stå tomme. En rad kan ha bare behandling.",
      "Desimaltall skrives med komma eller punktum. Lagre filen som CSV med semikolon i UTF-8 (i Excel: «CSV UTF-8»).",
      "Kubenavn brukes bare til å telle kuber og lagres ikke. Tellinger som finnes fra før (samme bigård, dato og " +
        "metode), hoppes over.",
    ],
    step1Title: "Last ned mal",
    step1Help: "Fyll ut malen i et regneark og lagre den som CSV. Du kan også bruke din egen fil med de samme kolonnene.",
    step2Title: "Velg fil",
    dropHint: "Dra og slipp CSV-filen her, eller",
    dropActive: "Slipp filen her",
    chooseFile: "Velg CSV-fil",
    chooseOther: "Velg en annen fil",
    fileInfo: (name: string, rows: number) => `${name} · ${rows} ${rows === 1 ? "rad" : "rader"}`,
    step3Title: "Kontroller og lagre",
    step3Empty: "Velg en fil i steg 2, så ser du her hva som blir lagret.",
    reading: "Leser filen …",
    fileErrors: {
      empty: "Filen har ingen rader under overskriftene.",
      too_large: "Filen er for stor (maks 1 MB).",
      too_many_rows: "Filen har for mange rader (maks 5000).",
      header: "Overskriftene stemmer ikke med malen.",
    },
    headerMissing: (cols: string) => `Mangler: ${cols}.`,
    headerUnknown: (cols: string) => `Ukjent: ${cols}.`,
    apiariesTitle: "Bigårder i filen",
    unknownApiary: (name: string) => `«${name}» finnes ikke blant bigårdene dine.`,
    chooseApiary: "Velg bigård …",
    skipApiary: "Hopp over disse radene",
    warnings: {
      treatment_missing: "Behandling mangler",
    } satisfies Record<ImportWarningCode, string>,
    warningsTitle: (n: number) => `Advarsler (${n})`,
    warningsHelp:
      "Disse radene lagres, men sjekk dem gjerne. Nedfall etter behandling gir mest mening når behandlingen er registrert (kolonnen behandling, eller i skjemaet).",
    blockedUnknown: (n: number) => `Velg bigård for ${n} ${n === 1 ? "ukjent navn" : "ukjente navn"} først.`,
    errorsTitle: (n: number) => `Rader med feil (${n})`,
    errorsHelp: "En telling som inneholder en rad med feil, hoppes over i sin helhet. Rett filen og importer på nytt.",
    line: (n: number) => `Rad ${n}`,
    countsTitle: "Tellinger",
    treatmentsTitle: "Behandlinger",
    col: {
      apiary: "Bigård",
      date: "Dato",
      method: "Metode",
      value: "Verdi",
      colonies: "Kuber",
      rows: "Rader",
      treatment: "Behandling",
      period: "Periode",
      status: "Status",
    },
    status: {
      new: "Ny",
      duplicate: "Finnes fra før – hoppes over",
      error: "Feil i filen – hoppes over",
    },
    period: (from: string, to: string | null) => (to ? `${from} – ${to}` : `fra ${from}`),
    skippedApiaryRows: (n: number) => `${n} rader hoppes over fordi du valgte å hoppe over bigården.`,
    save: (counts: number, treatments: number) => `Lagre ${importAmount(counts, treatments)}`,
    nothingNew: "Ingenting nytt å lagre: alt i filen finnes fra før eller har feil.",
    cancel: "Avbryt",
    seeMySide: "Se på Min side",
    importAnother: "Importer en ny fil",
    saving: "Lagrer …",
    saved: (counts: number, treatments: number, skipped: number) =>
      `Lagret ${importAmount(counts, treatments)}.` +
      (skipped ? ` ${skipped} fantes fra før og ble hoppet over.` : ""),
    saveError: "Noe gikk galt. Ingenting ble lagret. Prøv igjen.",
    errors: {
      apiary_missing: "Bigård mangler",
      date_missing: "Dato mangler",
      date_invalid: "Ugyldig dato (bruk dd.mm.åååå)",
      date_future: "Datoen er fram i tid",
      method_invalid: "Ukjent metode",
      number_invalid: "Ugyldig tall",
      percent_range: "Prosent kan ikke være over 100",
      bees_invalid: "Antall bier må være et helt tall over 0",
      mites_exceed_bees: "Flere midd enn bier",
      percent_missing: "Fyll ut prosent, eller midd og antall_bier",
      mites_missing: "Midd mangler",
      days_missing: "nedfall_dager mangler",
      days_invalid: "nedfall_dager må være over 0",
      treatment_invalid: "Ukjent behandling",
      treatment_missing: "Behandling mangler (produkt eller datoer er fylt ut)",
      start_missing: "behandling_start mangler",
      end_before_start: "Slutt er før start",
      product_too_long: "Produkt er lengre enn 100 tegn",
      hive_twice: "Samme kube to ganger for samme bigård, dato og metode",
      treatment_conflict: "Samme behandling har ulik sluttdato eller produkt i ulike rader",
    } satisfies Record<ImportErrorCode, string>,
  },

  timeline: {
    label: "Tidslinje",
    now: "Nå",
    nowLong: "Nå (siste 4 uker)",
    play: "Spill av månedene",
    pause: "Stopp avspillingen",
    season: "Sesong",
    monthLegend: "Hele kalendermåneden. Hver rute vises bare når minst 3 birøktere har meldt inn den måneden.",
    historyTitle: "Status per måned",
    historyEmpty: "Ingen avsluttede måneder ennå denne sesongen.",
    insufficientMonth:
      "Færre enn 3 ulike birøktere meldte inn denne måneden. Ruta vises ikke for å beskytte dem som har meldt inn.",
  },

  development: {
    title: "Utvikling over tid",
    intro:
      "Andelen grønne, oransje og røde ruter per måned. Hver måned beregnes bare på tellingene i den måneden, " +
      "og en rute teller bare når minst 3 birøktere har meldt inn. Grå ruter er ikke med.",
    national: "Hele landet",
    county: "Per fylke",
    chooseCounty: "Velg fylke",
    /** Shown under the charts only for Denmark (APP_COUNTRY = DK, i.e. the Danish version). */
    dkWeekNote: "Naturlig nedfall farges bare i uke 24–26, som i Danmarks Biavlerforenings middtellingsgruppe.",
    countyNote: (n: number) =>
      `En måned vises bare når det er minst ${n} fargede ruter. Ruter plasseres i fylket der midtpunktet ligger. ` +
      "Større ruter (ca. 16 og 45 km, der det er få innmeldere) teller som én rute hver og kan krysse fylkesgrenser.",
    tooLittle: "For lite data",
    cells: (n: number) => `${n} fargede ruter`,
    cellsHeader: "Fargede ruter",
    noMonths: "Ingen avsluttede måneder ennå. Utviklingen vises når første måned i sesongen er over.",
    management: {
      title: "Bigårder som behandles og behandlingsfrie bigårder (hele landet)",
      intro:
        "Median av tellingene per måned og metode. Tallene vises bare når minst 10 behandlingsfrie og minst 10 " +
        "andre birøktere har meldt inn i samme måned, og aldri per rute eller fylke.",
      empty: "Ikke nok innmeldinger ennå for å sammenligne driftsformene.",
      month: "Måned",
      method: "Metode",
      treated: "Behandles",
      treatmentFree: "Behandlingsfri",
      lossTitle: "Tap i prosent",
      lossPeriod: "Periode",
    },
    tableTitle: "Vis som tabell",
    month: "Måned",
    share: (pct: string, n: number) => `${pct} % (${n})`,
    tooltip: (label: string, pct: string, n: number) => `${label}: ${pct} % (${n} ruter)`,
    chartLabel: (place: string) => `Andel ruter per status og måned, ${place}`,
    loadError: "Kunne ikke hente data. Prøv å laste siden på nytt.",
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
  } as Record<string, string>,

  mapInfo: {
    sparse:
      "Kartet fylles etter hvert som flere melder inn. En rute får farge først når minst 3 birøktere i samme område " +
      "har meldt inn – slik kan ingen se tallene til én enkelt birøkter. Del varroavarsel.org med birøktere i nærheten!",
    offseason:
      "Varselkartet viser middtrykket i sesongen (mai–oktober). Bruk tidslinjen for å se tidligere måneder.",
    close: "Lukk",
  },

  map: {
    ariaLabel: "Kart over varroastatus",
    loadError: "Kunne ikke hente kartdata. Prøv å laste siden på nytt.",
    reinvasion: "Tegn på reinvasjon etter behandling",
    largerArea: "Større område – for få innmeldinger til å vise lokalt",
    /** Danish counts outside the weeks and months that have Danish thresholds give no colour. */
    noThresholdDk: "Ingen dansk terskel for denne perioden",
    /** The map opened on the latest month with colours because the default ("now" or the last month) was empty. */
    fallbackMonth: (month: string) => `Ingen ferske tellinger de siste 4 ukene. Viser ${month}, siste måned med data.`,
    lastCount: (date: string) => `Siste telling: ${date}`,
  },

  consent: {
    title: "Samtykke",
    intro: "Før du kan melde inn, må du godta personvernerklæringen.",
    acceptPrefix: "Jeg har lest og godtar ",
    policyLink: "personvernerklæringen",
    acceptSuffix: ".",
    continue: "Fortsett",
    saveError: "Kunne ikke lagre samtykket. Prøv igjen.",
  },

  login: {
    title: "Logg inn eller registrer deg",
    intro:
      "Du får en innloggingslenke og en sekssifret kode på e-post. Du trenger ikke passord. Ny bruker opprettes " +
      "automatisk.",
    email: "E-postadresse",
    consentSuffix:
      ". Posisjonen til bigårdene mine er bare synlig for meg, og kartet viser bare anonyme ruter.",
    sendError: "Kunne ikke sende lenken. Sjekk adressen og prøv igjen om litt.",
    send: "Send innloggingslenke",
    sending: "Sender …",
    sentTitle: "Sjekk e-posten din",
    sentPrefix: "Vi har sendt en innloggingslenke og en kode til ",
    sentSuffix: ". Åpne lenken på denne enheten for å logge inn. Lenken og koden er gyldige i én time.",
    otherEmail: "Bruk en annen e-postadresse",
    codeHint: "Får du ikke logget inn med lenken? Skriv inn den sekssifrede koden fra e-posten i stedet.",
    codeLabel: "Sekssifret kode",
    codeSubmit: "Logg inn med kode",
    codeChecking: "Logger inn …",
    codeInvalid:
      "Koden er feil eller utløpt. Sjekk at du har skrevet den riktig, og bruk koden fra den nyeste e-posten. " +
      "Virker den fortsatt ikke, kan du få en ny e-post.",
    codeError: "Noe gikk galt. Prøv igjen om litt.",
    resend: "Send ny e-post",
    resending: "Sender …",
    resent: "Ny e-post er sendt. Bruk lenken eller koden i den nye e-posten.",
    resendWait: "Vent et minutt før du ber om en ny e-post.",
  },

  apiaries: {
    title: "Mine bigårder",
    intro:
      "Posisjonen er bare synlig for deg. På det offentlige kartet inngår bigården i én rute: på ca. 6 km når minst 3 " +
      "birøktere har meldt inn der, ellers i et større område på ca. 16 eller 45 km. Der det er få innmeldere, kan " +
      "du for hver bigård velge å vise middtrykket i området på ca. 45 km selv om færre enn 3 har meldt inn (av som " +
      "standard).",
    loadError: "Kunne ikke hente bigårdene dine.",
    none: "Du har ingen bigårder ennå.",
    importLink: "Importer tellinger fra CSV",
    unnamed: "Uten navn",
    colonies: (n: number) => `${n} bifolk`,
    report: "Meld inn",
    add: "Legg til bigård",
    newTitle: "Ny bigård",
    editTitle: "Endre bigård",
    clickMap: "Klikk på kartet der bigården står",
    useMyLocation: "Bruk min posisjon",
    name: "Navn (valgfritt, bare for deg)",
    colonyCount: "Antall bifolk",
    management: "Driftsform",
    managementOptions: {
      treated: "Behandler mot varroa",
      treatment_free: "Behandlingsfri drift",
    } satisfies Record<ApiaryManagement, string>,
    managementHelp:
      "Bare synlig for deg. Bigården teller med i middtrykket på kartet uansett, og driftsformen vises aldri per " +
      "rute. Den styrer hvilke påminnelser du kan få, og brukes i statistikk for hele landet når minst 10 " +
      "behandlingsfrie og 10 andre birøktere har meldt inn.",
    showSparse:
      "Vis middtrykket i min rute på kartet selv om det er få innmeldere. Naboer kan da se middtrykket i ruten, " +
      "og i områder med få birøktere kan de gjette hvem det er. Bigårdens posisjon og nøyaktige tall vises aldri. " +
      "Du kan slå dette av når som helst.",
    showSparseHelp:
      "Gjelder bare der det er for få innmeldinger også i det største området (ca. 45 km på tvers), og bare hvis " +
      "alle bigårdene med tellinger der har slått dette på. Det gjelder middtrykket, ikke tapskartet.",
    showSparseSince: (date: string) => `Slått på ${date}.`,
    pickFirst: "Klikk på kartet for å plassere bigården.",
    saveError: "Kunne ikke lagre bigården. Prøv igjen.",
    outsideCountries: "Posisjonen ligger utenfor områdene tjenesten dekker (Norge og Danmark).",
    deleteConfirm: (name: string | null) =>
      `Slette «${name || "bigården"}» og alle tellinger knyttet til den? Dette kan ikke angres.`,
    deleteError: "Kunne ikke slette bigården.",
    locationError: "Fikk ikke tilgang til posisjonen din. Klikk på kartet i stedet.",
  },

  report: {
    title: "Meld inn telling",
    needApiary: "Du må legge til en bigård før du kan melde inn.",
    saved: "Tellingen er lagret og vises på Min side. På kartet vises den når minst 3 birøktere i området har meldt inn.",
    seeMySide: "Gå til Min side",
    apiary: "Bigård",
    apiaryFallback: (n: number) => `Bigård ${n}`,
    date: "Dato",
    method: "Metode",
    value: (unit: string) => `Verdi (${unit})`,
    coloniesCounted: "Antall bifolk talt",
    averageHint: "Oppgi gjennomsnittet for bifolkene du har talt.",
    collapsed: "Bifolket har kollapset eller blitt røvet",
    treatmentToggle: "Registrer behandling (valgfritt)",
    treatmentFreeHint:
      "Bigården er registrert med behandlingsfri drift. Her kan du likevel føre for eksempel yngelstopp eller " +
      "fjerning av droneyngel.",
    treatment: "Behandling",
    started: "Startet",
    ended: "Avsluttet (tom hvis pågående)",
    product: "Produkt (valgfritt)",
    productPlaceholder: "F.eks. MAQS eller Oxuvar",
    note: "Notat (valgfritt, bare for deg)",
    submit: "Lagre telling",
    steps: {
      where: "Hvor og når",
      method: "Metode",
      result: "Resultat",
      treatment: "Behandling (valgfritt)",
      save: "Lagre",
    },
    valueRange: (max: number) => `Verdien må være et tall mellom 0 og ${max}.`,
    valueMin: "Verdien må være et tall på 0 eller mer.",
    endBeforeStart: "Sluttdato for behandling kan ikke være før startdato.",
    saveError: "Kunne ikke lagre tellingen. Prøv igjen.",
    treatmentError: "Tellingen er lagret, men behandlingen kunne ikke lagres.",
  },

  mySide: {
    title: "Min side",
    intro: "Her ser du dine egne tellinger. Ingen andre kan se dem.",
    apiary: "Bigård",
    noCounts: "Ingen tellinger for denne bigården ennå.",
    reportCount: "Meld inn telling",
    area: {
      title: "Ditt område",
      help: "Din rute (markert) og de 6 naborutene på det offentlige kartet, siste 4 uker.",
      own: "Din rute",
      neighbours: "Naborutene",
      neighbourSummary: (parts: string[]) => parts.join(", "),
      count: (n: number, label: string) => `${n} ${label.toLowerCase()}`,
      reinvasionNearby: "Tegn på reinvasjon i området",
      ownLargerArea:
        "Det er for få innmeldinger til å vise din 6 km-rute alene, så fargen gjelder et større område rundt deg.",
      ownGrey: "Ruten din er grå fordi det ennå er for få innmeldinger i området. Del varroavarsel.org med birøktere i nærheten.",
      historyTitle: "Din rute per måned",
      historyHelp: "Fargen på det offentlige kartet for hele kalendermåneder denne sesongen.",
    },
    reinvasion: {
      title: "Stigende nedfall etter behandling",
      body: (ended: string, first: string, firstValue: string, latest: string, latestValue: string) =>
        `Behandlingen ble avsluttet ${ended}. Nedfallet har steget fra ${firstValue} (${first}) til ${latestValue} (${latest}) ` +
        "midd/døgn. Det kan bety at midd kommer inn fra nabobigårder eller ville bifolk. Tell igjen om 1–2 uker.",
    },
    chart: {
      title: (method: string, unit: string) => `${method} (${unit})`,
      zones: "Bakgrunnen viser grensene for hver måned: grønn, oransje og rød sone.",
      treatment: "Behandling",
      ongoing: "pågår",
      ariaLabel: (method: string) => `Graf over ${method.toLowerCase()} over tid`,
      tooltip: (date: string, value: string, unit: string) => `${date}: ${value} ${unit}`,
      adjustedTitle: (method: string, unit: string) => `${method}, justert × 2 (${unit})`,
    },
    table: {
      title: "Alle tellinger",
      date: "Dato",
      method: "Metode",
      value: "Verdi",
      adjusted: (measured: string, adjusted: string) => `målt ${measured} · justert ${adjusted}`,
    },
    treatmentsTitle: "Behandlinger",
    treatmentWithProduct: (method: string, product: string) => `${method} (${product})`,
    treatmentPeriod: (method: string, from: string, to: string | null) =>
      to ? `${method}: ${from} – ${to}` : `${method}: fra ${from} (pågår)`,
    treatmentDrop: {
      title: "Nedfall etter behandling",
      /** Interpretation by the country the apiary stands in. Text only, never part of the map colours. */
      byCountry: {
        NO: {
          help:
            "Tolkning etter Norbis av totalt nedfall etter oksalsyrebehandling. Brukes ikke i trafikklyset på kartet.",
          levels: {
            low: "Under 250 midd: lavt angrep.",
            medium:
              "250–1000 midd: Moderat angrep. Over 500 midd kan bety at behandlingen ikke har virket godt nok, " +
              "særlig hvis det fortsatt var forseglet yngel i bifolket. Vurder strategien.",
            high: "Over 1000 midd: behandlingene har ikke vært tilstrekkelige, og strategien bør endres.",
          } as Record<string, string>,
        },
        DK: {
          help:
            "Tolkning av totalt nedfall under behandlingen for bigårder i Danmark. Kilde: Varroa – den " +
            "bæredygtige strategi, 2026. Brukes ikke i trafikklyset på kartet.",
          levels: {
            low: "Desember (oksalsyre), under 200 midd: lavt.",
            high: "Desember (oksalsyre), 200 midd eller mer: høyt.",
            highSummer: "Under sommerbehandlingen, over 1000 midd: høyt.",
            noLimit: "Under sommerbehandlingen, 1000 midd eller færre: kilden har ingen grense for dette.",
          } as Record<string, string>,
        },
      },
      noInterpretation: "Kilden har ingen tolkning for denne måneden.",
      value: (n: string, date: string) => `${n} midd (${date})`,
    },
  },

  reminders: {
    title: "E-postpåminnelser",
    body:
      "Få en påminnelse på e-post om å telle naturlig nedfall 3 uker etter at en behandling er avsluttet, " +
      "og deretter hver 3. uke ut oktober. Påminnelsen gjelder bigårder der du har registrert en avsluttet behandling.",
    consent:
      "Jeg samtykker til at Varroavarsel bruker e-postadressen min til å sende slike påminnelser. " +
      "E-posten sendes via Brevo SAS, Frankrike (EU). Jeg kan når som helst melde meg av.",
    on: "Påminnelser er slått på.",
    since: (date: string) => `Slått på ${date}.`,
    turnOn: "Slå på påminnelser",
    turnOff: "Slå av påminnelser",
    saveError: "Kunne ikke lagre innstillingen. Prøv igjen.",
    monthly: "Månedlig påminnelse for behandlingsfrie bigårder",
    monthlyHelp:
      "Den 1. i hver måned fra mai til oktober, hvis bigården ikke er talt de siste 14 dagene. Påminnelser etter " +
      "behandling sendes ikke for behandlingsfrie bigårder.",
    monthlyNeedsOn: "Slå på påminnelser først for å velge månedlig påminnelse.",
  },

  unsubscribe: {
    title: "Meld av påminnelser",
    body: "Trykk på knappen for å slutte å få e-postpåminnelser om varroatelling.",
    confirm: "Meld meg av",
    done: "Du er meldt av. Du får ingen flere påminnelser. Du kan slå dem på igjen på Min side.",
    invalid: "Lenken er ugyldig.",
    error: "Noe gikk galt. Prøv igjen senere.",
  },

  periods: {
    autumn: "høsttap",
    winter: "vintertap",
    autumnTitle: "Høsttap",
    winterTitle: "Vintertap",
    label: (period: "autumn" | "winter", season: string) =>
      `${period === "autumn" ? "Høsttap" : "Vintertap"} ${season}`,
  },

  losses: {
    title: "Meld inn tap",
    intro:
      "Meld inn høst- og vintertap per bigård. Definisjonene følger COLOSS, slik at tallene kan sammenlignes med " +
      "Norges Birøkterlags vintertapsundersøkelse.",
    closed: (next: string, opens: string) => `Innmeldingen er stengt nå. Neste periode er ${next}, som åpner ${opens}.`,
    windows: "Høsttap meldes inn 1. oktober–31. desember, vintertap 1. mars–31. mai.",
    openUntil: (label: string, closes: string) => `${label} kan meldes inn til og med ${closes}.`,
    existing: "Du har allerede meldt inn for denne bigården. Endringer lagres over den forrige.",
    apiary: "Bigård",
    coloniesStart: {
      autumn: "Antall bifolk ved periodens start",
      winter: "Antall bifolk ved innvintring",
    },
    coloniesStartHelp: {
      autumn: "Etter avsluttet sommerbehandling eller trekk.",
      winter: "Etter eventuelle sammenslåinger i høst.",
    },
    prefilled: "Forhåndsutfylt fra forrige innmelding. Rett hvis det ikke stemmer.",
    nucs: "Hvorav innvintret som avleggere",
    lostDead: "Døde bifolk eller tomme kuber",
    lostQueen: "Dronningløse eller dronelegger som ikke kunne reddes",
    lostDisaster: "Tapt ved naturskade",
    lostDisasterHelp: "For eksempel storm, flom, brann, dyr eller hærverk.",
    merged: "Slått sammen med andre bifolk",
    mergedHelp: "Sammenslåtte bifolk telles ikke som tap.",
    result: (pct: string, lost: number, start: number) => `Tap: ${pct} % – ${lost} av ${start} bifolk`,
    resultEmpty: "Fyll inn antall bifolk ved start, så ser du tapet her.",
    steps: {
      apiary: "Bigård og periode",
      loss: "Tap",
      signs: "Hva fant du i kubene?",
      causes: "Hva tror du er årsaken?",
      save: "Notat og lagre",
    },
    checkAll: "Kryss av alt som passer.",
    note: "Notat (valgfritt, bare for deg)",
    submit: "Lagre tap",
    saved: "Takk! Tapene er lagret.",
    tooMany: "Tapte og sammenslåtte bifolk kan ikke være flere enn antallet ved start.",
    startPositive: "Antall bifolk ved start må være minst 1.",
    saveError: "Kunne ikke lagre. Prøv igjen.",
    periodClosed: "Innmeldingsperioden er stengt.",
    deleted: "Innmeldingen er slettet.",
    deleteReport: "Slett innmeldingen",
  },

  lossSigns: {
    dead_bees_head_in_cells: {
      label: "Døde bier med hodet ned i cellene",
      help: "Typisk tegn på sult, ofte med lite eller ikke noe fôr nær bieklasen.",
    },
    empty_hive_few_bees: {
      label: "Tom kube eller svært få bier",
      help: "Bierne har forsvunnet. Vanlig ved høyt varroatrykk og virus.",
    },
    deformed_wings: {
      label: "Krøplingvinger",
      help: "Bier med skrumpne vinger. Tegn på deformert vingevirus, som spres av varroa.",
    },
    dysentery: {
      label: "Avføring på rammer og kube",
      help:
        "Kan skyldes dårlig vinterfôr, lang tid uten renselsesflukt eller nosema. Nosema kan bare påvises i mikroskop.",
    },
    mites_on_bottom: {
      label: "Mange midd på bunnbrettet",
      help: "Mange døde midd på bunnen tyder på høyt middtrykk.",
    },
    stores_left: {
      label: "Fôr igjen i kuben",
      help: "Det var fôr igjen, så sult er mindre sannsynlig.",
    },
  } satisfies Record<LossSign, { label: string; help: string }>,

  lossCauses: {
    varroa_virus: { label: "Varroa/virus", help: "Høyt middtrykk, krøplingvinger eller tom kube." },
    starvation: { label: "Sult", help: "Lite fôr, bier med hodet ned i cellene." },
    nosema: { label: "Nosema", help: "Påvist i mikroskop, eller sterk mistanke." },
    queen: { label: "Dronningproblemer", help: "Dronningløs, dronelegger eller dårlig dronning." },
    robbing: { label: "Røving", help: "Fôret er røvet av andre bier eller veps." },
    weather: { label: "Vær og klima", help: "Lang vinter, kulde, fukt eller vind." },
    unknown: { label: "Vet ikke", help: "Ingen tydelig årsak." },
    other: { label: "Annet", help: "Beskriv gjerne i notatet." },
  } satisfies Record<LossCause, { label: string; help: string }>,

  lossMap: {
    layerTitle: "Vis på kartet",
    mites: "Varroa",
    layerSoon: (date: string) => `Tap (vises fra ${date})`,
    statusLabels: {
      green: "Under 10 % tap",
      orange: "10–20 % tap",
      red: "Over 20 % tap",
      insufficient: "For få innmeldinger",
    } satisfies Record<CellStatus, string>,
    summary: "Tap i prosent av alle innmeldte bifolk i ruta. Vises bare når minst 3 birøktere har meldt inn.",
    lossPct: (pct: string) => `Tap: ${pct} %`,
    varroaShare: (pct: number) => `Andel innmeldinger med mistenkt varroa/virus: ${pct} %`,
    insufficient: "Færre enn 3 birøktere har meldt inn tap i denne ruta for perioden.",
  },

  footer: {
    support: "Støtt arbeidet",
  },
  feedback: {
    title: "Har du innspill til Varroavarsel?",
    intro: "Forslag, feil du har funnet eller spørsmål om personvern. Vi leser alt.",
    category: "Kategori (valgfritt)",
    noCategory: "Velg kategori",
    categories: { suggestion: "Forslag", bug: "Feil", privacy: "Personvern", other: "Annet" },
    message: "Innspill",
    counter: (n: number, max: number) => `${n} / ${max} tegn`,
    privacyNote:
      "Innspillet leses bare av behandlingsansvarlig og sendes på e-post med adressen din som svaradresse, slik at " +
      "vi kan svare deg.",
    submit: "Send innspill",
    sending: "Sender …",
    sent: "Takk! Innspillet ditt er sendt.",
    limit: "Du kan sende høyst 5 innspill per døgn. Prøv igjen senere, eller skriv til kontakt@varroavarsel.org.",
    error: "Noe gikk galt, og innspillet ble ikke sendt. Prøv igjen.",
  },
  about: {
    title: "Om Varroavarsel",
    /** Beta note, shown at the top of About only in the Danish version. */
    betaNote:
      "Den danske versjonen er ny. Ser du ord som høres feil ut, skriv til oss via innspillskjemaet på Min side " +
      "eller kontakt@varroavarsel.org.",
    intro:
      "Varroavarsel er en gratis og reklamefri tjeneste der birøktere frivillig melder inn varroatellinger. Målet er " +
      "å gi alle et bilde av middtrykket i nærområdet og gjøre det lettere å oppdage reinvasjon.",
    colorsTitle: "Hva fargene betyr – og ikke betyr",
    colorsNote:
      "Varroavarsel viser bare tellinger som birøktere selv har meldt inn. Fargene er ingen anbefaling om " +
      "behandling. Grensene er hentet fra faglige råd for bifolk som behandles mot varroa, og brukes her bare for " +
      "å vise om middtrykket i et område er lavt, moderat eller høyt. Behandlingsfrie bifolk kan ha andre forløp.",
    tocTitle: "Innhold",
    timelineLossTitle: "Tidslinje og tapskart",
    treatmentFreeTitle: "Behandlingsfri drift",
    contactTitle: "Kontakt",
    howTitle: "Hvordan kartet fungerer",
    how:
      "Landet er delt inn i sekskantede ruter på ca. 6 km på tvers (ca. 36 km²). For hver rute regner vi ut " +
      "medianen av tellingene de siste 4 ukene, per metode, og sammenligner med grensene under. Gir metodene ulik " +
      "farge, vises den verste. Nedfall etter behandling brukes ikke i fargene. Har en rute for få innmeldere, slås " +
      "tellingene sammen i et større område på ca. 16 km, og deretter ca. 45 km, til det er minst 3 innmeldere. " +
      "Hver telling brukes bare i ett område, det minste som har nok innmeldere.",
    table: {
      method: "Metode",
      months: "Måneder",
      greenBelow: "Grønn",
      redAbove: "Rød",
      below: (value: string) => `under ${value}`,
      above: (value: string) => `over ${value}`,
      weeks: (from: number, to: number) => `uke ${from}–${to}`,
      orMore: (value: string) => `${value} eller mer`,
    },
    tableNote: "Grensene er foreløpige og vil bli justert. Utenfor disse månedene gir ikke metoden farge.",
    noModerate: "Der grønn og rød grense er like, finnes ingen oransje (moderat) sone.",
    countryDifference:
      "Bigårder i Danmark vurderes etter danske grenser fra Danmarks Biavlerforening. For prosentmetodene er " +
      "3 % eller mer høyt i Danmark, uten oransje sone, mens nøyaktig 3,0 % er moderat i Norge. Naturlig nedfall " +
      "gir farge i Norge i juni–oktober (med egne grenser for juni–juli og for august–oktober), i Danmark bare i " +
      "uke 24–26.",
    co2:
      "CO₂-tellinger (varroatester) dobles før fargelegging, fordi CO₂ bare løsner omtrent halvparten av middene " +
      "(Danmarks Biavlerforening). Den målte verdien lagres uendret og vises på Min side sammen med den justerte.",
    reinvasionTitle: "Reinvasjon (⚠)",
    reinvasion:
      "En bigård har tegn på reinvasjon når det etter siste avsluttede behandling finnes minst to tellinger av " +
      "naturlig nedfall, og den siste er minst dobbelt så høy som den første og over grønn grense. En rute får ⚠ " +
      "når dette gjelder bigårder hos minst 2 ulike birøktere i ruta, og den siste tellingen er fra de siste 4 ukene.",
    lossTitle: "Tapskartet",
    loss:
      "Høsttap meldes inn 1. oktober–31. desember og vintertap 1. mars–31. mai. Tapskartet vises først når " +
      "innmeldingen er stengt (høsttap fra 1. januar, vintertap fra 1. juni). Tap i prosent er tapte bifolk delt på " +
      "alle innmeldte bifolk i ruta; sammenslåtte bifolk regnes ikke som tap. Under 10 % er grønn, 10–20 % oransje " +
      "og over 20 % rød (foreløpige grenser). Vi viser også andel innmeldinger med mistenkt varroa/virus, " +
      "avrundet til nærmeste 10 %. Også her kreves minst 3 ulike birøktere per rute, og ruter med for få " +
      "innmeldere slås sammen i større områder på samme måte som for middtrykket.",
    timelineTitle: "Tidslinje og utvikling",
    timeline:
      "Med tidslinjen på kartet kan du se hver avsluttede måned i sesongen. Da beregnes fargen bare på tellingene " +
      "i den kalendermåneden, med samme grenser og samme krav om minst 3 birøktere per rute og måned. Siden " +
      "«Utvikling» viser andelen grønne, oransje og røde ruter per måned for hele landet og per fylke (bare måneder " +
      "med minst 5 fargede ruter). Fylkesgrensene er fra Kartverket (Administrative enheter fylker, CC BY 4.0).",
    remindersTitle: "E-postpåminnelser",
    reminders:
      "Slår du på påminnelser på Min side, får du en e-post om å telle naturlig nedfall 3 uker etter at en " +
      "behandling er avsluttet, og deretter hver 3. uke ut oktober. Du får ingen påminnelse mens en behandling " +
      "pågår, eller hvis du allerede har talt. For bigårder med behandlingsfri drift sendes ikke disse " +
      "påminnelsene; der kan du i stedet velge en påminnelse den 1. i hver måned fra mai til oktober (ikke hvis " +
      "bigården er talt de siste 14 dagene). Hver e-post har en lenke for å melde seg av.",
    privacyTitle: "Personvern",
    policyUpdate: {
      title: "Personvernerklæringen er oppdatert",
      /** Shown only when Danish is enabled (DANISH_ENABLED), before the text below. */
      languageText:
        "Varroavarsel finnes nå også på dansk og for bigårder i Danmark. Språket du velger (norsk eller dansk), " +
        "lagres i nettleseren og på profilen din, slik at e-postene kommer på riktig språk.",
      text:
        "Der det er få innmeldere, slår kartet sammen ruter til større områder, og du kan velge å vise middtrykket i et stort " +
        "område med få innmeldere (av som standard). Du kan også oppgi driftsform for bigårdene dine (behandler " +
        "mot varroa eller behandlingsfri drift); den er bare synlig for deg og brukes bare i statistikk for hele " +
        "landet. Innspill du sender fra Min side, leses bare av behandlingsansvarlig. Du trenger ikke å godta noe " +
        "på nytt.",
      read: "Les personvernerklæringen",
      close: "OK",
    },
    version: (v: string) => `Versjon ${v}`,
    storedTitle: "Hva vi lagrer",
    stored: [
      "E-postadressen din, for innlogging med engangslenke.",
      "Bigårdenes posisjon, navn, antall bifolk og driftsform (behandler mot varroa eller behandlingsfri drift).",
      "Tellinger, behandlinger og notater du melder inn.",
      "Høst- og vintertap du melder inn, med tegn og mistenkte årsaker.",
      "Om du vil ha e-postpåminnelser (også månedlig påminnelse), når du slo dem på, og hvilke påminnelser som er " +
        "sendt (bigård og dato).",
      "Innspill du sender fra Min side (tekst, kategori og tidspunkt).",
      "Tidspunktet da du godtok denne personvernerklæringen.",
    ],
    /** Added to «stored» only when Danish is enabled (DANISH_ENABLED). */
    storedLanguage:
      "Språket du har valgt (norsk eller dansk), i nettleseren og på profilen din, slik at e-postene kommer på " +
      "riktig språk.",
    visibleTitle: "Hvem som ser hva",
    visible: [
      "Den nøyaktige posisjonen og navnet på bigårdene dine er bare synlig for deg.",
      "Driftsformen er bare synlig for deg og vises aldri per rute eller fylke. Behandlingsfrie bigårder teller i " +
        "middtrykket på kartet som alle andre. Driftsformen brukes bare i statistikk for hele landet, og bare når " +
        "minst 10 behandlingsfrie og minst 10 andre birøktere har meldt inn.",
      "Offentlig vises bare ruter på ca. 6 km (eller større områder på ca. 16 eller 45 km der det er få " +
        "innmeldere) med farge, «3+», «5+» eller «10+» birøktere og dato for siste telling. Ingen navn, " +
        "e-postadresser eller bigårder vises noe sted.",
      "En rute vises bare når minst 3 ulike birøktere har meldt inn. Har en rute på ca. 6 km for få, slås den " +
        "sammen med naborutene i et område på ca. 16 km, og deretter ca. 45 km. Hver telling brukes bare i ett " +
        "område, slik at ingen kan regne seg fram til tellinger fra færre enn 3 birøktere. Ellers forblir ruta grå.",
      "Unntak, bare for middtrykket: et område på ca. 45 km med færre enn 3 innmeldere kan vises hvis alle som har " +
        "tellinger der, har krysset av for «Vis middtrykket i min rute på kartet selv om det er få innmeldere» for " +
        "bigården sin. Det er av som standard, du kan slå det av når som helst, og vi lagrer når du slo det på. " +
        "Da vises «Få innmeldere» uten antall. Naboer kan se middtrykket i området, og der det er få birøktere, " +
        "kan de gjette hvem det er. Samtykket gjelder aldri mindre ruter eller tapskartet.",
      "Tapskartet viser per rute bare tap i prosent, «3+», «5+» eller «10+» birøktere og andel innmeldinger med " +
        "mistenkt varroa/virus (avrundet), også her med minst 3 birøktere, og først etter at innmeldingen er stengt.",
      "Innspill leses bare av behandlingsansvarlig. De sendes på e-post til " +
        "kontakt@varroavarsel.org med e-postadressen din som svaradresse, slik at vi kan svare deg. De vises aldri " +
        "offentlig og slettes sammen med kontoen din.",
      "Vi bruker ikke analyseverktøy, sporing eller annonser.",
    ],
    whereTitle: "Hvor dataene lagres",
    where:
      "Dataene lagres hos Supabase i EU (Irland). E-post (innloggingslenker og påminnelser) sendes via " +
      "Brevo SAS, 17 rue de Salneuve, 75017 Paris, Frankrike (RCS Paris 498 019 298), som behandler " +
      "e-postadressen din og innholdet i e-posten på våre vegne (også innspill du sender). " +
      "Påminnelser inneholder navnet du har gitt bigården. Bakgrunnskartet hentes fra OpenFreeMap, som da ser " +
      "IP-adressen din, slik alle kartfliser krever.",
    rightsTitle: "Dine rettigheter",
    rights:
      "Du kan når som helst slette kontoen din og alle data selv, rett nedenfor. Du kan også be om innsyn " +
      "eller retting ved å kontakte oss. Du kan klage til Datatilsynet i Norge (datatilsynet.no). Bor du i " +
      "Danmark, kan du klage til Datatilsynet i Danmark (datatilsynet.dk).",
    controllerTitle: "Behandlingsansvarlig og kontakt",
    reportTitle: "Meld fra om feil eller personvern",
    reportText:
      "Alle kan melde fra om feil eller spørsmål om personvern, også uten å logge inn. Send en e-post til ",
    reportSuffix: ". Er du innlogget, kan du også bruke skjemaet for innspill nederst på Min side.",
    deleteTitle: "Slett konto",
    deleteLoginFirst: "Logg inn for å slette kontoen din og alle data.",
    deleteWarningPrefix:
      "Sletter kontoen din, alle bigårder, tellinger, behandlinger, tapstall, påminnelser, innspill og samtykkene dine for godt. Dette kan " +
      "ikke angres. Skriv ",
    deleteWarningSuffix: " for å bekrefte.",
    deleteWord: "SLETT",
    deleteConfirmLabel: "Skriv SLETT for å bekrefte",
    deleteButton: "Slett konto og alle data",
    deleting: "Sletter …",
    deleteError: "Noe gikk galt. Prøv igjen eller kontakt oss.",
    /** Danish: hidden until there is a Danish way to contribute. */
    showSupport: true as boolean,
    supportTitle: "Vil du bidra?",
    support: [
      "Varroavarsel er gratis og uten reklame. Drift av database, e-post og domene koster rundt 3 500 kr i året, " +
        "og utviklingen gjøres frivillig.",
      "Vil du bidra, finnes det en Vipps-boks som deles med bikunnskap.org: Søk opp Bikunnskap (boksen har koden " +
        "3487SC) og velg beløp selv.",
      "Helt frivillig, og alle får nøyaktig samme tjeneste uansett. Alt som kommer inn, går til driften.",
    ],
  },
};

export type Messages = typeof nb;
