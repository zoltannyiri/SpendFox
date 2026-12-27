const {
  getUserByUid,
  updateUserByUid,
  deleteUserById,
  validateAndNormalizeMonthlyBudget,
} = require('../services/userService');
const { sanitizePayoutInfo } = require('../utils/payoutInfo');

const getProfile = async (req, res) => {
  try {
    const { uid } = req.auth;
    const { data, error } = await getUserByUid(uid);

    if (error) {
      return res.status(404).json({ error: error.message });
    }

    return res.json({
      data: {
        ...data,
        payoutInfo: sanitizePayoutInfo(data.payoutInfo || data.payout_info),
      },
    });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const updateProfile = async (req, res) => {
  try {
    const { uid } = req.auth;
    const {
      email,
      full_name,
      username,
      avatar_url,
      bio,
      location,
      profile_slug,
      public_profile_enabled,
      profile_visibility,
      notification_settings,
      payoutInfo,
      monthly_budget_huf,
      monthlyBudgetHuf,
    } = req.body;

    const hasBudgetInput =
      Object.prototype.hasOwnProperty.call(req.body, 'monthly_budget_huf') ||
      Object.prototype.hasOwnProperty.call(req.body, 'monthlyBudgetHuf');
    let normalizedMonthlyBudget;

    if (hasBudgetInput) {
      const rawBudget =
        monthly_budget_huf !== undefined ? monthly_budget_huf : monthlyBudgetHuf;
      const budgetValidation = validateAndNormalizeMonthlyBudget(rawBudget);

      if (budgetValidation.error) {
        return res.status(400).json({ error: budgetValidation.error });
      }

      normalizedMonthlyBudget = budgetValidation.value;
    }

    const payload = {
      email,
      full_name,
      username,
      avatar_url,
      bio,
      location,
      profile_slug,
      public_profile_enabled,
      profile_visibility,
      notification_settings,
      payoutInfo,
      ...(hasBudgetInput ? { monthly_budget_huf: normalizedMonthlyBudget } : {}),
    };

    const { data, error } = await updateUserByUid(uid, payload);

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    return res.json({
      data: {
        ...data,
        payoutInfo: sanitizePayoutInfo(data.payoutInfo || data.payout_info),
      },
    });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const getPayoutInfo = async (req, res) => {
  try {
    const { uid } = req.auth;
    const { data, error } = await getUserByUid(uid);

    if (error) {
      return res.status(404).json({ error: error.message });
    }

    return res.json({
      data: sanitizePayoutInfo(data.payoutInfo || data.payout_info),
    });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const updatePayoutInfo = async (req, res) => {
  try {
    const { uid } = req.auth;
    const incomingPayoutInfo = req.body?.payoutInfo !== undefined ? req.body.payoutInfo : req.body;
    const { data, error } = await updateUserByUid(uid, { payoutInfo: incomingPayoutInfo });

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    return res.json({
      data: sanitizePayoutInfo(data.payoutInfo || data.payout_info),
      user: {
        ...data,
        payoutInfo: sanitizePayoutInfo(data.payoutInfo || data.payout_info),
      },
    });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const completeOnboarding = async (req, res) => {
  try {
    const { uid } = req.auth;
    const { base_currency, notification_settings } = req.body;
    const { data: currentUser, error: getError } = await getUserByUid(uid);

    if (getError) {
      return res.status(404).json({ error: getError.message });
    }

    const currency = String(base_currency || 'HUF').trim().toUpperCase();

    if (!/^[A-Z]{3}$/.test(currency)) {
      return res.status(400).json({ error: 'Invalid base currency' });
    }

    const currentSettings = currentUser.notification_settings || {};
    const incomingSettings = notification_settings || {};
    const mergedSettings = {
      ...currentSettings,
      ...incomingSettings,
      feed_auto_share: {
        ...(currentSettings.feed_auto_share || {}),
        ...(incomingSettings.feed_auto_share || {}),
      },
    };

    const { data, error } = await updateUserByUid(uid, {
      base_currency: currency,
      notification_settings: mergedSettings,
      onboarding_completed: true,
    });

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    return res.json({ data });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const deleteProfile = async (req, res) => {
  try {
    const { uid } = req.auth;
    const { data, error } = await deleteUserById(uid);

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    return res.json({ data, message: 'Profile deleted successfully' });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

module.exports = {
  getProfile,
  updateProfile,
  getPayoutInfo,
  updatePayoutInfo,
  completeOnboarding,
  deleteProfile,
  validateAndNormalizeMonthlyBudget,
};
