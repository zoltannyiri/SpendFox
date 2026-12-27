import React, { Component } from 'react';
import './global.css';
import {
  Alert,
  AppState,
  BackHandler,
  NativeModules,
  Platform,
  StatusBar,
  StyleSheet,
} from 'react-native';
import axios from 'axios';
import { MMKV } from 'react-native-mmkv';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import { NativeBaseProvider } from 'native-base';
import LoginScreen from './src/screens/loginscreen/LoginScreen';
import RegisterScreen from './src/screens/registerscreen/RegisterScreen';
import HomeScreen from './src/screens/homescreen/HomeScreen';
import ProfileScreen from './src/screens/profilescreen/ProfileScreen';
import SubscriptionsScreen from './src/screens/subscriptionscreen/SubscriptionsScreen';
import SubscriptionsShowScreen from './src/screens/subscriptionscreen/SubscriptionsShowScreen';
import SubscriptionsFormScreen from './src/screens/subscriptionscreen/SubscriptionsFormScreen';
import BillingCalendarScreen from './src/screens/subscriptionscreen/BillingCalendarScreen';
import SubscriptionShareScreen from './src/screens/subscriptionscreen/SubscriptionShareScreen';
import SubscriptionJoinScreen from './src/screens/subscriptionscreen/SubscriptionJoinScreen';
import ProfileSettingsScreen from './src/screens/profilesettingsscreen/ProfileSettingsScreen';
import ProfileSettingsForm from './src/screens/profilesettingsscreen/ProfileSettingsForm';
import { setupPushListeners, syncPushTokenVersion } from './src/services/push/PushTokenService';
import InAppNotificationBanner from './src/components/notification/InAppNotificationBanner';
import { clearOfflineCache } from './src/utils/offlineCache';
import { resolveNotificationNavigationTarget } from './src/utils/notificationNavigation';

const Stack = createNativeStackNavigator();
const navigationRef = createNavigationContainerRef();
const storage = new MMKV();
const API_BASE = process.env.REACT_APP_API_HOST ?? 'http://192.168.0.2:5000/api';
let refreshRequest = null;

const linking = {
  prefixes: ['spendfox://'],
  config: {
    screens: {
      SubscriptionJoin: 'subscription-share/:token',
    },
  },
};

const getTodayKey = () => new Date().toISOString().slice(0, 10);
const TOKEN_REFRESH_WINDOW_MS = 5 * 60 * 1000;

axios.defaults.baseURL = API_BASE;

if (typeof BackHandler.removeEventListener !== 'function') {
  BackHandler.removeEventListener = () => {};
}

axios.interceptors.request.use(
  (config) => {
    const token = storage.getString('userToken');

    config.headers = {
      ...(config.headers || {}),
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };

    return config;
  },
  (error) => Promise.reject(error)
);

axios.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (error?.response?.status !== 401 || originalRequest?._retry) {
      return Promise.reject(error);
    }

    const refreshToken = storage.getString('refreshToken');

    if (!refreshToken) {
      return Promise.reject(error);
    }

    originalRequest._retry = true;

    try {
      if (!refreshRequest) {
        refreshRequest = refreshAccessToken(refreshToken).finally(() => {
          refreshRequest = null;
        });
      }

      const token = await refreshRequest;

      originalRequest.headers = {
        ...(originalRequest.headers || {}),
        Authorization: `Bearer ${token}`,
      };

      return axios(originalRequest);
    } catch (refreshError) {
      storage.delete('userToken');
      storage.delete('refreshToken');
      storage.delete('tokenExpiresAt');
      storage.delete('appUser');
      window.App?.logout?.();

      return Promise.reject(refreshError);
    }
  }
);

async function refreshAccessToken(refreshToken) {
  const response = await fetch(`${API_BASE}/auth/refresh`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result?.error || 'Token refresh failed');
  }

  const session = result?.data?.session;

  if (!session?.access_token) {
    throw new Error('Refresh response did not contain an access token');
  }

  storage.set('userToken', session.access_token);

  if (session.refresh_token) {
    storage.set('refreshToken', session.refresh_token);
  }

  if (session.expires_in) {
    storage.set('tokenExpiresAt', String(Date.now() + Number(session.expires_in) * 1000));
  }

  return session.access_token;
}

const deviceLanguage =
  Platform.OS === 'ios'
    ? NativeModules.SettingsManager?.settings?.AppleLocale ||
      NativeModules.SettingsManager?.settings?.AppleLanguages?.[0]
    : NativeModules.I18nManager?.localeIdentifier;

const HeaderLeft = () => null;

class App extends Component {
  constructor(props) {
    super(props);
    window.App = this;
    this.state = {
      userToken: storage.getString('userToken') || null,
      foregroundNotification: null,
    };
    this.notificationTimer = null;
  }

  componentDidMount() {
    this.unsubscribePushListeners = setupPushListeners({
      onForegroundNotification: this.showForegroundNotification,
      onNotificationOpen: this.handlePushNotificationOpen,
    });
    this.backSubscription = BackHandler.addEventListener(
      'hardwareBackPress',
      this.handleHardwareBack
    );
    this.appStateSubscription = AppState.addEventListener('change', this.handleAppStateChange);

    if (!storage.getString('language') || storage.getString('language') === undefined) {
      if (deviceLanguage?.substring(0, 2) === 'hu') {
        storage.set('language', 'hu');
      } else {
        storage.set('language', 'en');
      }
    }

    this.restoreStoredSession();
  }

  componentWillUnmount() {
    if (this.notificationTimer) {
      clearTimeout(this.notificationTimer);
    }

    this.unsubscribePushListeners?.();
    this.backSubscription?.remove?.();
    this.appStateSubscription?.remove?.();
  }

  handleAppStateChange = (nextState) => {
    if (nextState === 'active' && this.state.userToken) {
      this.syncPushTokenVersionIfAvailable();
      this.refreshExchangeRatesIfNeeded();
    }
  };

  showForegroundNotification = (notification) => {
    if (this.notificationTimer) {
      clearTimeout(this.notificationTimer);
    }

    this.setState({ foregroundNotification: notification });

    this.notificationTimer = setTimeout(() => {
      this.setState({ foregroundNotification: null });
      this.notificationTimer = null;
    }, 5200);
  };

  closeForegroundNotification = () => {
    if (this.notificationTimer) {
      clearTimeout(this.notificationTimer);
      this.notificationTimer = null;
    }

    this.setState({ foregroundNotification: null });
  };

  handleForegroundNotificationAction = () => {
    const { foregroundNotification } = this.state;

    this.closeForegroundNotification();
    foregroundNotification?.onAction?.();
  };

  handleHardwareBack = () => {
    if (!navigationRef.isReady()) {
      return false;
    }

    const routeName = navigationRef.getCurrentRoute()?.name;

    if (navigationRef.canGoBack()) {
      navigationRef.goBack();
      return true;
    }

    if (routeName && routeName !== 'HomeScreen') {
      navigationRef.navigate('HomeScreen');
      return true;
    }

    return true;
  };

  restoreStoredSession = async () => {
    const refreshToken = storage.getString('refreshToken');
    const tokenExpiresAt = Number(storage.getString('tokenExpiresAt') || 0);
    const shouldRefresh =
      Boolean(refreshToken) &&
      (!this.state.userToken || !tokenExpiresAt || tokenExpiresAt - Date.now() < TOKEN_REFRESH_WINDOW_MS);

    if (!shouldRefresh) {
      if (this.state.userToken) {
        this.syncPushTokenVersionIfAvailable();
        this.refreshExchangeRatesIfNeeded();
        this.openPendingNotificationTarget();
      }

      return;
    }

    try {
      const token = await refreshAccessToken(refreshToken);
      this.setState({ userToken: token });
      this.syncPushTokenVersionIfAvailable();
      this.refreshExchangeRatesIfNeeded();
      this.openPendingNotificationTarget();
    } catch (err) {
      console.log('Failed to restore session:', err?.message || err);
      storage.delete('userToken');
      storage.delete('refreshToken');
      storage.delete('tokenExpiresAt');
      storage.delete('appUser');
      this.setState({ userToken: null });
    }
  };

  loginSuccess = (token, user, session) => {
    storage.set('userToken', token);

    if (session?.refresh_token) {
      storage.set('refreshToken', session.refresh_token);
    }

    if (session?.expires_in) {
      storage.set('tokenExpiresAt', String(Date.now() + Number(session.expires_in) * 1000));
    }

    if (user) {
      storage.set('appUser', JSON.stringify(normalizeAppUser(user)));
    }

    this.setState({ userToken: token }, () => {
      this.openPendingShareInvite();
      this.openPendingNotificationTarget();
    });
    this.syncPushTokenVersionIfAvailable();
    this.refreshExchangeRatesIfNeeded();
  };

  openPendingShareInvite = () => {
    const pendingShareToken = storage.getString('pendingShareToken');

    if (!pendingShareToken) {
      return;
    }

    storage.delete('pendingShareToken');
    setTimeout(() => {
      if (navigationRef.isReady()) {
        navigationRef.navigate('SubscriptionJoin', { token: pendingShareToken });
      }
    }, 0);
  };

  openPendingNotificationTarget = () => {
    if (!this.state.userToken || !navigationRef.isReady()) {
      return;
    }

    const rawPendingTarget = storage.getString('pendingNotificationTarget');
    const legacySubscriptionId = storage.getString('pendingShareSubscriptionId');
    const legacyPeriodKey = storage.getString('pendingSharePeriodKey');

    let target = null;

    if (rawPendingTarget) {
      storage.delete('pendingNotificationTarget');
      try {
        const parsed = JSON.parse(rawPendingTarget);
        if (parsed?.name && parsed?.params) {
          target = parsed;
        }
      } catch {
        target = null;
      }
    }

    if (!target && legacySubscriptionId) {
      target = resolveNotificationNavigationTarget({
        screen: 'SubscriptionShare',
        subscriptionId: legacySubscriptionId,
        ...(legacyPeriodKey ? { periodKey: legacyPeriodKey } : {}),
      });
    }

    storage.delete('pendingShareSubscriptionId');
    storage.delete('pendingSharePeriodKey');

    if (!target) {
      return;
    }

    setTimeout(() => {
      if (this.state.userToken && navigationRef.isReady()) {
        navigationRef.navigate(target.name, target.params);
      }
    }, 0);
  };

  handlePushNotificationOpen = (remoteMessage) => {
    const data = remoteMessage?.data || {};
    const target = resolveNotificationNavigationTarget(data);

    if (!target) {
      return;
    }

    if (!this.state.userToken || !navigationRef.isReady()) {
      storage.set('pendingNotificationTarget', JSON.stringify(target));
      return;
    }

    navigationRef.navigate(target.name, target.params);
  };

  syncPushTokenVersionIfAvailable = async () => {
    try {
      await syncPushTokenVersion();
    } catch (err) {
      console.log('Failed to sync push token version:', err?.message || err);
    }
  };

  refreshExchangeRatesIfNeeded = async () => {
    try {
      const todayKey = getTodayKey();

      if (storage.getString('exchangeRatesLastRefreshDate') === todayKey) {
        return;
      }

      const response = await axios.post('/subscriptions/exchange-rates/refresh');

      if (response.data?.data?.last_refresh_date) {
        storage.set('exchangeRatesLastRefreshDate', response.data.data.last_refresh_date);
      } else {
        storage.set('exchangeRatesLastRefreshDate', todayKey);
      }
    } catch (err) {
      console.log(
        'Failed to refresh exchange rates:',
        err?.response?.data || err?.message
      );
    }
  };

  alert = (response, button = 'Ok') => {
    console.log(JSON.stringify(response, null, 2));

    let title = response?.data?.title;
    if (!response?.data?.status || response?.data?.status === 'undefined') {
      title = response?.data?.code;
    }

    let message = response?.data?.message;
    if (!response?.data?.message || response?.data?.message === 'undefined') {
      message = response?.data?.detail;
    }

    if (response?.data?.length === 0) {
      title = response.status.toString();
    }

    Alert.alert(message, String(title), [{ text: button }]);
  };

  // loginSuccess = (token) => {
  //   storage.set('userToken', token);
  //   this.setState({ userToken: token });
  // };

  logout = () => {
    clearOfflineCache();
    storage.delete('pendingNotificationTarget');
    storage.delete('pendingShareSubscriptionId');
    storage.delete('pendingSharePeriodKey');
    storage.delete('userToken');
    storage.delete('refreshToken');
    storage.delete('tokenExpiresAt');
    storage.delete('appUser');
    this.setState({ userToken: null });
  };

  render() {
    const { foregroundNotification, userToken } = this.state;

    return (
      <GestureHandlerRootView style={styles.root}>
        <SafeAreaProvider initialMetrics={initialWindowMetrics}>
          <NativeBaseProvider initialWindowMetrics={initialWindowMetrics}>
            <StatusBar barStyle="light-content" backgroundColor="#19386e" />
            <NavigationContainer
              ref={navigationRef}
              linking={linking}
              onReady={this.openPendingNotificationTarget}
            >
            <Stack.Navigator
              screenOptions={() => ({
                headerShown: true,
                headerStyle: { backgroundColor: '#19386e' },
                headerTintColor: '#fff',
                headerTitleStyle: { fontWeight: '600' },
                headerShadowVisible: true,
                headerTitleAlign: 'left',
                statusBarStyle: 'light',
                statusBarColor: '#19386e',
                headerLeft: HeaderLeft,
              })}
            >
              {!userToken ? (
                <>
                  <Stack.Screen
                    name="LoginScreen"
                    component={LoginScreen}
                    options={{
                      title: 'Login',
                      headerShown: false,
                      headerLeft: undefined,
                    }}
                  />
                  <Stack.Screen
                    name="RegisterScreen"
                    component={RegisterScreen}
                    options={{
                      title: 'Register',
                      headerShown: false,
                      headerLeft: undefined,
                    }}
                  />
                  <Stack.Screen
                    name="SubscriptionJoin"
                    component={SubscriptionJoinScreen}
                    options={{
                      title: 'Meghívó',
                      headerShown: false,
                    }}
                  />
                </>
              ) : (
                <>
                  <Stack.Screen
                    name="HomeScreen"
                    component={HomeScreen}
                    options={{
                      title: 'Home',
                      headerShown: false,
                    }}
                  />
                  <Stack.Screen
                    name="ProfileScreen"
                    component={ProfileScreen}
                    options={{
                      title: 'Profil',
                      headerShown: false,
                    }}
                  />
                  <Stack.Screen
                    name="Subscriptions"
                    component={SubscriptionsScreen}
                    options={{
                      title: 'Előfizetéseim',
                      headerShown: false,
                    }}
                  />
                  <Stack.Screen
                    name="SubscriptionsShow"
                    component={SubscriptionsShowScreen}
                    options={{
                      title: 'Előfizetés részletei',
                      headerShown: false,
                    }}
                  />
                  <Stack.Screen
                    name="SubscriptionsForm"
                    component={SubscriptionsFormScreen}
                    options={{
                      title: 'Előfizetés hozzáadása',
                      headerShown: false,
                    }}
                  />
                  <Stack.Screen
                    name="BillingCalendar"
                    component={BillingCalendarScreen}
                    options={{
                      title: 'Fizetési naptár',
                      headerShown: false,
                    }}
                  />
                  <Stack.Screen
                    name="SubscriptionShare"
                    component={SubscriptionShareScreen}
                    options={{
                      title: 'Közös előfizetés',
                      headerShown: false,
                    }}
                  />
                  <Stack.Screen
                    name="SubscriptionJoin"
                    component={SubscriptionJoinScreen}
                    options={{
                      title: 'Meghívó',
                      headerShown: false,
                    }}
                  />
                  <Stack.Screen
                    name="ProfileSettingsScreen"
                    component={ProfileSettingsScreen}
                    options={{
                      title: 'Profil szerkesztése',
                      headerShown: false,
                    }}
                  />
                  <Stack.Screen
                    name="ProfileSettingsForm"
                    component={ProfileSettingsForm}
                    options={{
                      title: 'Profil szerkesztése',
                      headerShown: false,
                    }}
                  />
                </>
              )}
            </Stack.Navigator>
          </NavigationContainer>
            <InAppNotificationBanner
              notification={foregroundNotification}
              onAction={this.handleForegroundNotificationAction}
              onClose={this.closeForegroundNotification}
            />
          </NativeBaseProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    );
  }
}

const normalizeAppUser = (user) => {
  const metadata = user?.user_metadata || {};

  return {
    ...user,
    full_name: user?.full_name ?? metadata.full_name ?? null,
    username: user?.username ?? metadata.username ?? null,
    avatar_url: user?.avatar_url ?? metadata.avatar_url ?? null,
  };
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});

export default App;
