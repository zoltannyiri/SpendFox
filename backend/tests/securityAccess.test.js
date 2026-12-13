const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { requireAuth } = require('../src/middlewares/authMiddleware');
const { handleShareJoin } = require('../src/services/socketService');
const userService = require('../src/services/userService');
const friendService = require('../src/services/friendService');
const subscriptionService = require('../src/services/subscriptionService');
const subscriptionShareService = require('../src/services/subscriptionShareService');
const exchangeRateService = require('../src/services/exchangeRateService');
const profileActivityService = require('../src/services/profileActivityService');

const createMockRes = () => ({
  statusCode: 200,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(payload) {
    this.body = payload;
    return this;
  },
});

describe('requireAuth middleware', () => {
  it('returns 401 when bearer token is missing', async () => {
    const res = createMockRes();
    let nextCalled = false;

    await requireAuth({ headers: {} }, res, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 401);
  });
});

describe('userRoutes & userController security', () => {
  it('blocks DELETE /api/users/:id with 401 without auth and 403 for foreign user, allows self', async () => {
    const origDelete = userService.deleteUserById;
    const origList = userService.listUsers;
    let deletedIds = [];

    userService.deleteUserById = async (id) => {
      deletedIds.push(String(id));
      return { data: true, error: null };
    };
    userService.listUsers = async () => ({
      data: [
        {
          id: 1,
          full_name: 'Self User',
          username: 'selfuser',
          email: 'self@test.hu',
          payoutInfo: { revolutTag: 'selfrev' },
          notification_settings: { email_enabled: true },
        },
        {
          id: 2,
          full_name: 'Other User',
          username: 'otheruser',
          email: 'other@test.hu',
          payoutInfo: { revolutTag: 'otherrev' },
          payout_info: { revolutTag: 'otherrev' },
          notification_settings: { email_enabled: true },
        },
      ],
      error: null,
    });

    delete require.cache[require.resolve('../src/controllers/userController')];
    const { deleteUser, getUsers } = require('../src/controllers/userController');

    try {
      // Unauthenticated DELETE -> 401
      const noAuthRes = createMockRes();
      await deleteUser({ params: { id: '2' } }, noAuthRes);
      assert.equal(noAuthRes.statusCode, 401);

      // Foreign user DELETE -> 403
      const foreignRes = createMockRes();
      await deleteUser({ params: { id: '2' }, auth: { uid: '1' } }, foreignRes);
      assert.equal(foreignRes.statusCode, 403);
      assert.equal(deletedIds.length, 0);

      // Own user DELETE -> 200
      const selfRes = createMockRes();
      await deleteUser({ params: { id: '1' }, auth: { uid: '1' } }, selfRes);
      assert.equal(selfRes.statusCode, 200);
      assert.deepEqual(deletedIds, ['1']);

      // GET /users strips email, payoutInfo, payout_info, notification_settings from other users
      const listRes = createMockRes();
      await getUsers({ query: {}, auth: { uid: '1' } }, listRes);
      assert.equal(listRes.statusCode, 200);
      const selfItem = listRes.body.data.find((u) => u.id === 1);
      const otherItem = listRes.body.data.find((u) => u.id === 2);
      assert.equal(selfItem.email, 'self@test.hu');
      assert.equal(otherItem.full_name, 'Other User');
      assert.equal(otherItem.email, undefined);
      assert.equal(otherItem.payoutInfo, undefined);
      assert.equal(otherItem.payout_info, undefined);
      assert.equal(otherItem.notification_settings, undefined);
    } finally {
      userService.deleteUserById = origDelete;
      userService.listUsers = origList;
      delete require.cache[require.resolve('../src/controllers/userController')];
    }
  });
});

describe('subscriptionRoutes & subscriptionController authorization', () => {
  it('enforces owner/share access on GET, POST, PATCH, DELETE subscriptions', async () => {
    const origList = subscriptionService.listSubscriptions;
    const origGetById = subscriptionService.getSubscriptionById;
    const origCreate = subscriptionService.createSubscription;
    const origUpdate = subscriptionService.updateSubscription;
    const origDelete = subscriptionService.deleteSubscription;
    const origShareAccess = subscriptionShareService.getSubscriptionShareAccess;
    const origGetUser = userService.getUserById;
    const origAreFriends = friendService.areFriends;
    const origConvert = exchangeRateService.convertPriceToHuf;
    const origAutoActivity = profileActivityService.createSubscriptionAutoActivity;

    let createdPayload = null;
    const sampleSub = {
      id: 77,
      user_id: 1,
      name: 'Netflix',
      price: 3000,
      price_huf: 3000,
      currency: 'HUF',
      billing_cycle: 'monthly',
      start_date: '2026-01-01',
      is_active: true,
    };

    subscriptionService.listSubscriptions = async (userId) => ({
      data: [{ ...sampleSub, queriedFor: String(userId) }],
      error: null,
    });
    subscriptionService.getSubscriptionById = async (id) => ({
      data: String(id) === '77' ? { ...sampleSub } : null,
      error: String(id) === '77' ? null : { message: 'Subscription not found' },
    });
    subscriptionService.createSubscription = async (payload) => {
      createdPayload = payload;
      return { data: { id: 78, ...payload }, error: null };
    };
    subscriptionService.updateSubscription = async (id, payload) => ({
      data: { ...sampleSub, ...payload },
      error: null,
    });
    subscriptionService.deleteSubscription = async (id) => ({ data: { id }, error: null });
    subscriptionShareService.getSubscriptionShareAccess = async (uid) => ({
      subscription: sampleSub,
      role: String(uid) === '1' ? 'owner' : String(uid) === '2' ? 'participant' : null,
      canAccess: ['1', '2'].includes(String(uid)),
    });
    userService.getUserById = async (id) => ({
      data: {
        id: Number(id),
        profile_visibility: String(id) === '10' ? 'private' : 'public',
      },
      error: null,
    });
    friendService.areFriends = async () => false;
    exchangeRateService.convertPriceToHuf = async (price) => ({
      price_huf: Number(price),
      exchange_rate_to_huf: 1,
      exchange_rate_date: '2026-12-13',
    });
    profileActivityService.createSubscriptionAutoActivity = async () => {};

    delete require.cache[require.resolve('../src/controllers/subscriptionController')];
    const {
      getSubscriptions,
      getSubscription,
      createSubscription,
      updateSubscription,
      deleteSubscription,
    } = require('../src/controllers/subscriptionController');

    try {
      // Unauthenticated -> 401
      const unauthGet = createMockRes();
      await getSubscription({ params: { id: '77' } }, unauthGet);
      assert.equal(unauthGet.statusCode, 401);

      const unauthPatch = createMockRes();
      await updateSubscription({ params: { id: '77' }, body: { name: 'Hacked' } }, unauthPatch);
      assert.equal(unauthPatch.statusCode, 401);

      const unauthDelete = createMockRes();
      await deleteSubscription({ params: { id: '77' } }, unauthDelete);
      assert.equal(unauthDelete.statusCode, 401);

      // Foreign stranger GET /:id -> 403
      const strangerGet = createMockRes();
      await getSubscription({ params: { id: '77' }, auth: { uid: '999' } }, strangerGet);
      assert.equal(strangerGet.statusCode, 403);

      // Accepted participant GET /:id -> 200
      const memberGet = createMockRes();
      await getSubscription({ params: { id: '77' }, auth: { uid: '2' } }, memberGet);
      assert.equal(memberGet.statusCode, 200);

      // Participant or stranger PATCH /:id -> 403
      const memberPatch = createMockRes();
      await updateSubscription(
        { params: { id: '77' }, auth: { uid: '2' }, body: { name: 'Changed' } },
        memberPatch
      );
      assert.equal(memberPatch.statusCode, 403);

      // Stranger DELETE /:id -> 403
      const strangerDelete = createMockRes();
      await deleteSubscription({ params: { id: '77' }, auth: { uid: '999' } }, strangerDelete);
      assert.equal(strangerDelete.statusCode, 403);

      // Owner DELETE /:id -> 200
      const ownerDelete = createMockRes();
      await deleteSubscription({ params: { id: '77' }, auth: { uid: '1' } }, ownerDelete);
      assert.equal(ownerDelete.statusCode, 200);

      // POST /subscriptions ignores spoofed req.body.user_id and uses req.auth.uid
      const createRes = createMockRes();
      await createSubscription(
        {
          auth: { uid: '1' },
          body: {
            name: 'Spotify',
            price: 2000,
            currency: 'HUF',
            billing_cycle: 'monthly',
            start_date: '2026-12-01',
            user_id: '999',
          },
        },
        createRes
      );
      assert.equal(createRes.statusCode, 200);
      assert.equal(createdPayload.user_id, '1');

      // GET /subscriptions?userId=10 (private user) -> 403
      const privateListRes = createMockRes();
      await getSubscriptions({ query: { userId: '10' }, auth: { uid: '1' } }, privateListRes);
      assert.equal(privateListRes.statusCode, 403);

      // GET /subscriptions?userId=20 (public user) -> 200
      const publicListRes = createMockRes();
      await getSubscriptions({ query: { userId: '20' }, auth: { uid: '1' } }, publicListRes);
      assert.equal(publicListRes.statusCode, 200);
    } finally {
      subscriptionService.listSubscriptions = origList;
      subscriptionService.getSubscriptionById = origGetById;
      subscriptionService.createSubscription = origCreate;
      subscriptionService.updateSubscription = origUpdate;
      subscriptionService.deleteSubscription = origDelete;
      subscriptionShareService.getSubscriptionShareAccess = origShareAccess;
      userService.getUserById = origGetUser;
      friendService.areFriends = origAreFriends;
      exchangeRateService.convertPriceToHuf = origConvert;
      profileActivityService.createSubscriptionAutoActivity = origAutoActivity;
      delete require.cache[require.resolve('../src/controllers/subscriptionController')];
    }
  });
});

describe('socketService share:join authorization', () => {
  it('rejects unauthorized users and allows authorized participants to join share rooms', async () => {
    const joinedRooms = [];
    const emittedEvents = [];
    const mockSocket = (uid) => ({
      auth: { uid },
      join: (room) => joinedRooms.push(room),
      emit: (event, payload) => emittedEvents.push({ event, payload }),
    });

    const denied = await handleShareJoin(
      mockSocket('999'),
      { subscriptionId: '42' },
      { checkAccess: async () => ({ canAccess: false }) }
    );
    assert.equal(denied, false);
    assert.equal(joinedRooms.length, 0);
    assert.equal(emittedEvents[0].event, 'share:error');

    const allowed = await handleShareJoin(
      mockSocket('2'),
      { subscriptionId: '42' },
      { checkAccess: async () => ({ canAccess: true }) }
    );
    assert.equal(allowed, true);
    assert.deepEqual(joinedRooms, ['subscription_share:42']);
  });
});
