/** null/undefined/[] → everyone; unknown ids dropped; nothing left → everyone. */
export function resolveEaters<T extends { id: number | string }>(
  eaterIds: readonly (number | string)[] | null | undefined,
  family: readonly T[],
): T[] {
  // ponytail: ids compared as strings so "3" from a query matches 3 from the DB.
  const wanted = new Set((eaterIds ?? []).map(String));
  const eaters = family.filter((member) => wanted.has(String(member.id)));
  return eaters.length ? eaters : [...family];
}

/** Sum of portions, rounded to 2 dp. [] → 0. */
export function servingsNeeded(eaters: readonly { portion: number }[]): number {
  const total = eaters.reduce((sum, eater) => sum + eater.portion, 0);
  return Math.round(total * 100) / 100;
}

/** quantity × needed ÷ portions, rounded to 1 dp. Unscaled when portions is null/undefined/≤0/non-finite or needed ≤ 0. */
export function scaleQuantity(
  quantity: number,
  needed: number,
  portions: number | null | undefined,
): number {
  if (portions == null || !Number.isFinite(portions) || portions <= 0 || needed <= 0) {
    return quantity;
  }
  return Math.round(((quantity * needed) / portions) * 10) / 10;
}
