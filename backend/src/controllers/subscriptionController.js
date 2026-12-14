const {
  listSubscriptions,
  getSubscriptionById,
  createSubscription: createSubscriptionRecord,
  deleteSubscription: deleteSubscriptionRecord,
  updateSubscription: updateSubscriptionRecord,
  refreshUserExchangeRates,
} = require('../services/subscriptionService');
const { convertPriceToHuf } = require('../services/exchangeRateService');
const { resolveBrandLogoUrl } = require('../services/brandLogoService');
const {
  getSubscriptionShareAccess,
  getOrCreateSubscriptionShareLink,
  getSubscriptionShareLinkPreview,
  inviteSubscriptionParticipant,
  joinSubscriptionShareLink,
  listUserShareInvites,
  removeSubscriptionShareParticipant,
  respondToSubscriptionShareInvite,
  updateSubscriptionShareParticipant,
} = require('../services/subscriptionShareService');
const {
  createSubscriptionShareMessage,
  listSubscriptionShareMessages,
} = require('../services/subscriptionShareChatService');
const {
  getMonthlySettlements,
  markSettlementPaid,
  confirmSettlement,
  revertSettlement,
  remindSettlementMember,
} = require('../services/subscriptionSettlementService');
const { createSubscriptionAutoActivity } = require('../services/profileActivityService');
const { getUserById } = require('../services/userService');
const { areFriends } = require('../services/friendService');

const formatDateOnly = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
};

const parseDateOnly = (value) => {
  if (!value) {
    return null;
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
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

const createDateWithClampedDay = (year, month, day) => {
  const lastDayOfMonth = new Date(year, month + 1, 0).getDate();

  return new Date(year, month, Math.min(day, lastDayOfMonth));
};

const startOfDay = (date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

const calculateNextBillingDate = (startDateValue, billingCycle, today = startOfDay(new Date())) => {
  if (!startDateValue || !billingCycle) {
    return undefined;
  }

  const startDate = parseDateOnly(startDateValue);

  if (!startDate) {
    return undefined;
  }

  const originalDay = startDate.getDate();
  let candidate;

  if (billingCycle === 'monthly') {
    let iteration = 1;
    candidate = createDateWithClampedDay(
      startDate.getFullYear(),
      startDate.getMonth() + iteration,
      originalDay
    );

    while (candidate < today) {
      iteration += 1;
      candidate = createDateWithClampedDay(
        startDate.getFullYear(),
        startDate.getMonth() + iteration,
        originalDay
      );
    }
  } else if (billingCycle === 'yearly') {
    let iteration = 1;
    candidate = createDateWithClampedDay(
      startDate.getFullYear() + iteration,
      startDate.getMonth(),
      originalDay
    );

    while (candidate < today) {
      iteration += 1;
      candidate = createDateWithClampedDay(
        startDate.getFullYear() + iteration,
        startDate.getMonth(),
        originalDay
      );
    }
  } else if (billingCycle === 'weekly') {
    candidate = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + 7);

    while (candidate < today) {
      candidate = new Date(candidate.getFullYear(), candidate.getMonth(), candidate.getDate() + 7);
    }
  }

  return candidate ? formatDateOnly(candidate) : undefined;
};

const MAX_PRICE_HISTORY_ENTRIES = 24;
const MAX_CANCEL_URL_LENGTH = 300;

const toIsoDateString = (value, fallbackIso = new Date().toISOString()) => {
  if (!value) {
    return fallbackIso;
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? fallbackIso : value.toISOString();
  }

  if (typeof value === 'object' && typeof value.toDate === 'function') {
    const date = value.toDate();
    return Number.isNaN(date.getTime()) ? fallbackIso : date.toISOString();
  }

  if (typeof value === 'object' && typeof value._seconds === 'number') {
    return new Date(value._seconds * 1000).toISOString();
  }

  if (typeof value === 'string') {
    const dateOnlyMatch = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);

    if (dateOnlyMatch) {
      const [, year, month, day] = dateOnlyMatch;
      return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day))).toISOString();
    }
  }

  const parsed = new Date(value);

  return Number.isNaN(parsed.getTime()) ? fallbackIso : parsed.toISOString();
};

const validateAndNormalizeCancelUrl = (rawValue) => {
  if (rawValue === null || rawValue === undefined || rawValue === '') {
    return { value: null, error: null };
  }

  if (typeof rawValue !== 'string') {
    return {
      value: null,
      error: 'A lemondási linknek érvényes http:// vagy https:// URL-nek kell lennie.',
    };
  }

  const trimmed = rawValue.trim();

  if (!trimmed) {
    return { value: null, error: null };
  }

  if (trimmed.length > MAX_CANCEL_URL_LENGTH) {
    return {
      value: null,
      error: `A lemondási link legfeljebb ${MAX_CANCEL_URL_LENGTH} karakter hosszú lehet.`,
    };
  }

  try {
    const parsed = new URL(trimmed);

    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname) {
      return {
        value: null,
        error: 'A lemondási linknek érvényes http:// vagy https:// URL-nek kell lennie.',
      };
    }

    return { value: trimmed, error: null };
  } catch (err) {
    return {
      value: null,
      error: 'A lemondási linknek érvényes http:// vagy https:// URL-nek kell lennie.',
    };
  }
};

const buildInitialPriceHistory = (
  { price, currency = 'HUF', price_huf },
  changedAt = new Date().toISOString()
) => {
  const normalizedCurrency = String(currency || 'HUF').toUpperCase();
  const numericPrice = Number(price) || 0;
  const numericPriceHuf =
    price_huf !== undefined && price_huf !== null && !Number.isNaN(Number(price_huf))
      ? Number(price_huf)
      : normalizedCurrency === 'HUF'
        ? numericPrice
        : 0;

  return [
    {
      price: numericPrice,
      currency: normalizedCurrency,
      price_huf: numericPriceHuf,
      changed_at: toIsoDateString(changedAt),
    },
  ];
};

const buildUpdatedPriceHistory = (
  currentSubscription,
  nextPriceFields,
  nowIso = new Date().toISOString()
) => {
  const currentPrice = Number(currentSubscription?.price) || 0;
  const currentCurrency = String(currentSubscription?.currency || 'HUF').toUpperCase();
  const nextPrice = Number(nextPriceFields?.price) || 0;
  const nextCurrency = String(nextPriceFields?.currency || currentCurrency).toUpperCase();

  if (nextPrice === currentPrice && nextCurrency === currentCurrency) {
    return undefined;
  }

  const existingHistory =
    Array.isArray(currentSubscription?.price_history) &&
    currentSubscription.price_history.length > 0
      ? [...currentSubscription.price_history]
      : buildInitialPriceHistory(
          {
            price: currentPrice,
            currency: currentCurrency,
            price_huf: currentSubscription?.price_huf,
          },
          toIsoDateString(currentSubscription?.start_date || currentSubscription?.created_at, nowIso)
        );

  const nextPriceHuf =
    nextPriceFields?.price_huf !== undefined &&
    nextPriceFields?.price_huf !== null &&
    !Number.isNaN(Number(nextPriceFields.price_huf))
      ? Number(nextPriceFields.price_huf)
      : nextCurrency === 'HUF'
        ? nextPrice
        : 0;

  existingHistory.push({
    price: nextPrice,
    currency: nextCurrency,
    price_huf: nextPriceHuf,
    changed_at: toIsoDateString(nowIso),
  });

  return existingHistory.slice(-MAX_PRICE_HISTORY_ENTRIES);
};

const normalizeSubscriptionVisibility = (value) => {
  const allowedVisibilities = new Set(['private', 'friends', 'public']);

  return allowedVisibilities.has(value) ? value : 'private';
};

const resolveNextBillingDate = ({
  nextBillingDate,
  startDate,
  billingCycle,
  trialEnabled,
  trialEndDate,
}) => {
  if (nextBillingDate) {
    return nextBillingDate;
  }

  if (trialEnabled && trialEndDate) {
    return trialEndDate;
  }

  return calculateNextBillingDate(startDate, billingCycle);
};

const buildPriceConversionFields = async (price, currency) => {
  try {
    return await convertPriceToHuf(price, currency);
  } catch (err) {
    return {
      error: {
        message: err.message || 'Exchange rate conversion failed',
      },
    };
  }
};

const getSubscriptions = async (req, res) => {
  try {
    const authUserId = req.auth?.uid;

    if (!authUserId) {
      return res.status(401).json({ error: 'Missing authenticated user' });
    }

    const {
      userId,
      limit,
      cursor,
      includeSummary,
      search,
      status,
      category,
      billingCycle,
    } = req.query;

    let targetUserId = authUserId;

    if (userId && String(userId) !== String(authUserId)) {
      const { data: targetUser, error: targetUserError } = await getUserById(userId);

      if (targetUserError || !targetUser) {
        return res.status(404).json({ error: 'User not found' });
      }

      const visibility = targetUser.profile_visibility || 'public';
      const isFriend = visibility === 'friends' ? await areFriends(authUserId, targetUser.id) : false;

      if (visibility !== 'public' && !isFriend) {
        return res.status(403).json({ error: 'You cannot view this user\'s subscriptions' });
      }

      targetUserId = targetUser.id;
    }

    const { data, error, pagination, summary } = await listSubscriptions(targetUserId, {
      limit,
      cursor,
      includeSummary: includeSummary === 'true',
      search,
      status,
      category,
      billingCycle,
    });

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    return res.json({
      data,
      ...(pagination ? { pagination } : {}),
      ...(summary ? { summary } : {}),
    });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const getSubscription = async (req, res) => {
  try {
    const authUserId = req.auth?.uid;
    const { id } = req.params;

    if (!authUserId) {
      return res.status(401).json({ error: 'Missing authenticated user' });
    }

    let access;

    try {
      access = await getSubscriptionShareAccess(authUserId, id);
    } catch (accessErr) {
      if (accessErr.message === 'Subscription not found') {
        return res.status(404).json({ error: 'Subscription not found' });
      }

      throw accessErr;
    }

    if (!access?.canAccess) {
      return res.status(403).json({ error: 'You cannot access this subscription' });
    }

    const { data, error } = await getSubscriptionById(id, authUserId);

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    return res.json({ data });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const createSubscription = async (req, res) => {
  try {
    const authUserId = req.auth?.uid;

    if (!authUserId) {
      return res.status(401).json({ error: 'Missing authenticated user' });
    }

    const {
      name,
      price,
      currency,
      billing_cycle,
      is_shared,
      start_date,
      next_billing_date,
      is_active,
      category,
      trial_enabled,
      trial_end_date,
      visibility,
      share_to_feed,
      cancel_url,
    } = req.body;

    if (!start_date) {
      return res.status(400).json({ error: 'start_date is required' });
    }

    const cancelUrlResult = validateAndNormalizeCancelUrl(cancel_url);

    if (cancelUrlResult.error) {
      return res.status(400).json({ error: cancelUrlResult.error });
    }

    const calculatedNextBillingDate = resolveNextBillingDate({
      nextBillingDate: next_billing_date,
      startDate: start_date,
      billingCycle: billing_cycle,
      trialEnabled: trial_enabled,
      trialEndDate: trial_end_date,
    });
    const conversion = await buildPriceConversionFields(price, currency);

    if (conversion.error) {
      return res.status(502).json({ error: conversion.error.message });
    }

    const nowIso = new Date().toISOString();
    const normalizedCurrency = String(currency || 'HUF').toUpperCase();
    const payload = {
      name,
      price,
      currency: normalizedCurrency,
      ...conversion,
      billing_cycle,
      is_shared,
      user_id: authUserId,
      next_billing_date: calculatedNextBillingDate || null,
      start_date,
      is_active,
      category,
      trial_enabled,
      trial_end_date,
      visibility: normalizeSubscriptionVisibility(visibility),
      share_to_feed: share_to_feed === true,
      logo_url: resolveBrandLogoUrl(name),
      cancel_url: cancelUrlResult.value,
      price_history: buildInitialPriceHistory(
        {
          price,
          currency: normalizedCurrency,
          price_huf: conversion.price_huf,
        },
        nowIso
      ),
      cancelled_at: is_active === false ? nowIso : null,
    };

    const { data, error } = await createSubscriptionRecord(payload);

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    const activityType = data?.is_shared ? 'shared_subscription' : 'subscribed_subscription';
    createSubscriptionAutoActivity(data.user_id, data, activityType, {
      force: data.share_to_feed === true,
    }).catch((activityError) => {
      console.log('[feed] failed to create subscription activity', activityError);
    });

    return res.json({ data });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const refreshExchangeRates = async (req, res) => {
  try {
    const userId = req.auth?.uid;
    const force = req.body?.force === true;

    if (!userId) {
      return res.status(401).json({ error: 'Missing authenticated user' });
    }

    const { data, error } = await refreshUserExchangeRates(userId, { force });

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    return res.json({ data });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const getSubscriptionShareInvites = async (req, res) => {
  try {
    const userId = req.auth?.uid;

    if (!userId) {
      return res.status(401).json({ error: 'Missing authenticated user' });
    }

    const { data, error } = await listUserShareInvites(userId);

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    return res.json({ data });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const inviteSubscriptionShare = async (req, res) => {
  try {
    const userId = req.auth?.uid;
    const { id } = req.params;
    const { receiver_id, share_price_huf } = req.body;

    if (!userId) {
      return res.status(401).json({ error: 'Missing authenticated user' });
    }

    if (!receiver_id) {
      return res.status(400).json({ error: 'receiver_id is required' });
    }

    const { data, error } = await inviteSubscriptionParticipant(userId, id, receiver_id, {
      share_price_huf,
    });

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    return res.json({ data });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const createSubscriptionsBulk = async (req, res) => {
  try {
    const items = req.body?.subscriptions;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'subscriptions must be a non-empty array' });
    }

    if (items.length > 20) {
      return res.status(400).json({ error: 'A maximum of 20 subscriptions can be created at once' });
    }

    const allowedBillingCycles = new Set(['weekly', 'monthly', 'yearly']);
    const userId = Number(req.auth.uid) || req.auth.uid;

    const normalizedCancelUrls = [];

    for (const item of items) {
      if (!String(item?.name || '').trim()) {
        return res.status(400).json({ error: 'Every subscription requires a name' });
      }

      if (!Number.isFinite(Number(item?.price)) || Number(item.price) < 0) {
        return res.status(400).json({ error: `Invalid price for ${item.name}` });
      }

      if (!item?.start_date) {
        return res.status(400).json({ error: `start_date is required for ${item.name}` });
      }

      if (!allowedBillingCycles.has(item?.billing_cycle)) {
        return res.status(400).json({ error: `Invalid billing cycle for ${item.name}` });
      }

      const cancelUrlResult = validateAndNormalizeCancelUrl(item?.cancel_url);

      if (cancelUrlResult.error) {
        return res.status(400).json({ error: cancelUrlResult.error });
      }

      normalizedCancelUrls.push(cancelUrlResult.value);
    }

    const nowIso = new Date().toISOString();
    const preparedSubscriptions = await Promise.all(
      items.map(async (item, index) => {
        const currency = String(item.currency || 'HUF').toUpperCase();
        const conversion = await buildPriceConversionFields(item.price, currency);

        if (conversion.error) {
          throw new Error(conversion.error.message);
        }

        return {
          name: String(item.name).trim(),
          price: Number(item.price),
          currency,
          ...conversion,
          billing_cycle: item.billing_cycle,
          is_shared: item.is_shared === true,
          user_id: userId,
          start_date: item.start_date,
          next_billing_date: resolveNextBillingDate({
            nextBillingDate: item.next_billing_date,
            startDate: item.start_date,
            billingCycle: item.billing_cycle,
            trialEnabled: false,
            trialEndDate: null,
          }) || null,
          is_active: true,
          category: item.category || 'other',
          trial_enabled: false,
          trial_end_date: null,
          visibility: normalizeSubscriptionVisibility(item.visibility),
          share_to_feed: item.share_to_feed === true,
          logo_url: resolveBrandLogoUrl(item.name),
          cancel_url: normalizedCancelUrls[index],
          price_history: buildInitialPriceHistory(
            {
              price: Number(item.price),
              currency,
              price_huf: conversion.price_huf,
            },
            nowIso
          ),
          cancelled_at: null,
        };
      })
    );

    const createdSubscriptions = [];

    try {
      for (const payload of preparedSubscriptions) {
        const { data, error } = await createSubscriptionRecord(payload);

        if (error) {
          throw new Error(error.message);
        }

        createdSubscriptions.push(data);
      }
    } catch (createError) {
      await Promise.allSettled(
        createdSubscriptions.map((subscription) =>
          deleteSubscriptionRecord(String(subscription.id))
        )
      );
      throw createError;
    }

    for (const subscription of createdSubscriptions) {
      createSubscriptionAutoActivity(
        subscription.user_id,
        subscription,
        'subscribed_subscription',
        { force: subscription.share_to_feed === true }
      ).catch((activityError) => {
        console.log('[feed] failed to create onboarding subscription activity', activityError);
      });
    }

    return res.status(201).json({
      data: createdSubscriptions,
      created_count: createdSubscriptions.length,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Unexpected error' });
  }
};

const createSubscriptionShareLink = async (req, res) => {
  try {
    const userId = req.auth?.uid;
    const { id } = req.params;

    if (!userId) {
      return res.status(401).json({ error: 'Missing authenticated user' });
    }

    const { data, error } = await getOrCreateSubscriptionShareLink(userId, id);

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    return res.json({ data });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const getSubscriptionShareLink = async (req, res) => {
  try {
    const userId = req.auth?.uid;
    const { token } = req.params;

    if (!userId) {
      return res.status(401).json({ error: 'Missing authenticated user' });
    }

    const { data, error } = await getSubscriptionShareLinkPreview(userId, token);

    if (error) {
      return res.status(404).json({ error: error.message });
    }

    return res.json({ data });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const joinSubscriptionShare = async (req, res) => {
  try {
    const userId = req.auth?.uid;
    const { token } = req.params;

    if (!userId) {
      return res.status(401).json({ error: 'Missing authenticated user' });
    }

    const { data, error } = await joinSubscriptionShareLink(userId, token);

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    return res.json({ data });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const updateSubscriptionShare = async (req, res) => {
  try {
    const userId = req.auth?.uid;
    const { id, participantUserId } = req.params;
    const fields = {};

    if (Object.prototype.hasOwnProperty.call(req.body, 'share_price_huf')) {
      fields.share_price_huf = req.body.share_price_huf;
    }

    if (Object.prototype.hasOwnProperty.call(req.body, 'settlement_status')) {
      fields.settlement_status = req.body.settlement_status;
    }

    if (Object.prototype.hasOwnProperty.call(req.body, 'settlement_note')) {
      fields.settlement_note = req.body.settlement_note;
    }

    if (!userId) {
      return res.status(401).json({ error: 'Missing authenticated user' });
    }

    const { data, error } = await updateSubscriptionShareParticipant(userId, id, participantUserId, fields);

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    return res.json({ data });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const removeSubscriptionShare = async (req, res) => {
  try {
    const userId = req.auth?.uid;
    const { id, participantUserId } = req.params;

    if (!userId) {
      return res.status(401).json({ error: 'Missing authenticated user' });
    }

    const { data, error } = await removeSubscriptionShareParticipant(userId, id, participantUserId);

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    return res.json({ data });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const getSubscriptionShareOverview = async (req, res) => {
  try {
    const userId = req.auth?.uid;
    const { id } = req.params;

    if (!userId) {
      return res.status(401).json({ error: 'Missing authenticated user' });
    }

    const access = await getSubscriptionShareAccess(userId, id);

    if (!access.canAccess) {
      return res.status(403).json({ error: 'You cannot access this shared subscription' });
    }

    const { data, error } = await getSubscriptionById(id, userId);

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    return res.json({
      data: {
        subscription: data,
        role: access.role,
      },
    });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const respondToSubscriptionShare = async (req, res) => {
  try {
    const userId = req.auth?.uid;
    const { inviteId, action } = req.params;

    if (!userId) {
      return res.status(401).json({ error: 'Missing authenticated user' });
    }

    const { data, error } = await respondToSubscriptionShareInvite(userId, inviteId, action);

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    return res.json({ data });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const getSubscriptionShareMessages = async (req, res) => {
  try {
    const userId = req.auth?.uid;
    const { id } = req.params;

    if (!userId) {
      return res.status(401).json({ error: 'Missing authenticated user' });
    }

    const { data, error } = await listSubscriptionShareMessages(userId, id);

    if (error) {
      return res.status(error.status || 500).json({ error: error.message });
    }

    return res.json({ data });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const sendSubscriptionShareMessage = async (req, res) => {
  try {
    const userId = req.auth?.uid;
    const { id } = req.params;
    const { body, message } = req.body;

    if (!userId) {
      return res.status(401).json({ error: 'Missing authenticated user' });
    }

    const { data, error } = await createSubscriptionShareMessage(userId, id, body || message);

    if (error) {
      return res.status(error.status || 500).json({ error: error.message });
    }

    return res.json({ data });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const deleteSubscription = async (req, res) => {
  try {
    const authUserId = req.auth?.uid;
    const { id } = req.params;

    if (!authUserId) {
      return res.status(401).json({ error: 'Missing authenticated user' });
    }

    const { data: currentSubscription, error: getError } = await getSubscriptionById(id);

    if (getError) {
      return res
        .status(getError.message === 'Subscription not found' ? 404 : 500)
        .json({ error: getError.message });
    }

    if (!currentSubscription) {
      return res.status(404).json({ error: 'Subscription not found' });
    }

    if (String(currentSubscription.user_id) !== String(authUserId)) {
      return res.status(403).json({ error: 'Only the owner can delete this subscription' });
    }

    const { error } = await deleteSubscriptionRecord(id);

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    if (currentSubscription?.user_id && currentSubscription.is_active !== false) {
      createSubscriptionAutoActivity(
        currentSubscription.user_id,
        currentSubscription,
        'cancelled_subscription'
      ).catch((activityError) => {
        console.log('[feed] failed to create subscription delete activity', activityError);
      });
    }

    return res.json({ message: `Subscription with ID ${id} deleted successfully` });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const updateSubscription = async (req, res) => {
  try {
    const authUserId = req.auth?.uid;
    const { id } = req.params;

    if (!authUserId) {
      return res.status(401).json({ error: 'Missing authenticated user' });
    }

    const {
      name,
      price,
      currency,
      billing_cycle,
      is_shared,
      start_date,
      next_billing_date,
      is_active,
      category,
      trial_enabled,
      trial_end_date,
      visibility,
      share_to_feed,
      cancel_url,
    } = req.body;

    const hasCancelUrlInput =
      Object.prototype.hasOwnProperty.call(req.body, 'cancel_url') && cancel_url !== undefined;
    let normalizedCancelUrl;

    if (hasCancelUrlInput) {
      const cancelUrlResult = validateAndNormalizeCancelUrl(cancel_url);

      if (cancelUrlResult.error) {
        return res.status(400).json({ error: cancelUrlResult.error });
      }

      normalizedCancelUrl = cancelUrlResult.value;
    }

    const { data: currentSubscription, error: getError } = await getSubscriptionById(id);

    if (getError) {
      return res.status(getError.message === 'Subscription not found' ? 404 : 500).json({ error: getError.message });
    }

    if (!currentSubscription) {
      return res.status(404).json({ error: 'Subscription not found' });
    }

    if (String(currentSubscription.user_id) !== String(authUserId)) {
      return res.status(403).json({ error: 'Only the owner can update this subscription' });
    }

    const hasPriceInput =
      Object.prototype.hasOwnProperty.call(req.body, 'price') && price !== undefined;
    const hasCurrencyInput =
      Object.prototype.hasOwnProperty.call(req.body, 'currency') && currency !== undefined;
    const parsedPriceInput =
      hasPriceInput &&
      (typeof price === 'number' || (typeof price === 'string' && price.trim() !== ''))
        ? Number(price)
        : NaN;

    if (hasPriceInput && (!Number.isFinite(parsedPriceInput) || parsedPriceInput < 0)) {
      return res.status(400).json({ error: 'Érvénytelen ár' });
    }

    const currentPriceNum = Number(currentSubscription.price);
    const resolvedPrice = hasPriceInput ? parsedPriceInput : currentSubscription.price;
    const currentCurrencyNorm = String(currentSubscription.currency || 'HUF').toUpperCase();
    const resolvedCurrency = hasCurrencyInput
      ? String(currency || 'HUF').toUpperCase()
      : currentCurrencyNorm;
    const priceChanged = hasPriceInput && Number(resolvedPrice) !== currentPriceNum;
    const currencyChanged = hasCurrencyInput && resolvedCurrency !== currentCurrencyNorm;
    const missingPriceHuf =
      currentSubscription.price_huf === undefined || currentSubscription.price_huf === null;
    const needsPriceConversion = priceChanged || currencyChanged || missingPriceHuf;

    let conversion = {};

    if (needsPriceConversion) {
      conversion = await buildPriceConversionFields(resolvedPrice, resolvedCurrency);

      if (conversion.error) {
        return res.status(502).json({ error: conversion.error.message });
      }
    }

    const hasScheduleInput =
      next_billing_date !== undefined ||
      start_date !== undefined ||
      billing_cycle !== undefined ||
      trial_enabled !== undefined ||
      trial_end_date !== undefined;

    const resolvedStartDate =
      start_date ?? currentSubscription.start_date ?? currentSubscription.next_billing_date;
    const resolvedBillingCycle = billing_cycle ?? currentSubscription.billing_cycle;
    const resolvedName = name ?? currentSubscription.name;
    const resolvedVisibility =
      visibility === undefined ? undefined : normalizeSubscriptionVisibility(visibility);
    const calculatedNextBillingDate = hasScheduleInput
      ? resolveNextBillingDate({
          nextBillingDate: next_billing_date,
          startDate: resolvedStartDate,
          billingCycle: resolvedBillingCycle,
          trialEnabled: trial_enabled ?? currentSubscription.trial_enabled,
          trialEndDate: trial_end_date ?? currentSubscription.trial_end_date,
        })
      : undefined;

    const nextPriceHuf =
      conversion.price_huf !== undefined ? conversion.price_huf : currentSubscription.price_huf;
    const updatedPriceHistory =
      priceChanged || currencyChanged
        ? buildUpdatedPriceHistory(currentSubscription, {
            price: resolvedPrice,
            currency: resolvedCurrency,
            price_huf: nextPriceHuf,
          })
        : undefined;

    let nextCancelledAt;
    if (currentSubscription.is_active !== false && is_active === false) {
      nextCancelledAt = new Date().toISOString();
    } else if (currentSubscription.is_active === false && is_active === true) {
      nextCancelledAt = null;
    }

    const payload = {
      name,
      price: hasPriceInput ? resolvedPrice : undefined,
      currency: hasCurrencyInput ? resolvedCurrency : undefined,
      ...conversion,
      billing_cycle,
      is_shared,
      start_date,
      next_billing_date: calculatedNextBillingDate,
      is_active,
      category,
      trial_enabled,
      trial_end_date,
      visibility: resolvedVisibility,
      share_to_feed,
      logo_url: name !== undefined || !currentSubscription.logo_url ? resolveBrandLogoUrl(resolvedName) : undefined,
      cancel_url: normalizedCancelUrl,
      price_history: updatedPriceHistory,
      cancelled_at: nextCancelledAt,
    };

    const { data, error } = await updateSubscriptionRecord(id, payload);

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    if (currentSubscription.is_active !== false && data?.is_active === false) {
      createSubscriptionAutoActivity(data.user_id, data, 'cancelled_subscription', {
        force: data.share_to_feed === true,
      }).catch((activityError) => {
        console.log('[feed] failed to create subscription cancellation activity', activityError);
      });
    } else if (currentSubscription.is_shared !== true && data?.is_shared === true) {
      createSubscriptionAutoActivity(data.user_id, data, 'shared_subscription', {
        force: data.share_to_feed === true,
      }).catch((activityError) => {
        console.log('[feed] failed to create shared subscription activity', activityError);
      });
    }

    return res.json({ data });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const getSubscriptionShareSettlements = async (req, res) => {
  try {
    const userId = req.auth?.uid;
    const { id } = req.params;
    const { period, periodKey } = req.query;

    if (!userId) {
      return res.status(401).json({ error: 'Missing authenticated user' });
    }

    const { data, error } = await getMonthlySettlements(userId, id, period || periodKey);

    if (error) {
      return res.status(error.status || 500).json({ error: error.message });
    }

    return res.json({ data });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const markSubscriptionSettlementPaid = async (req, res) => {
  try {
    const userId = req.auth?.uid;
    const { id, memberId } = req.params;
    const periodKey = req.body?.periodKey || req.body?.period || req.query?.period;
    const paymentMethod = req.body?.paymentMethod ?? req.body?.payment_method;

    if (!userId) {
      return res.status(401).json({ error: 'Missing authenticated user' });
    }

    const { data, error } = await markSettlementPaid(userId, id, memberId, {
      periodKey,
      paymentMethod,
    });

    if (error) {
      return res.status(error.status || 400).json({ error: error.message });
    }

    return res.json({ data });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const confirmSubscriptionSettlement = async (req, res) => {
  try {
    const userId = req.auth?.uid;
    const { id, memberId } = req.params;
    const periodKey = req.body?.periodKey || req.body?.period || req.query?.period;
    const paymentMethod = req.body?.paymentMethod ?? req.body?.payment_method;

    if (!userId) {
      return res.status(401).json({ error: 'Missing authenticated user' });
    }

    const { data, error } = await confirmSettlement(userId, id, memberId, {
      periodKey,
      paymentMethod,
    });

    if (error) {
      return res.status(error.status || 400).json({ error: error.message });
    }

    return res.json({ data });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const revertSubscriptionSettlement = async (req, res) => {
  try {
    const userId = req.auth?.uid;
    const { id, memberId } = req.params;
    const periodKey = req.body?.periodKey || req.body?.period || req.query?.period;

    if (!userId) {
      return res.status(401).json({ error: 'Missing authenticated user' });
    }

    const { data, error } = await revertSettlement(userId, id, memberId, { periodKey });

    if (error) {
      return res.status(error.status || 400).json({ error: error.message });
    }

    return res.json({ data });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const remindSubscriptionSettlement = async (req, res) => {
  try {
    const userId = req.auth?.uid;
    const { id, memberId } = req.params;
    const periodKey = req.body?.periodKey || req.body?.period || req.query?.period;

    if (!userId) {
      return res.status(401).json({ error: 'Missing authenticated user' });
    }

    const { data, error } = await remindSettlementMember(userId, id, memberId, { periodKey });

    if (error) {
      return res.status(error.status || 400).json({
        error: error.message,
        ...(error.nextRemindAt ? { nextRemindAt: error.nextRemindAt } : {}),
      });
    }

    return res.json({ data });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

module.exports = {
  validateAndNormalizeCancelUrl,
  buildInitialPriceHistory,
  buildUpdatedPriceHistory,
  getSubscriptions,
  getSubscription,
  createSubscription,
  createSubscriptionsBulk,
  deleteSubscription,
  updateSubscription,
  refreshExchangeRates,
  getSubscriptionShareInvites,
  createSubscriptionShareLink,
  inviteSubscriptionShare,
  getSubscriptionShareLink,
  joinSubscriptionShare,
  removeSubscriptionShare,
  getSubscriptionShareOverview,
  respondToSubscriptionShare,
  getSubscriptionShareMessages,
  sendSubscriptionShareMessage,
  updateSubscriptionShare,
  getSubscriptionShareSettlements,
  markSubscriptionSettlementPaid,
  confirmSubscriptionSettlement,
  revertSubscriptionSettlement,
  remindSubscriptionSettlement,
};
