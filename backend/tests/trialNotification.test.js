const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  buildSubscriptionNotificationData,
  sendDueSubscriptionNotifications,
  shouldSendTrialEndingReminder,
} = require('../src/services/notificationSchedulerService');
const {
  buildSubscriptionPushNotification,
  buildTrialEndingPushNotification,
} = require('../src/templates/notifications/subscriptionPushTemplate');

const createFakeLogsCollection = () => {
  const store = new Map();

  return {
    doc(id) {
      return {
        async get() {
          return {
            exists: store.has(id),
            data: () => store.get(id),
          };
        },
        async set(data) {
          store.set(id, data);
        },
      };
    },
    size: () => store.size,
  };
};

const createFakeCollection = (docs) => ({
  async get() {
    return {
      docs: docs.map((item) => ({
        id: String(item.id),
        data: () => item,
      })),
    };
  },
  where(field, _op, value) {
    const filters = [{ field, value }];
    const query = {
      where(nextField, _nextOp, nextValue) {
        filters.push({ field: nextField, value: nextValue });
        return query;
      },
      async get() {
        const matched = docs.filter((item) =>
          filters.every((filter) => item[filter.field] === filter.value)
        );
        return {
          docs: matched.map((item) => ({
            id: String(item.id),
            data: () => item,
          })),
        };
      },
    };
    return query;
  },
});

describe('Trial ending push notifications & unified FCM data payload', () => {
  it('shouldSendTrialEndingReminder matches strictly active trials ending in exactly leadDays (2 days)', () => {
    // Late evening timestamp to ensure time-of-day does not shift day diff
    const todayEvening = new Date(2026, 11, 27, 22, 45, 0); // 2026-12-27 22:45

    assert.equal(
      shouldSendTrialEndingReminder(
        { id: 1, is_active: true, trial_enabled: true, trial_end_date: '2026-12-29' },
        todayEvening
      ),
      true
    );

    // 1 day away or 3 days away -> false
    assert.equal(
      shouldSendTrialEndingReminder(
        { id: 2, is_active: true, trial_enabled: true, trial_end_date: '2026-12-28' },
        todayEvening
      ),
      false
    );
    assert.equal(
      shouldSendTrialEndingReminder(
        { id: 3, is_active: true, trial_enabled: true, trial_end_date: '2026-12-30' },
        todayEvening
      ),
      false
    );

    // Disabled trial or inactive subscription -> false
    assert.equal(
      shouldSendTrialEndingReminder(
        { id: 4, is_active: true, trial_enabled: false, trial_end_date: '2026-12-29' },
        todayEvening
      ),
      false
    );
    assert.equal(
      shouldSendTrialEndingReminder(
        { id: 5, is_active: false, trial_enabled: true, trial_end_date: '2026-12-29' },
        todayEvening
      ),
      false
    );
    assert.equal(
      shouldSendTrialEndingReminder(
        { id: 6, is_active: true, trial_enabled: true, trial_end_date: null },
        todayEvening
      ),
      false
    );
  });

  it('sends automatic 2-day trial push once and deduplicates across repeated runs and overlapping reminder_days', async () => {
    const sentPushes = [];
    const logs = createFakeLogsCollection();

    const users = [
      {
        id: 10,
        email: 'user10@example.com',
        notification_settings: {
          push_enabled: true,
          email_enabled: false,
          days_before_list: [2, 3], // overlaps with auto 2-day trial push
        },
      },
      {
        id: 11,
        email: 'user11@example.com',
        notification_settings: {
          push_enabled: false, // push disabled -> should NOT receive trial push
          email_enabled: false,
          days_before_list: [3],
        },
      },
    ];

    const subscriptions = [
      {
        id: 77,
        user_id: 10,
        name: 'Apple TV+',
        price: 2790,
        currency: 'HUF',
        billing_cycle: 'monthly',
        start_date: '2026-12-20',
        next_billing_date: '2026-12-29',
        trial_enabled: true,
        trial_end_date: '2026-12-29',
        is_active: true,
      },
      {
        id: 88,
        user_id: 11,
        name: 'Disney+',
        price: 3490,
        currency: 'HUF',
        billing_cycle: 'monthly',
        start_date: '2026-12-20',
        next_billing_date: '2026-12-29',
        trial_enabled: true,
        trial_end_date: '2026-12-29',
        is_active: true,
      },
    ];

    const deps = {
      usersCollection: createFakeCollection(users),
      subscriptionsCollection: createFakeCollection(subscriptions),
      notificationLogsCollection: logs,
      sendPushToUser: async (payload) => {
        sentPushes.push(payload);
        return { data: { successCount: 1, failureCount: 0 }, error: null };
      },
      sendEmail: async () => ({ data: true, error: null }),
    };

    const runDate = new Date(2026, 11, 27, 10, 0, 0); // 2026-12-27 10:00 (2 days before 2026-12-29)

    await sendDueSubscriptionNotifications(runDate, deps);
    // Run a second time on the same day -> must be deduplicated
    await sendDueSubscriptionNotifications(runDate, deps);

    const trialPushes = sentPushes.filter((p) => p.data.type === 'trial_ending');
    assert.equal(sentPushes.length, 1);
    assert.equal(trialPushes.length, 1);
    assert.equal(trialPushes[0].uid, 10);
    assert.equal(trialPushes[0].title, 'Próbaidő hamarosan lejár');
    assert.ok(trialPushes[0].body.includes('Apple TV+'));
    assert.ok(trialPushes[0].body.includes('2 nap múlva lejár'));
    assert.equal(trialPushes[0].data.screen, 'SubscriptionsShow');
    assert.equal(trialPushes[0].data.subscriptionId, '77');
    assert.equal(typeof trialPushes[0].data.subscriptionId, 'string');
  });

  it('builds consistent string-only FCM data payloads for trial, billing, and shared notifications', () => {
    const trialMsg = buildTrialEndingPushNotification({
      subscription: { id: 42, name: 'Spotify' },
      trialEndDate: '2026-12-29',
      daysBefore: 2,
    });
    assert.equal(trialMsg.data.type, 'trial_ending');
    assert.equal(trialMsg.data.screen, 'SubscriptionsShow');
    assert.equal(trialMsg.data.subscriptionId, '42');
    for (const val of Object.values(trialMsg.data)) {
      assert.equal(typeof val, 'string');
    }

    const billingMsg = buildSubscriptionPushNotification({
      subscription: { id: 55, name: 'Netflix', price: 3990, currency: 'HUF' },
      daysBefore: 3,
      billingDate: '2026-12-30',
      reminderType: 'billing',
    });
    assert.equal(billingMsg.data.type, 'billing_reminder');
    assert.equal(billingMsg.data.screen, 'SubscriptionsShow');
    assert.equal(billingMsg.data.subscriptionId, '55');

    const shareMsgData = buildSubscriptionNotificationData({
      type: 'subscription_share_message',
      screen: 'SubscriptionShare',
      subscriptionId: 91,
    });
    assert.deepEqual(shareMsgData, {
      type: 'subscription_share_message',
      screen: 'SubscriptionShare',
      subscriptionId: '91',
    });

    const settlementData = buildSubscriptionNotificationData({
      type: 'subscription_settlement_marked_paid',
      screen: 'SubscriptionShare',
      subscriptionId: 91,
      periodKey: '2026-12',
      extra: { memberId: 5 },
    });
    assert.deepEqual(settlementData, {
      type: 'subscription_settlement_marked_paid',
      screen: 'SubscriptionShare',
      subscriptionId: '91',
      periodKey: '2026-12',
      memberId: '5',
    });
  });
});
