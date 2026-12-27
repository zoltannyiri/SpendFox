const { admin, db } = require('./firestoreClient');
const { getUserById } = require('./userService');
const { sendPushToUser } = require('./pushTokenService');
const { emitSubscriptionSettlementUpdated } = require('./socketService');
const { getSubscriptionShareAccess } = require('./subscriptionShareService');
const { hasAnyPayoutInfo, sanitizePayoutInfo } = require('../utils/payoutInfo');
const { buildSubscriptionNotificationData } = require('../templates/notifications/subscriptionPushTemplate');

const subscriptionsCollection = db.collection('subscriptions');
const shareInvitesCollection = db.collection('subscription_share_invites');

const VALID_PAYMENT_METHODS = new Set(['revolut', 'wise', 'bank_transfer', 'cash', 'other']);
const REMIND_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const PERIOD_KEY_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

const HUNGARIAN_MONTHS = [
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

const toServiceError = (err) => ({
  message: err.message || 'Firestore operation failed',
  status: err.status || 500,
});

const createHttpError = (status, message, extra = {}) => {
  const err = new Error(message);
  err.status = status;
  Object.assign(err, extra);
  return err;
};

const getCurrentPeriodKey = (now = new Date()) => {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
};

const normalizePeriodKey = (period) => {
  if (period === undefined || period === null || String(period).trim() === '') {
    return getCurrentPeriodKey();
  }

  const trimmed = String(period).trim();

  if (!PERIOD_KEY_REGEX.test(trimmed)) {
    throw createHttpError(400, 'Érvénytelen hónap formátum (elvárt: YYYY-MM)');
  }

  return trimmed;
};

const formatPeriodLabelHu = (periodKey) => {
  const match = String(periodKey || '').match(/^(\d{4})-(\d{2})$/);

  if (!match) {
    return String(periodKey || '');
  }

  const [, year, month] = match;
  const monthName = HUNGARIAN_MONTHS[Number(month) - 1] || month;

  return `${year}. ${monthName}`;
};

const formatAmountText = (amount, currency = 'HUF') => {
  const numeric = Number(amount) || 0;
  const normalizedCurrency = String(currency || 'HUF').toUpperCase();

  if (normalizedCurrency === 'HUF') {
    return `${Math.round(numeric).toLocaleString('hu-HU')} Ft`;
  }

  const formatted = Number.isInteger(numeric)
    ? numeric.toLocaleString('hu-HU')
    : numeric.toLocaleString('hu-HU', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });

  return `${formatted} ${normalizedCurrency}`;
};

const timestampToMillis = (value) => {
  if (!value) {
    return null;
  }

  if (typeof value === 'number') {
    return value;
  }

  if (typeof value.toMillis === 'function') {
    return value.toMillis();
  }

  if (typeof value._seconds === 'number') {
    return value._seconds * 1000 + Math.floor((value._nanoseconds || 0) / 1e6);
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.getTime();
};

const timestampToIso = (value) => {
  const millis = timestampToMillis(value);
  return millis ? new Date(millis).toISOString() : null;
};

const sanitizeUser = (user) => {
  if (!user) {
    return null;
  }

  return {
    id: user.id,
    email: user.email,
    full_name: user.full_name,
    username: user.username,
    avatar_url: user.avatar_url,
    profile_slug: user.profile_slug,
  };
};

const getUserDisplayName = (user, fallback = 'Valaki') =>
  user?.full_name || user?.username || user?.email || fallback;

const getPriceInHuf = (subscription) => {
  const convertedPrice = Number(subscription.price_huf);

  if (!Number.isNaN(convertedPrice) && convertedPrice >= 0) {
    return convertedPrice;
  }

  if ((subscription.currency || 'HUF') === 'HUF') {
    return Number(subscription.price) || 0;
  }

  return 0;
};

const roundByCurrency = (amount, currency) => {
  const numeric = Number(amount) || 0;

  if (String(currency || 'HUF').toUpperCase() === 'HUF') {
    return Math.round(numeric);
  }

  return Math.round(numeric * 100) / 100;
};

const parseOptionalShare = (value) => {
  if (value === undefined || value === null || value === '') {
    return null;
  }

  const numeric = Number(value);

  return !Number.isNaN(numeric) && numeric >= 0 ? numeric : null;
};

const toMonthlyAmount = (amount, billingCycle) => {
  const numeric = Number(amount) || 0;

  if (billingCycle === 'yearly') {
    return numeric / 12;
  }

  if (billingCycle === 'weekly') {
    return numeric * 4;
  }

  return numeric;
};

const computeMemberShare = (subscription, acceptedInvites, targetInvite) => {
  const fixedInviteShares = acceptedInvites
    .map((invite) => parseOptionalShare(invite.share_price_huf))
    .filter((value) => value !== null);
  const fixedTotal = fixedInviteShares.reduce((total, value) => total + value, 0);
  const totalPriceHuf = getPriceInHuf(subscription);
  const flexibleParticipantCount =
    1 + acceptedInvites.filter((invite) => parseOptionalShare(invite.share_price_huf) === null).length;
  const flexibleShareHuf =
    Math.max(totalPriceHuf - fixedTotal, 0) / Math.max(flexibleParticipantCount, 1);

  const fixedShare = parseOptionalShare(targetInvite.share_price_huf);
  const hasCustomShare = fixedShare !== null;
  const cycleSharePriceHuf = hasCustomShare ? fixedShare : flexibleShareHuf;
  const billingCycle = subscription.billing_cycle || 'monthly';
  const monthlySharePriceHuf = toMonthlyAmount(cycleSharePriceHuf, billingCycle);

  const currency = String(subscription.currency || 'HUF').toUpperCase();

  if (currency === 'HUF') {
    return {
      expectedAmount: roundByCurrency(monthlySharePriceHuf, 'HUF'),
      currency: 'HUF',
    };
  }

  const rawPrice = Number(subscription.price);

  if (!hasCustomShare && totalPriceHuf > 0 && !Number.isNaN(rawPrice) && rawPrice > 0) {
    const ratio = cycleSharePriceHuf / totalPriceHuf;
    const monthlyOriginalAmount = toMonthlyAmount(rawPrice * ratio, billingCycle);

    return {
      expectedAmount: roundByCurrency(monthlyOriginalAmount, currency),
      currency,
    };
  }

  const exchangeRate = Number(subscription.exchange_rate_to_huf);

  if (!Number.isNaN(exchangeRate) && exchangeRate > 0) {
    return {
      expectedAmount: roundByCurrency(monthlySharePriceHuf / exchangeRate, currency),
      currency,
    };
  }

  return {
    expectedAmount: roundByCurrency(monthlySharePriceHuf, 'HUF'),
    currency: 'HUF',
  };
};

const normalizePaymentMethod = (value) => {
  if (value === undefined || value === null || value === '') {
    return null;
  }

  const normalized = String(value).trim().toLowerCase();

  if (!VALID_PAYMENT_METHODS.has(normalized)) {
    throw createHttpError(
      400,
      'Érvénytelen fizetési mód (revolut, wise, bank_transfer, cash, other)'
    );
  }

  return normalized;
};

const buildSettlementDocId = (periodKey, memberId) => `${periodKey}_${String(memberId)}`;

const createSubscriptionSettlementService = (deps = {}) => {
  const getAccess = deps.getSubscriptionShareAccess || getSubscriptionShareAccess;
  const fetchUserById = deps.getUserById || getUserById;
  const pushToUser = deps.sendPushToUser || sendPushToUser;
  const emitSettlementUpdate =
    deps.emitSubscriptionSettlementUpdated || emitSubscriptionSettlementUpdated;
  const nowFn = deps.now || (() => Date.now());
  const serverTimestamp =
    deps.serverTimestamp || (() => admin.firestore.FieldValue.serverTimestamp());

  const getSettlementsCollection = (subscriptionId) => {
    if (deps.getSettlementsCollection) {
      return deps.getSettlementsCollection(subscriptionId);
    }

    return subscriptionsCollection.doc(String(subscriptionId)).collection('settlements');
  };

  const listAcceptedInvites = async (subscriptionId) => {
    if (deps.listAcceptedInvites) {
      return deps.listAcceptedInvites(subscriptionId);
    }

    const snapshot = await shareInvitesCollection
      .where('subscription_id', '==', String(subscriptionId))
      .get();

    return snapshot.docs
      .map((doc) => ({ id: Number(doc.id) || doc.id, ...doc.data() }))
      .filter((invite) => invite.status === 'accepted');
  };

  const assertAccess = async (currentUserId, subscriptionId) => {
    let access;

    try {
      access = await getAccess(currentUserId, subscriptionId);
    } catch (err) {
      if (err.message === 'Subscription not found') {
        throw createHttpError(404, 'Subscription not found');
      }

      throw err;
    }

    if (!access?.canAccess) {
      throw createHttpError(403, 'You cannot access this shared subscription');
    }

    return access;
  };

  const buildMemberRecord = ({
    periodKey,
    memberId,
    computedShare,
    storedDoc,
    user,
    nowMs,
  }) => {
    const status = storedDoc?.status || 'pending';
    const useStoredAmount =
      storedDoc &&
      (status === 'confirmed' || status === 'marked_paid') &&
      typeof storedDoc.expectedAmount === 'number' &&
      !Number.isNaN(storedDoc.expectedAmount);

    const expectedAmount = useStoredAmount
      ? storedDoc.expectedAmount
      : computedShare.expectedAmount;
    const currency = useStoredAmount && storedDoc.currency
      ? storedDoc.currency
      : computedShare.currency;

    const lastRemindedMs = timestampToMillis(storedDoc?.lastRemindedAt);
    const nextRemindMs =
      lastRemindedMs && nowMs - lastRemindedMs < REMIND_COOLDOWN_MS
        ? lastRemindedMs + REMIND_COOLDOWN_MS
        : null;

    return {
      periodKey,
      memberId: String(memberId),
      expectedAmount,
      currency,
      status,
      paymentMethod: storedDoc?.paymentMethod || null,
      markedPaidAt: timestampToIso(storedDoc?.markedPaidAt),
      confirmedAt: timestampToIso(storedDoc?.confirmedAt),
      confirmedBy: storedDoc?.confirmedBy ? String(storedDoc.confirmedBy) : null,
      lastRemindedAt: timestampToIso(storedDoc?.lastRemindedAt),
      updatedAt: timestampToIso(storedDoc?.updatedAt),
      canRemind: status === 'pending' && !nextRemindMs,
      nextRemindAt: nextRemindMs ? new Date(nextRemindMs).toISOString() : null,
      user: sanitizeUser(user),
    };
  };

  const getMonthlySettlements = async (currentUserId, subscriptionId, period) => {
    try {
      const periodKey = normalizePeriodKey(period);
      const access = await assertAccess(currentUserId, subscriptionId);
      const subscription = access.subscription;
      const acceptedInvites = await listAcceptedInvites(subscriptionId);
      const ownerResult = await fetchUserById(subscription.user_id);
      const ownerData = ownerResult?.data || null;
      const settlementsCol = getSettlementsCollection(subscriptionId);
      const nowMs = nowFn();

      const members = await Promise.all(
        acceptedInvites.map(async (invite) => {
          const memberId = String(invite.receiver_id);
          const docId = buildSettlementDocId(periodKey, memberId);
          const [memberDocSnap, memberUserResult] = await Promise.all([
            settlementsCol.doc(docId).get(),
            fetchUserById(memberId),
          ]);
          const storedDoc = memberDocSnap.exists ? memberDocSnap.data() : null;
          const computedShare = computeMemberShare(subscription, acceptedInvites, invite);

          return buildMemberRecord({
            periodKey,
            memberId,
            computedShare,
            storedDoc,
            user: memberUserResult?.data || null,
            nowMs,
          });
        })
      );

      const currency = String(
        members[0]?.currency || subscription.currency || 'HUF'
      ).toUpperCase();
      const totalExpected = roundByCurrency(
        members.reduce((sum, item) => sum + (Number(item.expectedAmount) || 0), 0),
        currency
      );
      const totalConfirmed = roundByCurrency(
        members
          .filter((item) => item.status === 'confirmed')
          .reduce((sum, item) => sum + (Number(item.expectedAmount) || 0), 0),
        currency
      );
      const paidCount = members.filter((item) => item.status === 'confirmed').length;
      const markedPaidCount = members.filter((item) => item.status === 'marked_paid').length;
      const pendingCount = members.filter((item) => item.status === 'pending').length;

      const resolvedPayoutInfo = hasAnyPayoutInfo(subscription.payoutInfo)
        ? sanitizePayoutInfo(subscription.payoutInfo)
        : sanitizePayoutInfo(ownerData?.payoutInfo || ownerData?.payout_info);

      return {
        data: {
          subscriptionId: String(subscription.id),
          subscriptionName: subscription.name || 'Előfizetés',
          periodKey,
          role: access.role,
          currency,
          summary: {
            totalExpected,
            totalConfirmed,
            paidCount,
            markedPaidCount,
            pendingCount,
            totalCount: members.length,
            currency,
          },
          owner: sanitizeUser(ownerData),
          payoutInfo: resolvedPayoutInfo,
          hasPayoutInfo: hasAnyPayoutInfo(resolvedPayoutInfo),
          members,
        },
        error: null,
      };
    } catch (err) {
      return { data: null, error: toServiceError(err) };
    }
  };

  const markSettlementPaid = async (
    currentUserId,
    subscriptionId,
    memberId,
    { periodKey: rawPeriod, paymentMethod: rawMethod } = {}
  ) => {
    try {
      const periodKey = normalizePeriodKey(rawPeriod);
      const access = await assertAccess(currentUserId, subscriptionId);
      const subscription = access.subscription;

      if (access.role === 'owner' || String(subscription.user_id) === String(memberId)) {
        throw createHttpError(403, 'A tulajdonos nem jelölhet befizetést saját magának');
      }

      if (String(currentUserId) !== String(memberId)) {
        throw createHttpError(403, 'Csak a saját befizetésedet jelölheted elutaltként');
      }

      const acceptedInvites = await listAcceptedInvites(subscriptionId);
      const memberInvite = acceptedInvites.find(
        (invite) => String(invite.receiver_id) === String(memberId)
      );

      if (!memberInvite) {
        throw createHttpError(403, 'Nem vagy aktív tagja ennek a megosztott előfizetésnek');
      }

      const paymentMethod = normalizePaymentMethod(rawMethod);
      const computedShare = computeMemberShare(subscription, acceptedInvites, memberInvite);
      const settlementsCol = getSettlementsCollection(subscriptionId);
      const docRef = settlementsCol.doc(buildSettlementDocId(periodKey, memberId));
      const existingSnap = await docRef.get();
      const existingDoc = existingSnap.exists ? existingSnap.data() : null;

      if (existingDoc?.status === 'confirmed') {
        throw createHttpError(400, 'Ez a havi befizetés már jóvá lett hagyva');
      }

      const nowTs = serverTimestamp();
      const payload = {
        subscriptionId: String(subscription.id),
        periodKey,
        memberId: String(memberId),
        expectedAmount: computedShare.expectedAmount,
        currency: computedShare.currency,
        status: 'marked_paid',
        paymentMethod,
        markedPaidAt: nowTs,
        confirmedAt: null,
        confirmedBy: null,
        lastRemindedAt: existingDoc?.lastRemindedAt || null,
        updatedAt: nowTs,
      };

      await docRef.set(payload, { merge: true });
      const updatedSnap = await docRef.get();
      const memberUserResult = await fetchUserById(memberId);
      const memberName = getUserDisplayName(memberUserResult?.data, 'Egy tag');
      const amountText = formatAmountText(computedShare.expectedAmount, computedShare.currency);
      const monthLabel = formatPeriodLabelHu(periodKey);

      pushToUser({
        uid: String(subscription.user_id),
        title: `${subscription.name || 'Közös előfizetés'} – befizetés jelezve`,
        body: `${memberName} jelezte, hogy elutalta a(z) ${amountText} részt (${subscription.name || 'Előfizetés'} – ${monthLabel}).`,
        data: buildSubscriptionNotificationData({
          type: 'subscription_settlement_marked_paid',
          screen: 'SubscriptionShare',
          subscriptionId: subscription.id,
          periodKey,
          extra: { memberId },
        }),
      }).catch((err) => {
        console.log('[push] failed to send mark-paid notification:', err?.message || err);
      });

      const recipientUserIds = [
        String(subscription.user_id),
        ...acceptedInvites.map((invite) => String(invite.receiver_id)),
      ];
      emitSettlementUpdate({
        subscriptionId: String(subscription.id),
        periodKey,
        memberId: String(memberId),
        status: 'marked_paid',
        recipientUserIds,
      });

      return {
        data: buildMemberRecord({
          periodKey,
          memberId,
          computedShare,
          storedDoc: updatedSnap.exists ? updatedSnap.data() : payload,
          user: memberUserResult?.data || null,
          nowMs: nowFn(),
        }),
        error: null,
      };
    } catch (err) {
      return { data: null, error: toServiceError(err) };
    }
  };

  const confirmSettlement = async (
    currentUserId,
    subscriptionId,
    memberId,
    { periodKey: rawPeriod, paymentMethod: rawMethod } = {}
  ) => {
    try {
      const periodKey = normalizePeriodKey(rawPeriod);
      const access = await assertAccess(currentUserId, subscriptionId);
      const subscription = access.subscription;

      if (access.role !== 'owner' || String(subscription.user_id) !== String(currentUserId)) {
        throw createHttpError(403, 'Csak a megosztás tulajdonosa hagyhatja jóvá a befizetést');
      }

      if (String(subscription.user_id) === String(memberId)) {
        throw createHttpError(400, 'A tulajdonos részére nem szükséges elszámolási jóváhagyás');
      }

      const acceptedInvites = await listAcceptedInvites(subscriptionId);
      const memberInvite = acceptedInvites.find(
        (invite) => String(invite.receiver_id) === String(memberId)
      );

      if (!memberInvite) {
        throw createHttpError(404, 'Aktív résztvevő nem található');
      }

      const paymentMethod = rawMethod !== undefined ? normalizePaymentMethod(rawMethod) : undefined;
      const computedShare = computeMemberShare(subscription, acceptedInvites, memberInvite);
      const settlementsCol = getSettlementsCollection(subscriptionId);
      const docRef = settlementsCol.doc(buildSettlementDocId(periodKey, memberId));
      const existingSnap = await docRef.get();
      const existingDoc = existingSnap.exists ? existingSnap.data() : null;
      const nowTs = serverTimestamp();

      const payload = {
        subscriptionId: String(subscription.id),
        periodKey,
        memberId: String(memberId),
        expectedAmount:
          typeof existingDoc?.expectedAmount === 'number' && !Number.isNaN(existingDoc.expectedAmount)
            ? existingDoc.expectedAmount
            : computedShare.expectedAmount,
        currency: existingDoc?.currency || computedShare.currency,
        status: 'confirmed',
        paymentMethod:
          paymentMethod !== undefined ? paymentMethod : existingDoc?.paymentMethod || null,
        markedPaidAt: existingDoc?.markedPaidAt || nowTs,
        confirmedAt: nowTs,
        confirmedBy: String(currentUserId),
        lastRemindedAt: existingDoc?.lastRemindedAt || null,
        updatedAt: nowTs,
      };

      await docRef.set(payload, { merge: true });
      const [updatedSnap, ownerUserResult, memberUserResult] = await Promise.all([
        docRef.get(),
        fetchUserById(currentUserId),
        fetchUserById(memberId),
      ]);

      const ownerName = getUserDisplayName(ownerUserResult?.data, 'A tulajdonos');
      const monthLabel = formatPeriodLabelHu(periodKey);

      pushToUser({
        uid: String(memberId),
        title: `${subscription.name || 'Közös előfizetés'} – befizetés jóváhagyva`,
        body: `${ownerName} jóváhagyta a(z) ${monthLabel} havi befizetésedet (${subscription.name || 'Előfizetés'}).`,
        data: buildSubscriptionNotificationData({
          type: 'subscription_settlement_confirmed',
          screen: 'SubscriptionShare',
          subscriptionId: subscription.id,
          periodKey,
          extra: { memberId },
        }),
      }).catch((err) => {
        console.log('[push] failed to send confirm notification:', err?.message || err);
      });

      const recipientUserIds = [
        String(subscription.user_id),
        ...acceptedInvites.map((invite) => String(invite.receiver_id)),
      ];
      emitSettlementUpdate({
        subscriptionId: String(subscription.id),
        periodKey,
        memberId: String(memberId),
        status: 'confirmed',
        recipientUserIds,
      });

      return {
        data: buildMemberRecord({
          periodKey,
          memberId,
          computedShare,
          storedDoc: updatedSnap.exists ? updatedSnap.data() : payload,
          user: memberUserResult?.data || null,
          nowMs: nowFn(),
        }),
        error: null,
      };
    } catch (err) {
      return { data: null, error: toServiceError(err) };
    }
  };

  const revertSettlement = async (
    currentUserId,
    subscriptionId,
    memberId,
    { periodKey: rawPeriod } = {}
  ) => {
    try {
      const periodKey = normalizePeriodKey(rawPeriod);
      const access = await assertAccess(currentUserId, subscriptionId);
      const subscription = access.subscription;

      if (access.role !== 'owner' || String(subscription.user_id) !== String(currentUserId)) {
        throw createHttpError(403, 'Csak a megosztás tulajdonosa állíthatja vissza a státuszt');
      }

      const acceptedInvites = await listAcceptedInvites(subscriptionId);
      const memberInvite = acceptedInvites.find(
        (invite) => String(invite.receiver_id) === String(memberId)
      );

      if (!memberInvite) {
        throw createHttpError(404, 'Aktív résztvevő nem található');
      }

      const computedShare = computeMemberShare(subscription, acceptedInvites, memberInvite);
      const settlementsCol = getSettlementsCollection(subscriptionId);
      const docRef = settlementsCol.doc(buildSettlementDocId(periodKey, memberId));
      const existingSnap = await docRef.get();
      const existingDoc = existingSnap.exists ? existingSnap.data() : null;
      const nowTs = serverTimestamp();

      const payload = {
        subscriptionId: String(subscription.id),
        periodKey,
        memberId: String(memberId),
        expectedAmount: computedShare.expectedAmount,
        currency: computedShare.currency,
        status: 'pending',
        paymentMethod: null,
        markedPaidAt: null,
        confirmedAt: null,
        confirmedBy: null,
        lastRemindedAt: existingDoc?.lastRemindedAt || null,
        updatedAt: nowTs,
      };

      await docRef.set(payload, { merge: true });
      const [updatedSnap, memberUserResult] = await Promise.all([
        docRef.get(),
        fetchUserById(memberId),
      ]);

      const recipientUserIds = [
        String(subscription.user_id),
        ...acceptedInvites.map((invite) => String(invite.receiver_id)),
      ];
      emitSettlementUpdate({
        subscriptionId: String(subscription.id),
        periodKey,
        memberId: String(memberId),
        status: 'pending',
        recipientUserIds,
      });

      return {
        data: buildMemberRecord({
          periodKey,
          memberId,
          computedShare,
          storedDoc: updatedSnap.exists ? updatedSnap.data() : payload,
          user: memberUserResult?.data || null,
          nowMs: nowFn(),
        }),
        error: null,
      };
    } catch (err) {
      return { data: null, error: toServiceError(err) };
    }
  };

  const remindSettlementMember = async (
    currentUserId,
    subscriptionId,
    memberId,
    { periodKey: rawPeriod } = {}
  ) => {
    try {
      const periodKey = normalizePeriodKey(rawPeriod);
      const access = await assertAccess(currentUserId, subscriptionId);
      const subscription = access.subscription;

      if (access.role !== 'owner' || String(subscription.user_id) !== String(currentUserId)) {
        throw createHttpError(403, 'Csak a megosztás tulajdonosa küldhet emlékeztetőt');
      }

      const acceptedInvites = await listAcceptedInvites(subscriptionId);
      const memberInvite = acceptedInvites.find(
        (invite) => String(invite.receiver_id) === String(memberId)
      );

      if (!memberInvite) {
        throw createHttpError(404, 'Aktív résztvevő nem található');
      }

      const settlementsCol = getSettlementsCollection(subscriptionId);
      const docRef = settlementsCol.doc(buildSettlementDocId(periodKey, memberId));
      const existingSnap = await docRef.get();
      const existingDoc = existingSnap.exists ? existingSnap.data() : null;
      const currentStatus = existingDoc?.status || 'pending';

      if (currentStatus !== 'pending') {
        throw createHttpError(400, 'Csak függőben lévő tagnak küldhető emlékeztető');
      }

      const nowMs = nowFn();
      const lastRemindedMs = timestampToMillis(existingDoc?.lastRemindedAt);

      if (lastRemindedMs && nowMs - lastRemindedMs < REMIND_COOLDOWN_MS) {
        const nextRemindAt = new Date(lastRemindedMs + REMIND_COOLDOWN_MS).toISOString();
        throw createHttpError(
          429,
          'Ehhez a hónaphoz 24 órán belül már küldtél emlékeztetőt ennek a tagnak.',
          { nextRemindAt }
        );
      }

      const computedShare = computeMemberShare(subscription, acceptedInvites, memberInvite);
      const [ownerUserResult, memberUserResult] = await Promise.all([
        fetchUserById(currentUserId),
        fetchUserById(memberId),
      ]);

      const ownerName = getUserDisplayName(ownerUserResult?.data, 'A tulajdonos');
      const amountText = formatAmountText(computedShare.expectedAmount, computedShare.currency);
      const monthLabel = formatPeriodLabelHu(periodKey);

      const pushResult = await pushToUser({
        uid: String(memberId),
        title: `Fizetési emlékeztető – ${subscription.name || 'Közös előfizetés'}`,
        body: `${ownerName} barátságosan emlékeztet a(z) ${monthLabel} havi részedre: ${amountText} (${subscription.name || 'Előfizetés'}).`,
        data: buildSubscriptionNotificationData({
          type: 'subscription_settlement_reminder',
          screen: 'SubscriptionShare',
          subscriptionId: subscription.id,
          periodKey,
          extra: { memberId },
        }),
      });

      const successCount = Number(pushResult?.data?.successCount || 0);
      const delivered = !pushResult?.error && successCount > 0;

      if (!delivered) {
        return {
          data: {
            ...buildMemberRecord({
              periodKey,
              memberId,
              computedShare,
              storedDoc: existingDoc,
              user: memberUserResult?.data || null,
              nowMs,
            }),
            delivered: false,
            reason: pushResult?.error ? 'push_error' : 'no_push_token',
            message: 'A tagnál jelenleg nincs aktív push értesítés beállítva.',
          },
          error: null,
        };
      }

      const nowTs = serverTimestamp();
      const payload = {
        subscriptionId: String(subscription.id),
        periodKey,
        memberId: String(memberId),
        expectedAmount: computedShare.expectedAmount,
        currency: computedShare.currency,
        status: 'pending',
        paymentMethod: existingDoc?.paymentMethod || null,
        markedPaidAt: null,
        confirmedAt: null,
        confirmedBy: null,
        lastRemindedAt: nowTs,
        updatedAt: nowTs,
      };

      await docRef.set(payload, { merge: true });
      const updatedSnap = await docRef.get();

      const recipientUserIds = [
        String(subscription.user_id),
        ...acceptedInvites.map((invite) => String(invite.receiver_id)),
      ];
      emitSettlementUpdate({
        subscriptionId: String(subscription.id),
        periodKey,
        memberId: String(memberId),
        status: 'pending',
        recipientUserIds,
      });

      return {
        data: {
          ...buildMemberRecord({
            periodKey,
            memberId,
            computedShare,
            storedDoc: updatedSnap.exists ? updatedSnap.data() : { ...payload, lastRemindedAt: nowMs },
            user: memberUserResult?.data || null,
            nowMs,
          }),
          delivered: true,
          reason: null,
        },
        error: null,
      };
    } catch (err) {
      return {
        data: null,
        error: {
          ...toServiceError(err),
          ...(err.nextRemindAt ? { nextRemindAt: err.nextRemindAt } : {}),
        },
      };
    }
  };

  return {
    getMonthlySettlements,
    markSettlementPaid,
    confirmSettlement,
    revertSettlement,
    remindSettlementMember,
  };
};

const defaultService = createSubscriptionSettlementService();

module.exports = {
  ...defaultService,
  REMIND_COOLDOWN_MS,
  buildSettlementDocId,
  computeMemberShare,
  createSubscriptionSettlementService,
  formatAmountText,
  formatPeriodLabelHu,
  getCurrentPeriodKey,
  normalizePeriodKey,
};
