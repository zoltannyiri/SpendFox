import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import axios from 'axios';
import { MMKV } from 'react-native-mmkv';
import CurvedHeader, { HeaderIconButton } from '../../components/layout/CurvedHeader';
import BottomNavigation, { getBottomNavScrollPadding } from '../../components/layout/BottomNavigation';
import AnimatedScreen from '../../components/layout/AnimatedScreen';
import OfflineStatusBanner from '../../components/layout/OfflineStatusBanner';
import SpendingHeroCard from '../../components/home/SpendingHeroCard';
import { APP_VERSION } from '../../config/appVersion';
import { downloadAndInstallUpdate, resolveUpdateUrl } from '../../services/appUpdate/ApkUpdateService';
import { getCachedSubscriptions, setCachedSubscriptions } from '../../utils/offlineCache';
import {
  CATEGORY_META,
  computeDashboardSummary,
  formatDateShort,
  formatMoney,
  getCategoryLabel,
  getMyMonthlyShareInHuf,
  getMySharePriceInHuf,
  getNextBillingDate,
  getTrialEndDate,
  resolveSubscriptionLogoUrl,
  startOfDay,
} from '../../utils/subscriptionHelpers';

const storage = new MMKV();

export default function HomeScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const initialUserRef = useRef(getStoredUser());
  const initialCacheRef = useRef(getCachedSubscriptions(initialUserRef.current?.id));
  const hasDataRef = useRef(Boolean(initialCacheRef.current));

  const [profile, setProfile] = useState(() => initialUserRef.current);
  const [subscriptions, setSubscriptions] = useState(() => initialCacheRef.current?.items || []);
  const [appUpdate, setAppUpdate] = useState(null);
  const [loading, setLoading] = useState(!initialCacheRef.current);
  const [initialLoading, setInitialLoading] = useState(!initialCacheRef.current);
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [cacheUpdatedAt, setCacheUpdatedAt] = useState(
    () => initialCacheRef.current?.updatedAt || null
  );
  const [retryingOffline, setRetryingOffline] = useState(false);

  const loadDashboard = useCallback(async ({ silent = false } = {}) => {
    try {
      if (!silent) {
        setLoading(true);
      }

      const profileResponse = await axios.get('/profile');
      const freshProfile = profileResponse.data?.data;

      if (freshProfile) {
        storage.set('appUser', JSON.stringify(freshProfile));
        setProfile(freshProfile);
      }

      const userId = freshProfile?.id || getStoredUser()?.id;
      const subscriptionsResponse = await axios.get('/subscriptions', {
        params: userId ? { userId } : undefined,
      });
      const freshSubscriptions = subscriptionsResponse.data?.data || [];

      hasDataRef.current = true;
      setSubscriptions(freshSubscriptions);
      setIsOffline(false);

      const savedCache = setCachedSubscriptions(userId, freshSubscriptions);
      setCacheUpdatedAt(savedCache?.updatedAt || new Date().toISOString());

      if (Platform.OS === 'android') {
        try {
          const versionResponse = await axios.get('/app-version/android', {
            params: {
              versionCode: APP_VERSION.androidVersionCode,
            },
          });
          const updateInfo = versionResponse.data?.data;

          setAppUpdate(updateInfo?.updateAvailable ? updateInfo : null);
        } catch (versionErr) {
          console.log(
            'Failed to check app version:',
            versionErr?.response?.data || versionErr?.message
          );
        }
      }
    } catch (err) {
      console.log('Failed to load home dashboard:', err?.response?.data || err?.message);
      if (hasDataRef.current) {
        setIsOffline(true);
      }
    } finally {
      setLoading(false);
      setInitialLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadDashboard({ silent: hasDataRef.current });
    }, [loadDashboard])
  );

  const handlePullRefresh = useCallback(async () => {
    setPullRefreshing(true);
    try {
      await loadDashboard({ silent: true });
    } finally {
      setPullRefreshing(false);
    }
  }, [loadDashboard]);

  const handleOfflineRetry = useCallback(async () => {
    setRetryingOffline(true);
    try {
      await loadDashboard({ silent: true });
    } finally {
      setRetryingOffline(false);
    }
  }, [loadDashboard]);

  const profileName = getUserName(profile);
  const profileAvatar = getUserAvatar(profile);
  const summary = useMemo(
    () => computeDashboardSummary(subscriptions, profile?.id),
    [profile?.id, subscriptions]
  );
  const nextAction = useMemo(() => getNextAction(subscriptions), [subscriptions]);
  const upcomingPayments = useMemo(() => getUpcomingPayments(subscriptions), [subscriptions]);
  const upcomingTrials = useMemo(() => getUpcomingTrials(subscriptions), [subscriptions]);
  const expensiveSubscriptions = useMemo(
    () => getMostExpensiveSubscriptions(subscriptions),
    [subscriptions]
  );

  const openSubscriptionDetails = (item) => {
    if (!item?.id) {
      return;
    }

    navigation.navigate('SubscriptionsShow', {
      subscription: item,
      subscriptionId: item.id,
    });
  };

  return (
    <View className="flex-1 bg-[#f3f5f8]">
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: getBottomNavScrollPadding(insets.bottom) }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={pullRefreshing}
            onRefresh={handlePullRefresh}
            colors={['#0ca9f2', '#19386e']}
            tintColor="#0ca9f2"
          />
        }
      >
        <CurvedHeader
          title="SpendFox"
          subtitle="Előfizetések, tisztán és átláthatóan"
          left={
            <HeaderIconButton onPress={() => navigation.navigate('BillingCalendar', { subscriptions })}>
              <HeaderCalendarIcon />
            </HeaderIconButton>
          }
          right={
            <HeaderIconButton onPress={() => navigation.navigate('ProfileSettingsScreen')}>
              <SettingsIcon />
            </HeaderIconButton>
          }
        />

        {initialLoading ? (
          <View className="-mt-16 px-5">
            <View
              className="items-center justify-center rounded-[30px] bg-white px-5 py-24"
              style={cardShadow}
            >
              <ActivityIndicator color="#0ca9f2" size="large" />
              <Text className="mt-4 text-sm font-extrabold text-neutral-600">
                Adatok betöltése...
              </Text>
            </View>
          </View>
        ) : (
          <AnimatedScreen className="-mt-16 px-5">
            <View
              className="rounded-[30px] bg-white px-5 py-5"
              style={cardShadow}
            >
              <View className="flex-row items-center">
                {profileAvatar ? (
                  <Image
                    source={{ uri: profileAvatar }}
                    className="h-20 w-20 rounded-3xl bg-fox-cream"
                    resizeMode="cover"
                  />
                ) : (
                  <View className="h-20 w-20 items-center justify-center rounded-3xl bg-fox-cream">
                    <Text className="text-3xl font-extrabold text-[#19386e]">
                      {getInitial(profileName)}
                    </Text>
                  </View>
                )}

                <View className="ml-4 flex-1">
                  <Text className="text-xs font-extrabold uppercase text-neutral-400">
                    Üdv újra
                  </Text>
                  <Text className="mt-1 text-2xl font-extrabold text-black" numberOfLines={1}>
                    {profileName || 'SpendFox user'}
                  </Text>
                  <Text className="mt-1 text-xs font-semibold text-neutral-500">
                    {summary.activeCount} aktív előfizetésed van.
                  </Text>
                </View>
              </View>
            </View>

            <OfflineStatusBanner
              visible={isOffline}
              updatedAt={cacheUpdatedAt}
              retrying={retryingOffline}
              onRetry={handleOfflineRetry}
              className="mt-4"
            />

            <SpendingHeroCard
              summary={summary}
              nextAction={nextAction}
              monthlyBudgetHuf={profile?.monthly_budget_huf}
              onPressBudget={() => navigation.navigate('ProfileSettingsForm')}
            />

            <DashboardCategoryBreakdown
              categories={summary.categoryTotals}
              total={summary.netMonthlyTotal}
            />

            {appUpdate ? <AppUpdateCard update={appUpdate} /> : null}

            <View className="mt-5 flex-row flex-wrap justify-between">
              <MetricCard
                icon={<SubscriptionsIcon />}
                label="Összes"
                value={String(subscriptions.length)}
                note={`${summary.inactiveCount} inaktív`}
              />
              <MetricCard
                icon={<CalendarIcon />}
                label={nextAction?.type === 'trial' ? 'Trial lemondás' : 'Következő fizetés'}
                value={nextAction?.name || '-'}
                note={
                  nextAction
                    ? `${nextAction.label} · ${formatDateShort(nextAction.date)}`
                    : 'Nincs dátum'
                }
              />
            </View>

            <DashboardListSection
              title="Lejáró próbaidők"
              subtitle="Ezeket érdemes lemondás előtt átnézni"
              emptyText="Nincs közelgő próbaidő lejárat"
              items={upcomingTrials}
              renderItem={(item, index, list) => (
                <DashboardListRow
                  key={`${item.id}-trial`}
                  item={item}
                  title={item.name}
                  meta={`Próbaidő vége: ${formatDateShort(item.date)}`}
                  value="Lemondás?"
                  isLast={index === list.length - 1}
                  tone="warning"
                  onPress={() => openSubscriptionDetails(item)}
                  onActionPress={() => openSubscriptionDetails(item)}
                />
              )}
            />

            <DashboardListSection
              title="Közelgő fizetések"
              subtitle="A következő napokban esedékes előfizetések"
              emptyText="Nincs közelgő fizetés"
              items={upcomingPayments}
              renderItem={(item, index, list) => (
                <DashboardListRow
                  key={`${item.id}-upcoming`}
                  item={item}
                  title={item.name}
                  meta={`${formatDateShort(item.date)}${item.is_shared ? ' · Közös' : ''}`}
                  value={formatMoney(getMySharePriceInHuf(item))}
                  isLast={index === list.length - 1}
                  onPress={() => openSubscriptionDetails(item)}
                />
              )}
            />

            <DashboardListSection
              title="Legdrágább előfizetések"
              subtitle="Saját havi költség alapján rendezve"
              emptyText="Még nincs aktív előfizetés"
              items={expensiveSubscriptions}
              renderItem={(item, index, list) => (
                <DashboardListRow
                  key={`${item.id}-expensive`}
                  item={item}
                  title={item.name || 'Előfizetés'}
                  meta={`${getCategoryLabel(item.category)}${item.is_shared ? ' · Közös' : ''}`}
                  value={formatMoney(getMyMonthlyShareInHuf(item))}
                  isLast={index === list.length - 1}
                  onPress={() => openSubscriptionDetails(item)}
                />
              )}
            />

            <View className="mt-6">
              <View className="mb-3 flex-row items-center justify-between">
                <Text className="text-lg font-extrabold text-black">Gyors műveletek</Text>
                {loading ? <ActivityIndicator color="#0ca9f2" size="small" /> : null}
              </View>

              <View className="overflow-hidden rounded-[28px] bg-white" style={cardShadow}>
                <ActionRow
                  icon={<PlusIcon />}
                  label="Új előfizetés"
                  description="Szolgáltatás, ár és ciklus hozzáadása"
                  onPress={() => navigation.navigate('SubscriptionsForm')}
                />
                <ActionRow
                  icon={<SubscriptionsIcon />}
                  label="Előfizetéseim"
                  description="Lista, módosítás és törlés"
                  onPress={() => navigation.navigate('Subscriptions')}
                />
                <ActionRow
                  icon={<CalendarIcon />}
                  label="Fizetési naptár"
                  description="Havi levonások és próbaidők naptárban"
                  onPress={() => navigation.navigate('BillingCalendar', { subscriptions })}
                />
                <ActionRow
                  icon={<ProfileIcon />}
                  label="Profil"
                  description="Összegzés és fiókadatok"
                  onPress={() => navigation.navigate('ProfileScreen')}
                />
              </View>
            </View>
          </AnimatedScreen>
        )}
      </ScrollView>

      <BottomNavigation />
    </View>
  );
}

const cardShadow = {
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 10 },
  shadowOpacity: 0.07,
  shadowRadius: 18,
  elevation: 4,
};

const listRowSpacing = {
  marginBottom: 12,
};

function getNextAction(items) {
  const today = startOfDay(new Date());

  return getUpcomingEvents(items, today)
    .sort((a, b) => a.date.getTime() - b.date.getTime())[0];
}

function getUpcomingPayments(items) {
  const today = startOfDay(new Date());

  return items
    .filter((item) => item.is_active !== false)
    .filter((item) => !getTrialEndDate(item, today))
    .map((item) => ({
      ...item,
      date: getNextBillingDate(item, today),
    }))
    .filter((item) => item.date)
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .slice(0, 4);
}

function getUpcomingTrials(items) {
  const today = startOfDay(new Date());

  return items
    .filter((item) => item.is_active !== false)
    .map((item) => ({
      ...item,
      date: getTrialEndDate(item, today),
    }))
    .filter((item) => item.date)
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .slice(0, 4);
}

function getUpcomingEvents(items, today) {
  const trialEvents = getUpcomingTrials(items).map((item) => ({
    id: item.id,
    name: item.name || 'Előfizetés',
    date: item.date,
    type: 'trial',
    label: 'Próbaidő vége',
  }));
  const billingEvents = getUpcomingPayments(items).map((item) => ({
    id: item.id,
    name: item.name || 'Előfizetés',
    date: item.date,
    type: 'billing',
    label: 'Fizetés',
  }));

  return [...trialEvents, ...billingEvents].filter((item) => item.date && item.date >= today);
}

function getMostExpensiveSubscriptions(items) {
  return items
    .filter((item) => item.is_active !== false)
    .sort((a, b) => getMyMonthlyShareInHuf(b) - getMyMonthlyShareInHuf(a))
    .slice(0, 4);
}

function DashboardCategoryBreakdown({ categories, total }) {
  const rows = Object.entries(categories || {})
    .map(([code, value]) => ({
      code,
      value,
      meta: CATEGORY_META[code] || {
        label: code,
        color: '#64748b',
      },
    }))
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);

  if (rows.length === 0) {
    return null;
  }

  return (
    <View className="mt-5 rounded-[30px] bg-white p-5" style={cardShadow}>
      <View className="mb-5 flex-row items-start justify-between">
        <View className="flex-1 pr-4">
          <Text className="text-lg font-extrabold text-black">Kategóriák</Text>
          <Text className="mt-1 text-xs font-semibold text-neutral-500">
            Becsült saját havi költés kategóriánként
          </Text>
        </View>
        <Text className="text-sm font-extrabold text-[#0ca9f2]">
          {formatMoney(total)}
        </Text>
      </View>

      {rows.map((item) => {
        const percentage = total > 0 ? Math.round((item.value / total) * 100) : 0;

        return (
          <View key={item.code} className="mb-4 last:mb-1">
            <View className="mb-2 flex-row items-center justify-between">
              <View className="flex-row items-center">
                <View
                  className="mr-2 h-3 w-3 rounded-full"
                  style={{ backgroundColor: item.meta.color }}
                />
                <Text className="text-sm font-extrabold text-black">{item.meta.label}</Text>
              </View>
              <Text className="text-xs font-bold text-neutral-500">
                {formatMoney(item.value)} · {percentage}%
              </Text>
            </View>
            <View className="h-3 overflow-hidden rounded-full bg-neutral-100">
              <View
                className="h-3 rounded-full"
                style={{
                  width: `${Math.max(percentage, 4)}%`,
                  backgroundColor: item.meta.color,
                }}
              />
            </View>
          </View>
        );
      })}
    </View>
  );
}

function DashboardListSection({ title, subtitle, emptyText, items, renderItem }) {
  return (
    <View className="mt-5 rounded-[30px] bg-white p-5" style={cardShadow}>
      <View className="mb-4">
        <Text className="text-lg font-extrabold text-black">{title}</Text>
        <Text className="mt-1 text-xs font-semibold text-neutral-500">{subtitle}</Text>
      </View>

      {items.length === 0 ? (
        <View className="rounded-2xl bg-[#f3f5f8] px-4 py-4">
          <Text className="text-sm font-bold text-neutral-500">{emptyText}</Text>
        </View>
      ) : (
        items.map((item, index) => renderItem(item, index, items))
      )}
    </View>
  );
}

function AppUpdateCard({ update }) {
  const downloadUrl = resolveUpdateUrl(update);
  const [downloading, setDownloading] = useState(false);

  const handleOpenUpdate = async () => {
    if (downloading) {
      return;
    }

    if (!downloadUrl) {
      Alert.alert('Frissítés', 'Nincs beállítva letöltési link az új verzióhoz.');
      return;
    }

    try {
      setDownloading(true);
      await downloadAndInstallUpdate(update);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <View className="mt-5 rounded-[30px] bg-black px-5 py-5" style={cardShadow}>
      <View className="flex-row items-start justify-between">
        <View className="flex-1 pr-4">
          <Text className="text-sm font-extrabold uppercase text-white/60">
            Frissítés érhető el
          </Text>
          <Text className="mt-1 text-2xl font-extrabold text-white">
            SpendFox {update.versionName}
          </Text>
          <Text className="mt-2 text-sm font-semibold leading-5 text-white/70">
            {downloading
              ? 'Letöltjük a frissítést a háttérben. Mindjárt indul a telepítés.'
              : update.message || 'Töltsd le az új APK-t, majd telepítsd a készüléken.'}
          </Text>
        </View>
        <View className="h-12 w-12 items-center justify-center rounded-2xl bg-white/10">
          {downloading ? <ActivityIndicator color="#fff" /> : <DownloadIcon />}
        </View>
      </View>

      <Pressable
        className={`mt-5 h-12 items-center justify-center rounded-2xl ${
          downloading ? 'bg-white/70' : 'bg-white'
        }`}
        disabled={downloading}
        onPress={handleOpenUpdate}
      >
        <View className="flex-row items-center">
          {downloading ? <ActivityIndicator color="#111" size="small" /> : null}
          <Text className={`text-sm font-extrabold text-black ${downloading ? 'ml-2' : ''}`}>
            {downloading ? 'Letöltés folyamatban...' : 'Frissítés letöltése'}
          </Text>
        </View>
      </Pressable>
    </View>
  );
}

function DashboardListRow({
  item,
  title,
  meta,
  value,
  isLast,
  tone = 'default',
  onPress,
  onActionPress,
}) {
  const isWarning = tone === 'warning';
  const logoUrl = resolveSubscriptionLogoUrl(item || title);
  const valueClassName = `ml-3 text-sm font-extrabold ${
    isWarning ? 'text-orange-600' : 'text-black'
  }`;
  const actionTextClassName = `text-sm font-extrabold ${
    isWarning ? 'text-orange-600' : 'text-black'
  }`;

  return (
    <Pressable
      className={`flex-row items-center rounded-2xl px-4 py-3 ${
        isWarning ? 'bg-orange-50' : 'bg-[#f3f5f8]'
      }`}
      style={({ pressed }) => [
        !isLast ? listRowSpacing : null,
        pressed && { opacity: 0.82 },
      ]}
      onPress={onPress}
    >
      <DashboardSubscriptionLogo logoUrl={logoUrl} />
      <View className="ml-3 flex-1">
        <Text className="text-sm font-extrabold text-black" numberOfLines={1}>
          {title || 'Előfizetés'}
        </Text>
        <Text className="mt-1 text-xs font-semibold text-neutral-500" numberOfLines={1}>
          {meta}
        </Text>
      </View>
      {onActionPress ? (
        <Pressable
          className="ml-3 rounded-full bg-white px-3 py-2"
          onPress={onActionPress}
        >
          <Text className={actionTextClassName}>{value}</Text>
        </Pressable>
      ) : (
        <Text className={valueClassName}>{value}</Text>
      )}
    </Pressable>
  );
}

function DashboardSubscriptionLogo({ logoUrl }) {
  const [failed, setFailed] = useState(false);

  return (
    <View className="h-10 w-10 items-center justify-center overflow-hidden rounded-2xl bg-white">
      {logoUrl && !failed ? (
        <Image
          source={{ uri: logoUrl }}
          className="h-full w-full"
          resizeMode="contain"
          onError={() => setFailed(true)}
        />
      ) : (
        <SubscriptionsIcon />
      )}
    </View>
  );
}

function MetricCard({ icon, label, value, note }) {
  return (
    <View className="mb-3 min-h-[128px] w-[48%] justify-between rounded-3xl bg-white p-4" style={cardShadow}>
      <View className="h-10 w-10 items-center justify-center rounded-2xl bg-[#eef7ff]">
        {icon}
      </View>
      <View>
        <Text className="text-lg font-extrabold text-black" numberOfLines={1}>
          {value}
        </Text>
        <Text className="mt-1 text-xs font-extrabold text-neutral-900">{label}</Text>
        <Text className="mt-1 text-xs font-semibold text-neutral-500" numberOfLines={1}>
          {note}
        </Text>
      </View>
    </View>
  );
}

function ActionRow({ icon, label, description, onPress }) {
  return (
    <Pressable
      className="flex-row items-center border-b border-neutral-100 px-4 py-4 last:border-b-0"
      style={({ pressed }) => [pressed && { backgroundColor: '#f4f4f5' }]}
      onPress={onPress}
    >
      <View className="h-10 w-10 items-center justify-center rounded-2xl bg-[#eef7ff]">
        {icon}
      </View>
      <View className="ml-4 flex-1">
        <Text className="text-sm font-extrabold text-black">{label}</Text>
        <Text className="mt-1 text-xs font-semibold text-neutral-500">{description}</Text>
      </View>
      <ChevronIcon />
    </Pressable>
  );
}

function getStoredUser() {
  try {
    const storedUser = storage.getString('appUser');

    return storedUser ? JSON.parse(storedUser) : null;
  } catch (err) {
    console.log('Failed to parse stored profile:', err?.message);
    return null;
  }
}

function getUserName(user) {
  return user?.full_name || user?.user_metadata?.full_name || user?.email || '';
}

function getUserAvatar(user) {
  return user?.avatar_url || user?.user_metadata?.avatar_url || '';
}

function getInitial(value) {
  return value?.trim()?.charAt(0)?.toUpperCase() || 'S';
}

function SvgIcon({ children, size = 22 }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {children}
    </Svg>
  );
}

function DownloadIcon() {
  return (
    <SvgIcon size={24}>
      <Path d="M12 4v10" stroke="#fff" strokeLinecap="round" strokeWidth="1.9" />
      <Path d="m8 10 4 4 4-4" stroke="#fff" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" />
      <Path d="M5 19h14" stroke="#fff" strokeLinecap="round" strokeWidth="1.9" />
    </SvgIcon>
  );
}

function SettingsIcon() {
  return (
    <SvgIcon size={19}>
      <Circle cx="12" cy="12" r="3" stroke="#111" strokeWidth="1.8" />
      <Path
        d="M19 12a7 7 0 0 0-.1-1l2-1.5-2-3.4-2.4 1a7 7 0 0 0-1.7-1L14.5 3h-5l-.3 3a7 7 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.5a7 7 0 0 0 0 2l-2 1.5 2 3.4 2.4-1a7 7 0 0 0 1.7 1l.3 3h5l.3-3a7 7 0 0 0 1.7-1l2.4 1 2-3.4-2-1.5c.1-.3.1-.7.1-1Z"
        stroke="#111"
        strokeLinejoin="round"
        strokeWidth="1.3"
      />
    </SvgIcon>
  );
}

function SubscriptionsIcon() {
  return (
    <SvgIcon>
      <Rect x="4" y="5" width="16" height="14" rx="3" stroke="#19386e" strokeWidth="1.8" />
      <Path d="M8 10h8M8 14h5" stroke="#19386e" strokeLinecap="round" strokeWidth="1.8" />
    </SvgIcon>
  );
}

function CalendarIcon() {
  return (
    <SvgIcon>
      <Rect x="4" y="5" width="16" height="15" rx="3" stroke="#19386e" strokeWidth="1.8" />
      <Path d="M8 3v4M16 3v4M4 10h16" stroke="#19386e" strokeLinecap="round" strokeWidth="1.8" />
    </SvgIcon>
  );
}

function HeaderCalendarIcon() {
  return (
    <SvgIcon size={19}>
      <Rect x="4" y="5" width="16" height="15" rx="3" stroke="#111" strokeWidth="1.8" />
      <Path d="M8 3v4M16 3v4M4 10h16" stroke="#111" strokeLinecap="round" strokeWidth="1.8" />
    </SvgIcon>
  );
}

function PlusIcon() {
  return (
    <SvgIcon>
      <Circle cx="12" cy="12" r="8" stroke="#19386e" strokeWidth="1.8" />
      <Path d="M12 8v8M8 12h8" stroke="#19386e" strokeLinecap="round" strokeWidth="1.8" />
    </SvgIcon>
  );
}

function ProfileIcon() {
  return (
    <SvgIcon>
      <Circle cx="12" cy="8" r="3" stroke="#19386e" strokeWidth="1.8" />
      <Path
        d="M6 20c.9-4 3-6 6-6s5.1 2 6 6"
        stroke="#19386e"
        strokeLinecap="round"
        strokeWidth="1.8"
      />
    </SvgIcon>
  );
}

function ChevronIcon() {
  return (
    <SvgIcon size={16}>
      <Path
        d="M9 5l5 7-5 7"
        stroke="#111"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    </SvgIcon>
  );
}
