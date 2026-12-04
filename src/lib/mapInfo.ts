// Info box on the map, so new visitors do not think an almost empty map is broken.

export type MapInfoKind = "offseason" | "sparse";

/** Fewer coloured cells than this in the selected period shows the "the map fills up" box. */
export const SPARSE_BELOW = 10;
/** Months (1-12) outside the mite season, when "now" shows little or nothing. */
export const OFF_SEASON_MONTHS = [11, 12, 1, 2, 3, 4];

/**
 * Which box to show, or null. Off season with "now" selected wins over "sparse".
 * `coloured` is the number of cells with a colour in what the map shows (null while loading).
 */
export function mapInfoKind(opts: { mites: boolean; now: boolean; today: string; coloured: number | null }): MapInfoKind | null {
  const month = Number(opts.today.slice(5, 7));
  if (opts.mites && opts.now && OFF_SEASON_MONTHS.includes(month)) return "offseason";
  if (opts.coloured !== null && opts.coloured < SPARSE_BELOW) return "sparse";
  return null;
}

const key = (kind: MapInfoKind) => `varroavarsel.mapInfo.${kind}.closed`;

/** localStorage can throw (private mode, blocked storage): then the box is just shown again next time. */
export function isInfoClosed(kind: MapInfoKind, storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage): boolean {
  try {
    return storage?.getItem(key(kind)) === "1";
  } catch {
    return false;
  }
}

export function closeInfo(kind: MapInfoKind, storage: Pick<Storage, "setItem"> | undefined = globalThis.localStorage): void {
  try {
    storage?.setItem(key(kind), "1");
  } catch {
    // ignore: the choice is only remembered when storage works
  }
}
