export const CATEGORY_META = {
  streaming: { label: 'Streaming', color: '#0ca9f2' },
  work: { label: 'Munka', color: '#111111' },
  'ai-tool': { label: 'AI tool', color: '#7c3aed' },
  hosting: { label: 'Tárhely', color: '#f97316' },
  mobile: { label: 'Mobil', color: '#10b981' },
  bank: { label: 'Bank', color: '#64748b' },
  gaming: { label: 'Játék', color: '#ef4444' },
  other: { label: 'Egyéb', color: '#f59e0b' },
};

const BRAND_DOMAINS = {
  netflix: 'netflix.com',
  spotify: 'spotify.com',
  disney: 'disneyplus.com',
  disneyplus: 'disneyplus.com',
  youtube: 'youtube.com',
  hbo: 'max.com',
  max: 'max.com',
  skyshowtime: 'skyshowtime.com',
  facebook: 'facebook.com',
  twitter: 'x.com',
  instagram: 'instagram.com',
  github: 'github.com',
  openai: 'openai.com',
  chatgpt: 'openai.com',
  google: 'google.com',
  apple: 'apple.com',
  icloud: 'apple.com',
  microsoft: 'microsoft.com',
  steam: 'steampowered.com',
  nordvpn: 'nordvpn.com',
  expressvpn: 'expressvpn.com',
  surfshark: 'surfshark.com',
};

export function parseDateValue(value) {
  if (!value) {
    return null;
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  if (typeof value === 'object' && typeof value._seconds === 'number') {
    return new Date(value._seconds * 1000);
  }

  if (typeof value === 'string') {
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);

    if (match) {
      const [, year, month, day] = match;
      return new Date(Number(year), Number(month) - 1, Number(day));
    }
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

export function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function createDateWithClampedDay(year, month, day) {
  const lastDayOfMonth = new Date(year, month + 1, 0).getDate();

  return new Date(year, month, Math.min(day, lastDayOfMonth));
}

export function addBillingCycle(date, billingCycle) {
  if (billingCycle === 'weekly') {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 7);
  }

  if (billingCycle === 'yearly') {
    return createDateWithClampedDay(date.getFullYear() + 1, date.getMonth(), date.getDate());
  }

  return createDateWithClampedDay(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

/**
 * Calculates the next upcoming billing date using `candidate < today`
 * (consistent with backend subscriptionReminderService.js so today's payment stays upcoming).
 */
export function getNextBillingDate(item, today = startOfDay(new Date())) {
  if (!item) {
    return null;
  }

  const sourceDate = parseDateValue(item.next_billing_date || item.start_date);

  if (!sourceDate) {
    return null;
  }

  const todayStart = startOfDay(today);
  const source = startOfDay(sourceDate);
  let candidate = source;
  const originalDay = source.getDate();

  if (candidate < todayStart) {
    if (item.billing_cycle === 'monthly') {
      let iteration = 0;

      while (candidate < todayStart) {
        iteration += 1;
        candidate = createDateWithClampedDay(
          source.getFullYear(),
          source.getMonth() + iteration,
          originalDay
        );
      }

      return candidate;
    }

    if (item.billing_cycle === 'yearly') {
      let iteration = 0;

      while (candidate < todayStart) {
        iteration += 1;
        candidate = createDateWithClampedDay(
          source.getFullYear() + iteration,
          source.getMonth(),
          originalDay
        );
      }

      return candidate;
    }

    if (item.billing_cycle === 'weekly') {
      while (candidate < todayStart) {
        candidate = new Date(
          candidate.getFullYear(),
          candidate.getMonth(),
          candidate.getDate() + 7
        );
      }

      return candidate;
    }
  }

  return candidate >= todayStart ? candidate : null;
}

export function getTrialEndDate(item, today = startOfDay(new Date())) {
  if (!item?.trial_enabled || !item?.trial_end_date) {
    return null;
  }

  const parsedTrialEndDate = parseDateValue(item.trial_end_date);

  if (!parsedTrialEndDate) {
    return null;
  }

  const trialEndDate = startOfDay(parsedTrialEndDate);
  const todayStart = startOfDay(today);

  return trialEndDate >= todayStart ? trialEndDate : null;
}

export function getDaysUntil(date, today = startOfDay(new Date())) {
  const parsed = parseDateValue(date);

  if (!parsed) {
    return null;
  }

  const targetStart = startOfDay(parsed);
  const todayStart = startOfDay(today);
  const msPerDay = 24 * 60 * 60 * 1000;

  return Math.round((targetStart.getTime() - todayStart.getTime()) / msPerDay);
}

export function formatDateShort(value) {
  const date = parseDateValue(value);

  if (!date) {
    return '-';
  }

  return date.toLocaleDateString('hu-HU', {
    day: '2-digit',
    month: 'short',
  });
}

export function formatDateIso(value) {
  const date = parseDateValue(value);

  if (!date) {
    return '';
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

export function isSubscriptionOwner(item, currentUserId) {
  if (!currentUserId) {
    return true;
  }

  const ownerId = item?.owner_user_id ?? item?.user_id;

  if (ownerId === undefined || ownerId === null || ownerId === '') {
    return true;
  }

  return String(ownerId) === String(currentUserId);
}

export function getFullPriceInHuf(item) {
  if (!item) {
    return 0;
  }

  if (item.price_huf !== undefined && item.price_huf !== null && item.price_huf !== '') {
    const convertedPrice = Number(item.price_huf);

    if (!Number.isNaN(convertedPrice)) {
      return convertedPrice;
    }
  }

  if ((item.currency || 'HUF').toUpperCase() === 'HUF') {
    return Number(item.price) || 0;
  }

  return 0;
}

export function getSharedParticipantCount(item) {
  if (!item) {
    return 1;
  }

  const explicitCount = Number(
    item.accepted_participant_count ??
      item.participant_count ??
      item.shared_participant_count
  );

  if (!Number.isNaN(explicitCount) && explicitCount > 0) {
    return explicitCount;
  }

  if (Array.isArray(item.participants) && item.participants.length > 0) {
    return item.participants.filter(
      (participant) => participant.status === 'accepted' || participant.is_owner
    ).length;
  }

  return item.is_shared ? 2 : 1;
}

export function getMySharePriceInHuf(item) {
  if (!item) {
    return 0;
  }

  const rawShare = item.my_share_price_huf ?? item.share_price_huf;

  if (rawShare !== undefined && rawShare !== null && rawShare !== '') {
    const sharePrice = Number(rawShare);

    if (!Number.isNaN(sharePrice) && sharePrice >= 0) {
      return sharePrice;
    }
  }

  if (item.is_shared) {
    return getFullPriceInHuf(item) / Math.max(getSharedParticipantCount(item), 1);
  }

  return getFullPriceInHuf(item);
}

export function toMonthlyAmount(amount, billingCycle) {
  const numeric = Number(amount) || 0;

  if (billingCycle === 'yearly') {
    return numeric / 12;
  }

  if (billingCycle === 'weekly') {
    return numeric * 4;
  }

  return numeric;
}

export function toYearlyAmount(amount, billingCycle) {
  const numeric = Number(amount) || 0;

  if (billingCycle === 'monthly') {
    return numeric * 12;
  }

  if (billingCycle === 'weekly') {
    return numeric * 52;
  }

  return numeric;
}

export function getMyMonthlyShareInHuf(item) {
  return toMonthlyAmount(getMySharePriceInHuf(item), item?.billing_cycle);
}

export function computeDashboardSummary(items = [], currentUserId = null) {
  return (items || []).reduce(
    (summary, item) => {
      if (item?.is_active === false) {
        const cancelledMonthly = toMonthlyAmount(getMySharePriceInHuf(item), item?.billing_cycle);
        const cancelledMonthlySavings = summary.cancelledMonthlySavings + cancelledMonthly;

        return {
          ...summary,
          inactiveCount: summary.inactiveCount + 1,
          cancelledMonthlySavings,
          cancelledYearlySavings: cancelledMonthlySavings * 12,
        };
      }

      const fullMonthly = toMonthlyAmount(getFullPriceInHuf(item), item?.billing_cycle);
      const myShareMonthly = toMonthlyAmount(getMySharePriceInHuf(item), item?.billing_cycle);
      const isShared = Boolean(item?.is_shared);
      const isOwner = isSubscriptionOwner(item, currentUserId);
      const itemSavingsMonthly = isShared ? Math.max(fullMonthly - myShareMonthly, 0) : 0;
      const itemIncomingMonthly = isShared && isOwner ? itemSavingsMonthly : 0;
      const itemGrossMonthly = isOwner ? myShareMonthly + itemIncomingMonthly : myShareMonthly;

      const categoryCode = item?.category || 'other';
      const prevCategoryTotal = summary.categoryTotals[categoryCode] || 0;

      const netMonthlyTotal = summary.netMonthlyTotal + myShareMonthly;
      const grossMonthlyTotal = summary.grossMonthlyTotal + itemGrossMonthly;
      const incomingMonthlyTotal = summary.incomingMonthlyTotal + itemIncomingMonthly;
      const sharedSavingsMonthly = summary.sharedSavingsMonthly + itemSavingsMonthly;

      return {
        ...summary,
        activeCount: summary.activeCount + 1,
        inactiveCount: summary.inactiveCount,
        netMonthlyTotal,
        netYearlyTotal: netMonthlyTotal * 12,
        grossMonthlyTotal,
        incomingMonthlyTotal,
        sharedSavingsMonthly,
        sharedSavingsYearly: sharedSavingsMonthly * 12,
        hasSharedSubscriptions: summary.hasSharedSubscriptions || isShared,
        categoryTotals: {
          ...summary.categoryTotals,
          [categoryCode]: prevCategoryTotal + myShareMonthly,
        },
      };
    },
    {
      activeCount: 0,
      inactiveCount: 0,
      netMonthlyTotal: 0,
      netYearlyTotal: 0,
      grossMonthlyTotal: 0,
      incomingMonthlyTotal: 0,
      sharedSavingsMonthly: 0,
      sharedSavingsYearly: 0,
      cancelledMonthlySavings: 0,
      cancelledYearlySavings: 0,
      hasSharedSubscriptions: false,
      categoryTotals: {},
    }
  );
}

function getPriceHistoryEntryHuf(entry) {
  if (!entry) {
    return 0;
  }

  if (entry.price_huf !== undefined && entry.price_huf !== null && entry.price_huf !== '') {
    const huf = Number(entry.price_huf);

    if (!Number.isNaN(huf)) {
      return huf;
    }
  }

  return Number(entry.price) || 0;
}

export function computePriceHistoryStats(priceHistory = []) {
  if (!Array.isArray(priceHistory) || priceHistory.length < 2) {
    return null;
  }

  const chronological = priceHistory
    .map((entry, index) => ({
      ...entry,
      _index: index,
      _time: parseDateValue(entry?.changed_at)?.getTime() ?? index,
      priceHuf: getPriceHistoryEntryHuf(entry),
    }))
    .sort((a, b) => (a._time !== b._time ? a._time - b._time : a._index - b._index));

  const firstEntry = chronological[0];
  const latestEntry = chronological[chronological.length - 1];
  const diffHuf = latestEntry.priceHuf - firstEntry.priceHuf;
  const percentChange =
    firstEntry.priceHuf > 0
      ? Math.round((diffHuf / firstEntry.priceHuf) * 100)
      : diffHuf > 0
        ? 100
        : 0;

  const entriesWithDelta = chronological.map((entry, index) => {
    const prev = index > 0 ? chronological[index - 1] : null;
    const deltaHuf = prev ? entry.priceHuf - prev.priceHuf : null;

    return {
      price: Number(entry.price) || 0,
      currency: String(entry.currency || 'HUF').toUpperCase(),
      price_huf: entry.priceHuf,
      changed_at: entry.changed_at,
      deltaHuf,
      isInitial: index === 0,
    };
  });

  return {
    firstEntry: entriesWithDelta[0],
    latestEntry: entriesWithDelta[entriesWithDelta.length - 1],
    diffHuf,
    percentChange,
    entriesNewestFirst: [...entriesWithDelta].reverse(),
  };
}

export function computeBudgetProgress(netMonthlyTotal, monthlyBudgetHuf) {
  const numericBudget = Number(monthlyBudgetHuf);

  if (!monthlyBudgetHuf || !Number.isFinite(numericBudget) || numericBudget <= 0) {
    return null;
  }

  const budgetHuf = Math.round(numericBudget);
  const spentHuf = Math.max(Math.round(Number(netMonthlyTotal) || 0), 0);
  const rawPercent = Math.round((spentHuf / budgetHuf) * 100);
  const clampedPercent = Math.min(Math.max(rawPercent, 0), 100);
  const remainingHuf = Math.max(budgetHuf - spentHuf, 0);
  const overByHuf = Math.max(spentHuf - budgetHuf, 0);

  let status = 'ok';
  if (spentHuf > budgetHuf) {
    status = 'exceeded';
  } else if (rawPercent >= 80) {
    status = 'warning';
  }

  return {
    budgetHuf,
    spentHuf,
    rawPercent,
    clampedPercent,
    remainingHuf,
    overByHuf,
    status,
  };
}

export function getCategoryLabel(code) {
  return CATEGORY_META[code]?.label || code || 'Egyéb';
}

export function getBillingCycleLabel(cycle) {
  if (cycle === 'yearly') {
    return 'Éves';
  }

  if (cycle === 'weekly') {
    return 'Heti';
  }

  return 'Havi';
}

export function formatMoney(value, currency = 'HUF') {
  const amount = Number(value) || 0;
  const normalizedCurrency = String(currency || 'HUF').toUpperCase();

  if (normalizedCurrency === 'HUF') {
    return `${Math.round(amount).toLocaleString('hu-HU')} Ft`;
  }

  return `${amount.toLocaleString('hu-HU')} ${normalizedCurrency}`;
}

function normalizeBrandName(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\+/g, ' plus ')
    .replace(/[^\w\s.-]/g, ' ')
    .replace(/\s+/g, '');
}

export function resolveSubscriptionLogoUrl(itemOrName) {
  if (itemOrName && typeof itemOrName === 'object') {
    if (itemOrName.logo_url) {
      return itemOrName.logo_url;
    }

    return resolveSubscriptionLogoUrl(itemOrName.name);
  }

  const normalizedName = normalizeBrandName(itemOrName);

  if (!normalizedName) {
    return null;
  }

  const matchingBrand = Object.keys(BRAND_DOMAINS)
    .sort((a, b) => b.length - a.length)
    .find((brandName) => normalizedName.includes(normalizeBrandName(brandName)));
  const domain = matchingBrand ? BRAND_DOMAINS[matchingBrand] : null;

  return domain
    ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`
    : null;
}
