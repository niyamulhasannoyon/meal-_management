import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fetchWithCache, invalidateCache, setCachedData } from '../cache';

describe('In-Memory Query Cache', () => {
  beforeEach(() => {
    invalidateCache();
  });

  it('fetches and caches result within TTL', async () => {
    const fetcher = vi.fn().mockResolvedValue({ status: 'ok' });

    const res1 = await fetchWithCache('test-key', fetcher, 5000);
    const res2 = await fetchWithCache('test-key', fetcher, 5000);

    expect(res1).toEqual({ status: 'ok' });
    expect(res2).toEqual({ status: 'ok' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('deduplicates concurrent in-flight requests', async () => {
    let callCount = 0;
    const slowFetcher = () =>
      new Promise((resolve) => {
        callCount++;
        setTimeout(() => resolve(`result-${callCount}`), 50);
      });

    const [r1, r2, r3] = await Promise.all([
      fetchWithCache('concurrent-key', slowFetcher, 5000),
      fetchWithCache('concurrent-key', slowFetcher, 5000),
      fetchWithCache('concurrent-key', slowFetcher, 5000),
    ]);

    expect(r1).toBe('result-1');
    expect(r2).toBe('result-1');
    expect(r3).toBe('result-1');
    expect(callCount).toBe(1);
  });

  it('invalidates cache by prefix', async () => {
    const fetcher1 = vi.fn().mockResolvedValue('data1');
    const fetcher2 = vi.fn().mockResolvedValue('data2');

    await fetchWithCache('meals_today', fetcher1, 5000);
    await fetchWithCache('dashboard_stats', fetcher2, 5000);

    invalidateCache('meals');

    await fetchWithCache('meals_today', fetcher1, 5000);
    await fetchWithCache('dashboard_stats', fetcher2, 5000);

    expect(fetcher1).toHaveBeenCalledTimes(2);
    expect(fetcher2).toHaveBeenCalledTimes(1);
  });
});
