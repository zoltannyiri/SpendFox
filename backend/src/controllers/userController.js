const { listUsers, getUserById, deleteUserById } = require('../services/userService');
const { areFriends } = require('../services/friendService');

const publicProfileFields = [
  'id',
  'full_name',
  'username',
  'avatar_url',
  'bio',
  'location',
  'profile_slug',
  'profile_visibility',
  'created_at',
];

const pickFields = (data, fields) =>
  fields.reduce((result, field) => {
    if (data[field] !== undefined) {
      result[field] = data[field];
    }

    return result;
  }, {});

const getProfilePermission = async (viewerId, user) => {
  const visibility = user.profile_visibility || 'public';
  const isOwnProfile = viewerId && String(viewerId) === String(user.id);

  if (isOwnProfile) {
    return { canViewFullProfile: true, isOwnProfile: true, isFriend: true, visibility };
  }

  if (visibility === 'public') {
    return { canViewFullProfile: true, isOwnProfile: false, isFriend: false, visibility };
  }

  const isFriend = await areFriends(viewerId, user.id);

  return {
    canViewFullProfile: visibility === 'friends' && isFriend,
    isOwnProfile: false,
    isFriend,
    visibility,
  };
};


const stripPrivateProfileFields = (data) => {
  if (!data || typeof data !== 'object') {
    return data;
  }

  const { email, monthly_budget_huf, payoutInfo, payout_info, notification_settings, ...rest } = data;

  return rest;
};

const getUsers = async (req, res) => {
  try {
    const authUserId = req.auth?.uid;

    if (!authUserId) {
      return res.status(401).json({ error: 'Missing authenticated user' });
    }

    const { userId } = req.query;
    const { data, error } = await listUsers(userId);

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    const sanitizedUsers = (data || []).map((user) =>
      String(user.id) === String(authUserId)
        ? user
        : pickFields(user, publicProfileFields)
    );

    return res.json({ data: sanitizedUsers });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const getUser = async (req, res) => {
  try {
    const { id } = req.params;
    const { data, error } = await getUserById(id);

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    const permission = await getProfilePermission(req.auth?.uid, data);
    const rawVisibleData = permission.canViewFullProfile
      ? data
      : pickFields(data, publicProfileFields);
    const visibleData = permission.isOwnProfile
      ? rawVisibleData
      : stripPrivateProfileFields(rawVisibleData);

    return res.json({
      data: {
        ...visibleData,
        viewer_permissions: permission,
      },
    });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

const deleteUser = async (req, res) => {
  try {
    const authUserId = req.auth?.uid;
    const { id } = req.params;

    if (!authUserId) {
      return res.status(401).json({ error: 'Missing authenticated user' });
    }

    if (String(authUserId) !== String(id)) {
      return res.status(403).json({ error: 'You can only delete your own account' });
    }

    const { data, error } = await deleteUserById(id);

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    return res.json({ message: `User with ID ${id} deleted successfully` });
  } catch (err) {
    return res.status(500).json({ error: 'Unexpected error' });
  }
};

module.exports = {
  getUsers,
  getUser,
  deleteUser
};
