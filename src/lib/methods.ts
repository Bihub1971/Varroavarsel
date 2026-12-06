// Count methods: which are percentages, and the CO2 adjustment.
import type { CountMethod } from "./types";

/**
 * CO2 (varroa tester) releases only about half of the mites (Danmarks Biavlerforening, varroa.dk): the value
 * is multiplied by this factor before it is compared with the limits. The raw value is stored unchanged.
 * Must equal private.colour_value in the database (tests/danish-thresholds.test.ts checks it).
 */
export const CO2_FACTOR = 2;

export const PERCENT_METHODS: readonly CountMethod[] = ["alcohol_wash", "sugar_roll", "co2"];

export const isPercentMethod = (m: CountMethod) => PERCENT_METHODS.includes(m);

/** The value compared with the limits (same as private.colour_value). */
export const colourValue = (method: CountMethod, value: number) => (method === "co2" ? value * CO2_FACTOR : value);
