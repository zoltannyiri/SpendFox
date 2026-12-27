const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const userService = require('../src/services/userService');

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

describe('backend monthly_budget_huf validation & profile update', () => {
  it('validates and normalizes monthly_budget_huf values accurately', () => {
    const { validateAndNormalizeMonthlyBudget } = userService;

    assert.deepEqual(validateAndNormalizeMonthlyBudget(null), { value: null, error: null });
    assert.deepEqual(validateAndNormalizeMonthlyBudget(undefined), { value: null, error: null });
    assert.deepEqual(validateAndNormalizeMonthlyBudget(''), { value: null, error: null });
    assert.deepEqual(validateAndNormalizeMonthlyBudget(0), { value: null, error: null });
    assert.deepEqual(validateAndNormalizeMonthlyBudget('0'), { value: null, error: null });

    assert.deepEqual(validateAndNormalizeMonthlyBudget(25000), { value: 25000, error: null });
    assert.deepEqual(validateAndNormalizeMonthlyBudget('25000'), { value: 25000, error: null });
    assert.deepEqual(validateAndNormalizeMonthlyBudget(' 25 000 '), { value: 25000, error: null });
    assert.deepEqual(validateAndNormalizeMonthlyBudget(19999.6), { value: 20000, error: null });

    for (const invalid of [-500, '-100', 'abc', Number.NaN, 100000001, true, {}]) {
      const result = validateAndNormalizeMonthlyBudget(invalid);
      assert.equal(result.value, null);
      assert.ok(typeof result.error === 'string' && result.error.length > 0);
    }
  });

  it('updateProfile returns 400 on invalid monthly_budget_huf and saves valid values', async () => {
    const origUpdateUserByUid = userService.updateUserByUid;
    let savedPayload = null;

    userService.updateUserByUid = async (_uid, payload) => {
      savedPayload = payload;
      return {
        data: {
          id: 1,
          email: 'test@example.com',
          monthly_budget_huf: payload.monthly_budget_huf ?? null,
        },
        error: null,
      };
    };

    delete require.cache[require.resolve('../src/controllers/profileController')];
    const { updateProfile } = require('../src/controllers/profileController');

    try {
      const badRes = createMockRes();
      await updateProfile(
        { auth: { uid: '1' }, body: { monthly_budget_huf: -500 } },
        badRes
      );
      assert.equal(badRes.statusCode, 400);
      assert.equal(savedPayload, null);

      const okRes = createMockRes();
      await updateProfile(
        { auth: { uid: '1' }, body: { monthlyBudgetHuf: '30000' } },
        okRes
      );
      assert.equal(okRes.statusCode, 200);
      assert.equal(savedPayload.monthly_budget_huf, 30000);
      assert.equal(okRes.body.data.monthly_budget_huf, 30000);
    } finally {
      userService.updateUserByUid = origUpdateUserByUid;
      delete require.cache[require.resolve('../src/controllers/profileController')];
    }
  });
});
