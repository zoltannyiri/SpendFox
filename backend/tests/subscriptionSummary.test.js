const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { buildSubscriptionsSummary } = require('../src/services/subscriptionService');

describe('buildSubscriptionsSummary (backend)', () => {
  it('computes net, gross, incoming, savings, counts and earliest nextBillingDate accurately', () => {
    const today = new Date(2026, 11, 10); // 2026-12-10
    const subscriptions = [
      // Owner of shared monthly sub: 4000 Ft total, 1000 Ft own share -> 3000 Ft incoming & savings
      {
        id: 1,
        user_id: 10,
        owner_user_id: 10,
        name: 'Spotify Family',
        price: 4000,
        price_huf: 4000,
        my_share_price_huf: 1000,
        currency: 'HUF',
        billing_cycle: 'monthly',
        start_date: '2026-07-15',
        next_billing_date: '2026-08-15',
        is_shared: true,
        is_active: true,
      },
      // Participant in shared yearly sub: 24000 Ft/yr total (2000/mo), 6000 Ft/yr own share (500/mo) -> 0 incoming, 1500/mo savings
      {
        id: 2,
        user_id: 99,
        owner_user_id: 99,
        name: 'Microsoft 365',
        price: 24000,
        price_huf: 24000,
        my_share_price_huf: 6000,
        currency: 'HUF',
        billing_cycle: 'yearly',
        start_date: '2025-12-12',
        next_billing_date: '2025-12-12',
        is_shared: true,
        is_active: true,
      },
      // Inactive subscription should not affect totals or nextBillingDate
      {
        id: 3,
        user_id: 10,
        name: 'Cancelled Sub',
        price: 9999,
        price_huf: 9999,
        currency: 'HUF',
        billing_cycle: 'monthly',
        start_date: '2026-12-11',
        next_billing_date: '2026-12-11',
        is_shared: false,
        is_active: false,
      },
    ];

    const summary = buildSubscriptionsSummary(subscriptions, 10, today);

    assert.equal(summary.activeCount, 2);
    assert.equal(summary.inactiveCount, 1);
    assert.equal(summary.monthlyTotal, 1500); // 1000 + 500
    assert.equal(summary.yearlyTotal, 18000);
    assert.equal(summary.grossMonthlyTotal, 4500); // 4000 (owner) + 500 (participant)
    assert.equal(summary.incomingMonthlyTotal, 3000); // 4000 - 1000
    assert.equal(summary.grossMonthlyTotal - summary.incomingMonthlyTotal, summary.monthlyTotal);
    assert.equal(summary.sharedSavingsYearly, 54000); // (3000 + 1500) * 12
    assert.equal(summary.cancelledMonthlySavings, 9999);
    assert.equal(summary.cancelledYearlySavings, 9999 * 12);
    assert.equal(summary.nextBillingDate, '2026-12-12');
  });

  it('computes cancelledMonthlySavings and cancelledYearlySavings across monthly, yearly and shared inactive items', () => {
    const subscriptions = [
      {
        id: 10,
        user_id: 1,
        price_huf: 3000,
        billing_cycle: 'monthly',
        is_active: false,
      },
      {
        id: 11,
        user_id: 1,
        price_huf: 24000,
        my_share_price_huf: 12000,
        billing_cycle: 'yearly',
        is_shared: true,
        is_active: false,
      },
    ];

    const summary = buildSubscriptionsSummary(subscriptions, 1, new Date(2026, 11, 10));

    assert.equal(summary.inactiveCount, 2);
    assert.equal(summary.cancelledMonthlySavings, 4000); // 3000 + (12000 / 12)
    assert.equal(summary.cancelledYearlySavings, 48000);
  });

  it('returns zeroed summary and null nextBillingDate when no active subscriptions exist', () => {
    const summary = buildSubscriptionsSummary([], 10, new Date(2026, 11, 10));

    assert.deepEqual(summary, {
      monthlyTotal: 0,
      yearlyTotal: 0,
      grossMonthlyTotal: 0,
      incomingMonthlyTotal: 0,
      sharedSavingsYearly: 0,
      cancelledMonthlySavings: 0,
      cancelledYearlySavings: 0,
      activeCount: 0,
      inactiveCount: 0,
      nextBillingDate: null,
    });
  });
});
