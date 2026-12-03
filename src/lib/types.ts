export type CellStatus = "green" | "orange" | "red" | "insufficient";

export type PublicCell = {
  h3_cell: string;
  status: Exclude<CellStatus, "insufficient">;
  reporters: "3+" | "5+" | "10+";
  reinvasion_flag: boolean;
  updated_at: string;
};

export type Apiary = {
  id: string;
  name: string | null;
  lat: number;
  lng: number;
  h3_cell: string;
  country: "NO" | "DK";
  colony_count: number | null;
  created_at: string;
};

export type CountMethod = "natural_drop" | "alcohol_wash" | "sugar_roll" | "treatment_drop";

export type TreatmentMethod =
  | "formic"
  | "oxalic_drip"
  | "oxalic_sublimation"
  | "thymol"
  | "lactic"
  | "brood_break"
  | "drone_brood_removal"
  | "other";

export type Threshold = {
  country: "NO" | "DK";
  method: Exclude<CountMethod, "treatment_drop">;
  month: number;
  green_below: number;
  red_above: number;
};
