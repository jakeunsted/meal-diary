/**
 * The iOS share extension opens `mealdiary://dataUrl=<key>`, which is not a route.
 * Send it to recipe create, where the shared post is picked up (see `useShareIntentContext`).
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  return path.includes('dataUrl=') ? '/recipes/create' : path;
}
