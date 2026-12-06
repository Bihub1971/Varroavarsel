export type CellStatus = "green" | "orange" | "red" | "insufficient";

export type PublicCell = {
  h3_cell: string;
  status: Exclude<CellStatus, "insufficient">;
  reporters: "3+" | "5+" | "10+" | "few"; // "few": a ~45 km cell shown because everyone there opted in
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
  management: ApiaryManagement;
  show_sparse?: boolean;
  show_sparse_consented_at?: string | null;
  created_at: string;
};

export type ApiaryManagement = "treated" | "treatment_free";

export type CountMethod = "natural_drop" | "alcohol_wash" | "sugar_roll" | "co2" | "treatment_drop";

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
  /** Optional ISO week range within the month (Denmark: natural drop only in weeks 24-26). */
  week_from?: number | null;
  week_to?: number | null;
};

export type LossSign =
  | "dead_bees_head_in_cells"
  | "empty_hive_few_bees"
  | "deformed_wings"
  | "dysentery"
  | "mites_on_bottom"
  | "stores_left";

export type LossCause = "varroa_virus" | "starvation" | "nosema" | "queen" | "robbing" | "weather" | "unknown" | "other";

export type ColonyLoss = {
  id: string;
  apiary_id: string;
  season: string;
  period: "autumn" | "winter";
  colonies_start: number;
  colonies_wintered_as_nucs: number;
  lost_dead_or_empty: number;
  lost_queen_problems: number;
  lost_natural_disaster: number;
  merged: number;
  suspected_causes: LossCause[];
  signs: LossSign[];
  note: string | null;
};

export type PublicLossCell = {
  h3_cell: string;
  status: "green" | "orange" | "red";
  loss_pct: number;
  reporters: "3+" | "5+" | "10+";
  varroa_share_pct: number;
};
