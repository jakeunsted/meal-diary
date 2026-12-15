/** Fill my week: draft and shuffle share these shapes. Applying goes through the normal diary sync. */

/** Fewer suitable recipes than this → `422 { code: 'not_enough_recipes' }`. */
export const FILL_WEEK_MIN_CANDIDATES = 3;

/** Why a target slot got no entry, or why a model pick was dropped. */
export const FILL_WEEK_SKIP_CODES = [
  'not_picked',
  'unknown_recipe',
  'repeat',
  'clash',
  'slot_not_empty',
] as const;

export type FillWeekSkipCode = (typeof FILL_WEEK_SKIP_CODES)[number];

export interface FillWeekRequest {
  week_start_date: string;
  /** Only these meal slots. Omitted = every slot. */
  meal_slot_ids?: number[];
  /** Days (1 = Monday) that want quick recipes. Draft only. */
  quick_days?: number[];
}

export interface FillWeekEntry {
  day_of_week: number;
  meal_slot_id: number;
  recipe_id: number;
  recipe_name: string;
  /** The slot's current eaters, unchanged. null = everyone. */
  eater_ids: number[] | null;
  /** Short reason from the model; null for shuffle. */
  reason: string | null;
}

export interface FillWeekSkip {
  day_of_week: number;
  meal_slot_id: number;
  code: FillWeekSkipCode;
}

export interface FillWeekDraft {
  entries: FillWeekEntry[];
  skipped: FillWeekSkip[];
}
