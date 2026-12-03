import type { CellStatus, CountMethod, Threshold, TreatmentMethod } from "./types";

export const PRIVACY_POLICY_VERSION = "2026-12-03";

export const STATUS_COLORS: Record<CellStatus, string> = {
  green: "#2e9e4f",
  orange: "#f08c00",
  red: "#d62d20",
  insufficient: "#9ca3af",
};

export const STATUS_LABELS: Record<CellStatus, string> = {
  green: "Lavt middtrykk",
  orange: "Moderat middtrykk – følg med",
  red: "Høyt middtrykk – vurder behandling",
  insufficient: "For få innmeldinger",
};

export const STATUS_DESCRIPTIONS: Record<CellStatus, string> = {
  green: "Medianen av tellingene i ruta ligger under grønn grense for måneden.",
  orange: "Medianen ligger mellom grønn og rød grense.",
  red: "Medianen ligger over rød grense for måneden.",
  insufficient:
    "Færre enn 3 ulike birøktere har meldt inn de siste 4 ukene. Ruta vises ikke for å beskytte dem som har meldt inn.",
};

export const REPORTERS_LABELS: Record<string, string> = {
  "3+": "3 eller flere birøktere",
  "5+": "5 eller flere birøktere",
  "10+": "10 eller flere birøktere",
};

export type MethodInfo = {
  label: string;
  unit: string;
  help: string;
  /** Upper bound for the input field. */
  max?: number;
  step: string;
};

export const COUNT_METHODS: Record<CountMethod, MethodInfo> = {
  natural_drop: {
    label: "Naturlig nedfall",
    unit: "midd per døgn",
    help:
      "Legg et nedfallsbrett (gjerne med matolje eller vaselin) under nettingbunnen i 3–7 døgn. " +
      "Tell middene og del på antall døgn.",
    step: "0.1",
  },
  alcohol_wash: {
    label: "Alkoholvask",
    unit: "% angrep",
    help:
      "Rist ca. 300 bier (en halv desiliter) fra en yngelramme – uten dronningen – i sprit eller spylervæske i ett minutt. " +
      "Tell middene. Prosent = midd ÷ antall bier × 100 (med 300 bier: midd ÷ 3).",
    max: 100,
    step: "0.1",
  },
  sugar_roll: {
    label: "Melisrulling",
    unit: "% angrep",
    help:
      "Som alkoholvask, men bierne ristes med to spiseskjeer melis i et glass med netting og slippes tilbake i kuben. " +
      "Prosent = midd ÷ antall bier × 100.",
    max: 100,
    step: "0.1",
  },
  treatment_drop: {
    label: "Nedfall etter behandling",
    unit: "midd totalt",
    help:
      "Totalt antall midd som falt ned etter en behandling. Brukes ikke i trafikklyset, " +
      "men hjelper oss å oppdage reinvasjon fra naboområder.",
    step: "1",
  },
};

export const TREATMENT_METHODS: Record<TreatmentMethod, string> = {
  formic: "Maursyre",
  oxalic_drip: "Oksalsyre – drypping",
  oxalic_sublimation: "Oksalsyre – fordamping",
  thymol: "Tymol",
  lactic: "Melkesyre",
  brood_break: "Yngelstopp",
  drone_brood_removal: "Utskjæring av droneyngel",
  other: "Annet",
};

export const MONTH_NAMES = [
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
];

/** Groups consecutive months with identical limits, e.g. "juni–juli: under 2 / over 5". */
export function summarizeThresholds(rows: Threshold[]) {
  const byMethod = new Map<string, Threshold[]>();
  for (const r of rows) {
    const list = byMethod.get(r.method) ?? [];
    list.push(r);
    byMethod.set(r.method, list);
  }
  const out: { method: Threshold["method"]; months: string; green_below: number; red_above: number }[] = [];
  for (const [method, list] of byMethod) {
    list.sort((a, b) => a.month - b.month);
    let start = list[0];
    let prev = list[0];
    const flush = (end: Threshold) =>
      out.push({
        method: method as Threshold["method"],
        months:
          start.month === end.month
            ? MONTH_NAMES[start.month - 1]
            : `${MONTH_NAMES[start.month - 1]}–${MONTH_NAMES[end.month - 1]}`,
        green_below: Number(start.green_below),
        red_above: Number(start.red_above),
      });
    for (const r of list.slice(1)) {
      const same =
        r.month === prev.month + 1 &&
        Number(r.green_below) === Number(start.green_below) &&
        Number(r.red_above) === Number(start.red_above);
      if (!same) {
        flush(prev);
        start = r;
      }
      prev = r;
    }
    flush(prev);
  }
  return out;
}

export function formatDate(iso: string) {
  return new Date(iso + (iso.length === 10 ? "T12:00:00" : "")).toLocaleDateString("nb-NO", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function todayIso() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
