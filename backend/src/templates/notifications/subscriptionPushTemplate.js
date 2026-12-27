const formatAmount = (subscription) => {
  const price = subscription?.price;
  const currency = subscription?.currency || 'HUF';

  if (price === undefined || price === null || price === '') {
    return '';
  }

  return `${Number(price).toLocaleString('hu-HU')} ${currency}`;
};

const formatDateOnlyString = (value) => {
  if (!value) {
    return '';
  }

  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim();
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
};

const formatDate = (value) => {
  if (!value) {
    return '';
  }

  const isoDate = formatDateOnlyString(value);
  if (isoDate) {
    const [year, month, day] = isoDate.split('-').map(Number);
    return new Date(year, month - 1, day).toLocaleDateString('hu-HU', {
      month: 'long',
      day: 'numeric',
    });
  }

  return new Date(value).toLocaleDateString('hu-HU', {
    month: 'long',
    day: 'numeric',
  });
};

const buildSubscriptionNotificationData = ({
  type,
  screen,
  subscriptionId,
  periodKey,
  daysBefore,
  billingDate,
  reminderType,
  extra = {},
} = {}) => {
  const payload = {
    type: String(type || ''),
    screen: String(screen || ''),
    subscriptionId: String(subscriptionId ?? ''),
  };

  if (periodKey !== undefined && periodKey !== null && String(periodKey).trim() !== '') {
    payload.periodKey = String(periodKey).trim();
  }

  if (daysBefore !== undefined && daysBefore !== null) {
    payload.daysBefore = String(daysBefore);
  }

  if (billingDate !== undefined && billingDate !== null && billingDate !== '') {
    payload.billingDate = formatDateOnlyString(billingDate);
  }

  if (reminderType !== undefined && reminderType !== null && String(reminderType).trim() !== '') {
    payload.reminderType = String(reminderType);
  }

  for (const [key, value] of Object.entries(extra || {})) {
    if (value !== undefined && value !== null && value !== '') {
      payload[key] = String(value);
    }
  }

  return payload;
};

const buildTrialEndingPushNotification = ({
  subscription,
  trialEndDate,
  daysBefore = 2,
}) => {
  const name = subscription?.name || 'előfizetés';
  const dateText = formatDate(trialEndDate) || formatDateOnlyString(trialEndDate);
  const dateSuffix = dateText ? ` (${dateText})` : '';

  return {
    title: 'Próbaidő hamarosan lejár',
    body: `A(z) ${name} próbaideje ${daysBefore} nap múlva lejár${dateSuffix}. Koppints a részletekhez és a lemondáshoz.`,
    data: buildSubscriptionNotificationData({
      type: 'trial_ending',
      screen: 'SubscriptionsShow',
      subscriptionId: subscription?.id,
      daysBefore,
      billingDate: trialEndDate,
      reminderType: 'trial',
    }),
  };
};

const buildSubscriptionPushNotification = ({
  subscription,
  daysBefore,
  billingDate,
  reminderType = 'billing',
}) => {
  const isTrial = reminderType === 'trial';

  if (isTrial && Number(daysBefore) === 2) {
    return buildTrialEndingPushNotification({
      subscription,
      trialEndDate: billingDate,
      daysBefore: 2,
    });
  }

  const name = subscription?.name || 'előfizetés';
  const amount = formatAmount(subscription);
  const dateText = formatDate(billingDate);
  const whenText = Number(daysBefore) === 0 ? 'ma' : `${daysBefore} nap múlva`;
  const amountText = amount ? `, ${amount}` : '';
  const dateSuffix = dateText ? ` (${dateText})` : '';

  return {
    title: isTrial ? 'Próbaidő hamarosan lejár' : `${name} fizetés közeleg`,
    body: isTrial
      ? `A(z) ${name} próbaideje ${whenText} lejár${dateSuffix}. Koppints a részletekhez és a lemondáshoz.`
      : `${whenText} esedékes${dateSuffix}${amountText}.`,
    data: buildSubscriptionNotificationData({
      type: isTrial ? 'trial_ending' : 'billing_reminder',
      screen: 'SubscriptionsShow',
      subscriptionId: subscription?.id,
      daysBefore,
      billingDate,
      reminderType,
    }),
  };
};

module.exports = {
  buildSubscriptionNotificationData,
  buildSubscriptionPushNotification,
  buildTrialEndingPushNotification,
};
