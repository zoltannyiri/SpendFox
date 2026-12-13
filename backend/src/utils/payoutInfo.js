const HUNGARIAN_BANK_BICS = {
  117: 'OTPVHUHB',
  104: 'OKHBHUHB',
  116: 'GIBAHUHB',
  101: 'MKKBHUHB',
  103: 'MKKBHUHB',
  504: 'MKKBHUHB',
  508: 'MKKBHUHB',
  688: 'MKKBHUHB',
  120: 'UBRTHUHB',
  109: 'BACXHUHB',
  107: 'CIBHHUHB',
  121: 'GNBAHUHB',
  162: 'HBWEHUHB',
  126: 'TRWOHUHB',
};

const EMPTY_PAYOUT_INFO = Object.freeze({
  revolutTag: '',
  wiseLink: '',
  beneficiaryName: '',
  bankAccountNumber: '',
  iban: '',
  bic: '',
  note: '',
});

const computeMod97 = (input) => {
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
};

const isValidIban = (value) => {
  const clean = String(value || '').replace(/[\s-]+/g, '').toUpperCase();

  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(clean)) {
    return false;
  }

  if (clean.startsWith('HU') && !/^HU\d{26}$/.test(clean)) {
    return false;
  }

  const rearranged = `${clean.slice(4)}${clean.slice(0, 4)}`;

  return computeMod97(rearranged) === 1;
};

const buildHungarianIban = (bban24) => {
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
};

const parseAccountForBackend = (rawAccount) => {
  const trimmed = String(rawAccount || '').trim();

  if (!trimmed) {
    return { valid: true, bankAccountNumber: '', iban: '', bic: '' };
  }

  const compact = trimmed.replace(/[\s-]+/g, '').toUpperCase();

  if (/^\d{16}$/.test(compact)) {
    const bban = `${compact}00000000`;
    const iban = buildHungarianIban(bban);
    const bic = HUNGARIAN_BANK_BICS[bban.slice(0, 3)] || '';

    return {
      valid: Boolean(iban),
      bankAccountNumber: `${compact.slice(0, 8)}-${compact.slice(8, 16)}`,
      iban,
      bic,
    };
  }

  if (/^\d{24}$/.test(compact)) {
    const iban = buildHungarianIban(compact);
    const bic = HUNGARIAN_BANK_BICS[compact.slice(0, 3)] || '';

    return {
      valid: Boolean(iban),
      bankAccountNumber: `${compact.slice(0, 8)}-${compact.slice(8, 16)}-${compact.slice(16, 24)}`,
      iban,
      bic,
    };
  }

  if (isValidIban(compact)) {
    const bic = compact.startsWith('HU') ? HUNGARIAN_BANK_BICS[compact.slice(4, 7)] || '' : '';

    return {
      valid: true,
      bankAccountNumber: compact,
      iban: compact,
      bic,
    };
  }

  return {
    valid: false,
    error: 'Érvénytelen bankszámlaszám vagy IBAN formátum',
  };
};

const normalizeRevolutTag = (raw) => {
  let value = String(raw || '').trim();

  if (!value) {
    return '';
  }

  value = value
    .replace(/^https?:\/\/(www\.)?revolut\.me\//i, '')
    .replace(/^@+/, '')
    .split('/')[0]
    .trim();

  return value;
};

const validateAndNormalizePayoutInfo = (input) => {
  if (input === null) {
    return { data: { ...EMPTY_PAYOUT_INFO }, error: null };
  }

  if (typeof input !== 'object' || Array.isArray(input)) {
    return { data: null, error: { message: 'payoutInfo must be an object' } };
  }

  const revolutTag = normalizeRevolutTag(input.revolutTag);

  if (revolutTag.length > 50) {
    return {
      data: null,
      error: { message: 'A Revolut tag legfeljebb 50 karakter lehet' },
    };
  }

  if (revolutTag && !/^[a-zA-Z0-9._-]+$/.test(revolutTag)) {
    return {
      data: null,
      error: { message: 'A Revolut tag csak betűket, számokat, pontot, kötőjelet és aláhúzást tartalmazhat' },
    };
  }

  const wiseLink = String(input.wiseLink || '').trim();

  if (wiseLink) {
    if (wiseLink.length > 250) {
      return {
        data: null,
        error: { message: 'A Wise link túl hosszú' },
      };
    }

    try {
      const parsedUrl = new URL(wiseLink);

      if (parsedUrl.protocol !== 'https:') {
        return {
          data: null,
          error: { message: 'A Wise linknek https:// kezdetű érvényes URL-nek kell lennie' },
        };
      }
    } catch {
      return {
        data: null,
        error: { message: 'A Wise link nem érvényes https:// URL' },
      };
    }
  }

  const beneficiaryName = String(input.beneficiaryName || '').trim();

  if (beneficiaryName.length > 70) {
    return {
      data: null,
      error: { message: 'A kedvezményezett neve legfeljebb 70 karakter lehet' },
    };
  }

  const parsedAccount = parseAccountForBackend(input.bankAccountNumber);

  if (!parsedAccount.valid) {
    return {
      data: null,
      error: { message: parsedAccount.error },
    };
  }

  let iban = String(input.iban || '').replace(/[\s-]+/g, '').toUpperCase();

  if (iban) {
    if (!isValidIban(iban)) {
      return {
        data: null,
        error: { message: 'Érvénytelen IBAN formátum vagy ellenőrző számjegy' },
      };
    }
  } else if (parsedAccount.iban) {
    iban = parsedAccount.iban;
  }

  let bic = String(input.bic || '').replace(/\s+/g, '').toUpperCase();

  if (!bic && parsedAccount.bic) {
    bic = parsedAccount.bic;
  } else if (!bic && iban.startsWith('HU')) {
    bic = HUNGARIAN_BANK_BICS[iban.slice(4, 7)] || '';
  }

  if (bic && !/^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(bic)) {
    return {
      data: null,
      error: { message: 'Érvénytelen BIC / SWIFT kód (8 vagy 11 karakter)' },
    };
  }

  const note = String(input.note || '').trim().slice(0, 200);

  return {
    data: {
      revolutTag,
      wiseLink,
      beneficiaryName,
      bankAccountNumber: parsedAccount.bankAccountNumber || '',
      iban,
      bic,
      note,
    },
    error: null,
  };
};

const sanitizePayoutInfo = (raw) => {
  if (!raw || typeof raw !== 'object') {
    return { ...EMPTY_PAYOUT_INFO };
  }

  return {
    revolutTag: String(raw.revolutTag || '').trim().replace(/^@+/, ''),
    wiseLink: String(raw.wiseLink || '').trim(),
    beneficiaryName: String(raw.beneficiaryName || '').trim(),
    bankAccountNumber: String(raw.bankAccountNumber || '').trim(),
    iban: String(raw.iban || '').replace(/[\s-]+/g, '').toUpperCase(),
    bic: String(raw.bic || '').replace(/\s+/g, '').toUpperCase(),
    note: String(raw.note || '').trim(),
  };
};

const hasAnyPayoutInfo = (raw) => {
  const info = sanitizePayoutInfo(raw);

  return Boolean(
    info.revolutTag ||
    info.wiseLink ||
    info.bankAccountNumber ||
    info.iban
  );
};

module.exports = {
  EMPTY_PAYOUT_INFO,
  HUNGARIAN_BANK_BICS,
  buildHungarianIban,
  computeMod97,
  hasAnyPayoutInfo,
  isValidIban,
  normalizeRevolutTag,
  sanitizePayoutInfo,
  validateAndNormalizePayoutInfo,
};
