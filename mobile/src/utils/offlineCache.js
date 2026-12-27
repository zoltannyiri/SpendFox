import { MMKV } from 'react-native-mmkv';
import { formatDateShort, parseDateValue } from './subscriptionHelpers';

const CACHE_PREFIX = 'cache:v1:';
let defaultStorageInstance = null;

function getDefaultStorage() {
  if (!defaultStorageInstance) {
    defaultStorageInstance = new MMKV();
  }

  return defaultStorageInstance;
}

export function getSubscriptionsCacheKey(userId) {
  return `${CACHE_PREFIX}user:${String(userId)}:subscriptions`;
}

export function getSubscriptionsListPageCacheKey(userId) {
  return `${CACHE_PREFIX}user:${String(userId)}:subscriptions_list_active`;
}

function readJsonCache(key, store = getDefaultStorage()) {
  try {
    const raw = store.getString(key);

    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw);

    if (!parsed || !Array.isArray(parsed.items)) {
      return null;
    }

    return {
      items: parsed.items,
      summary: parsed.summary ?? null,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
    };
  } catch {
    return null;
  }
}

function writeJsonCache(key, items, summary = null, store = getDefaultStorage()) {
  try {
    const payload = {
      items: Array.isArray(items) ? items : [],
      summary: summary ?? null,
      updatedAt: new Date().toISOString(),
    };

    store.set(key, JSON.stringify(payload));

    return payload;
  } catch {
    return null;
  }
}

export function getCachedSubscriptions(userId, store = getDefaultStorage()) {
  if (userId === undefined || userId === null || String(userId).trim() === '') {
    return null;
  }

  return readJsonCache(getSubscriptionsCacheKey(userId), store);
}

export function setCachedSubscriptions(userId, items, summary = null, store = getDefaultStorage()) {
  if (userId === undefined || userId === null || String(userId).trim() === '') {
    return null;
  }

  return writeJsonCache(getSubscriptionsCacheKey(userId), items, summary, store);
}

export function getCachedSubscriptionsListPage(userId, store = getDefaultStorage()) {
  if (userId === undefined || userId === null || String(userId).trim() === '') {
    return null;
  }

  const listPageCache = readJsonCache(getSubscriptionsListPageCacheKey(userId), store);

  if (listPageCache) {
    return listPageCache;
  }

  const fullCache = getCachedSubscriptions(userId, store);

  if (!fullCache) {
    return null;
  }

  return {
    items: fullCache.items.filter((item) => item?.is_active !== false),
    summary: fullCache.summary ?? null,
    updatedAt: fullCache.updatedAt,
  };
}

export function setCachedSubscriptionsListPage(
  userId,
  items,
  summary = null,
  store = getDefaultStorage()
) {
  if (userId === undefined || userId === null || String(userId).trim() === '') {
    return null;
  }

  return writeJsonCache(getSubscriptionsListPageCacheKey(userId), items, summary, store);
}

export function clearOfflineCache(userId = null, store = getDefaultStorage()) {
  try {
    const allKeys = typeof store.getAllKeys === 'function' ? store.getAllKeys() : [];

    if (userId !== undefined && userId !== null && String(userId).trim() !== '') {
      const userPrefix = `${CACHE_PREFIX}user:${String(userId)}:`;
      const keysToDelete = new Set([
        getSubscriptionsCacheKey(userId),
        getSubscriptionsListPageCacheKey(userId),
        ...allKeys.filter((key) => typeof key === 'string' && key.startsWith(userPrefix)),
      ]);

      keysToDelete.forEach((key) => store.delete(key));
      return;
    }

    allKeys
      .filter((key) => typeof key === 'string' && key.startsWith(CACHE_PREFIX))
      .forEach((key) => store.delete(key));
  } catch {
    // Ignore storage cleanup errors
  }
}

export function formatCacheUpdatedAt(isoString, now = new Date()) {
  const date = parseDateValue(isoString);

  if (!date) {
    return '';
  }

  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const timeLabel = `${hours}:${minutes}`;

  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (isToday) {
    return `ma ${timeLabel}`;
  }

  return `${formatDateShort(date)} ${timeLabel}`;
}
