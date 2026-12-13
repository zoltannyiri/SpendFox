const express = require('express');
const {
  getSubscriptions,
  getSubscription,
  createSubscription,
  createSubscriptionsBulk,
  updateSubscription,
  deleteSubscription,
  refreshExchangeRates,
  createSubscriptionShareLink,
  getSubscriptionShareInvites,
  getSubscriptionShareLink,
  inviteSubscriptionShare,
  joinSubscriptionShare,
  removeSubscriptionShare,
  getSubscriptionShareOverview,
  respondToSubscriptionShare,
  getSubscriptionShareMessages,
  sendSubscriptionShareMessage,
  updateSubscriptionShare,
  getSubscriptionShareSettlements,
  markSubscriptionSettlementPaid,
  confirmSubscriptionSettlement,
  revertSubscriptionSettlement,
  remindSubscriptionSettlement,
} = require('../controllers/subscriptionController');
const { requireAuth } = require('../middlewares/authMiddleware');

const router = express.Router();

router.get('/subscriptions', requireAuth, getSubscriptions);
router.post('/subscriptions/bulk', requireAuth, createSubscriptionsBulk);
router.post('/subscriptions/exchange-rates/refresh', requireAuth, refreshExchangeRates);
router.get('/subscriptions/share-invites', requireAuth, getSubscriptionShareInvites);
router.post('/subscriptions/share-invites/:inviteId/:action', requireAuth, respondToSubscriptionShare);
router.get('/subscriptions/share-links/:token', requireAuth, getSubscriptionShareLink);
router.post('/subscriptions/share-links/:token/join', requireAuth, joinSubscriptionShare);
router.get('/subscriptions/:id/share/overview', requireAuth, getSubscriptionShareOverview);
router.get('/subscriptions/:id/share/settlements', requireAuth, getSubscriptionShareSettlements);
router.post('/subscriptions/:id/share/settlements/:memberId/mark-paid', requireAuth, markSubscriptionSettlementPaid);
router.patch('/subscriptions/:id/share/settlements/:memberId/mark-paid', requireAuth, markSubscriptionSettlementPaid);
router.post('/subscriptions/:id/share/settlements/:memberId/confirm', requireAuth, confirmSubscriptionSettlement);
router.patch('/subscriptions/:id/share/settlements/:memberId/confirm', requireAuth, confirmSubscriptionSettlement);
router.post('/subscriptions/:id/share/settlements/:memberId/revert', requireAuth, revertSubscriptionSettlement);
router.patch('/subscriptions/:id/share/settlements/:memberId/revert', requireAuth, revertSubscriptionSettlement);
router.post('/subscriptions/:id/share/settlements/:memberId/remind', requireAuth, remindSubscriptionSettlement);
router.post('/subscriptions/:id/share/link', requireAuth, createSubscriptionShareLink);
router.post('/subscriptions/:id/share/invite', requireAuth, inviteSubscriptionShare);
router.get('/subscriptions/:id/share/messages', requireAuth, getSubscriptionShareMessages);
router.post('/subscriptions/:id/share/messages', requireAuth, sendSubscriptionShareMessage);
router.patch('/subscriptions/:id/share/participants/:participantUserId', requireAuth, updateSubscriptionShare);
router.delete('/subscriptions/:id/share/participants/:participantUserId', requireAuth, removeSubscriptionShare);
router.get('/subscriptions/:id', requireAuth, getSubscription);
router.post('/subscriptions', requireAuth, createSubscription);
router.patch('/subscriptions/:id', requireAuth, updateSubscription);
router.delete('/subscriptions/:id', requireAuth, deleteSubscription);

module.exports = router;
