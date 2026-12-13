export const HUNGARIAN_BANKS = {
  117: { bic: 'OTPVHUHB', name: 'OTP Bank' },
  104: { bic: 'OKHBHUHB', name: 'K&H Bank' },
  116: { bic: 'GIBAHUHB', name: 'Erste Bank' },
  101: { bic: 'MKKBHUHB', name: 'MBH Bank' },
  103: { bic: 'MKKBHUHB', name: 'MBH Bank' },
  504: { bic: 'MKKBHUHB', name: 'MBH Bank' },
  508: { bic: 'MKKBHUHB', name: 'MBH Bank' },
  688: { bic: 'MKKBHUHB', name: 'MBH Bank' },
  120: { bic: 'UBRTHUHB', name: 'Raiffeisen Bank' },
  109: { bic: 'BACXHUHB', name: 'UniCredit Bank' },
  107: { bic: 'CIBHHUHB', name: 'CIB Bank' },
  121: { bic: 'GNBAHUHB', name: 'Gránit Bank' },
  162: { bic: 'HBWEHUHB', name: 'MagNet Bank' },
  126: { bic: 'TRWOHUHB', name: 'Wise HU' },
};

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

export const EMPTY_PAYOUT_INFO = {
  revolutTag: '',
  wiseLink: '',
  beneficiaryName: '',
  bankAccountNumber: '',
  iban: '',
  bic: '',
  note: '',
};

/**
 * Pure string-based MOD-97 (ISO 7064) calculation to avoid JS floating-point precision loss.
 */
export function computeMod97(input) {
  const expanded = String(input || '')
    .toUpperCase()
    .replace(/[A-Z]/g, (char) => String(char.charCodeAt(0) - 55));

  if (!/^\d+$/.test(expanded)) {
    return -1;
  }

  let remainder = 0;

  for (let index = 0; index < expanded.length; index += 1) {
    remainder = (remainder * 10 + Number(expanded[index])) % 97;
  }

  return remainder;
}

export function isValidIban(rawIban) {
  const clean = String(rawIban || '')
    .replace(/[\s-]+/g, '')
    .toUpperCase();

  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(clean)) {
    return false;
  }

  if (clean.startsWith('HU') && !/^HU\d{26}$/.test(clean)) {
    return false;
  }

  const rearranged = `${clean.slice(4)}${clean.slice(0, 4)}`;

  return computeMod97(rearranged) === 1;
}

export function formatIbanForDisplay(rawIban) {
  const clean = String(rawIban || '')
    .replace(/[\s-]+/g, '')
    .toUpperCase();

  if (!clean) {
    return '';
  }

  return clean.replace(/(.{4})/g, '$1 ').trim();
}

export function formatHungarianAccountNumber(digits) {
  const clean = String(digits || '').replace(/\D/g, '');

  if (clean.length === 16) {
    return `${clean.slice(0, 8)}-${clean.slice(8, 16)}`;
  }

  if (clean.length === 24) {
    return `${clean.slice(0, 8)}-${clean.slice(8, 16)}-${clean.slice(16, 24)}`;
  }

  return clean;
}

export function computeHungarianIbanFromBban(bban24) {
  const clean = String(bban24 || '').replace(/\D/g, '');

  if (clean.length !== 24) {
    return '';
  }

  const remainder = computeMod97(`${clean}HU00`);

  if (remainder < 0) {
    return '';
  }

  const checkDigits = String(98 - remainder).padStart(2, '0');

  return `HU${checkDigits}${clean}`;
}

export function lookupHungarianBank(bankCode) {
  const key = String(bankCode || '').slice(0, 3);
  return HUNGARIAN_BANKS[key] || null;
}

/**
 * Parses Hungarian 16-digit, 24-digit account numbers or any EU IBAN into structured IBAN + BIC info.
 */
export function parseHungarianBankAccount(rawInput) {
  const trimmed = String(rawInput || '').trim();

  if (!trimmed) {
    return {
      isValid: false,
      isHungarian: false,
      inputType: 'empty',
      cleaned: '',
      bban: '',
      iban: '',
      formattedIban: '',
      formattedAccountNumber: '',
      bankCode: '',
      bic: '',
      bankName: '',
      error: null,
    };
  }

  const compact = trimmed.replace(/[\s-]+/g, '').toUpperCase();

  if (/^\d{16}$/.test(compact)) {
    const bban = `${compact}00000000`;
    const iban = computeHungarianIbanFromBban(bban);
    const bankCode = bban.slice(0, 3);
    const bank = lookupHungarianBank(bankCode);

    return {
      isValid: Boolean(iban),
      isHungarian: true,
      inputType: 'hu16',
      cleaned: compact,
      bban,
      iban,
      formattedIban: formatIbanForDisplay(iban),
      formattedAccountNumber: formatHungarianAccountNumber(compact),
      bankCode,
      bic: bank?.bic || '',
      bankName: bank?.name || '',
      error: null,
    };
  }

  if (/^\d{24}$/.test(compact)) {
    const iban = computeHungarianIbanFromBban(compact);
    const bankCode = compact.slice(0, 3);
    const bank = lookupHungarianBank(bankCode);

    return {
      isValid: Boolean(iban),
      isHungarian: true,
      inputType: 'hu24',
      cleaned: compact,
      bban: compact,
      iban,
      formattedIban: formatIbanForDisplay(iban),
      formattedAccountNumber: formatHungarianAccountNumber(compact),
      bankCode,
      bic: bank?.bic || '',
      bankName: bank?.name || '',
      error: null,
    };
  }

  if (/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(compact)) {
    const valid = isValidIban(compact);
    const isHungarian = compact.startsWith('HU');
    const bban = isHungarian && compact.length === 28 ? compact.slice(4) : '';
    const bankCode = bban ? bban.slice(0, 3) : '';
    const bank = bankCode ? lookupHungarianBank(bankCode) : null;

    return {
      isValid: valid,
      isHungarian,
      inputType: 'iban',
      cleaned: compact,
      bban,
      iban: valid ? compact : '',
      formattedIban: valid ? formatIbanForDisplay(compact) : '',
      formattedAccountNumber: bban ? formatHungarianAccountNumber(bban) : compact,
      bankCode,
      bic: bank?.bic || '',
      bankName: bank?.name || '',
      error: valid ? null : 'Érvénytelen IBAN ellenőrző számjegy',
    };
  }

  return {
    isValid: false,
    isHungarian: false,
    inputType: 'invalid',
    cleaned: compact,
    bban: '',
    iban: '',
    formattedIban: '',
    formattedAccountNumber: '',
    bankCode: '',
    bic: '',
    bankName: '',
    error: 'Adj meg 16 vagy 24 jegyű magyar számlaszámot, vagy érvényes IBAN-t',
  };
}

export function buildPaymentReference(subscriptionName, periodKey) {
  const cleanName = String(subscriptionName || 'Elofizetes')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9 ._-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const cleanPeriod = String(periodKey || '').trim();
  const base = ['SpendFox', cleanName || 'Elofizetes', cleanPeriod].filter(Boolean).join(' ');

  return base.slice(0, 70).trim();
}

export function formatMnbValidityTimestamp(periodKey, referenceDate = new Date()) {
  let targetDate = null;
  const match = String(periodKey || '').match(/^(\d{4})-(\d{2})$/);

  if (match) {
    const year = Number(match[1]);
    const monthIndex = Number(match[2]) - 1;
    const endOfPeriodMonth = new Date(year, monthIndex + 1, 0, 23, 59, 59);

    if (endOfPeriodMonth.getTime() > referenceDate.getTime()) {
      targetDate = endOfPeriodMonth;
    }
  }

  if (!targetDate) {
    targetDate = new Date(referenceDate.getTime() + 30 * 24 * 60 * 60 * 1000);
  }

  const year = targetDate.getFullYear();
  const month = String(targetDate.getMonth() + 1).padStart(2, '0');
  const day = String(targetDate.getDate()).padStart(2, '0');
  const offsetMinutes = -targetDate.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absOffset = Math.abs(offsetMinutes);
  const offsetHours = String(Math.floor(absOffset / 60)).padStart(2, '0');
  const offsetMins = String(absOffset % 60).padStart(2, '0');

  return `${year}${month}${day}235959${sign}${offsetHours}${offsetMins}`;
}

/**
 * Generates MNB HCT QR payload for HUF transfers, or European EPC QR payload (BCD/002/1/SCT) for EUR transfers.
 */
export function buildMnbHctQrPayload({
  bic,
  beneficiaryName,
  iban,
  bankAccountNumber,
  amount,
  currency = 'HUF',
  reference = '',
  subscriptionName = '',
  periodKey = '',
  referenceDate = new Date(),
  validUntil = '',
} = {}) {
  const normalizedCurrency = String(currency || 'HUF').toUpperCase();
  const numericAmount = Number(amount);

  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return null;
  }

  const parsedAccount = parseHungarianBankAccount(iban || bankAccountNumber || '');
  const resolvedIban = iban && isValidIban(iban)
    ? String(iban).replace(/[\s-]+/g, '').toUpperCase()
    : parsedAccount.iban;

  if (!resolvedIban || !isValidIban(resolvedIban)) {
    return null;
  }

  const cleanBeneficiary = String(beneficiaryName || '').trim().slice(0, 70);

  if (!cleanBeneficiary) {
    return null;
  }

  const cleanBic = String(bic || parsedAccount.bic || '')
    .replace(/\s+/g, '')
    .toUpperCase();
  const cleanReference = String(
    reference || buildPaymentReference(subscriptionName, periodKey)
  )
    .trim()
    .slice(0, 70);

  if (normalizedCurrency === 'HUF') {
    if (!resolvedIban.startsWith('HU') || !cleanBic) {
      return null;
    }

    const roundedAmount = Math.round(numericAmount);

    if (roundedAmount <= 0) {
      return null;
    }

    const validity = validUntil || formatMnbValidityTimestamp(periodKey, referenceDate);

    return [
      'HCT',
      '001',
      '1',
      cleanBic,
      cleanBeneficiary,
      resolvedIban,
      `HUF${roundedAmount}`,
      validity,
      '',
      cleanReference,
    ].join('\n');
  }

  if (normalizedCurrency === 'EUR') {
    const formattedAmount = (Math.round(numericAmount * 100) / 100).toFixed(2);

    return [
      'BCD',
      '002',
      '1',
      'SCT',
      cleanBic,
      cleanBeneficiary,
      resolvedIban,
      `EUR${formattedAmount}`,
      '',
      '',
      cleanReference.slice(0, 140),
    ].join('\n');
  }

  return null;
}

export function normalizeRevolutTag(rawTag) {
  return String(rawTag || '')
    .trim()
    .replace(/^https?:\/\/(www\.)?revolut\.me\//i, '')
    .replace(/^@+/, '')
    .split('/')[0]
    .trim();
}

export function buildRevolutPayUrl(revolutTag, amount, currency = 'HUF') {
  const cleanTag = normalizeRevolutTag(revolutTag);

  if (!cleanTag) {
    return null;
  }

  const encodedTag = encodeURIComponent(cleanTag);
  const numericAmount = Number(amount);
  const normalizedCurrency = String(currency || 'HUF').toUpperCase();

  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return `https://revolut.me/${encodedTag}`;
  }

  const formattedAmount =
    normalizedCurrency === 'HUF'
      ? String(Math.round(numericAmount))
      : String(Number(numericAmount.toFixed(2)));

  return `https://revolut.me/${encodedTag}/${normalizedCurrency.toLowerCase()}${formattedAmount}`;
}

export function buildWisePayUrl(wiseLink) {
  const trimmed = String(wiseLink || '').trim();

  if (!trimmed || !/^https:\/\/.+/i.test(trimmed)) {
    return null;
  }

  return trimmed;
}

export function hasAnyPayoutInfo(payoutInfo) {
  if (!payoutInfo || typeof payoutInfo !== 'object') {
    return false;
  }

  return Boolean(
    normalizeRevolutTag(payoutInfo.revolutTag) ||
    buildWisePayUrl(payoutInfo.wiseLink) ||
    String(payoutInfo.iban || '').trim() ||
    String(payoutInfo.bankAccountNumber || '').trim()
  );
}

export function getCurrentPeriodKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function shiftPeriodKey(periodKey, deltaMonths) {
  const match = String(periodKey || '').match(/^(\d{4})-(\d{2})$/);

  if (!match) {
    return getCurrentPeriodKey();
  }

  const date = new Date(Number(match[1]), Number(match[2]) - 1 + deltaMonths, 1);

  return getCurrentPeriodKey(date);
}

export function comparePeriodKeys(firstKey, secondKey) {
  return String(firstKey || '').localeCompare(String(secondKey || ''));
}

export function formatPeriodLabel(periodKey) {
  const match = String(periodKey || '').match(/^(\d{4})-(\d{2})$/);

  if (!match) {
    return String(periodKey || '');
  }

  const year = match[1];
  const monthName = HUNGARIAN_MONTHS[Number(match[2]) - 1] || match[2];

  return `${year}. ${monthName}`;
}

export function formatCurrencyAmount(amount, currency = 'HUF') {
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
}
