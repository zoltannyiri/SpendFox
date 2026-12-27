import {
  computeBudgetProgress,
  computeDashboardSummary,
  computePriceHistoryStats,
  formatDateIso,
  getDaysUntil,
  getMySharePriceInHuf,
  getNextBillingDate,
  getTrialEndDate,
  isSubscriptionOwner,
  resolveSubscriptionLogoUrl,
} from '../src/utils/subscriptionHelpers';

describe('subscriptionHelpers', () => {
  describe('getNextBillingDate, getTrialEndDate & getDaysUntil', () => {
    test('keeps today as upcoming billing date instead of jumping to next month', () => {
      const today = new Date(2026, 11, 13); // 2026-12-13
      const sub = {
        start_date: '2026-07-13',
        next_billing_date: '2026-08-13',
        billing_cycle: 'monthly',
      };

      const nextDate = getNextBillingDate(sub, today);
      expect(formatDateIso(nextDate)).toBe('2026-12-13');
      expect(getDaysUntil(nextDate, today)).toBe(0);
    });

    test('handles month-end clamping (Jan 31 -> Feb 28 -> Mar 31)', () => {
      const sub = {
        start_date: '2026-01-31',
        next_billing_date: '2026-01-31',
        billing_cycle: 'monthly',
      };

      expect(formatDateIso(getNextBillingDate(sub, new Date(2026, 1, 10)))).toBe('2026-02-28');
      expect(formatDateIso(getNextBillingDate(sub, new Date(2026, 2, 1)))).toBe('2026-03-31');
    });

    test('advances yearly and weekly billing cycles and preserves future start dates', () => {
      const yearlySub = {
        start_date: '2024-05-20',
        next_billing_date: '2025-05-20',
        billing_cycle: 'yearly',
      };
      expect(formatDateIso(getNextBillingDate(yearlySub, new Date(2026, 2, 10)))).toBe(
        '2026-05-20'
      );

      const weeklySub = {
        start_date: '2026-11-01',
        next_billing_date: '2026-11-08',
        billing_cycle: 'weekly',
      };
      expect(formatDateIso(getNextBillingDate(weeklySub, new Date(2026, 10, 20)))).toBe(
        '2026-11-22'
      );

      const futureSub = {
        start_date: '2027-04-15',
        next_billing_date: '2027-04-15',
        billing_cycle: 'monthly',
      };
      expect(formatDateIso(getNextBillingDate(futureSub, new Date(2026, 11, 13)))).toBe(
        '2027-04-15'
      );
    });

    test('computes active trial end date and countdown days', () => {
      const today = new Date(2026, 11, 10);
      const activeTrial = {
        trial_enabled: true,
        trial_end_date: '2026-12-13',
      };
      const expiredTrial = {
        trial_enabled: true,
        trial_end_date: '2026-12-09',
      };

      const trialEnd = getTrialEndDate(activeTrial, today);
      expect(formatDateIso(trialEnd)).toBe('2026-12-13');
      expect(getDaysUntil(trialEnd, today)).toBe(3);
      expect(getTrialEndDate(expiredTrial, today)).toBeNull();
    });
  });

  describe('computeDashboardSummary (net vs gross & savings)', () => {
    test('handles personal-only subscriptions cleanly', () => {
      const items = [
        {
          id: 1,
          user_id: 10,
          name: 'Netflix',
          price: 3000,
          price_huf: 3000,
          currency: 'HUF',
          billing_cycle: 'monthly',
          category: 'streaming',
          is_shared: false,
          is_active: true,
        },
        {
          id: 2,
          user_id: 10,
          name: 'iCloud',
          price: 12000,
          price_huf: 12000,
          currency: 'HUF',
          billing_cycle: 'yearly',
          category: 'hosting',
          is_shared: false,
          is_active: true,
        },
      ];

      const summary = computeDashboardSummary(items, 10);
      expect(summary.activeCount).toBe(2);
      expect(summary.inactiveCount).toBe(0);
      expect(summary.hasSharedSubscriptions).toBe(false);
      expect(summary.netMonthlyTotal).toBe(4000);
      expect(summary.grossMonthlyTotal).toBe(4000);
      expect(summary.incomingMonthlyTotal).toBe(0);
      expect(summary.sharedSavingsMonthly).toBe(0);
      expect(summary.sharedSavingsYearly).toBe(0);
      expect(summary.categoryTotals).toEqual({ streaming: 3000, hosting: 1000 });
    });

    test('calculates gross, incoming, net and savings when user is OWNER of shared subscription', () => {
      const items = [
        {
          id: 1,
          user_id: 10,
          owner_user_id: 10,
          name: 'Spotify Family',
          price: 4000,
          price_huf: 4000,
          my_share_price_huf: 1000,
          accepted_participant_count: 4,
          currency: 'HUF',
          billing_cycle: 'monthly',
          category: 'streaming',
          is_shared: true,
          is_active: true,
        },
      ];

      const summary = computeDashboardSummary(items, 10);
      expect(summary.hasSharedSubscriptions).toBe(true);
      expect(summary.netMonthlyTotal).toBe(1000);
      expect(summary.grossMonthlyTotal).toBe(4000);
      expect(summary.incomingMonthlyTotal).toBe(3000);
      expect(summary.grossMonthlyTotal - summary.incomingMonthlyTotal).toBe(
        summary.netMonthlyTotal
      );
      expect(summary.sharedSavingsMonthly).toBe(3000);
      expect(summary.sharedSavingsYearly).toBe(36000);
      expect(summary.categoryTotals.streaming).toBe(1000);
    });

    test('calculates gross === net, incoming === 0, and savings > 0 when user is PARTICIPANT', () => {
      const items = [
        {
          id: 2,
          user_id: 99,
          owner_user_id: 99,
          name: 'YouTube Family',
          price: 4800,
          price_huf: 4800,
          my_share_price_huf: 1200,
          accepted_participant_count: 4,
          currency: 'HUF',
          billing_cycle: 'monthly',
          category: 'streaming',
          is_shared: true,
          is_active: true,
        },
      ];

      const summary = computeDashboardSummary(items, 10);
      expect(isSubscriptionOwner(items[0], 10)).toBe(false);
      expect(summary.hasSharedSubscriptions).toBe(true);
      expect(summary.netMonthlyTotal).toBe(1200);
      expect(summary.grossMonthlyTotal).toBe(1200);
      expect(summary.incomingMonthlyTotal).toBe(0);
      expect(summary.sharedSavingsMonthly).toBe(3600);
      expect(summary.sharedSavingsYearly).toBe(43200);
      expect(summary.categoryTotals.streaming).toBe(1200);
    });

    test('excludes inactive subscriptions from totals and computes net categoryTotals across mixed items', () => {
      const items = [
        {
          id: 1,
          user_id: 10,
          name: 'Spotify Family',
          price_huf: 4000,
          my_share_price_huf: 1000,
          billing_cycle: 'monthly',
          category: 'streaming',
          is_shared: true,
          is_active: true,
        },
        {
          id: 2,
          user_id: 99,
          name: 'Netflix',
          price_huf: 5000,
          my_share_price_huf: 2500,
          billing_cycle: 'monthly',
          category: 'streaming',
          is_shared: true,
          is_active: true,
        },
        {
          id: 3,
          user_id: 10,
          name: 'Old Gym',
          price_huf: 15000,
          billing_cycle: 'monthly',
          category: 'other',
          is_shared: false,
          is_active: false,
        },
      ];

      const summary = computeDashboardSummary(items, 10);
      expect(summary.activeCount).toBe(2);
      expect(summary.inactiveCount).toBe(1);
      expect(summary.netMonthlyTotal).toBe(3500);
      expect(summary.grossMonthlyTotal).toBe(6500); // 4000 (owner) + 2500 (participant)
      expect(summary.incomingMonthlyTotal).toBe(3000); // only owner's shared incoming
      expect(summary.grossMonthlyTotal - summary.incomingMonthlyTotal).toBe(
        summary.netMonthlyTotal
      );
      expect(summary.categoryTotals).toEqual({ streaming: 3500 });
      expect(summary.cancelledMonthlySavings).toBe(15000);
      expect(summary.cancelledYearlySavings).toBe(180000);
    });
  });

  describe('computePriceHistoryStats', () => {
    test('returns null when history has fewer than 2 entries', () => {
      expect(computePriceHistoryStats([])).toBeNull();
      expect(
        computePriceHistoryStats([{ price: 3990, currency: 'HUF', price_huf: 3990, changed_at: '2026-01-01' }])
      ).toBeNull();
    });

    test('calculates positive percentage increase and step-by-step deltas newest-first', () => {
      const stats = computePriceHistoryStats([
        { price: 3200, currency: 'HUF', price_huf: 3200, changed_at: '2026-01-01T00:00:00.000Z' },
        { price: 4000, currency: 'HUF', price_huf: 4000, changed_at: '2026-06-01T00:00:00.000Z' },
      ]);

      expect(stats.percentChange).toBe(25);
      expect(stats.diffHuf).toBe(800);
      expect(stats.entriesNewestFirst).toHaveLength(2);
      expect(stats.entriesNewestFirst[0].price).toBe(4000);
      expect(stats.entriesNewestFirst[0].deltaHuf).toBe(800);
      expect(stats.entriesNewestFirst[1].isInitial).toBe(true);
    });

    test('calculates negative percentage decrease accurately', () => {
      const stats = computePriceHistoryStats([
        { price: 4000, currency: 'HUF', price_huf: 4000, changed_at: '2026-01-01T00:00:00.000Z' },
        { price: 3400, currency: 'HUF', price_huf: 3400, changed_at: '2026-06-01T00:00:00.000Z' },
      ]);

      expect(stats.percentChange).toBe(-15);
      expect(stats.diffHuf).toBe(-600);
    });
  });

  describe('computeBudgetProgress', () => {
    test('returns null when monthly budget is unset, zero, or negative', () => {
      expect(computeBudgetProgress(12000, null)).toBeNull();
      expect(computeBudgetProgress(12000, undefined)).toBeNull();
      expect(computeBudgetProgress(12000, 0)).toBeNull();
      expect(computeBudgetProgress(12000, -5000)).toBeNull();
    });

    test('computes ok (<80%), warning (80-100%), and exceeded (>100%) budget states accurately', () => {
      const ok = computeBudgetProgress(10000, 20000);
      expect(ok).toEqual({
        budgetHuf: 20000,
        spentHuf: 10000,
        rawPercent: 50,
        clampedPercent: 50,
        remainingHuf: 10000,
        overByHuf: 0,
        status: 'ok',
      });

      const warning = computeBudgetProgress(17000, 20000);
      expect(warning).toEqual({
        budgetHuf: 20000,
        spentHuf: 17000,
        rawPercent: 85,
        clampedPercent: 85,
        remainingHuf: 3000,
        overByHuf: 0,
        status: 'warning',
      });

      const exceeded = computeBudgetProgress(24000, 20000);
      expect(exceeded).toEqual({
        budgetHuf: 20000,
        spentHuf: 24000,
        rawPercent: 120,
        clampedPercent: 100,
        remainingHuf: 0,
        overByHuf: 4000,
        status: 'exceeded',
      });
    });
  });

  describe('logo resolution & share fallback', () => {
    test('prefers backend logo_url and falls back to brand domain lookup', () => {
      expect(resolveSubscriptionLogoUrl({ name: 'Custom', logo_url: 'https://cdn.test/logo.png' })).toBe(
        'https://cdn.test/logo.png'
      );
      expect(resolveSubscriptionLogoUrl({ name: 'Netflix Premium' })).toContain('netflix.com');
      expect(
        getMySharePriceInHuf({ price_huf: 4000, is_shared: true, accepted_participant_count: 4 })
      ).toBe(1000);
    });
  });
});
