const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const createMockResponse = () => {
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

const loadControllerWithMocks = (mocks = {}) => {
  const controllerPath = require.resolve('../src/controllers/subscriptionController');
  const subscriptionServicePath = require.resolve('../src/services/subscriptionService');
  const exchangeRateServicePath = require.resolve('../src/services/exchangeRateService');
  const profileActivityServicePath = require.resolve('../src/services/profileActivityService');

  const originals = {
    controller: require.cache[controllerPath],
    subscriptionService: require.cache[subscriptionServicePath],
    exchangeRateService: require.cache[exchangeRateServicePath],
    profileActivityService: require.cache[profileActivityServicePath],
  };

  const restore = () => {
    for (const [key, mod] of Object.entries(originals)) {
      const targetPath = {
        controller: controllerPath,
        subscriptionService: subscriptionServicePath,
        exchangeRateService: exchangeRateServicePath,
        profileActivityService: profileActivityServicePath,
      }[key];

      if (mod) {
        require.cache[targetPath] = mod;
      } else {
        delete require.cache[targetPath];
      }
    }
  };

  delete require.cache[controllerPath];

  const baseSubService = require(subscriptionServicePath);
  require.cache[subscriptionServicePath] = {
    id: subscriptionServicePath,
    filename: subscriptionServicePath,
    loaded: true,
    exports: {
      ...baseSubService,
      ...mocks.subscriptionService,
    },
  };

  const baseExchangeService = require(exchangeRateServicePath);
  require.cache[exchangeRateServicePath] = {
    id: exchangeRateServicePath,
    filename: exchangeRateServicePath,
    loaded: true,
    exports: {
      ...baseExchangeService,
      ...mocks.exchangeRateService,
    },
  };

  require.cache[profileActivityServicePath] = {
    id: profileActivityServicePath,
    filename: profileActivityServicePath,
    loaded: true,
    exports: {
      createSubscriptionAutoActivity: async () => ({ data: null, error: null }),
    },
  };

  const controller = require(controllerPath);

  return { controller, restore };
};

describe('Round 3: cancel_url, price_history, cancelled_at & partial PATCH', () => {
  it('validates and normalizes cancel_url values cleanly', () => {
    const {
      validateAndNormalizeCancelUrl,
    } = require(path.resolve(__dirname, '../src/controllers/subscriptionController'));

    assert.deepEqual(validateAndNormalizeCancelUrl(''), { value: null, error: null });
    assert.deepEqual(validateAndNormalizeCancelUrl(null), { value: null, error: null });
    assert.deepEqual(validateAndNormalizeCancelUrl('  https://www.netflix.com/account  '), {
      value: 'https://www.netflix.com/account',
      error: null,
    });

    const jsResult = validateAndNormalizeCancelUrl('javascript:alert(1)');
    assert.ok(jsResult.error);
    assert.equal(jsResult.value, null);

    const badResult = validateAndNormalizeCancelUrl('not-a-url');
    assert.ok(badResult.error);
  });

  it('maintains price_history on legacy docs, changes, unchanged updates, and caps at 24 entries', () => {
    const {
      buildInitialPriceHistory,
      buildUpdatedPriceHistory,
    } = require(path.resolve(__dirname, '../src/controllers/subscriptionController'));

    const initial = buildInitialPriceHistory(
      { price: 3990, currency: 'HUF', price_huf: 3990 },
      '2026-01-01T10:00:00.000Z'
    );
    assert.equal(initial.length, 1);
    assert.equal(initial[0].price, 3990);
    assert.equal(initial[0].currency, 'HUF');

    // Unchanged price & currency -> undefined (do not duplicate)
    const unchanged = buildUpdatedPriceHistory(
      { price: 3990, currency: 'HUF', price_huf: 3990, price_history: initial },
      { price: 3990, currency: 'HUF', price_huf: 3990 },
      '2026-02-01T10:00:00.000Z'
    );
    assert.equal(unchanged, undefined);

    // Legacy doc without price_history seeds old price + appends new price
    const fromLegacy = buildUpdatedPriceHistory(
      { price: 2990, currency: 'HUF', price_huf: 2990, start_date: '2025-05-10' },
      { price: 3990, currency: 'HUF', price_huf: 3990 },
      '2026-03-01T10:00:00.000Z'
    );
    assert.equal(fromLegacy.length, 2);
    assert.equal(fromLegacy[0].price, 2990);
    assert.equal(fromLegacy[0].changed_at, '2025-05-10T00:00:00.000Z');
    assert.equal(fromLegacy[1].price, 3990);
    assert.equal(fromLegacy[1].changed_at, '2026-03-01T10:00:00.000Z');

    // Caps at 24 entries keeping newest
    const longHistory = Array.from({ length: 24 }, (_, idx) => ({
      price: 1000 + idx * 100,
      currency: 'HUF',
      price_huf: 1000 + idx * 100,
      changed_at: `2026-01-${String(idx + 1).padStart(2, '0')}T00:00:00.000Z`,
    }));
    const capped = buildUpdatedPriceHistory(
      { price: 3300, currency: 'HUF', price_huf: 3300, price_history: longHistory },
      { price: 4000, currency: 'HUF', price_huf: 4000 },
      '2026-06-01T00:00:00.000Z'
    );
    assert.equal(capped.length, 24);
    assert.equal(capped[0].price, 1100);
    assert.equal(capped[capped.length - 1].price, 4000);
  });

  it('partial PATCH { is_active: false } skips exchange conversion, preserves next_billing_date, and manages cancelled_at', async () => {
    let exchangeCalls = 0;
    let savedPayload = null;
    let currentDoc = {
      id: 42,
      user_id: 7,
      name: 'ChatGPT Plus',
      price: 20,
      currency: 'USD',
      price_huf: 7600,
      exchange_rate_to_huf: 380,
      billing_cycle: 'monthly',
      start_date: '2026-01-10',
      next_billing_date: '2026-12-25',
      is_active: true,
      price_history: [
        { price: 20, currency: 'USD', price_huf: 7600, changed_at: '2026-01-10T00:00:00.000Z' },
      ],
    };

    const { controller, restore } = loadControllerWithMocks({
      exchangeRateService: {
        convertPriceToHuf: async () => {
          exchangeCalls += 1;
          throw new Error('Frankfurter API should not be called on status-only PATCH');
        },
      },
      subscriptionService: {
        getSubscriptionById: async () => ({ data: currentDoc, error: null }),
        updateSubscription: async (_id, payload) => {
          savedPayload = payload;
          const cleaned = Object.fromEntries(
            Object.entries(payload).filter(([, value]) => value !== undefined)
          );
          currentDoc = { ...currentDoc, ...cleaned };
          return { data: currentDoc, error: null };
        },
      },
    });

    try {
      // 1. Deactivate (pause/cancel)
      const deactivateRes = createMockResponse();
      await controller.updateSubscription(
        {
          auth: { uid: '7' },
          params: { id: '42' },
          body: { is_active: false },
        },
        deactivateRes
      );

      assert.equal(deactivateRes.statusCode, 200);
      assert.equal(exchangeCalls, 0);
      assert.equal(savedPayload.next_billing_date, undefined);
      assert.equal(currentDoc.next_billing_date, '2026-12-25');
      assert.equal(savedPayload.price_history, undefined);
      assert.ok(typeof savedPayload.cancelled_at === 'string' && savedPayload.cancelled_at.length > 0);

      // 2. Re-activate
      const reactivateRes = createMockResponse();
      await controller.updateSubscription(
        {
          auth: { uid: '7' },
          params: { id: '42' },
          body: { is_active: true },
        },
        reactivateRes
      );

      assert.equal(reactivateRes.statusCode, 200);
      assert.equal(exchangeCalls, 0);
      assert.equal(savedPayload.cancelled_at, null);
      assert.equal(currentDoc.cancelled_at, null);
      assert.equal(currentDoc.next_billing_date, '2026-12-25');
    } finally {
      restore();
    }
  });

  it('createSubscription initializes price_history and validates cancel_url (accepts https, rejects javascript:)', async () => {
    let createdPayload = null;
    const { controller, restore } = loadControllerWithMocks({
      exchangeRateService: {
        convertPriceToHuf: async (price) => ({
          price_huf: Number(price),
          exchange_rate_to_huf: 1,
          exchange_rate_date: '2026-12-13',
        }),
      },
      subscriptionService: {
        createSubscription: async (payload) => {
          createdPayload = payload;
          return { data: { id: 100, ...payload }, error: null };
        },
      },
    });

    try {
      // Invalid cancel_url -> 400
      const badRes = createMockResponse();
      await controller.createSubscription(
        {
          auth: { uid: '7' },
          body: {
            name: 'Netflix',
            price: 3990,
            currency: 'HUF',
            billing_cycle: 'monthly',
            start_date: '2026-12-01',
            cancel_url: 'javascript:alert(1)',
          },
        },
        badRes
      );
      assert.equal(badRes.statusCode, 400);
      assert.equal(createdPayload, null);

      // Valid cancel_url -> 200 + initial price_history
      const okRes = createMockResponse();
      await controller.createSubscription(
        {
          auth: { uid: '7' },
          body: {
            name: 'Netflix Standard',
            price: 3990,
            currency: 'HUF',
            billing_cycle: 'monthly',
            start_date: '2026-12-01',
            cancel_url: 'https://www.netflix.com/account',
          },
        },
        okRes
      );
      assert.equal(okRes.statusCode, 200);
      assert.equal(createdPayload.cancel_url, 'https://www.netflix.com/account');
      assert.equal(createdPayload.price_history.length, 1);
      assert.equal(createdPayload.price_history[0].price, 3990);
      assert.equal(createdPayload.price_history[0].price_huf, 3990);
    } finally {
      restore();
    }
  });

  it('updateSubscription rejects invalid cancel_url with 400 and appends price_history on price change', async () => {
    let exchangeCalls = 0;
    let savedPayload = null;
    const currentDoc = {
      id: 50,
      user_id: 7,
      name: 'Netflix',
      price: 3490,
      currency: 'HUF',
      price_huf: 3490,
      billing_cycle: 'monthly',
      start_date: '2026-01-01',
      next_billing_date: '2026-12-01',
      is_active: true,
    };

    const { controller, restore } = loadControllerWithMocks({
      exchangeRateService: {
        convertPriceToHuf: async (price) => {
          exchangeCalls += 1;
          return {
            price_huf: Number(price),
            exchange_rate_to_huf: 1,
            exchange_rate_date: '2026-12-13',
          };
        },
      },
      subscriptionService: {
        getSubscriptionById: async () => ({ data: currentDoc, error: null }),
        updateSubscription: async (_id, payload) => {
          savedPayload = payload;
          return { data: { ...currentDoc, ...payload }, error: null };
        },
      },
    });

    try {
      const badRes = createMockResponse();
      await controller.updateSubscription(
        {
          auth: { uid: '7' },
          params: { id: '50' },
          body: { cancel_url: 'ftp://bad.example.com' },
        },
        badRes
      );
      assert.equal(badRes.statusCode, 400);

      const okRes = createMockResponse();
      await controller.updateSubscription(
        {
          auth: { uid: '7' },
          params: { id: '50' },
          body: { price: 3990 },
        },
        okRes
      );
      assert.equal(okRes.statusCode, 200);
      assert.equal(exchangeCalls, 1);
      assert.equal(savedPayload.price_history.length, 2);
      assert.equal(savedPayload.price_history[0].price, 3490);
      assert.equal(savedPayload.price_history[1].price, 3990);
    } finally {
      restore();
    }
  });

  it('updateSubscription rejects negative, NaN, or empty prices with 400 and converts valid numeric strings', async () => {
    let savedPayload = null;
    const currentDoc = {
      id: 51,
      user_id: 7,
      name: 'Spotify',
      price: 2190,
      currency: 'HUF',
      price_huf: 2190,
      billing_cycle: 'monthly',
      start_date: '2026-01-01',
      next_billing_date: '2026-12-01',
      is_active: true,
    };

    const { controller, restore } = loadControllerWithMocks({
      exchangeRateService: {
        convertPriceToHuf: async (price) => ({
          price_huf: Number(price),
          exchange_rate_to_huf: 1,
          exchange_rate_date: '2026-12-13',
        }),
      },
      subscriptionService: {
        getSubscriptionById: async () => ({ data: currentDoc, error: null }),
        updateSubscription: async (_id, payload) => {
          savedPayload = payload;
          return { data: { ...currentDoc, ...payload }, error: null };
        },
      },
    });

    try {
      for (const invalidPrice of [-100, 'abc', '', null, Number.NaN]) {
        const res = createMockResponse();
        await controller.updateSubscription(
          {
            auth: { uid: '7' },
            params: { id: '51' },
            body: { price: invalidPrice },
          },
          res
        );
        assert.equal(res.statusCode, 400);
        assert.equal(res.body.error, 'Érvénytelen ár');
      }

      const validRes = createMockResponse();
      await controller.updateSubscription(
        {
          auth: { uid: '7' },
          params: { id: '51' },
          body: { price: '2490' },
        },
        validRes
      );
      assert.equal(validRes.statusCode, 200);
      assert.strictEqual(savedPayload.price, 2490);
    } finally {
      restore();
    }
  });
});
