import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import axios from 'axios';
import { MMKV } from 'react-native-mmkv';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import CurvedHeader, { HeaderIconButton } from '../../components/layout/CurvedHeader';
import BottomNavigation, { getBottomNavScrollPadding } from '../../components/layout/BottomNavigation';
import AnimatedScreen from '../../components/layout/AnimatedScreen';
import OfflineStatusBanner from '../../components/layout/OfflineStatusBanner';
import {
  getCachedSubscriptionsListPage,
  setCachedSubscriptionsListPage,
} from '../../utils/offlineCache';
import {
  computeDashboardSummary,
  formatDateIso,
  formatDateShort,
  formatMoney,
  getBillingCycleLabel,
  getCategoryLabel,
  getFullPriceInHuf,
  getMySharePriceInHuf,
  getNextBillingDate,
  getSharedParticipantCount,
  getTrialEndDate,
  resolveSubscriptionLogoUrl,
  startOfDay,
} from '../../utils/subscriptionHelpers';

const storage = new MMKV();

const COLORS = {
  black: '#111111',
  blue: '#0ca9f2',
  navy: '#19386e',
  white: '#ffffff',
};

const FALLBACK_CATEGORIES = [
  { code: 'streaming', name: 'Streaming' },
  { code: 'work', name: 'Munka' },
  { code: 'ai-tool', name: 'AI tool' },
  { code: 'hosting', name: 'Tárhely' },
  { code: 'mobile', name: 'Mobil' },
  { code: 'bank', name: 'Bank' },
  { code: 'gaming', name: 'Játék' },
  { code: 'other', name: 'Egyéb' },
];

const STATUS_OPTIONS = [
  { value: 'all', label: 'Mind' },
  { value: 'active', label: 'Aktív' },
  { value: 'inactive', label: 'Inaktív' },
];

const BILLING_CYCLE_OPTIONS = [
  { value: 'all', label: 'Minden ciklus' },
  { value: 'monthly', label: 'Havi' },
  { value: 'yearly', label: 'Éves' },
  { value: 'weekly', label: 'Heti' },
];

export default function SubscriptionsScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const initialCacheRef = useRef(getCachedSubscriptionsListPage(getStoredUserIdSync()));
  const hasDataRef = useRef(Boolean(initialCacheRef.current));

  const [subscriptions, setSubscriptions] = useState(() => initialCacheRef.current?.items || []);
  const [categories, setCategories] = useState(FALLBACK_CATEGORIES);
  const [loading, setLoading] = useState(!initialCacheRef.current);
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [summary, setSummary] = useState(() => initialCacheRef.current?.summary || null);
  const [errorText, setErrorText] = useState('');
  const [isOffline, setIsOffline] = useState(false);
  const [cacheUpdatedAt, setCacheUpdatedAt] = useState(
    () => initialCacheRef.current?.updatedAt || null
  );
  const [retryingOffline, setRetryingOffline] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [debouncedSearchText, setDebouncedSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [billingCycleFilter, setBillingCycleFilter] = useState('all');

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      setDebouncedSearchText(searchText.trim());
    }, 300);

    return () => clearTimeout(timeoutId);
  }, [searchText]);

  const loadedSummary = useMemo(() => computeDashboardSummary(subscriptions), [subscriptions]);

  const totalMonthly = summary?.monthlyTotal ?? loadedSummary.netMonthlyTotal;
  const totalYearly = summary?.yearlyTotal ?? loadedSummary.netYearlyTotal;
  const grossMonthly = summary?.grossMonthlyTotal ?? loadedSummary.grossMonthlyTotal;
  const incomingMonthly = summary?.incomingMonthlyTotal ?? loadedSummary.incomingMonthlyTotal;
  const cancelledMonthlySavings =
    summary?.cancelledMonthlySavings ?? loadedSummary.cancelledMonthlySavings;
  const cancelledYearlySavings =
    summary?.cancelledYearlySavings ?? loadedSummary.cancelledYearlySavings;
  const showCancelledSavingsCard =
    (statusFilter === 'inactive' || statusFilter === 'all') && cancelledYearlySavings > 0;
  const nextBillingLabel = useMemo(() => {
    if (summary?.nextBillingDate) {
      return formatDateShort(summary.nextBillingDate);
    }

    return getNextBillingLabel(subscriptions);
  }, [subscriptions, summary?.nextBillingDate]);

  const categoryOptions = useMemo(
    () => [
      { code: 'all', name: 'Minden kategória' },
      ...categories,
    ],
    [categories]
  );

  const loadCategories = useCallback(async () => {
    try {
      const response = await axios.get('/dictionary/subscription-category');
      const nextCategories = (response.data?.data || [])
        .map((item) => ({
          code: item.code || item.id,
          name: item.name || item.label || item.code || item.id,
        }))
        .filter((item) => item.code && item.name);

      if (nextCategories.length > 0) {
        setCategories(nextCategories);
      }
    } catch (err) {
      console.log('Failed to load subscription categories:', err?.response?.data || err?.message);
    }
  }, []);

  const loadSubscriptions = useCallback(async ({ cursor = null, append = false, silent = false } = {}) => {
    try {
      if (append) {
        setLoadingMore(true);
      } else if (!silent) {
        setLoading(true);
      }
      setErrorText('');

      const userId = await getStoredUserId();
      const response = await axios.get('/subscriptions', {
        params: {
          ...(userId ? { userId } : {}),
          limit: 6,
          ...(cursor ? { cursor } : {}),
          includeSummary: append ? 'false' : 'true',
          ...(debouncedSearchText ? { search: debouncedSearchText } : {}),
          ...(statusFilter !== 'all' ? { status: statusFilter } : {}),
          ...(categoryFilter !== 'all' ? { category: categoryFilter } : {}),
          ...(billingCycleFilter !== 'all' ? { billingCycle: billingCycleFilter } : {}),
        },
      });

      const nextItems = response.data?.data || [];

      hasDataRef.current = true;
      setIsOffline(false);
      setSubscriptions((currentItems) =>
        append ? [...currentItems, ...nextItems] : nextItems
      );
      setNextCursor(response.data?.pagination?.nextCursor || null);
      setHasMore(Boolean(response.data?.pagination?.hasMore));

      if (!append && response.data?.summary) {
        setSummary(response.data.summary);
      }

      const isDefaultActiveView =
        !append &&
        statusFilter === 'active' &&
        categoryFilter === 'all' &&
        billingCycleFilter === 'all' &&
        !debouncedSearchText;

      if (isDefaultActiveView && userId) {
        const saved = setCachedSubscriptionsListPage(
          userId,
          nextItems,
          response.data?.summary || null
        );
        setCacheUpdatedAt(saved?.updatedAt || new Date().toISOString());
      }
    } catch (err) {
      console.log('Failed to load subscriptions:', err?.response?.data || err?.message);
      if (hasDataRef.current) {
        setIsOffline(true);
      } else if (!silent) {
        setErrorText('Nem sikerült betölteni az előfizetéseket.');
      }
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [billingCycleFilter, categoryFilter, debouncedSearchText, statusFilter]);

  const loadMoreSubscriptions = useCallback(() => {
    if (!hasMore || !nextCursor || loading || loadingMore) {
      return;
    }

    loadSubscriptions({ cursor: nextCursor, append: true });
  }, [hasMore, loadSubscriptions, loading, loadingMore, nextCursor]);

  const handleListScroll = useCallback(
    ({ nativeEvent }) => {
      const paddingToBottom = 160;
      const isCloseToBottom =
        nativeEvent.layoutMeasurement.height + nativeEvent.contentOffset.y >=
        nativeEvent.contentSize.height - paddingToBottom;

      if (isCloseToBottom) {
        loadMoreSubscriptions();
      }
    },
    [loadMoreSubscriptions]
  );

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  useFocusEffect(
    useCallback(() => {
      const isDefaultActiveView =
        statusFilter === 'active' &&
        categoryFilter === 'all' &&
        billingCycleFilter === 'all' &&
        !debouncedSearchText;

      loadSubscriptions({ silent: hasDataRef.current && isDefaultActiveView });
    }, [billingCycleFilter, categoryFilter, debouncedSearchText, loadSubscriptions, statusFilter])
  );

  const handlePullRefresh = useCallback(async () => {
    setPullRefreshing(true);
    try {
      await loadSubscriptions({ cursor: null, append: false, silent: true });
    } finally {
      setPullRefreshing(false);
    }
  }, [loadSubscriptions]);

  const handleOfflineRetry = useCallback(async () => {
    setRetryingOffline(true);
    try {
      await loadSubscriptions({ cursor: null, append: false, silent: true });
    } finally {
      setRetryingOffline(false);
    }
  }, [loadSubscriptions]);

  return (
    <View className="flex-1 bg-[#f3f5f8]">
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: getBottomNavScrollPadding(insets.bottom) }}
        onScroll={handleListScroll}
        scrollEventThrottle={400}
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
          title="Előfizetéseim"
          subtitle="Kiadások, dátumok és állapotok"
          left={
            <HeaderIconButton onPress={() => navigation.goBack()}>
              <BackIcon />
            </HeaderIconButton>
          }
          right={
            <HeaderIconButton dark onPress={() => navigation.navigate('SubscriptionsForm')}>
              <Text className="text-2xl leading-7 text-white">+</Text>
            </HeaderIconButton>
          }
        />

        <AnimatedScreen className="-mt-16 px-5">
          <View className="rounded-[30px] bg-[#0ca9f2] px-5 py-5" style={blueShadow}>
            <View className="flex-row items-start justify-between">
              <View className="flex-1 pr-4">
                <Text className="text-sm font-bold text-white/80">
                  {incomingMonthly > 0
                    ? 'Havi nettó költséged'
                    : 'Havi előfizetések összesen'}
                </Text>
                <Text className="mt-1 text-4xl font-extrabold text-white">
                  {formatMoney(totalMonthly)}
                </Text>
                {incomingMonthly > 0 ? (
                  <Text className="mt-1.5 text-xs font-semibold text-white/85">
                    Levonva: {formatMoney(grossMonthly)} · Visszajár: +{formatMoney(incomingMonthly)}
                  </Text>
                ) : null}
              </View>

              <View className="h-14 w-14 items-center justify-center rounded-2xl bg-white/15">
                <WalletIcon />
              </View>
            </View>

            <View className="mt-5 flex-row">
              <SummaryPill label="Éves összesen" value={formatMoney(totalYearly)} />
              <View className="w-3" />
              <SummaryPill label="Következő" value={nextBillingLabel} />
            </View>
          </View>

          <OfflineStatusBanner
            visible={isOffline}
            updatedAt={cacheUpdatedAt}
            retrying={retryingOffline}
            onRetry={handleOfflineRetry}
            className="mt-4"
          />

          <FilterPanel
            searchText={searchText}
            onSearchTextChange={setSearchText}
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
            categoryFilter={categoryFilter}
            onCategoryFilterChange={setCategoryFilter}
            billingCycleFilter={billingCycleFilter}
            onBillingCycleFilterChange={setBillingCycleFilter}
            categoryOptions={categoryOptions}
          />

          {showCancelledSavingsCard ? (
            <View
              className="mt-4 rounded-[26px] border border-emerald-200 bg-emerald-50 px-5 py-4"
              style={cardShadow}
            >
              <Text className="text-xs font-extrabold uppercase tracking-wide text-emerald-700">
                Lemondásokkal megspórolva
              </Text>
              <Text className="mt-1 text-lg font-extrabold text-emerald-900">
                {formatMoney(cancelledMonthlySavings)}/hó · {formatMoney(cancelledYearlySavings)}/év
              </Text>
              <Text className="mt-1 text-xs font-semibold text-emerald-700">
                A szüneteltetett és lemondott előfizetések saját részének összege
              </Text>
            </View>
          ) : null}

          <View className="mt-7">
            <View className="mb-3 flex-row items-center justify-between">
              <View className="flex-row items-center">
                <Text className="text-lg font-extrabold text-black">Lista</Text>
                {loading ? (
                  <View className="ml-2">
                    <ActivityIndicator color={COLORS.blue} size="small" />
                  </View>
                ) : null}
              </View>
              <Pressable
                className="flex-row items-center rounded-full bg-[#eef7ff] px-3.5 py-2"
                style={({ pressed }) => [pressed && { opacity: 0.82 }]}
                onPress={() => navigation.navigate('BillingCalendar')}
              >
                <SmallCalendarIcon />
                <Text className="ml-1.5 text-xs font-extrabold text-[#19386e]">Naptár</Text>
              </Pressable>
            </View>

            {loading ? (
              <View className="mt-16 items-center">
                <ActivityIndicator color={COLORS.blue} size="large" />
                <Text className="mt-3 text-sm font-semibold text-neutral-500">
                  Betöltés...
                </Text>
              </View>
            ) : errorText ? (
              <View className="mt-10 items-center rounded-[28px] bg-white px-5 py-8" style={cardShadow}>
                <ErrorIcon />
                <Text className="mt-4 text-center text-sm font-bold text-neutral-700">
                  {errorText}
                </Text>
                <Pressable
                  className="mt-5 rounded-full bg-black px-5 py-3"
                  onPress={() => loadSubscriptions()}
                >
                  <Text className="text-sm font-extrabold text-white">Újrapróbálom</Text>
                </Pressable>
              </View>
            ) : subscriptions.length === 0 ? (
              <View className="mt-10 items-center rounded-[28px] bg-white px-5 py-8" style={cardShadow}>
                <EmptyIcon />
                <Text className="mt-4 text-center text-base font-extrabold text-black">
                  Nincs találat
                </Text>
                <Text className="mt-2 text-center text-sm font-semibold leading-5 text-neutral-500">
                  Próbálj más keresést vagy szűrőt, esetleg adj hozzá új előfizetést.
                </Text>
                <Pressable
                  className="mt-5 rounded-full bg-black px-5 py-3"
                  onPress={() => navigation.navigate('SubscriptionsForm')}
                >
                  <Text className="text-sm font-extrabold text-white">Hozzáadás</Text>
                </Pressable>
              </View>
            ) : (
              <>
                {subscriptions.map((item) => (
                  <SubscriptionCard
                    key={String(item.id)}
                    subscription={item}
                    onPress={() =>
                      navigation.navigate('SubscriptionsShow', {
                        subscription: item,
                        subscriptionId: item.id,
                      })
                    }
                  />
                ))}

                {loadingMore ? (
                  <View className="items-center py-5">
                    <ActivityIndicator color={COLORS.blue} size="small" />
                  </View>
                ) : null}
              </>
            )}
          </View>
        </AnimatedScreen>
      </ScrollView>
      <BottomNavigation />
    </View>
  );
}

const cardShadow = {
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 8 },
  shadowOpacity: 0.07,
  shadowRadius: 16,
  elevation: 4,
};

const blueShadow = {
  shadowColor: '#0ca9f2',
  shadowOffset: { width: 0, height: 12 },
  shadowOpacity: 0.2,
  shadowRadius: 20,
  elevation: 5,
};

function FilterPanel({
  searchText,
  onSearchTextChange,
  statusFilter,
  onStatusFilterChange,
  categoryFilter,
  onCategoryFilterChange,
  billingCycleFilter,
  onBillingCycleFilterChange,
  categoryOptions,
}) {
  return (
    <View className="mt-5 rounded-[28px] bg-white p-4" style={cardShadow}>
      <Text className="text-sm font-extrabold text-black">Keresés és szűrés</Text>
      <TextInput
        className="mt-3 rounded-2xl bg-[#f3f5f8] px-4 py-3 text-sm font-semibold text-black"
        placeholder="Keresés név alapján"
        placeholderTextColor="#9ca3af"
        value={searchText}
        onChangeText={onSearchTextChange}
      />

      <View className="mt-4 flex-row rounded-2xl bg-[#f3f5f8] p-1">
        {STATUS_OPTIONS.map((option) => (
          <FilterSegment
            key={option.value}
            active={statusFilter === option.value}
            label={option.label}
            onPress={() => onStatusFilterChange(option.value)}
          />
        ))}
      </View>

      <ScrollView
        className="mt-4"
        horizontal
        showsHorizontalScrollIndicator={false}
      >
        {categoryOptions.map((option) => (
          <FilterChip
            key={option.code}
            active={categoryFilter === option.code}
            label={option.name}
            onPress={() => onCategoryFilterChange(option.code)}
          />
        ))}
      </ScrollView>

      <ScrollView
        className="mt-3"
        horizontal
        showsHorizontalScrollIndicator={false}
      >
        {BILLING_CYCLE_OPTIONS.map((option) => (
          <FilterChip
            key={option.value}
            active={billingCycleFilter === option.value}
            label={option.label}
            onPress={() => onBillingCycleFilterChange(option.value)}
          />
        ))}
      </ScrollView>
    </View>
  );
}

function FilterSegment({ active, label, onPress }) {
  return (
    <Pressable
      className={`flex-1 rounded-xl px-3 py-3 ${active ? 'bg-white' : ''}`}
      onPress={onPress}
    >
      <Text
        className={`text-center text-xs font-extrabold ${
          active ? 'text-[#0ca9f2]' : 'text-neutral-500'
        }`}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function FilterChip({ active, label, onPress }) {
  return (
    <Pressable
      className={`mr-2 rounded-full px-4 py-2 ${
        active ? 'bg-[#0ca9f2]' : 'bg-[#f3f5f8]'
      }`}
      onPress={onPress}
    >
      <Text className={`text-xs font-extrabold ${active ? 'text-white' : 'text-neutral-600'}`}>
        {label}
      </Text>
    </Pressable>
  );
}

function SubscriptionCard({ subscription, onPress }) {
  const name = subscription.name || 'Névtelen előfizetés';
  const currency = subscription.currency || 'HUF';
  const priceHuf = getFullPriceInHuf(subscription);
  const categoryLabel = getCategoryLabel(subscription.category);
  const billingCycle = getBillingCycleLabel(subscription.billing_cycle);
  const logoUrl = resolveSubscriptionLogoUrl(subscription);
  const sharedParticipantCount = getSharedParticipantCount(subscription);
  const mySharePrice = getMySharePriceInHuf(subscription);
  const today = startOfDay(new Date());
  const trialEndDate = getTrialEndDate(subscription, today);
  const computedNextBillingDate = getNextBillingDate(subscription, today);
  const nextBilling = computedNextBillingDate
    ? `Következő fizetés: ${formatDateIso(computedNextBillingDate)}`
    : '';
  const trialLabel = trialEndDate
    ? `Próbaidő vége: ${formatDateIso(trialEndDate)}`
    : '';

  return (
    <Pressable
      className="mb-3 flex-row items-center rounded-[26px] bg-white px-4 py-4"
      style={({ pressed }) => [cardShadow, pressed && { opacity: 0.88 }]}
      onPress={onPress}
    >
      <SubscriptionLogo logoUrl={logoUrl} />

      <View className="ml-4 flex-1">
        <View className="flex-row items-center">
          <Text className="flex-1 text-base font-extrabold text-black" numberOfLines={1}>
            {name}
          </Text>
          {trialEndDate ? <TrialBadge /> : null}
        </View>
        <Text className="mt-1 text-xs font-semibold text-neutral-500">{billingCycle}</Text>
        <Text className="mt-1 text-xs font-bold text-[#0ca9f2]">{categoryLabel}</Text>
        {!!trialLabel && (
          <Text className="mt-1 text-xs font-extrabold text-orange-500" numberOfLines={1}>
            {trialLabel}
          </Text>
        )}
        {!trialEndDate && !!nextBilling && (
          <Text className="mt-1 text-xs font-semibold text-neutral-500" numberOfLines={1}>
            {nextBilling}
          </Text>
        )}
      </View>

      <View className="items-end">
        <Text className="text-base font-extrabold text-black">
          {formatMoney(subscription.price, currency)}
        </Text>
        {currency !== 'HUF' && priceHuf > 0 ? (
          <Text className="mt-1 text-xs font-bold text-neutral-500">
            {formatMoney(priceHuf)}
          </Text>
        ) : null}
        {subscription.is_shared ? (
          <>
            <Text className="mt-1 text-xs font-bold text-[#0ca9f2]">
              Közös · {sharedParticipantCount} fő
            </Text>
            <Text className="mt-1 text-xs font-bold text-neutral-500">
              Saját részed {formatMoney(mySharePrice)}
            </Text>
          </>
        ) : null}
        <Text className="mt-2 text-xs font-extrabold text-neutral-400">Részletek ›</Text>
      </View>
    </Pressable>
  );
}

function TrialBadge() {
  return (
    <View className="ml-2 rounded-full bg-orange-100 px-2 py-1">
      <Text className="text-[10px] font-extrabold uppercase text-orange-600">Próbaidőszak</Text>
    </View>
  );
}

function SummaryPill({ label, value }) {
  return (
    <View className="flex-1 rounded-2xl bg-white/15 px-4 py-3">
      <Text className="text-xs font-bold text-white/75">{label}</Text>
      <Text className="mt-1 text-lg font-extrabold text-white" numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function SubscriptionLogo({ logoUrl }) {
  const [failed, setFailed] = useState(false);

  return (
    <View className="h-12 w-12 items-center justify-center overflow-hidden rounded-2xl bg-[#eef7ff]">
      {logoUrl && !failed ? (
        <Image
          source={{ uri: logoUrl }}
          className="h-full w-full"
          resizeMode="contain"
          onError={() => setFailed(true)}
        />
      ) : (
        <SubscriptionIcon />
      )}
    </View>
  );
}

function getNextBillingLabel(items) {
  const today = startOfDay(new Date());
  const dates = (items || [])
    .filter((item) => item.is_active !== false)
    .map((item) => getNextBillingDate(item, today))
    .filter(Boolean)
    .sort((a, b) => a.getTime() - b.getTime());

  return dates[0] ? formatDateShort(dates[0]) : '-';
}

function getStoredUserIdSync() {
  const storedUser = storage.getString('appUser');

  if (!storedUser) {
    return null;
  }

  try {
    return JSON.parse(storedUser)?.id || null;
  } catch {
    return null;
  }
}

async function getStoredUserId() {
  const cachedId = getStoredUserIdSync();

  if (cachedId) {
    return cachedId;
  }

  const profileResponse = await axios.get('/profile');
  const profile = profileResponse.data?.data;

  if (profile) {
    storage.set('appUser', JSON.stringify(profile));
  }

  return profile?.id;
}

function SvgIcon({ children, size = 22 }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {children}
    </Svg>
  );
}

function BackIcon() {
  return (
    <SvgIcon size={18}>
      <Path
        d="M15 5 8 12l7 7"
        stroke={COLORS.black}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
      />
    </SvgIcon>
  );
}

function WalletIcon() {
  return (
    <SvgIcon size={30}>
      <Path
        d="M4 7.5h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z"
        stroke={COLORS.white}
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
      <Path d="M16 12h4v4h-4a2 2 0 0 1 0-4Z" stroke={COLORS.white} strokeLinejoin="round" strokeWidth="1.8" />
      <Path d="M5 7.5 16 4v3.5" stroke={COLORS.white} strokeLinecap="round" strokeWidth="1.8" />
    </SvgIcon>
  );
}

function SubscriptionIcon() {
  return (
    <SvgIcon>
      <Rect
        x="4"
        y="5"
        width="16"
        height="14"
        rx="3"
        stroke={COLORS.navy}
        strokeWidth="1.8"
      />
      <Path d="M8 10h8M8 14h5" stroke={COLORS.navy} strokeLinecap="round" strokeWidth="1.8" />
    </SvgIcon>
  );
}

function EmptyIcon() {
  return (
    <Svg width={80} height={80} viewBox="0 0 80 80" fill="none">
      <Circle cx="40" cy="40" r="40" fill="#fff7e6" />
      <Path d="M24 34h32v18a5 5 0 0 1-5 5H29a5 5 0 0 1-5-5V34Z" fill={COLORS.blue} />
      <Path d="M30 34c0-7 4-11 10-11s10 4 10 11" stroke={COLORS.navy} strokeWidth="4" />
      <Circle cx="32" cy="43" r="2.5" fill={COLORS.white} />
      <Circle cx="48" cy="43" r="2.5" fill={COLORS.white} />
      <Path d="M34 50c4 4 8 4 12 0" stroke={COLORS.white} strokeLinecap="round" strokeWidth="3" />
    </Svg>
  );
}

function ErrorIcon() {
  return (
    <Svg width={58} height={58} viewBox="0 0 58 58" fill="none">
      <Circle cx="29" cy="29" r="29" fill="#fee2e2" />
      <Path d="M22 22l14 14M36 22 22 36" stroke="#dc2626" strokeLinecap="round" strokeWidth="3" />
    </Svg>
  );
}

function SmallCalendarIcon() {
  return (
    <SvgIcon size={14}>
      <Rect x="4" y="5" width="16" height="15" rx="3" stroke={COLORS.navy} strokeWidth="2" />
      <Path d="M8 3v4M16 3v4M4 10h16" stroke={COLORS.navy} strokeLinecap="round" strokeWidth="2" />
    </SvgIcon>
  );
}
