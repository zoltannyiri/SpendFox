const express = require('express');
const {
  getProfile,
  updateProfile,
  completeOnboarding,
  deleteProfile,
} = require('../controllers/profileController');
const { requireAuth } = require('../middlewares/authMiddleware');

const router = express.Router();

router.get('/profile', requireAuth, getProfile);
router.patch('/profile', requireAuth, updateProfile);
router.patch('/profile/onboarding', requireAuth, completeOnboarding);
router.delete('/profile', requireAuth, deleteProfile);

module.exports = router;
