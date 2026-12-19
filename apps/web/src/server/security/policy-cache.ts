/**
 * Resilience for the middleware workspace-security-policy lookup.
 *
 * The lookup hits Postgres (via Hyperdrive) on every protected navigation;
 * a transient connection failure used to 503 the whole staff area — uploads
 * included — even though the policy had been read successfully seconds
 * earlier. This cache keeps the last good snapshot per session in the
 * isolate: fresh for FRESH_MS, then served stale-if-error for STALE_MS while
 * refreshes keep being attempted. With no snapshot at all, errors still
 * propagate and the caller fails closed.
 */

export const POLICY_FRESH_MS = 30_000;
export const POLICY_STALE_MS = 10 * 60_000;
const MAX_ENTRIES = 500;

type Entry<T> = { value: T; storedAt: number };

const cache = new Map<string, Entry<unknown>>();

export async function withPolicyCache<T>(
  key: string,
  load: () => Promise<T>,
  now: () => number = Date.now,
): Promise<T> {
  const hit = cache.get(key) as Entry<T> | undefined;
  if (hit && now() - hit.storedAt < POLICY_FRESH_MS) {
    return hit.value;
  }
  try {
    const value = await loadWithRetry(load);
    if (cache.size >= MAX_ENTRIES) {
      // Drop the oldest entry; Map preserves insertion order.
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    cache.delete(key);
    cache.set(key, { value, storedAt: now() });
    return value;
  } catch (error) {
    if (hit && now() - hit.storedAt < POLICY_STALE_MS) {
      console.warn(
        "[proxy] workspace security policy lookup failed; serving cached policy",
        error,
      );
      return hit.value;
    }
    throw error;
  }
}

/** One retry for transient connection drops (Hyperdrive/Postgres blips). */
async function loadWithRetry<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    await new Promise((resolve) => setTimeout(resolve, 150));
    try {
      return await load();
    } catch {
      throw error;
    }
  }
}

/** Test hook. */
export function clearPolicyCache() {
  cache.clear();
}
