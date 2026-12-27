jest.mock('react-native-mmkv', () => ({
  MMKV: jest.fn(),
}));

import {
  clearOfflineCache,
  formatCacheUpdatedAt,
  getCachedSubscriptions,
  getCachedSubscriptionsListPage,
  getSubscriptionsCacheKey,
  setCachedSubscriptions,
  setCachedSubscriptionsListPage,
} from '../src/utils/offlineCache';

function createFakeStore() {
  const map = new Map();

  return {
    getString: (key) => (map.has(key) ? map.get(key) : undefined),
    set: (key, value) => map.set(key, String(value)),
    delete: (key) => map.delete(key),
    getAllKeys: () => Array.from(map.keys()),
  };
}

describe('offlineCache', () => {
  test('writes and reads user-scoped subscription cache and isolates users', () => {
    const store = createFakeStore();

    setCachedSubscriptions(10, [{ id: 1, name: 'Netflix' }], { monthlyTotal: 3990 }, store);
    setCachedSubscriptions(20, [{ id: 2, name: 'Spotify' }], null, store);

    const user10 = getCachedSubscriptions(10, store);
    const user20 = getCachedSubscriptions(20, store);
    const user30 = getCachedSubscriptions(30, store);

    expect(user10.items).toEqual([{ id: 1, name: 'Netflix' }]);
    expect(user10.summary).toEqual({ monthlyTotal: 3990 });
    expect(typeof user10.updatedAt).toBe('string');

    expect(user20.items).toEqual([{ id: 2, name: 'Spotify' }]);
    expect(user30).toBeNull();
  });

  test('keeps paginated list-page cache separate from full subscriptions cache', () => {
    const store = createFakeStore();
    const fullItems = [
      { id: 1, name: 'A', is_active: true },
      { id: 2, name: 'B', is_active: false },
      { id: 3, name: 'C', is_active: true },
    ];

    setCachedSubscriptions(10, fullItems, null, store);

    // Falls back to active items from full cache before list-page cache exists
    const fallbackList = getCachedSubscriptionsListPage(10, store);
    expect(fallbackList.items.map((item) => item.id)).toEqual([1, 3]);

    // Saving a paginated list page must NOT overwrite full cache
    setCachedSubscriptionsListPage(10, [{ id: 1, name: 'A', is_active: true }], { monthlyTotal: 1000 }, store);
    expect(getCachedSubscriptions(10, store).items).toHaveLength(3);
    expect(getCachedSubscriptionsListPage(10, store).items).toHaveLength(1);
    expect(getCachedSubscriptionsListPage(10, store).summary).toEqual({ monthlyTotal: 1000 });
  });

  test('returns null safely on corrupted JSON', () => {
    const store = createFakeStore();
    store.set(getSubscriptionsCacheKey(10), '{broken-json');

    expect(getCachedSubscriptions(10, store)).toBeNull();
  });

  test('clearOfflineCache clears targeted user cache or all cache:v1:* keys without touching unrelated keys', () => {
    const store = createFakeStore();
    store.set('userToken', 'secret-token');
    setCachedSubscriptions(10, [{ id: 1 }], null, store);
    setCachedSubscriptions(20, [{ id: 2 }], null, store);

    clearOfflineCache(10, store);
    expect(getCachedSubscriptions(10, store)).toBeNull();
    expect(getCachedSubscriptions(20, store).items).toEqual([{ id: 2 }]);
    expect(store.getString('userToken')).toBe('secret-token');

    clearOfflineCache(null, store);
    expect(getCachedSubscriptions(20, store)).toBeNull();
    expect(store.getString('userToken')).toBe('secret-token');
  });

  test('formatCacheUpdatedAt formats today and earlier dates cleanly in Hungarian', () => {
    const now = new Date(2026, 11, 27, 16, 0, 0);
    const sameDay = new Date(2026, 11, 27, 14, 25, 0).toISOString();
    const earlierDay = new Date(2026, 11, 20, 9, 5, 0).toISOString();

    expect(formatCacheUpdatedAt(sameDay, now)).toBe('ma 14:25');
    expect(formatCacheUpdatedAt(earlierDay, now)).toContain('09:05');
    expect(formatCacheUpdatedAt(earlierDay, now)).not.toContain('ma ');
    expect(formatCacheUpdatedAt(null, now)).toBe('');
    expect(formatCacheUpdatedAt('invalid-date', now)).toBe('');
  });
});
