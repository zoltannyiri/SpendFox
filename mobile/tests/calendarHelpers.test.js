import {
  formatMonthYearHu,
  getDefaultSelectedDateKey,
  getMonthGrid,
  getSubscriptionOccurrencesInMonth,
} from '../src/utils/calendarHelpers';

describe('calendarHelpers', () => {
  describe('formatMonthYearHu', () => {
    test('formats year and Hungarian month name cleanly', () => {
      expect(formatMonthYearHu(2026, 0)).toBe('2026. január');
      expect(formatMonthYearHu(2026, 11)).toBe('2026. december');
      expect(formatMonthYearHu(2026, 12)).toBe('2027. január');
    });
  });

  describe('getMonthGrid', () => {
    test('builds Monday-first 7-column grid with accurate isCurrentMonth and isToday flags', () => {
      // December 2026 starts on Tuesday (2026-12-01) -> 1 leading day (Nov 30, Monday)
      const today = new Date(2026, 11, 14); // 2026-12-14
      const cells = getMonthGrid(2026, 11, today);

      expect(cells.length % 7).toBe(0);
      expect([35, 42]).toContain(cells.length);

      // First cell is Monday 2026-11-30
      expect(cells[0].dateKey).toBe('2026-11-30');
      expect(cells[0].date.getDay()).toBe(1); // Monday
      expect(cells[0].isCurrentMonth).toBe(false);
      expect(cells[0].isToday).toBe(false);

      // Second cell is Tuesday 2026-12-01
      expect(cells[1].dateKey).toBe('2026-12-01');
      expect(cells[1].dayNumber).toBe(1);
      expect(cells[1].isCurrentMonth).toBe(true);

      // Today cell
      const todayCell = cells.find((c) => c.isToday);
      expect(todayCell).toBeDefined();
      expect(todayCell.dateKey).toBe('2026-12-14');
      expect(todayCell.isCurrentMonth).toBe(true);

      // Current month days count = 31
      expect(cells.filter((c) => c.isCurrentMonth)).toHaveLength(31);
    });
  });

  describe('getSubscriptionOccurrencesInMonth', () => {
    test('handles monthly month-end clamping (Jan 31 -> Feb 28 in non-leap year)', () => {
      const subs = [
        {
          id: 1,
          name: 'Netflix',
          price_huf: 3990,
          billing_cycle: 'monthly',
          category: 'streaming',
          start_date: '2026-01-31',
          next_billing_date: '2026-01-31',
          is_active: true,
        },
      ];

      const febData = getSubscriptionOccurrencesInMonth(subs, 2026, 1, new Date(2026, 1, 10));
      expect(febData.billingCount).toBe(1);
      expect(febData.eventsByDate['2026-02-28']).toHaveLength(1);
      expect(febData.monthTotalHuf).toBe(3990);
    });

    test('shows yearly subscription only in its matching month', () => {
      const subs = [
        {
          id: 2,
          name: 'Microsoft 365',
          price_huf: 36000,
          billing_cycle: 'yearly',
          category: 'work',
          start_date: '2025-05-15',
          next_billing_date: '2026-05-15',
          is_active: true,
        },
      ];

      const mayData = getSubscriptionOccurrencesInMonth(subs, 2026, 4, new Date(2026, 4, 1));
      const junData = getSubscriptionOccurrencesInMonth(subs, 2026, 5, new Date(2026, 4, 1));

      expect(mayData.billingCount).toBe(1);
      expect(mayData.eventsByDate['2026-05-15']).toHaveLength(1);
      expect(mayData.monthTotalHuf).toBe(36000);

      expect(junData.billingCount).toBe(0);
      expect(junData.monthTotalHuf).toBe(0);
    });

    test('returns all 4-5 occurrences for weekly subscriptions within a month', () => {
      const subs = [
        {
          id: 3,
          name: 'Weekly Box',
          price_huf: 1000,
          billing_cycle: 'weekly',
          category: 'other',
          start_date: '2026-11-05',
          next_billing_date: '2026-12-03', // Thursdays in Dec 2026: 3, 10, 17, 24, 31
          is_active: true,
        },
      ];

      const decData = getSubscriptionOccurrencesInMonth(subs, 2026, 11, new Date(2026, 11, 14));
      expect(decData.billingCount).toBe(5);
      expect(Object.keys(decData.eventsByDate).sort()).toEqual([
        '2026-12-03',
        '2026-12-10',
        '2026-12-17',
        '2026-12-24',
        '2026-12-31',
      ]);
      expect(decData.monthTotalHuf).toBe(5000);
    });

    test('does not emit billing events in months before a future start_date', () => {
      const subs = [
        {
          id: 4,
          name: 'Future Service',
          price_huf: 2500,
          billing_cycle: 'monthly',
          start_date: '2027-02-10',
          next_billing_date: '2027-02-10',
          is_active: true,
        },
      ];

      const janData = getSubscriptionOccurrencesInMonth(subs, 2027, 0, new Date(2026, 11, 14));
      const febData = getSubscriptionOccurrencesInMonth(subs, 2027, 1, new Date(2026, 11, 14));

      expect(janData.billingCount).toBe(0);
      expect(febData.billingCount).toBe(1);
      expect(febData.eventsByDate['2027-02-10']).toHaveLength(1);
    });

    test('uses my_share_price_huf for shared subscriptions and excludes inactive subscriptions', () => {
      const subs = [
        {
          id: 5,
          name: 'Spotify Family',
          price_huf: 4000,
          my_share_price_huf: 1000,
          is_shared: true,
          billing_cycle: 'monthly',
          category: 'streaming',
          start_date: '2026-01-10',
          next_billing_date: '2026-12-10',
          is_active: true,
        },
        {
          id: 6,
          name: 'Cancelled Gym',
          price_huf: 18900,
          billing_cycle: 'monthly',
          start_date: '2026-01-10',
          next_billing_date: '2026-12-10',
          is_active: false,
        },
      ];

      const data = getSubscriptionOccurrencesInMonth(subs, 2026, 11, new Date(2026, 11, 1));
      expect(data.billingCount).toBe(1);
      expect(data.monthTotalHuf).toBe(1000);
      expect(data.chronologicalEvents[0].amountHuf).toBe(1000);
    });

    test('emits trial event without double-counting billing on/before trial_end_date, then resumes billing after trial', () => {
      const subs = [
        {
          id: 7,
          name: 'Apple TV+',
          price_huf: 2790,
          billing_cycle: 'monthly',
          category: 'streaming',
          start_date: '2026-12-01',
          next_billing_date: '2026-12-20',
          trial_enabled: true,
          trial_end_date: '2026-12-20',
          is_active: true,
        },
      ];

      const decData = getSubscriptionOccurrencesInMonth(subs, 2026, 11, new Date(2026, 11, 14));
      expect(decData.trialCount).toBe(1);
      expect(decData.billingCount).toBe(0);
      expect(decData.monthTotalHuf).toBe(0);
      expect(decData.eventsByDate['2026-12-20']).toHaveLength(1);
      expect(decData.eventsByDate['2026-12-20'][0].eventType).toBe('trial');
      expect(decData.eventsByDate['2026-12-20'][0].amountHuf).toBe(0);
      expect(decData.eventsByDate['2026-12-20'][0].plannedAmountHuf).toBe(2790);

      // Next month after trial ends -> regular billing event appears
      const janData = getSubscriptionOccurrencesInMonth(subs, 2027, 0, new Date(2026, 11, 14));
      expect(janData.trialCount).toBe(0);
      expect(janData.billingCount).toBe(1);
      expect(janData.monthTotalHuf).toBe(2790);
      expect(janData.eventsByDate['2027-01-20'][0].eventType).toBe('billing');
    });

    test('splits remainingTotalHuf and paidTotalHuf accurately across past, current, and future months', () => {
      const today = new Date(2026, 11, 14); // 2026-12-14
      const subs = [
        {
          id: 8,
          name: 'Early Month Sub',
          price_huf: 2000,
          billing_cycle: 'monthly',
          start_date: '2026-01-05',
          next_billing_date: '2026-12-05',
          is_active: true,
        },
        {
          id: 9,
          name: 'Today Sub',
          price_huf: 1500,
          billing_cycle: 'monthly',
          start_date: '2026-01-14',
          next_billing_date: '2026-12-14',
          is_active: true,
        },
        {
          id: 10,
          name: 'Late Month Sub',
          price_huf: 3500,
          billing_cycle: 'monthly',
          start_date: '2026-01-25',
          next_billing_date: '2026-12-25',
          is_active: true,
        },
      ];

      // Current month (Dec 2026): Dec 5 paid (2000), Dec 14 + Dec 25 remaining (5000)
      const current = getSubscriptionOccurrencesInMonth(subs, 2026, 11, today);
      expect(current.monthTotalHuf).toBe(7000);
      expect(current.paidTotalHuf).toBe(2000);
      expect(current.remainingTotalHuf).toBe(5000);

      // Past month (Nov 2026): all paid
      const past = getSubscriptionOccurrencesInMonth(subs, 2026, 10, today);
      expect(past.monthTotalHuf).toBe(7000);
      expect(past.paidTotalHuf).toBe(7000);
      expect(past.remainingTotalHuf).toBe(0);

      // Future month (Jan 2027): all remaining
      const future = getSubscriptionOccurrencesInMonth(subs, 2027, 0, today);
      expect(future.monthTotalHuf).toBe(7000);
      expect(future.paidTotalHuf).toBe(0);
      expect(future.remainingTotalHuf).toBe(7000);
    });
  });

  describe('getDefaultSelectedDateKey', () => {
    test('returns today for current month, first event day for non-current month with events, else 1st of month', () => {
      const today = new Date(2026, 11, 14);

      expect(getDefaultSelectedDateKey(2026, 11, {}, today)).toBe('2026-12-14');
      expect(
        getDefaultSelectedDateKey(
          2027,
          0,
          { '2027-01-18': [{ key: 'a' }], '2027-01-05': [{ key: 'b' }] },
          today
        )
      ).toBe('2027-01-05');
      expect(getDefaultSelectedDateKey(2027, 0, {}, today)).toBe('2027-01-01');
    });
  });
});
