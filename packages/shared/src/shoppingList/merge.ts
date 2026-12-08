import { foldText } from '../text.ts';
import {
  normalizeShoppingItemName,
  splitTrailingParenthetical,
} from './categorize.ts';

export interface QuantityTerm {
  amount: number;
  /** Lowercased, trimmed. */
  unit: string | null;
}

export interface ParsedShoppingItemName {
  /** Name without the quantity, trimmed, original casing. */
  base: string;
  /** null when no quantity parsed. */
  terms: QuantityTerm[] | null;
}

export interface MergeableShoppingItem {
  id: number | string;
  name: string;
  checked?: boolean;
  deleted?: boolean;
}

export interface ShoppingListMergePlan<T extends { name: string }> {
  /** One per touched existing item, final name. */
  updates: Array<{ id: number | string; name: string }>;
  /** Incoming items to insert, name possibly merged within the batch. */
  creates: T[];
  /** Incoming items folded into another item. */
  mergedCount: number;
}

/** Matches the shopping_list_items.name column; a merge that would pass it adds a separate item instead. */
export const SHOPPING_ITEM_NAME_MAX_LENGTH = 300;

const TERM_PATTERN = /^(\d+(?:\.\d+)?)\s*([\p{L}.]+)?$/u;
// parseQuantity collapses whitespace to single spaces first, so ' ?' and ' ' match what \s* and \s+ did without CodeQL's polynomial backtracking.
const LEADING_PATTERN = /^(\d+(?:\.\d+)?) ?(g|kg|ml|l|tsp|tbsp|oz|lb)? (.+)$/i;
const TRAILING_PATTERN = /^(.+) (\d+(?:\.\d+)?) ?(\p{L}+)?$/u;

function toTerm(amount: string, unit: string | undefined): QuantityTerm {
  return { amount: Number(amount), unit: unit ? unit.trim().toLowerCase() : null };
}

/** Read "Name (300 g + 2)", "2 onions", "200g flour" or "Onions 200 g". */
export function parseQuantity(name: string): ParsedShoppingItemName {
  const value = name.trim().replace(/\s+/g, ' ');

  const split = splitTrailingParenthetical(value);
  if (split) {
    const terms: QuantityTerm[] = [];
    for (const part of split.inner.split('+')) {
      const match = part.trim().match(TERM_PATTERN);
      if (!match) {
        return { base: value, terms: null };
      }
      terms.push(toTerm(match[1], match[2]));
    }
    return { base: split.base.trim(), terms };
  }

  const leading = value.match(LEADING_PATTERN);
  if (leading) {
    return { base: leading[3].trim(), terms: [toTerm(leading[1], leading[2])] };
  }

  const trailing = value.match(TRAILING_PATTERN);
  if (trailing) {
    return { base: trailing[1].trim(), terms: [toTerm(trailing[2], trailing[3])] };
  }

  return { base: value, terms: null };
}

/** Matching key: quantity dropped, folded, last word de-pluralised. */
export function mergeKey(name: string): string {
  let key = foldText(normalizeShoppingItemName(parseQuantity(name).base));
  // Applied to singular and plural alike so both reach one stem: berries/berry → berry, pies/pie → py, tomatoes/tomato → tomato.
  if (key.endsWith('s') && !key.endsWith('ss')) key = key.slice(0, -1);
  if (key.endsWith('ie')) return `${key.slice(0, -2)}y`;
  if (key.endsWith('oe')) return key.slice(0, -1);
  return key;
}

function formatTerms(terms: QuantityTerm[]): string {
  return terms
    .map(({ amount, unit }) => {
      const rounded = String(Math.round(amount * 100) / 100);
      return unit ? `${rounded} ${unit}` : rounded;
    })
    .join(' + ');
}

/** Merge two names already matched by mergeKey. Same units add; others join. */
export function mergeItemNames(existing: string, incoming: string): string {
  const incomingTerms = parseQuantity(incoming).terms;
  if (!incomingTerms) {
    return existing;
  }

  const parsed = parseQuantity(existing);
  if (!parsed.terms) {
    return `${existing.trim()} (${formatTerms(incomingTerms)})`;
  }

  const terms = parsed.terms.map((term) => ({ ...term }));
  for (const term of incomingTerms) {
    const same = terms.find((candidate) => candidate.unit === term.unit);
    if (same) {
      same.amount += term.amount;
    } else {
      terms.push({ ...term });
    }
  }
  return `${parsed.base} (${formatTerms(terms)})`;
}

/** Plan which existing items to rename and which incoming items to create. Inputs are not mutated. */
export function planShoppingListMerge<T extends { name: string }>(
  existing: readonly MergeableShoppingItem[],
  incoming: readonly T[],
): ShoppingListMergePlan<T> {
  const targetByKey = new Map<string, MergeableShoppingItem>();
  for (const item of existing) {
    if (item.checked || item.deleted) continue;
    const key = mergeKey(item.name);
    if (key && !targetByKey.has(key)) {
      targetByKey.set(key, item);
    }
  }

  const workingNames = new Map<MergeableShoppingItem, string>();
  const createByKey = new Map<string, { name: string }>();
  const creates: T[] = [];
  let mergedCount = 0;

  for (const item of incoming) {
    const key = mergeKey(item.name);
    const target = key ? targetByKey.get(key) : undefined;
    if (target) {
      const merged = mergeItemNames(workingNames.get(target) ?? target.name, item.name);
      if (merged.length <= SHOPPING_ITEM_NAME_MAX_LENGTH) {
        workingNames.set(target, merged);
        mergedCount++;
        continue;
      }
    }

    const pending = key ? createByKey.get(key) : undefined;
    if (pending) {
      const merged = mergeItemNames(pending.name, item.name);
      if (merged.length <= SHOPPING_ITEM_NAME_MAX_LENGTH) {
        pending.name = merged;
        mergedCount++;
        continue;
      }
    }

    const copy = { ...item };
    creates.push(copy);
    if (key && !createByKey.has(key)) {
      createByKey.set(key, copy);
    }
  }

  const updates = [...workingNames]
    .filter(([target, name]) => name !== target.name)
    .map(([target, name]) => ({ id: target.id, name }));

  return { updates, creates, mergedCount };
}
