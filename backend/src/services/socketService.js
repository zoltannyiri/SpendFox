const { Server } = require('socket.io');
const { admin } = require('./firestoreClient');
const { getSubscriptionShareAccess } = require('./subscriptionShareService');

let io = null;

const getTokenFromSocket = (socket) => {
  const authToken = socket.handshake.auth?.token;
  const header = socket.handshake.headers?.authorization;

  if (authToken) {
    return authToken;
  }

  if (!header) {
    return null;
  }

  const [type, token] = header.split(' ');

  return type === 'Bearer' ? token : null;
};

const handleShareJoin = async (
  socket,
  { subscriptionId } = {},
  { checkAccess = getSubscriptionShareAccess } = {}
) => {
  const userId = String(socket?.auth?.uid || '');

  if (!userId || !subscriptionId) {
    socket?.emit?.('share:error', {
      subscriptionId: subscriptionId ? String(subscriptionId) : null,
      error: 'Invalid share room request',
    });
    return false;
  }

  try {
    const access = await checkAccess(userId, subscriptionId);

    if (!access?.canAccess) {
      console.log('[socket] unauthorized share:join rejected', {
        userId,
        subscriptionId: String(subscriptionId),
      });
      socket.emit('share:error', {
        subscriptionId: String(subscriptionId),
        error: 'You cannot access this shared subscription',
      });
      return false;
    }

    socket.join(`subscription_share:${String(subscriptionId)}`);
    return true;
  } catch (err) {
    console.log('[socket] share:join failed', {
      userId,
      subscriptionId: String(subscriptionId),
      error: err?.message || err,
    });
    socket.emit('share:error', {
      subscriptionId: String(subscriptionId),
      error: 'You cannot access this shared subscription',
    });
    return false;
  }
};

const initSocketServer = (server) => {
  io = new Server(server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
  });

  io.use(async (socket, next) => {
    try {
      const token = getTokenFromSocket(socket);

      if (!token) {
        return next(new Error('Missing auth token'));
      }

      socket.auth = await admin.auth().verifyIdToken(token);

      return next();
    } catch (err) {
      return next(new Error('Invalid auth token'));
    }
  });

  io.on('connection', (socket) => {
    const userId = String(socket.auth.uid);

    socket.join(`user:${userId}`);
    console.log(`[socket] user connected: ${userId}`);
    socket.emit('socket:ready', { userId });

    socket.on('share:join', async (payload = {}) => {
      await handleShareJoin(socket, payload);
    });

    socket.on('share:leave', ({ subscriptionId } = {}) => {
      if (subscriptionId) {
        socket.leave(`subscription_share:${String(subscriptionId)}`);
      }
    });
  });

  return io;
};

const emitMessageCreated = (message) => {
  if (!io || !message) {
    return;
  }

  const receiverRoom = `user:${message.receiver_id}`;
  const senderRoom = `user:${message.sender_id}`;

  console.log('[socket] message:created', {
    id: message.id,
    sender_id: message.sender_id,
    receiver_id: message.receiver_id,
  });

  io.to(receiverRoom).emit('message:created', { message });
  io.to(senderRoom).emit('message:created', { message });
};

const emitSubscriptionSettlementUpdated = ({
  subscriptionId,
  periodKey,
  memberId,
  status,
  recipientUserIds = [],
}) => {
  if (!io || !subscriptionId) {
    return;
  }

  const payload = {
    subscriptionId: String(subscriptionId),
    periodKey,
    memberId: memberId ? String(memberId) : null,
    status: status || null,
  };

  io.to(`subscription_share:${String(subscriptionId)}`).emit(
    'subscription:settlement_updated',
    payload
  );

  const uniqueRecipients = [...new Set(recipientUserIds.map((uid) => String(uid)).filter(Boolean))];

  uniqueRecipients.forEach((uid) => {
    io.to(`user:${uid}`).emit('subscription:settlement_updated', payload);
  });
};

module.exports = {
  emitMessageCreated,
  emitSubscriptionSettlementUpdated,
  handleShareJoin,
  initSocketServer,
};
