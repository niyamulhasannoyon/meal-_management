/**
 * In-memory client-side cache with TTL and promise deduplication.
 * Eliminates redundant network queries during route switching and component mounts.
 */

interface CacheEntry<T> {
  data: T;
  expiry: number;
}

const cacheStore = new Map<string, CacheEntry<any>>();
const inFlightPromises = new Map<string, Promise<any>>();

const DEFAULT_TTL_MS = 30_000; // 30 seconds

/**
 * Fetch data with cache-first and in-flight promise deduplication.
 */
export async function fetchWithCache<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttlMs: number = DEFAULT_TTL_MS
): Promise<T> {
  const now = Date.now();
  const cached = cacheStore.get(key);

  if (cached && cached.expiry > now) {
    return cached.data as T;
  }

  // Deduplicate concurrent in-flight requests for the same key
  const existingPromise = inFlightPromises.get(key);
  if (existingPromise) {
    return existingPromise as Promise<T>;
  }

  const promise = fetcher()
    .then((result) => {
      cacheStore.set(key, {
        data: result,
        expiry: Date.now() + ttlMs,
      });
      inFlightPromises.delete(key);
      return result;
    })
    .catch((err) => {
      inFlightPromises.delete(key);
      throw err;
    });

  inFlightPromises.set(key, promise);
  return promise;
}

/**
 * Invalidate cache entries by prefix or exact key.
 * Example: invalidateCache("meals"), invalidateCache() for all
 */
export function invalidateCache(prefix?: string) {
  if (!prefix) {
    cacheStore.clear();
    return;
  }
  cacheStore.forEach((_, key) => {
    if (key.startsWith(prefix)) {
      cacheStore.delete(key);
    }
  });
}

/**
 * Manually set or update cached data.
 */
export function setCachedData<T>(key: string, data: T, ttlMs: number = DEFAULT_TTL_MS) {
  cacheStore.set(key, {
    data,
    expiry: Date.now() + ttlMs,
  });
}
