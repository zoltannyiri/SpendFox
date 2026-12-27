const { db } = require('./firestoreClient');
const { sendPushToUser } = require('./pushTokenService');
const { sendEmail } = require('./emailService');
const { sendAppUpdateNotifications } = require('./appUpdateNotificationService');
const { getNextBillingDate } = require('./subscriptionReminderService');
const {
  buildSubscriptionNotificationData,
  buildSubscriptionPushNotification,
  buildTrialEndingPushNotification,
} = require('../templates/notifications/subscriptionPushTemplate');
const { buildSubscriptionEmail } = require('../templates/notifications/subscriptionEmailTemplate');

const defaultUsersCollection = db.collection('users');
const defaultSubscriptionsCollection = db.collection('subscriptions');
const defaultNotificationLogsCollection = db.collection('notification_logs');

const DEFAULT_DAYS_BEFORE = 3;
const TRIAL_ENDING_LEAD_DAYS = 2;
const NOTIFICATION_HOUR = 10;

let schedulerInterval = null;
let lastRunDate = null;

const parseDateOnly = (value) => {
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
};

const startOfDay = (date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

const formatDateOnly = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
};

const addDays = (date, days) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

const getDaysUntilDate = (targetDate, today = startOfDay(new Date())) => {
  const parsedTarget = parseDateOnly(targetDate);
  const parsedToday = parseDateOnly(today);

  if (!parsedTarget || !parsedToday) {
    return null;
  }

  const targetUtc = Date.UTC(
    parsedTarget.getFullYear(),
    parsedTarget.getMonth(),
    parsedTarget.getDate()
  );
  const todayUtc = Date.UTC(
    parsedToday.getFullYear(),
    parsedToday.getMonth(),
    parsedToday.getDate()
  );

  return Math.round((targetUtc - todayUtc) / (24 * 60 * 60 * 1000));
};

const shouldSendTrialEndingReminder = (
  subscription,
  today = startOfDay(new Date()),
  leadDays = TRIAL_ENDING_LEAD_DAYS
) => {
  if (
    !subscription ||
    subscription.is_active === false ||
    subscription.trial_enabled !== true ||
    !subscription.trial_end_date
  ) {
    return false;
  }

  const daysUntilTrialEnd = getDaysUntilDate(subscription.trial_end_date, today);

  return daysUntilTrialEnd === leadDays;
};

const normalizeReminderDays = (notificationSettings) => {
  const values = Array.isArray(notificationSettings?.days_before_list)
    ? notificationSettings.days_before_list
    : [notificationSettings?.days_before];
  const days = values
    .map((value) => Number(value))
    .filter((value) => Number.isInteger(value) && value > 0);
  const uniqueDays = [...new Set(days)].sort((a, b) => a - b);

  return uniqueDays.length ? uniqueDays : [DEFAULT_DAYS_BEFORE];
};

const getNotificationSettings = (user) => ({
  push_enabled: Boolean(user?.notification_settings?.push_enabled),
  email_enabled: Boolean(user?.notification_settings?.email_enabled),
  reminder_days: normalizeReminderDays(user?.notification_settings),
});

const buildNotificationLogDocId = ({
  userId,
  subscriptionId,
  targetDate,
  channel,
  daysBefore,
  reminderType,
}) => `${userId}_${subscriptionId}_${reminderType}_${targetDate}_${daysBefore}_${channel}`;

const wasSent = async (params, logsCollection = defaultNotificationLogsCollection) => {
  const docId = buildNotificationLogDocId(params);
  const doc = await logsCollection.doc(docId).get();

  return doc.exists;
};

const markSent = async (params, logsCollection = defaultNotificationLogsCollection) => {
  const docId = buildNotificationLogDocId(params);
  const { userId, subscriptionId, targetDate, channel, daysBefore, reminderType } = params;

  await logsCollection.doc(docId).set({
    user_id: userId,
    subscription_id: subscriptionId,
    target_date: targetDate,
    days_before: daysBefore,
    reminder_type: reminderType,
    channel,
    sent_at: new Date().toISOString(),
  });
};

const getMatchingReminderDaysBefore = ({ today, nextBillingDate, reminderDays }) => {
  const targetDate = formatDateOnly(nextBillingDate);

  return reminderDays.find((daysBefore) =>
    formatDateOnly(addDays(today, daysBefore)) === targetDate
  );
};

const buildDueReminderEvents = ({ subscription, today, reminderDays }) => {
  const trialEndDate =
    subscription.trial_enabled && subscription.trial_end_date
      ? parseDateOnly(subscription.trial_end_date)
      : null;
  const nextBillingDate = getNextBillingDate(subscription, today);
  const skipBillingDuringTrial =
    Boolean(trialEndDate && nextBillingDate) &&
    startOfDay(nextBillingDate).getTime() <= startOfDay(trialEndDate).getTime();

  return [
    !skipBillingDuringTrial
      ? {
          reminderType: 'billing',
          targetDate: nextBillingDate,
        }
      : null,
    trialEndDate
      ? {
          reminderType: 'trial',
          targetDate: trialEndDate,
        }
      : null,
  ]
    .filter((event) => event?.targetDate)
    .map((event) => ({
      ...event,
      daysBefore: getMatchingReminderDaysBefore({
        today,
        nextBillingDate: event.targetDate,
        reminderDays,
      }),
    }))
    .filter((event) => event.daysBefore);
};

const sendDueSubscriptionNotifications = async (now = new Date(), deps = {}) => {
  const usersCollection = deps.usersCollection || defaultUsersCollection;
  const subscriptionsCollection = deps.subscriptionsCollection || defaultSubscriptionsCollection;
  const notificationLogsCollection =
    deps.notificationLogsCollection || defaultNotificationLogsCollection;
  const pushToUser = deps.sendPushToUser || sendPushToUser;
  const emailSender = deps.sendEmail || sendEmail;

  const today = startOfDay(now);
  const usersSnapshot = await usersCollection.get();

  for (const userDoc of usersSnapshot.docs) {
    if (userDoc.id === '_schema') {
      continue;
    }

    const user = { id: Number(userDoc.id) || userDoc.id, ...userDoc.data() };
    const settings = getNotificationSettings(user);

    if (!settings.push_enabled && !settings.email_enabled) {
      continue;
    }

    const subscriptionsSnapshot = await subscriptionsCollection
      .where('user_id', '==', user.id)
      .where('is_active', '==', true)
      .get();

    for (const subscriptionDoc of subscriptionsSnapshot.docs) {
      const subscription = {
        id: Number(subscriptionDoc.id) || subscriptionDoc.id,
        ...subscriptionDoc.data(),
      };

      // Automatic 2-day trial ending push notification (independent of custom days_before_list)
      if (
        settings.push_enabled &&
        shouldSendTrialEndingReminder(subscription, today, TRIAL_ENDING_LEAD_DAYS)
      ) {
        const trialEndDate = parseDateOnly(subscription.trial_end_date);
        const targetDate = formatDateOnly(trialEndDate);
        const trialLogParams = {
          userId: user.id,
          subscriptionId: subscription.id,
          targetDate,
          daysBefore: TRIAL_ENDING_LEAD_DAYS,
          reminderType: 'trial_ending',
          channel: 'push',
        };
        const alreadySentTrialPush = await wasSent(trialLogParams, notificationLogsCollection);

        if (!alreadySentTrialPush) {
          const message = buildTrialEndingPushNotification({
            subscription,
            trialEndDate,
            daysBefore: TRIAL_ENDING_LEAD_DAYS,
          });

          await pushToUser({
            uid: user.id,
            title: message.title,
            body: message.body,
            data: message.data,
          });
          await markSent(trialLogParams, notificationLogsCollection);
        }
      }

      const reminderEvents = buildDueReminderEvents({
        subscription,
        today,
        reminderDays: settings.reminder_days,
      });

      for (const reminderEvent of reminderEvents) {
        const { reminderType, targetDate: reminderDate, daysBefore } = reminderEvent;
        const targetDate = formatDateOnly(reminderDate);

        // Skip duplicate push if automatic 2-day trial ending push already covers this event
        const coveredByAutoTrialPush =
          reminderType === 'trial' && Number(daysBefore) === TRIAL_ENDING_LEAD_DAYS;

        if (settings.push_enabled && !coveredByAutoTrialPush) {
          const pushLogParams = {
            userId: user.id,
            subscriptionId: subscription.id,
            targetDate,
            daysBefore,
            reminderType,
            channel: 'push',
          };
          const alreadySent = await wasSent(pushLogParams, notificationLogsCollection);

          if (!alreadySent) {
            const message = buildSubscriptionPushNotification({
              subscription,
              daysBefore,
              billingDate: reminderDate,
              reminderType,
            });

            await pushToUser({
              uid: user.id,
              title: message.title,
              body: message.body,
              data: message.data,
            });
            await markSent(pushLogParams, notificationLogsCollection);
          }
        }

        if (settings.email_enabled) {
          const emailLogParams = {
            userId: user.id,
            subscriptionId: subscription.id,
            targetDate,
            daysBefore,
            reminderType,
            channel: 'email',
          };
          const alreadySent = await wasSent(emailLogParams, notificationLogsCollection);

          if (!alreadySent) {
            const email = buildSubscriptionEmail({
              user,
              subscription,
              daysBefore,
              billingDate: reminderDate,
              reminderType,
            });

            await emailSender({
              to: user.email,
              subject: email.subject,
              text: email.text,
              html: email.html,
            });
            await markSent(emailLogParams, notificationLogsCollection);
          }
        }
      }
    }
  }
};

const shouldRun = (now) => {
  const today = formatDateOnly(now);

  return now.getHours() === NOTIFICATION_HOUR && lastRunDate !== today;
};

const startNotificationScheduler = () => {
  if (schedulerInterval) {
    return;
  }

  schedulerInterval = setInterval(async () => {
    const now = new Date();

    if (!shouldRun(now)) {
      return;
    }

    lastRunDate = formatDateOnly(now);

    try {
      await sendDueSubscriptionNotifications(now);
      await sendAppUpdateNotifications(now);
    } catch (err) {
      console.log('[notifications] scheduler failed:', err?.message || err);
    }
  }, 60 * 1000);

  console.log('[notifications] scheduler started');
};

module.exports = {
  TRIAL_ENDING_LEAD_DAYS,
  buildDueReminderEvents,
  buildNotificationLogDocId,
  buildSubscriptionNotificationData,
  getDaysUntilDate,
  sendDueSubscriptionNotifications,
  shouldSendTrialEndingReminder,
  startNotificationScheduler,
  startOfDay,
};
