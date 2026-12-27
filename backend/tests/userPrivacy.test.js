const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const userService = require('../src/services/userService');
const friendService = require('../src/services/friendService');

const createMockRes = () => {
  const res = {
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
  };
  return res;
};

describe('userController payoutInfo privacy', () => {
  it('strips payoutInfo from GET /users and from GET /users/:id for other users, while keeping it for own profile', async () => {
    const sampleUser = {
      id: 1,
      full_name: 'Kovács Péter',
      username: 'kovacspeti',
      email: 'peter@example.com',
      monthly_budget_huf: 25000,
      profile_visibility: 'public',
      payoutInfo: {
        revolutTag: 'kovacspeti',
        iban: 'HU42117730161111101800000000',
      },
      payout_info: {
        revolutTag: 'kovacspeti',
      },
    };

    const origListUsers = userService.listUsers;
    const origGetUserById = userService.getUserById;
    const origAreFriends = friendService.areFriends;

    userService.listUsers = async () => ({ data: [{ ...sampleUser }], error: null });
    userService.getUserById = async () => ({ data: { ...sampleUser }, error: null });
    friendService.areFriends = async () => true;

    // Reload controller so it captures stubbed exports
    delete require.cache[require.resolve('../src/controllers/userController')];
    const { getUsers, getUser } = require('../src/controllers/userController');

    try {
      // 1. GET /users without auth returns 401; with auth strips payoutInfo for other users
      const unauthListRes = createMockRes();
      await getUsers({ query: {} }, unauthListRes);
      assert.equal(unauthListRes.statusCode, 401);

      const listRes = createMockRes();
      await getUsers({ query: {}, auth: { uid: '2' } }, listRes);
      assert.equal(listRes.statusCode, 200);
      assert.equal(listRes.body.data[0].email, undefined);
      assert.equal(listRes.body.data[0].monthly_budget_huf, undefined);
      assert.equal(listRes.body.data[0].payoutInfo, undefined);
      assert.equal(listRes.body.data[0].payout_info, undefined);

      // 2. GET /users/1 viewed by another user (uid: 2) must NEVER return email, monthly_budget_huf or payoutInfo even on public profile
      const otherRes = createMockRes();
      await getUser({ params: { id: '1' }, auth: { uid: '2' } }, otherRes);
      assert.equal(otherRes.statusCode, 200);
      assert.equal(otherRes.body.data.email, undefined);
      assert.equal(otherRes.body.data.monthly_budget_huf, undefined);
      assert.equal(otherRes.body.data.payoutInfo, undefined);
      assert.equal(otherRes.body.data.payout_info, undefined);

      // 3. GET /users/1 viewed by self (uid: 1) CAN see own email, monthly_budget_huf and payoutInfo
      const ownRes = createMockRes();
      await getUser({ params: { id: '1' }, auth: { uid: '1' } }, ownRes);
      assert.equal(ownRes.statusCode, 200);
      assert.equal(ownRes.body.data.email, 'peter@example.com');
      assert.equal(ownRes.body.data.monthly_budget_huf, 25000);
      assert.equal(ownRes.body.data.payoutInfo.revolutTag, 'kovacspeti');
    } finally {
      userService.listUsers = origListUsers;
      userService.getUserById = origGetUserById;
      friendService.areFriends = origAreFriends;
      delete require.cache[require.resolve('../src/controllers/userController')];
    }
  });
});
