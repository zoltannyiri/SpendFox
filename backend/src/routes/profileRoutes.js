const express = require('express');
const {
  getProfile,
  updateProfile,
  getPayoutInfo,
  updatePayoutInfo,
  completeOnboarding,
  deleteProfile,
} = require('../controllers/profileController');
const { requireAuth } = require('../middlewares/authMiddleware');

const router = express.Router();

router.get('/profile', requireAuth, getProfile);
router.patch('/profile', requireAuth, updateProfile);
router.get('/profile/payout-info', requireAuth, getPayoutInfo);
router.put('/profile/payout-info', requireAuth, updatePayoutInfo);
router.patch('/profile/onboarding', requireAuth, completeOnboarding);
router.delete('/profile', requireAuth, deleteProfile);

module.exports = router;
