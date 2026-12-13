const express = require('express');
const { getUsers, getUser, deleteUser } = require('../controllers/userController');
const { optionalAuth, requireAuth } = require('../middlewares/authMiddleware');

const router = express.Router();

router.get('/users', requireAuth, getUsers);
router.get('/users/:id', optionalAuth, getUser);
router.delete('/users/:id', requireAuth, deleteUser);

module.exports = router;
