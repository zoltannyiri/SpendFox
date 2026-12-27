import {
  isValidPeriodKey,
  resolveNotificationNavigationTarget,
} from '../src/utils/notificationNavigation';

describe('notificationNavigation', () => {
  test('routes trial_ending and billing_reminder notifications to SubscriptionsShow', () => {
    expect(
      resolveNotificationNavigationTarget({
        type: 'trial_ending',
        screen: 'SubscriptionsShow',
        subscriptionId: '42',
      })
    ).toEqual({
      name: 'SubscriptionsShow',
      params: { subscriptionId: '42' },
    });

    expect(
      resolveNotificationNavigationTarget({
        type: 'billing_reminder',
        subscriptionId: 55,
      })
    ).toEqual({
      name: 'SubscriptionsShow',
      params: { subscriptionId: '55' },
    });

    expect(
      resolveNotificationNavigationTarget({
        type: 'subscription_reminder',
        subscription_id: '77',
      })
    ).toEqual({
      name: 'SubscriptionsShow',
      params: { subscriptionId: '77' },
    });
  });

  test('routes shared subscription chat and settlement notifications to SubscriptionShare with optional periodKey', () => {
    expect(
      resolveNotificationNavigationTarget({
        type: 'subscription_share_message',
        screen: 'SubscriptionShare',
        subscriptionId: '91',
      })
    ).toEqual({
      name: 'SubscriptionShare',
      params: { subscriptionId: '91' },
    });

    expect(
      resolveNotificationNavigationTarget({
        type: 'subscription_settlement_marked_paid',
        screen: 'SubscriptionShare',
        subscriptionId: '91',
        periodKey: '2026-12',
      })
    ).toEqual({
      name: 'SubscriptionShare',
      params: { subscriptionId: '91', periodKey: '2026-12' },
    });

    expect(
      resolveNotificationNavigationTarget({
        type: 'subscription_settlement_confirmed',
        subscription_id: '92',
        period_key: '2026-11',
      })
    ).toEqual({
      name: 'SubscriptionShare',
      params: { subscriptionId: '92', periodKey: '2026-11' },
    });

    // Invalid periodKey is safely omitted
    expect(
      resolveNotificationNavigationTarget({
        type: 'subscription_settlement_reminder',
        subscriptionId: '93',
        periodKey: '2026-99',
      })
    ).toEqual({
      name: 'SubscriptionShare',
      params: { subscriptionId: '93' },
    });
  });

  test('returns null for missing subscriptionId, empty, or unknown notification payloads', () => {
    expect(resolveNotificationNavigationTarget(null)).toBeNull();
    expect(resolveNotificationNavigationTarget(undefined)).toBeNull();
    expect(resolveNotificationNavigationTarget({})).toBeNull();
    expect(resolveNotificationNavigationTarget({ type: 'trial_ending' })).toBeNull();
    expect(
      resolveNotificationNavigationTarget({ type: 'trial_ending', subscriptionId: '   ' })
    ).toBeNull();
    expect(
      resolveNotificationNavigationTarget({ type: 'app_update', subscriptionId: '10' })
    ).toBeNull();
    expect(isValidPeriodKey('2026-12')).toBe(true);
    expect(isValidPeriodKey('2026-13')).toBe(false);
  });
});
