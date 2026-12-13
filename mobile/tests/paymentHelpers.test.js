import {
  buildMnbHctQrPayload,
  buildPaymentReference,
  buildRevolutPayUrl,
  buildWisePayUrl,
  comparePeriodKeys,
  computeHungarianIbanFromBban,
  computeMod97,
  formatCurrencyAmount,
  formatHungarianAccountNumber,
  formatIbanForDisplay,
  formatMnbValidityTimestamp,
  formatPeriodLabel,
  getCurrentPeriodKey,
  hasAnyPayoutInfo,
  isValidIban,
  normalizeRevolutTag,
  parseHungarianBankAccount,
  shiftPeriodKey,
} from '../src/utils/paymentHelpers';

describe('paymentHelpers', () => {
  describe('parseHungarianBankAccount & MOD-97 IBAN conversion', () => {
    test('converts 16-digit Hungarian OTP account number to valid HU IBAN and detects OTPVHUHB', () => {
      const result = parseHungarianBankAccount('11773016-11111018');

      expect(result.isValid).toBe(true);
      expect(result.isHungarian).toBe(true);
      expect(result.inputType).toBe('hu16');
      expect(result.bban).toBe('117730161111101800000000');
      expect(result.iban).toBe('HU42117730161111101800000000');
      expect(result.formattedIban).toBe('HU42 1177 3016 1111 1018 0000 0000');
      expect(result.formattedAccountNumber).toBe('11773016-11111018');
      expect(isValidIban(result.iban)).toBe(true);
      expect(computeMod97(`${result.iban.slice(4)}${result.iban.slice(0, 4)}`)).toBe(1);
      expect(result.bic).toBe('OTPVHUHB');
      expect(result.bankName).toBe('OTP Bank');
    });

    test('converts 24-digit Hungarian account number with spaces/hyphens to valid HU IBAN and detects BIC', () => {
      const result = parseHungarianBankAccount('1040 1234-56789012-34567890');

      expect(result.isValid).toBe(true);
      expect(result.isHungarian).toBe(true);
      expect(result.inputType).toBe('hu24');
      expect(result.bban).toBe('104012345678901234567890');
      expect(result.iban).toMatch(/^HU\d{2}104012345678901234567890$/);
      expect(isValidIban(result.iban)).toBe(true);
      expect(result.bic).toBe('OKHBHUHB');
      expect(result.bankName).toBe('K&H Bank');
    });

    test('recognizes all major Hungarian bank BIC codes', () => {
      const cases = [
        ['11700001-00000001', 'OTPVHUHB'],
        ['10400001-00000001', 'OKHBHUHB'],
        ['11600006-00000001', 'GIBAHUHB'],
        ['10100001-00000001', 'MKKBHUHB'],
        ['10300002-00000001', 'MKKBHUHB'],
        ['50400001-00000001', 'MKKBHUHB'],
        ['50800001-00000001', 'MKKBHUHB'],
        ['68800001-00000001', 'MKKBHUHB'],
        ['12000001-00000001', 'UBRTHUHB'],
        ['10900001-00000001', 'BACXHUHB'],
        ['10700001-00000001', 'CIBHHUHB'],
        ['12100011-00000001', 'GNBAHUHB'],
        ['16200001-00000001', 'HBWEHUHB'],
        ['12600016-00000001', 'TRWOHUHB'],
      ];

      cases.forEach(([account, expectedBic]) => {
        const parsed = parseHungarianBankAccount(account);
        expect(parsed.isValid).toBe(true);
        expect(parsed.bic).toBe(expectedBic);
        expect(isValidIban(parsed.iban)).toBe(true);
      });
    });

    test('accepts ready Hungarian IBAN and foreign EU IBAN, rejects invalid checksum and malformed values', () => {
      const huIban = parseHungarianBankAccount('HU42 1177 3016 1111 1018 0000 0000');
      expect(huIban.isValid).toBe(true);
      expect(huIban.isHungarian).toBe(true);
      expect(huIban.iban).toBe('HU42117730161111101800000000');
      expect(huIban.bic).toBe('OTPVHUHB');

      const deIban = parseHungarianBankAccount('DE89 3704 0044 0532 0130 00');
      expect(deIban.isValid).toBe(true);
      expect(deIban.isHungarian).toBe(false);
      expect(deIban.iban).toBe('DE89370400440532013000');

      const badChecksum = parseHungarianBankAccount('HU00117730161111101800000000');
      expect(badChecksum.isValid).toBe(false);
      expect(badChecksum.error).toBeTruthy();

      const badFormat = parseHungarianBankAccount('12345');
      expect(badFormat.isValid).toBe(false);
      expect(computeHungarianIbanFromBban('123')).toBe('');
      expect(formatIbanForDisplay('')).toBe('');
      expect(formatHungarianAccountNumber('1177301611111018')).toBe('11773016-11111018');
      expect(formatHungarianAccountNumber('117730161111101800000000')).toBe(
        '11773016-11111018-00000000'
      );
    });
  });

  describe('buildMnbHctQrPayload', () => {
    test('generates exact 10-line MNB HCT payload for HUF transfers', () => {
      const payload = buildMnbHctQrPayload({
        bic: 'OTPVHUHB',
        beneficiaryName: 'Kovács Péter',
        iban: 'HU42117730161111101800000000',
        amount: 1249.6,
        currency: 'HUF',
        subscriptionName: 'Spotify',
        periodKey: '2026-12',
        referenceDate: new Date(2026, 11, 11),
      });

      expect(payload).not.toBeNull();
      const lines = payload.split('\n');
      expect(lines).toHaveLength(10);
      expect(lines[0]).toBe('HCT');
      expect(lines[1]).toBe('001');
      expect(lines[2]).toBe('1');
      expect(lines[3]).toBe('OTPVHUHB');
      expect(lines[4]).toBe('Kovács Péter');
      expect(lines[5]).toBe('HU42117730161111101800000000');
      expect(lines[6]).toBe('HUF1250');
      expect(lines[7]).toMatch(/^20261231235959[+-]\d{4}$/);
      expect(lines[8]).toBe('');
      expect(lines[9]).toBe('SpendFox Spotify 2026-12');
    });

    test('uses +30 days validity when period month is already in the past and truncates long beneficiary', () => {
      const payload = buildMnbHctQrPayload({
        bic: 'OTPVHUHB',
        beneficiaryName: 'A'.repeat(95),
        iban: 'HU42117730161111101800000000',
        amount: 2000,
        currency: 'HUF',
        subscriptionName: 'Netflix',
        periodKey: '2026-01',
        referenceDate: new Date(2026, 11, 1, 12, 0, 0),
      });

      const lines = payload.split('\n');
      expect(lines[4]).toHaveLength(70);
      expect(lines[7]).toMatch(/^20261231235959[+-]\d{4}$/);
    });

    test('formatMnbValidityTimestamp computes dynamic ±HHMM timezone offset for both winter and summer dates', () => {
      const winterTs = formatMnbValidityTimestamp('2026-12', new Date(2026, 11, 1));
      const summerTs = formatMnbValidityTimestamp('2026-07', new Date(2026, 6, 1));

      expect(winterTs).toMatch(/^20261231235959[+-]\d{4}$/);
      expect(summerTs).toMatch(/^20260731235959[+-]\d{4}$/);

      const expectedOffset = (date) => {
        const mins = -date.getTimezoneOffset();
        const sign = mins >= 0 ? '+' : '-';
        const abs = Math.abs(mins);
        return `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}${String(abs % 60).padStart(2, '0')}`;
      };

      expect(winterTs.slice(-5)).toBe(expectedOffset(new Date(2026, 11, 31, 23, 59, 59)));
      expect(summerTs.slice(-5)).toBe(expectedOffset(new Date(2026, 6, 31, 23, 59, 59)));
    });

    test('returns null for HUF if beneficiary name or Hungarian IBAN is missing', () => {
      expect(
        buildMnbHctQrPayload({
          bic: '',
          beneficiaryName: 'Kovács Péter',
          iban: 'HU42117730161111101800000000',
          amount: 1000,
          currency: 'HUF',
        })
      ).not.toBeNull();

      expect(
        buildMnbHctQrPayload({
          bic: 'OTPVHUHB',
          beneficiaryName: '',
          iban: 'HU42117730161111101800000000',
          amount: 1000,
          currency: 'HUF',
        })
      ).toBeNull();

      expect(
        buildMnbHctQrPayload({
          bic: 'COBADEFFXXX',
          beneficiaryName: 'Hans',
          iban: 'DE89370400440532013000',
          amount: 1000,
          currency: 'HUF',
        })
      ).toBeNull();
    });

    test('generates European EPC QR payload (BCD/002/1/SCT) for EUR transfers', () => {
      const payload = buildMnbHctQrPayload({
        bic: 'COBADEFFXXX',
        beneficiaryName: 'Kovács Péter',
        iban: 'DE89370400440532013000',
        amount: 12.5,
        currency: 'EUR',
        subscriptionName: 'iCloud+',
        periodKey: '2026-12',
      });

      expect(payload).not.toBeNull();
      const lines = payload.split('\n');
      expect(lines[0]).toBe('BCD');
      expect(lines[1]).toBe('002');
      expect(lines[2]).toBe('1');
      expect(lines[3]).toBe('SCT');
      expect(lines[4]).toBe('COBADEFFXXX');
      expect(lines[5]).toBe('Kovács Péter');
      expect(lines[6]).toBe('DE89370400440532013000');
      expect(lines[7]).toBe('EUR12.50');
      expect(lines[10]).toBe('SpendFox iCloud 2026-12');
    });

    test('returns null for unsupported QR currency (USD) or zero amount', () => {
      expect(
        buildMnbHctQrPayload({
          bic: 'OTPVHUHB',
          beneficiaryName: 'Kovács Péter',
          iban: 'HU42117730161111101800000000',
          amount: 10,
          currency: 'USD',
        })
      ).toBeNull();

      expect(
        buildMnbHctQrPayload({
          bic: 'OTPVHUHB',
          beneficiaryName: 'Kovács Péter',
          iban: 'HU42117730161111101800000000',
          amount: 0,
          currency: 'HUF',
        })
      ).toBeNull();
    });
  });

  describe('Revolut / Wise links, references & period helpers', () => {
    test('builds Revolut pay URL with @ stripped and proper currency formatting', () => {
      expect(normalizeRevolutTag('@zoltnvpd1')).toBe('zoltnvpd1');
      expect(buildRevolutPayUrl('@kovacspeti', 1249.6, 'HUF')).toBe(
        'https://revolut.me/kovacspeti/huf1250'
      );
      expect(buildRevolutPayUrl('https://revolut.me/kovacspeti', 4.5, 'EUR')).toBe(
        'https://revolut.me/kovacspeti/eur4.5'
      );
      expect(buildRevolutPayUrl('kovacspeti', 9.999, 'USD')).toBe(
        'https://revolut.me/kovacspeti/usd10'
      );
      expect(buildRevolutPayUrl('', 1000, 'HUF')).toBeNull();
    });

    test('validates Wise https URL and detects configured payoutInfo', () => {
      expect(buildWisePayUrl('https://wise.com/pay/me/kovacspeti')).toBe(
        'https://wise.com/pay/me/kovacspeti'
      );
      expect(buildWisePayUrl('http://wise.com/pay/me/kovacspeti')).toBeNull();
      expect(buildWisePayUrl('')).toBeNull();

      expect(hasAnyPayoutInfo(null)).toBe(false);
      expect(hasAnyPayoutInfo({ note: 'only note' })).toBe(false);
      expect(hasAnyPayoutInfo({ revolutTag: 'zoltnvpd1' })).toBe(true);
    });

    test('builds clean normalized payment reference', () => {
      expect(buildPaymentReference('Netflix Prémium', '2026-12')).toBe(
        'SpendFox Netflix Premium 2026-12'
      );
    });

    test('formats periods, compares keys, and formats currencies properly', () => {
      expect(getCurrentPeriodKey(new Date(2026, 11, 13))).toBe('2026-12');
      expect(formatPeriodLabel('2026-12')).toBe('2026. december');
      expect(shiftPeriodKey('2026-01', -1)).toBe('2025-12');
      expect(shiftPeriodKey('2026-12', 1)).toBe('2027-01');
      expect(comparePeriodKeys('2026-11', '2026-12')).toBeLessThan(0);
      expect(formatCurrencyAmount(1250, 'HUF')).toContain('Ft');
      expect(formatCurrencyAmount(4.5, 'EUR')).toContain('EUR');
    });
  });
});
