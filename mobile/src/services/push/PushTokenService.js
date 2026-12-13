import { getApp } from '@react-native-firebase/app';
import {
  AuthorizationStatus,
  getInitialNotification,
  getMessaging,
  getToken,
  onMessage,
  onNotificationOpenedApp,
  onTokenRefresh,
  requestPermission,
  setBackgroundMessageHandler,
} from '@react-native-firebase/messaging';
import { PermissionsAndroid, Platform } from 'react-native';
import axios from 'axios';
import { APP_VERSION } from '../../config/appVersion';
import { downloadAndInstallUpdate } from '../appUpdate/ApkUpdateService';

function getMessagingInstance() {
  return getMessaging(getApp());
}

export async function requestAndRegisterPushToken() {
  try {
    const hasPermission = await requestPushPermission();

    if (!hasPermission) {
      console.log('Push permission was not granted');
      return null;
    }

    const fcmToken = await getToken(getMessagingInstance());

    if (!fcmToken) {
      console.log('FCM token was empty');
      return null;
    }

    await registerPushToken(fcmToken);
    return fcmToken;
  } catch (err) {
    console.log('Push token registration failed:', err?.response?.data || err?.message || err);
    return null;
  }
}

export async function syncPushTokenVersion() {
  try {
    const fcmToken = await getToken(getMessagingInstance());

    if (!fcmToken) {
      return null;
    }

    await registerPushToken(fcmToken);
    return fcmToken;
  } catch (err) {
    console.log('Push token version sync failed:', err?.response?.data || err?.message || err);
    return null;
  }
}

export function setupPushListeners({ onForegroundNotification, onNotificationOpen } = {}) {
  const messagingInstance = getMessagingInstance();

  const unsubscribeMessage = onMessage(messagingInstance, async (remoteMessage) => {
    const title = remoteMessage?.notification?.title ?? 'SpendFox';
    const body =
      remoteMessage?.notification?.body ??
      'Új értesítés érkezett a SpendFoxtól.';
    const downloadUrl = remoteMessage?.data?.downloadUrl;
    const openableNotificationTypes = [
      'subscription_share_message',
      'subscription_settlement_marked_paid',
      'subscription_settlement_confirmed',
      'subscription_settlement_reminder',
    ];

    if (remoteMessage?.data?.type === 'app_update' && downloadUrl) {
      onForegroundNotification?.({
        id: remoteMessage?.messageId || `${Date.now()}`,
        title,
        body,
        actionLabel: 'Letöltés',
        onAction: () =>
          downloadAndInstallUpdate(
            {
              apkUrl: downloadUrl,
              versionCode: remoteMessage?.data?.versionCode,
              versionName: remoteMessage?.data?.versionName,
            },
            { showStartedAlert: true }
          ),
      });
      return;
    }

    onForegroundNotification?.({
      id: remoteMessage?.messageId || `${Date.now()}`,
      title,
      body,
      actionLabel: openableNotificationTypes.includes(remoteMessage?.data?.type)
        ? 'Megnyitás'
        : undefined,
      onAction: openableNotificationTypes.includes(remoteMessage?.data?.type)
        ? () => onNotificationOpen?.(remoteMessage)
        : undefined,
    });
  });

  const unsubscribeNotificationOpen = onNotificationOpenedApp(
    messagingInstance,
    (remoteMessage) => {
      onNotificationOpen?.(remoteMessage);
    }
  );

  getInitialNotification(messagingInstance)
    .then((remoteMessage) => {
      if (remoteMessage) {
        onNotificationOpen?.(remoteMessage);
      }
    })
    .catch((err) => {
      console.log('Initial push notification handling failed:', err?.message || err);
    });

  const unsubscribeTokenRefresh = onTokenRefresh(messagingInstance, async (newToken) => {
    try {
      await registerPushToken(newToken);
    } catch (err) {
      console.log(
        'Push token refresh registration failed:',
        err?.response?.data || err?.message || err
      );
    }
  });

  return () => {
    unsubscribeMessage();
    unsubscribeNotificationOpen();
    unsubscribeTokenRefresh();
  };
}

export function setupBackgroundPushHandler() {
  setBackgroundMessageHandler(getMessagingInstance(), async (remoteMessage) => {
    console.log('Background push received:', remoteMessage?.messageId);
  });
}

async function requestPushPermission() {
  if (Platform.OS === 'android' && Platform.Version >= 33) {
    const permission = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
    );

    if (permission !== PermissionsAndroid.RESULTS.GRANTED) {
      return false;
    }
  }

  const authStatus = await requestPermission(getMessagingInstance());

  return (
    authStatus === AuthorizationStatus.AUTHORIZED ||
    authStatus === AuthorizationStatus.PROVISIONAL
  );
}

async function registerPushToken(pushToken) {
  await axios.post('/push/register', {
    pushToken,
    platform: Platform.OS,
    appVersionCode: APP_VERSION.androidVersionCode,
    appVersionName: APP_VERSION.androidVersionName,
  });
}
