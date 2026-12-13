const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  computeMemberShare,
  createSubscriptionSettlementService,
  normalizePeriodKey,
} = require('../src/services/subscriptionSettlementService');

const createInMemoryStore = () => {
  const docs = new Map();

  return {
    docs,
    collection: () => ({
      doc: (id) => ({
        get: async () => ({
          exists: docs.has(id),
          data: () => docs.get(id),
        }),
        set: async (data, opts) => {
          const prev = opts?.merge && docs.has(id) ? docs.get(id) : {};
          docs.set(id, { ...prev, ...data });
        },
      }),
    }),
  };
};

const createFixture = ({ subscriptionOverrides = {}, invitesOverride = null } = {}) => {
  const ownerId = '1';
  const member1Id = '2';
  const member2Id = '3';
  const strangerId = '999';

  const subscription = {
    id: 42,
    user_id: 1,
    name: 'Spotify Family',
    price: 3000,
    price_huf: 3000,
    currency: 'HUF',
    billing_cycle: 'monthly',
    ...subscriptionOverrides,
  };

  const users = {
    '1': {
      id: 1,
      full_name: 'Kovács Péter',
      email: 'owner@test.hu',
      payoutInfo: {
        revolutTag: 'kovacspeti',
        wiseLink: 'https://wise.com/pay/me/kovacspeti',
        beneficiaryName: 'Kovács Péter',
        bankAccountNumber: '11773016-11111018',
        iban: 'HU42117730161111101800000000',
        bic: 'OTPVHUHB',
        note: '5-ig utald',
      },
    },
    '2': { id: 2, full_name: 'Nagy Anna', email: 'anna@test.hu' },
    '3': { id: 3, full_name: 'Tóth Béla', email: 'bela@test.hu' },
  };

  const acceptedInvites = invitesOverride || [
    { id: 10, subscription_id: '42', owner_user_id: '1', receiver_id: '2', status: 'accepted' },
    { id: 11, subscription_id: '42', owner_user_id: '1', receiver_id: '3', status: 'accepted', share_price_huf: null },
  ];

  const store = createInMemoryStore();
  const pushes = [];
  const socketEvents = [];
  let currentTimeMs = new Date('2026-12-11T10:00:00.000Z').getTime();

  const service = createSubscriptionSettlementService({
    getSubscriptionShareAccess: async (uid) => {
      if (String(uid) === ownerId) {
        return { subscription, role: 'owner', canAccess: true };
      }
      if (acceptedInvites.some((inv) => String(inv.receiver_id) === String(uid))) {
        return { subscription, role: 'participant', canAccess: true };
      }
      return { subscription, role: null, canAccess: false };
    },
    getUserById: async (uid) => ({ data: users[String(uid)] || null, error: null }),
    listAcceptedInvites: async () => acceptedInvites,
    getSettlementsCollection: () => store.collection(),
    sendPushToUser: async (payload) => {
      pushes.push(payload);
      return { data: { successCount: 1 }, error: null };
    },
    emitSubscriptionSettlementUpdated: (event) => {
      socketEvents.push(event);
    },
    now: () => currentTimeMs,
    serverTimestamp: () => currentTimeMs,
  });

  return {
    ownerId,
    member1Id,
    member2Id,
    strangerId,
    subscription,
    users,
    acceptedInvites,
    store,
    pushes,
    socketEvents,
    service,
    advanceMs: (ms) => {
      currentTimeMs += ms;
    },
  };
};

describe('subscriptionSettlementService – share calculation & lazy init', () => {
  it('calculates equal shares correctly even when share_price_huf is null or empty string', () => {
    const sub = { id: 1, price: 3000, price_huf: 3000, currency: 'HUF' };
    const invites = [
      { receiver_id: '2', status: 'accepted', share_price_huf: undefined },
      { receiver_id: '3', status: 'accepted', share_price_huf: null },
    ];

    assert.deepEqual(computeMemberShare(sub, invites, invites[0]), {
      expectedAmount: 1000,
      currency: 'HUF',
    });
    assert.deepEqual(computeMemberShare(sub, invites, invites[1]), {
      expectedAmount: 1000,
      currency: 'HUF',
    });
  });

  it('calculates EUR shares in EUR when subscription currency is EUR', () => {
    const sub = { id: 2, price: 15, price_huf: 6000, currency: 'EUR', exchange_rate_to_huf: 400 };
    const invites = [
      { receiver_id: '2', status: 'accepted' },
      { receiver_id: '3', status: 'accepted' },
    ];

    assert.deepEqual(computeMemberShare(sub, invites, invites[0]), {
      expectedAmount: 5,
      currency: 'EUR',
    });
  });

  it('normalizes yearly subscriptions (/12) and weekly subscriptions (*4) to monthly amounts', () => {
    const yearlyHuf = {
      id: 3,
      price: 24000,
      price_huf: 24000,
      currency: 'HUF',
      billing_cycle: 'yearly',
    };
    const yearlyEur = {
      id: 4,
      price: 120,
      price_huf: 48000,
      currency: 'EUR',
      exchange_rate_to_huf: 400,
      billing_cycle: 'yearly',
    };
    const weeklyHuf = {
      id: 5,
      price: 1000,
      price_huf: 1000,
      currency: 'HUF',
      billing_cycle: 'weekly',
    };
    const oneMember = [{ receiver_id: '2', status: 'accepted' }];
    const customYearlyMember = [{ receiver_id: '2', status: 'accepted', share_price_huf: 12000 }];

    // 24000 / 2 people / 12 months = 1000 Ft/month
    assert.deepEqual(computeMemberShare(yearlyHuf, oneMember, oneMember[0]), {
      expectedAmount: 1000,
      currency: 'HUF',
    });
    // Custom yearly share 12000 Ft/yr -> 1000 Ft/month
    assert.deepEqual(computeMemberShare(yearlyHuf, customYearlyMember, customYearlyMember[0]), {
      expectedAmount: 1000,
      currency: 'HUF',
    });
    // 120 EUR / 2 people / 12 months = 5 EUR/month
    assert.deepEqual(computeMemberShare(yearlyEur, oneMember, oneMember[0]), {
      expectedAmount: 5,
      currency: 'EUR',
    });
    // 1000 Ft/wk / 2 people * 4 weeks = 2000 Ft/month
    assert.deepEqual(computeMemberShare(weeklyHuf, oneMember, oneMember[0]), {
      expectedAmount: 2000,
      currency: 'HUF',
    });
  });

  it('lazy-initializes missing monthly settlement records as pending and exposes owner payoutInfo to active members', async () => {
    const { member1Id, service } = createFixture();
    const res = await service.getMonthlySettlements(member1Id, '42', '2026-12');

    assert.equal(res.error, null);
    assert.equal(res.data.periodKey, '2026-12');
    assert.equal(res.data.hasPayoutInfo, true);
    assert.equal(res.data.payoutInfo.revolutTag, 'kovacspeti');
    assert.equal(res.data.members.length, 2);
    assert.equal(res.data.members[0].status, 'pending');
    assert.equal(res.data.members[0].expectedAmount, 1000);
    assert.equal(res.data.members[1].expectedAmount, 1000);
    assert.equal(res.data.summary.totalExpected, 2000);
    assert.equal(res.data.summary.totalConfirmed, 0);
    assert.equal(res.data.summary.paidCount, 0);
    assert.equal(res.data.summary.totalCount, 2);
  });

  it('rejects invalid period keys with 400', async () => {
    const { ownerId, service } = createFixture();
    assert.throws(() => normalizePeriodKey('2026-13'), { status: 400 });
    const res = await service.getMonthlySettlements(ownerId, '42', 'invalid-period');
    assert.equal(res.data, null);
    assert.equal(res.error.status, 400);
  });
});

describe('subscriptionSettlementService – authorization & security', () => {
  it('blocks strangers (403) from reading settlements and owner payoutInfo', async () => {
    const { strangerId, service } = createFixture();
    const res = await service.getMonthlySettlements(strangerId, '42', '2026-12');
    assert.equal(res.data, null);
    assert.equal(res.error.status, 403);
  });

  it('blocks members from confirming themselves, reverting, reminding, or marking another member paid', async () => {
    const { member1Id, member2Id, ownerId, service } = createFixture();

    const selfConfirm = await service.confirmSettlement(member1Id, '42', member1Id, { periodKey: '2026-12' });
    assert.equal(selfConfirm.error.status, 403);

    const selfRevert = await service.revertSettlement(member1Id, '42', member1Id, { periodKey: '2026-12' });
    assert.equal(selfRevert.error.status, 403);

    const memberRemind = await service.remindSettlementMember(member1Id, '42', member2Id, { periodKey: '2026-12' });
    assert.equal(memberRemind.error.status, 403);

    const markOther = await service.markSettlementPaid(member1Id, '42', member2Id, { periodKey: '2026-12' });
    assert.equal(markOther.error.status, 403);

    const ownerMarkSelf = await service.markSettlementPaid(ownerId, '42', ownerId, { periodKey: '2026-12' });
    assert.equal(ownerMarkSelf.error.status, 403);
  });
});

describe('subscriptionSettlementService – full lifecycle & 24h remind rate limit', () => {
  it('handles mark-paid -> confirm -> revert -> direct cash confirm with push & socket events', async () => {
    const { ownerId, member1Id, subscription, pushes, socketEvents, service } = createFixture();

    // 1. Member marks paid
    const marked = await service.markSettlementPaid(member1Id, '42', member1Id, {
      periodKey: '2026-12',
      paymentMethod: 'revolut',
    });
    assert.equal(marked.error, null);
    assert.equal(marked.data.status, 'marked_paid');
    assert.equal(marked.data.paymentMethod, 'revolut');
    assert.equal(pushes.length, 1);
    assert.equal(pushes[0].uid, ownerId);
    assert.equal(pushes[0].data.type, 'subscription_settlement_marked_paid');
    assert.equal(socketEvents[socketEvents.length - 1].status, 'marked_paid');

    // 2. Owner cannot remind a member who already marked paid
    const remindMarked = await service.remindSettlementMember(ownerId, '42', member1Id, { periodKey: '2026-12' });
    assert.equal(remindMarked.error.status, 400);

    // 3. Owner confirms
    const confirmed = await service.confirmSettlement(ownerId, '42', member1Id, { periodKey: '2026-12' });
    assert.equal(confirmed.error, null);
    assert.equal(confirmed.data.status, 'confirmed');
    assert.equal(confirmed.data.confirmedBy, ownerId);
    assert.equal(pushes.length, 2);
    assert.equal(pushes[1].uid, member1Id);
    assert.equal(pushes[1].data.type, 'subscription_settlement_confirmed');

    // 4. Member cannot downgrade confirmed back to marked_paid
    const downgrade = await service.markSettlementPaid(member1Id, '42', member1Id, { periodKey: '2026-12' });
    assert.equal(downgrade.error.status, 400);

    // 5. Historical confirmed amount stays frozen even if subscription price increases later
    subscription.price = 6000;
    subscription.price_huf = 6000;
    const overviewAfterPriceChange = await service.getMonthlySettlements(ownerId, '42', '2026-12');
    const confirmedMember = overviewAfterPriceChange.data.members.find((m) => m.memberId === member1Id);
    const pendingMember = overviewAfterPriceChange.data.members.find((m) => m.memberId !== member1Id);
    assert.equal(confirmedMember.expectedAmount, 1000);
    assert.equal(pendingMember.expectedAmount, 2000);

    // 6. Owner reverts confirmed -> back to pending
    const reverted = await service.revertSettlement(ownerId, '42', member1Id, { periodKey: '2026-12' });
    assert.equal(reverted.error, null);
    assert.equal(reverted.data.status, 'pending');
    assert.equal(reverted.data.paymentMethod, null);

    // 7. Owner directly confirms from pending (cash)
    const directConfirm = await service.confirmSettlement(ownerId, '42', member1Id, {
      periodKey: '2026-12',
      paymentMethod: 'cash',
    });
    assert.equal(directConfirm.error, null);
    assert.equal(directConfirm.data.status, 'confirmed');
    assert.equal(directConfirm.data.paymentMethod, 'cash');
  });

  it('enforces 24-hour cooldown on reminders even across revert', async () => {
    const { ownerId, member1Id, pushes, service, advanceMs } = createFixture();

    const first = await service.remindSettlementMember(ownerId, '42', member1Id, { periodKey: '2026-12' });
    assert.equal(first.error, null);
    assert.equal(first.data.delivered, true);
    assert.equal(first.data.canRemind, false);
    assert.ok(first.data.nextRemindAt);
    assert.equal(pushes.length, 1);
    assert.equal(pushes[0].data.type, 'subscription_settlement_reminder');

    // 2 hours later -> 429
    advanceMs(2 * 60 * 60 * 1000);
    const tooSoon = await service.remindSettlementMember(ownerId, '42', member1Id, { periodKey: '2026-12' });
    assert.equal(tooSoon.data, null);
    assert.equal(tooSoon.error.status, 429);
    assert.ok(tooSoon.error.nextRemindAt);

    // Even if owner confirms and reverts, lastRemindedAt is preserved so 429 still applies
    await service.confirmSettlement(ownerId, '42', member1Id, { periodKey: '2026-12' });
    await service.revertSettlement(ownerId, '42', member1Id, { periodKey: '2026-12' });
    const stillTooSoon = await service.remindSettlementMember(ownerId, '42', member1Id, { periodKey: '2026-12' });
    assert.equal(stillTooSoon.error.status, 429);

    // After 24h from first reminder -> allowed again
    advanceMs(23 * 60 * 60 * 1000);
    const allowedAgain = await service.remindSettlementMember(ownerId, '42', member1Id, { periodKey: '2026-12' });
    assert.equal(allowedAgain.error, null);
    assert.equal(allowedAgain.data.delivered, true);
    assert.equal(pushes.length, 3); // 1st remind + 1 confirm + 2nd remind
  });

  it('does NOT lock 24h cooldown or save lastRemindedAt when member has no push token (successCount: 0)', async () => {
    const subscription = {
      id: 42,
      user_id: 1,
      name: 'Spotify Family',
      price: 3000,
      price_huf: 3000,
      currency: 'HUF',
      billing_cycle: 'monthly',
    };
    const store = createInMemoryStore();
    const nowMs = new Date('2026-12-11T10:00:00.000Z').getTime();

    const service = createSubscriptionSettlementService({
      getSubscriptionShareAccess: async () => ({ subscription, role: 'owner', canAccess: true }),
      getUserById: async (uid) => ({ data: { id: Number(uid), full_name: `User ${uid}` }, error: null }),
      listAcceptedInvites: async () => [
        { id: 10, subscription_id: '42', owner_user_id: '1', receiver_id: '2', status: 'accepted' },
      ],
      getSettlementsCollection: () => store.collection(),
      sendPushToUser: async () => ({
        data: { successCount: 0, failureCount: 0, message: 'No push tokens registered' },
        error: null,
      }),
      emitSubscriptionSettlementUpdated: () => {},
      now: () => nowMs,
      serverTimestamp: () => nowMs,
    });

    const first = await service.remindSettlementMember('1', '42', '2', { periodKey: '2026-12' });
    assert.equal(first.error, null);
    assert.equal(first.data.delivered, false);
    assert.equal(first.data.reason, 'no_push_token');
    assert.equal(first.data.lastRemindedAt, null);
    assert.equal(first.data.canRemind, true);
    assert.equal(store.docs.has('2026-12_2'), false);

    // Calling again immediately is NOT blocked by 429 because nothing was delivered
    const retry = await service.remindSettlementMember('1', '42', '2', { periodKey: '2026-12' });
    assert.equal(retry.error, null);
    assert.equal(retry.data.delivered, false);
  });
});
