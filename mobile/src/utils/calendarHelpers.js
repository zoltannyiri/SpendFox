import {
  CATEGORY_META,
  createDateWithClampedDay,
  formatDateIso,
  getMySharePriceInHuf,
  parseDateValue,
  startOfDay,
} from './subscriptionHelpers';

const HU_MONTH_NAMES = [
  'január',
  'február',
  'március',
  'április',
  'május',
  'június',
  'július',
  'augusztus',
  'szeptember',
  'október',
  'november',
  'december',
];

export const WEEKDAY_LABELS_HU = ['H', 'K', 'Sz', 'Cs', 'P', 'Szo', 'V'];
export const TRIAL_EVENT_COLOR = '#f97316';

export function formatMonthYearHu(year, monthIndex) {
  const normalized = new Date(year, monthIndex, 1);
  const monthName = HU_MONTH_NAMES[normalized.getMonth()] || '';

  return `${normalized.getFullYear()}. ${monthName}`;
}

export function getMonthGrid(year, monthIndex, today = startOfDay(new Date())) {
  const firstDayOfMonth = new Date(year, monthIndex, 1);
  const targetYear = firstDayOfMonth.getFullYear();
  const targetMonth = firstDayOfMonth.getMonth();
  const daysInMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
  const leadingDays = (firstDayOfMonth.getDay() + 6) % 7; // Monday = 0, Sunday = 6
  const totalCells = Math.max(35, Math.ceil((leadingDays + daysInMonth) / 7) * 7);
  const todayKey = formatDateIso(startOfDay(today));

  const cells = [];

  for (let i = 0; i < totalCells; i += 1) {
    const date = new Date(targetYear, targetMonth, 1 - leadingDays + i);
    const dateKey = formatDateIso(date);

    cells.push({
      date,
      dateKey,
      dayNumber: date.getDate(),
      isCurrentMonth: date.getFullYear() === targetYear && date.getMonth() === targetMonth,
      isToday: dateKey === todayKey,
    });
  }

  return cells;
}

function getDayDifferenceUtc(dateA, dateB) {
  const utcA = Date.UTC(dateA.getFullYear(), dateA.getMonth(), dateA.getDate());
  const utcB = Date.UTC(dateB.getFullYear(), dateB.getMonth(), dateB.getDate());

  return Math.round((utcA - utcB) / (24 * 60 * 60 * 1000));
}

function getBillingCandidatesForMonth(anchor, billingCycle, targetYear, targetMonth, daysInMonth) {
  const cycle = billingCycle || 'monthly';

  if (cycle === 'yearly') {
    if (anchor.getMonth() !== targetMonth) {
      return [];
    }

    return [createDateWithClampedDay(targetYear, targetMonth, anchor.getDate())];
  }

  if (cycle === 'weekly') {
    const monthStart = new Date(targetYear, targetMonth, 1);
    const diffDays = getDayDifferenceUtc(monthStart, anchor);
    const remainder = ((diffDays % 7) + 7) % 7;
    const firstDayOffset = remainder === 0 ? 0 : 7 - remainder;
    const candidates = [];

    for (let day = 1 + firstDayOffset; day <= daysInMonth; day += 7) {
      candidates.push(new Date(targetYear, targetMonth, day));
    }

    return candidates;
  }

  return [createDateWithClampedDay(targetYear, targetMonth, anchor.getDate())];
}

function compareEventsWithinDay(a, b) {
  if (a.eventType !== b.eventType) {
    return a.eventType === 'trial' ? -1 : 1;
  }

  const amountDiff = (b.amountHuf || 0) - (a.amountHuf || 0);
  if (amountDiff !== 0) {
    return amountDiff;
  }

  const plannedDiff = (b.plannedAmountHuf || 0) - (a.plannedAmountHuf || 0);
  if (plannedDiff !== 0) {
    return plannedDiff;
  }

  return String(a.subscription?.name || '').localeCompare(
    String(b.subscription?.name || ''),
    'hu'
  );
}

export function getSubscriptionOccurrencesInMonth(
  subscriptions = [],
  year,
  monthIndex,
  today = startOfDay(new Date())
) {
  const monthStart = new Date(year, monthIndex, 1);
  const targetYear = monthStart.getFullYear();
  const targetMonth = monthStart.getMonth();
  const daysInMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
  const monthEnd = new Date(targetYear, targetMonth, daysInMonth);
  const todayStart = startOfDay(today);

  const eventsByDate = {};
  let monthTotalHuf = 0;
  let remainingTotalHuf = 0;
  let billingCount = 0;
  let trialCount = 0;

  const pushEvent = (event) => {
    if (!eventsByDate[event.dateKey]) {
      eventsByDate[event.dateKey] = [];
    }
    eventsByDate[event.dateKey].push(event);
  };

  for (const item of subscriptions || []) {
    if (!item || item.is_active === false) {
      continue;
    }

    const myShareHuf = getMySharePriceInHuf(item);
    const categoryColor = CATEGORY_META[item.category]?.color || CATEGORY_META.other.color;

    const rawTrialEnd =
      item.trial_enabled && item.trial_end_date ? parseDateValue(item.trial_end_date) : null;
    const trialEndStart = rawTrialEnd ? startOfDay(rawTrialEnd) : null;

    if (trialEndStart && trialEndStart >= monthStart && trialEndStart <= monthEnd) {
      const trialDateKey = formatDateIso(trialEndStart);
      pushEvent({
        key: `${item.id ?? item.name}-trial-${trialDateKey}`,
        subscription: item,
        eventType: 'trial',
        date: trialEndStart,
        dateKey: trialDateKey,
        amountHuf: 0,
        plannedAmountHuf: myShareHuf,
        categoryColor: TRIAL_EVENT_COLOR,
      });
      trialCount += 1;
    }

    const rawAnchor = parseDateValue(item.next_billing_date || item.start_date);
    if (!rawAnchor) {
      continue;
    }

    const anchor = startOfDay(rawAnchor);
    const rawStartBound = parseDateValue(item.start_date);
    const startBound = rawStartBound ? startOfDay(rawStartBound) : null;

    const candidates = getBillingCandidatesForMonth(
      anchor,
      item.billing_cycle,
      targetYear,
      targetMonth,
      daysInMonth
    );

    for (const candidate of candidates) {
      if (candidate < monthStart || candidate > monthEnd) {
        continue;
      }

      if (startBound && candidate < startBound) {
        continue;
      }

      if (trialEndStart && candidate <= trialEndStart) {
        continue;
      }

      const dateKey = formatDateIso(candidate);
      pushEvent({
        key: `${item.id ?? item.name}-billing-${dateKey}`,
        subscription: item,
        eventType: 'billing',
        date: candidate,
        dateKey,
        amountHuf: myShareHuf,
        plannedAmountHuf: myShareHuf,
        categoryColor,
      });

      monthTotalHuf += myShareHuf;
      billingCount += 1;

      if (candidate >= todayStart) {
        remainingTotalHuf += myShareHuf;
      }
    }
  }

  const sortedDateKeys = Object.keys(eventsByDate).sort();
  const chronologicalEvents = [];

  for (const dateKey of sortedDateKeys) {
    eventsByDate[dateKey].sort(compareEventsWithinDay);
    chronologicalEvents.push(...eventsByDate[dateKey]);
  }

  const paidTotalHuf = Math.max(monthTotalHuf - remainingTotalHuf, 0);

  return {
    eventsByDate,
    chronologicalEvents,
    monthTotalHuf,
    remainingTotalHuf,
    paidTotalHuf,
    billingCount,
    trialCount,
  };
}

export function getDefaultSelectedDateKey(
  year,
  monthIndex,
  eventsByDate = {},
  today = startOfDay(new Date())
) {
  const monthStart = new Date(year, monthIndex, 1);
  const todayStart = startOfDay(today);

  if (
    monthStart.getFullYear() === todayStart.getFullYear() &&
    monthStart.getMonth() === todayStart.getMonth()
  ) {
    return formatDateIso(todayStart);
  }

  const activeDateKeys = Object.keys(eventsByDate || {})
    .filter((key) => Array.isArray(eventsByDate[key]) && eventsByDate[key].length > 0)
    .sort();

  if (activeDateKeys.length > 0) {
    return activeDateKeys[0];
  }

  return formatDateIso(monthStart);
}
