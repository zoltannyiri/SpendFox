const SHARE_NOTIFICATION_TYPES = new Set([
  'share_message',
  'share_settlement',
  'subscription_share_message',
  'subscription_share_settlement',
  'subscription_share_invite',
  'subscription_settlement_marked_paid',
  'subscription_settlement_confirmed',
  'subscription_settlement_reminder',
]);

const SUBSCRIPTION_SHOW_TYPES = new Set([
  'trial_ending',
  'trial_reminder',
  'billing_reminder',
  'subscription_reminder',
]);

const PERIOD_KEY_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isValidPeriodKey(value) {
  return typeof value === 'string' && PERIOD_KEY_REGEX.test(value.trim());
}

export function resolveNotificationNavigationTarget(data) {
  if (!data || typeof data !== 'object') {
    return null;
  }

  const screen = typeof data.screen === 'string' ? data.screen.trim() : '';
  const type = typeof data.type === 'string' ? data.type.trim() : '';
  const rawSubscriptionId = data.subscriptionId ?? data.subscription_id;
  const subscriptionId =
    rawSubscriptionId !== undefined && rawSubscriptionId !== null
      ? String(rawSubscriptionId).trim()
      : '';

  if (!subscriptionId) {
    return null;
  }

  const rawPeriodKey = data.periodKey ?? data.period_key;
  const periodKey =
    rawPeriodKey !== undefined && rawPeriodKey !== null
      ? String(rawPeriodKey).trim()
      : '';

  if (screen === 'SubscriptionShare' || SHARE_NOTIFICATION_TYPES.has(type)) {
    return {
      name: 'SubscriptionShare',
      params: {
        subscriptionId,
        ...(isValidPeriodKey(periodKey) ? { periodKey } : {}),
      },
    };
  }

  if (screen === 'SubscriptionsShow' || SUBSCRIPTION_SHOW_TYPES.has(type)) {
    return {
      name: 'SubscriptionsShow',
      params: {
        subscriptionId,
      },
    };
  }

  return null;
}
