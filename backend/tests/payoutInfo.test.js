const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  EMPTY_PAYOUT_INFO,
  buildHungarianIban,
  computeMod97,
  hasAnyPayoutInfo,
  isValidIban,
  sanitizePayoutInfo,
  validateAndNormalizePayoutInfo,
} = require('../src/utils/payoutInfo');
const { validateUsername } = require('../src/services/userService');

describe('backend payoutInfo utilities', () => {
  it('normalizes revolutTag (@ and revolut.me URL), Wise link, and 16-digit Hungarian account', () => {
    const res = validateAndNormalizePayoutInfo({
      revolutTag: ' @kovacspeti ',
      wiseLink: 'https://wise.com/pay/me/kovacspeti',
      beneficiaryName: '  Kovács Péter  ',
      bankAccountNumber: '11773016-11111018',
      note: '  Hónap 5-ig kérném  ',
    });

    assert.equal(res.error, null);
    assert.deepEqual(res.data, {
      revolutTag: 'kovacspeti',
      wiseLink: 'https://wise.com/pay/me/kovacspeti',
      beneficiaryName: 'Kovács Péter',
      bankAccountNumber: '11773016-11111018',
      iban: 'HU42117730161111101800000000',
      bic: 'OTPVHUHB',
      note: 'Hónap 5-ig kérném',
    });

    const fromUrl = validateAndNormalizePayoutInfo({
      revolutTag: 'https://revolut.me/zoltnvpd1/huf1250',
    });
    assert.equal(fromUrl.error, null);
    assert.equal(fromUrl.data.revolutTag, 'zoltnvpd1');
  });

  it('converts 24-digit Hungarian bank account numbers and recognizes bank BICs', () => {
    const bankCases = [
      ['11700001-00000001-00000001', 'OTPVHUHB'],
      ['10401234-56789012-34567890', 'OKHBHUHB'],
      ['11600006-00000001-00000001', 'GIBAHUHB'],
      ['10100001-00000001-00000001', 'MKKBHUHB'],
      ['10300002-00000001-00000001', 'MKKBHUHB'],
      ['50400001-00000001-00000001', 'MKKBHUHB'],
      ['50800001-00000001-00000001', 'MKKBHUHB'],
      ['68800001-00000001-00000001', 'MKKBHUHB'],
      ['12000001-00000001-00000001', 'UBRTHUHB'],
      ['10900001-00000001-00000001', 'BACXHUHB'],
      ['10700001-00000001-00000001', 'CIBHHUHB'],
      ['12100011-00000001-00000001', 'GNBAHUHB'],
      ['16200001-00000001-00000001', 'HBWEHUHB'],
      ['12600016-00000001-00000001', 'TRWOHUHB'],
    ];

    for (const [account, expectedBic] of bankCases) {
      const res = validateAndNormalizePayoutInfo({ bankAccountNumber: account });
      assert.equal(res.error, null);
      assert.equal(res.data.bic, expectedBic);
      assert.equal(isValidIban(res.data.iban), true);
      assert.equal(computeMod97(`${res.data.iban.slice(4)}${res.data.iban.slice(0, 4)}`), 1);
    }
  });

  it('accepts ready EU IBAN and allows manual BIC override', () => {
    const res = validateAndNormalizePayoutInfo({
      bankAccountNumber: 'DE89 3704 0044 0532 0130 00',
      bic: 'cobadeffxxx',
    });

    assert.equal(res.error, null);
    assert.equal(res.data.iban, 'DE89370400440532013000');
    assert.equal(res.data.bic, 'COBADEFFXXX');
  });

  it('rejects invalid revolutTag, non-https Wise URL, invalid IBAN, invalid BIC, and long beneficiaryName', () => {
    assert.ok(validateAndNormalizePayoutInfo({ revolutTag: 'a'.repeat(51) }).error);
    assert.ok(validateAndNormalizePayoutInfo({ revolutTag: 'bad tag!' }).error);
    assert.ok(validateAndNormalizePayoutInfo({ wiseLink: 'http://wise.com/pay/me/test' }).error);
    assert.ok(validateAndNormalizePayoutInfo({ wiseLink: 'not-a-url' }).error);
    assert.ok(validateAndNormalizePayoutInfo({ beneficiaryName: 'A'.repeat(71) }).error);
    assert.ok(validateAndNormalizePayoutInfo({ bankAccountNumber: '12345' }).error);
    assert.ok(validateAndNormalizePayoutInfo({ iban: 'HU00117730161111101800000000' }).error);
    assert.ok(validateAndNormalizePayoutInfo({ bic: 'SHORT' }).error);
    assert.equal(buildHungarianIban('123'), '');
  });

  it('resets payoutInfo on null and handles missing legacy fields safely', () => {
    const cleared = validateAndNormalizePayoutInfo(null);
    assert.equal(cleared.error, null);
    assert.deepEqual(cleared.data, EMPTY_PAYOUT_INFO);

    assert.deepEqual(sanitizePayoutInfo(undefined), EMPTY_PAYOUT_INFO);
    assert.equal(hasAnyPayoutInfo(undefined), false);
    assert.equal(hasAnyPayoutInfo({ note: 'only note' }), false);
    assert.equal(hasAnyPayoutInfo({ revolutTag: 'peti' }), true);
  });
});

describe('backend username validation', () => {
  it('allows digit-prefixed usernames like 3xp3rt while rejecting purely numeric or invalid names', () => {
    const okDigit = validateUsername('3xp3rt');
    assert.equal(okDigit.error, null);
    assert.equal(okDigit.username, '3xp3rt');

    const okEmpty = validateUsername('');
    assert.equal(okEmpty.error, null);
    assert.equal(okEmpty.username, null);

    assert.ok(validateUsername('123456').error);
    assert.ok(validateUsername('ab').error);
    assert.ok(validateUsername('bad-name!').error);
  });
});
