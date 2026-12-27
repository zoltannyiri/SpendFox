import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import axios from 'axios';
import { MMKV } from 'react-native-mmkv';
import CurvedHeader, { HeaderIconButton } from '../../components/layout/CurvedHeader';
import BottomNavigation, { getBottomNavScrollPadding } from '../../components/layout/BottomNavigation';
import AnimatedScreen from '../../components/layout/AnimatedScreen';
import OfflineStatusBanner from '../../components/layout/OfflineStatusBanner';
import { getCachedSubscriptions, setCachedSubscriptions } from '../../utils/offlineCache';
import {
  WEEKDAY_LABELS_HU,
  formatMonthYearHu,
  getDefaultSelectedDateKey,
  getMonthGrid,
  getSubscriptionOccurrencesInMonth,
} from '../../utils/calendarHelpers';
import {
  formatDateIso,
  formatDateShort,
  formatMoney,
  getBillingCycleLabel,
  getCategoryLabel,
  resolveSubscriptionLogoUrl,
  startOfDay,
} from '../../utils/subscriptionHelpers';

const storage = new MMKV();

export default function BillingCalendarScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const insets = useSafeAreaInsets();

  const initialParamSubscriptions = route.params?.subscriptions;
  const hasParamSubscriptions = Array.isArray(initialParamSubscriptions);
  const initialCacheRef = useRef(
    hasParamSubscriptions ? null : getCachedSubscriptions(getStoredUserId())
  );
  const initialSubscriptions = hasParamSubscriptions
    ? initialParamSubscriptions
    : initialCacheRef.current?.items || [];
  const hasInitialDataRef = useRef(hasParamSubscriptions || Boolean(initialCacheRef.current));

  const today = useMemo(() => startOfDay(new Date()), []);
  const [subscriptions, setSubscriptions] = useState(() => initialSubscriptions);
  const [initialLoading, setInitialLoading] = useState(!hasInitialDataRef.current);
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [cacheUpdatedAt, setCacheUpdatedAt] = useState(
    () => initialCacheRef.current?.updatedAt || null
  );
  const [retryingOffline, setRetryingOffline] = useState(false);
  const [errorText, setErrorText] = useState('');

  const [viewedMonth, setViewedMonth] = useState(() => ({
    year: today.getFullYear(),
    monthIndex: today.getMonth(),
  }));
  const [selectedDateKey, setSelectedDateKey] = useState(() => formatDateIso(today));

  const loadSubscriptions = useCallback(async ({ silent = false } = {}) => {
    try {
      if (!silent && !hasInitialDataRef.current) {
        setInitialLoading(true);
      }
      setErrorText('');

      const userId = getStoredUserId();
      const response = await axios.get('/subscriptions', {
        params: userId ? { userId } : undefined,
      });
      const nextItems = response.data?.data || [];

      hasInitialDataRef.current = true;
      setSubscriptions(nextItems);
      setIsOffline(false);

      const saved = setCachedSubscriptions(userId, nextItems);
      setCacheUpdatedAt(saved?.updatedAt || new Date().toISOString());
    } catch (err) {
      console.log('Failed to load billing calendar:', err?.response?.data || err?.message);
      if (hasInitialDataRef.current) {
        setIsOffline(true);
      } else {
        setErrorText('Nem sikerült betölteni a fizetési naptárat.');
      }
    } finally {
      setInitialLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadSubscriptions({ silent: hasInitialDataRef.current });
    }, [loadSubscriptions])
  );

  const handlePullRefresh = useCallback(async () => {
    setPullRefreshing(true);
    try {
      await loadSubscriptions({ silent: true });
    } finally {
      setPullRefreshing(false);
    }
  }, [loadSubscriptions]);

  const handleOfflineRetry = useCallback(async () => {
    setRetryingOffline(true);
    try {
      await loadSubscriptions({ silent: true });
    } finally {
      setRetryingOffline(false);
    }
  }, [loadSubscriptions]);

  const calendarData = useMemo(
    () =>
      getSubscriptionOccurrencesInMonth(
        subscriptions,
        viewedMonth.year,
        viewedMonth.monthIndex,
        today
      ),
    [subscriptions, today, viewedMonth.monthIndex, viewedMonth.year]
  );

  const gridCells = useMemo(
    () => getMonthGrid(viewedMonth.year, viewedMonth.monthIndex, today),
    [today, viewedMonth.monthIndex, viewedMonth.year]
  );

  const weeks = useMemo(() => {
    const rows = [];
    for (let i = 0; i < gridCells.length; i += 7) {
      rows.push(gridCells.slice(i, i + 7));
    }
    return rows;
  }, [gridCells]);

  const isViewingCurrentMonth =
    viewedMonth.year === today.getFullYear() && viewedMonth.monthIndex === today.getMonth();

  const monthTitle = useMemo(() => {
    const raw = formatMonthYearHu(viewedMonth.year, viewedMonth.monthIndex);
    return raw.replace(/^(\d{4}\.\s)(.)/, (_, prefix, firstChar) => `${prefix}${firstChar.toUpperCase()}`);
  }, [viewedMonth.monthIndex, viewedMonth.year]);

  const changeMonth = (delta) => {
    const shifted = new Date(viewedMonth.year, viewedMonth.monthIndex + delta, 1);
    const nextYear = shifted.getFullYear();
    const nextMonthIndex = shifted.getMonth();
    const nextData = getSubscriptionOccurrencesInMonth(
      subscriptions,
      nextYear,
      nextMonthIndex,
      today
    );

    setViewedMonth({ year: nextYear, monthIndex: nextMonthIndex });
    setSelectedDateKey(
      getDefaultSelectedDateKey(nextYear, nextMonthIndex, nextData.eventsByDate, today)
    );
  };

  const jumpToToday = () => {
    setViewedMonth({
      year: today.getFullYear(),
      monthIndex: today.getMonth(),
    });
    setSelectedDateKey(formatDateIso(today));
  };

  const handleSelectCell = (cell) => {
    if (!cell.isCurrentMonth) {
      setViewedMonth({
        year: cell.date.getFullYear(),
        monthIndex: cell.date.getMonth(),
      });
    }
    setSelectedDateKey(cell.dateKey);
  };

  const openSubscriptionDetails = (subscription) => {
    if (!subscription?.id) {
      return;
    }

    navigation.navigate('SubscriptionsShow', {
      subscription,
      subscriptionId: subscription.id,
    });
  };

  const selectedEvents = calendarData.eventsByDate[selectedDateKey] || [];
  const selectedDayTotalHuf = selectedEvents.reduce(
    (sum, event) => sum + (event.eventType === 'billing' ? event.amountHuf : 0),
    0
  );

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
          title="Fizetési naptár"
          subtitle="Havi levonások és próbaidők"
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

        {initialLoading ? (
          <View className="-mt-16 px-5">
            <View
              className="items-center justify-center rounded-[30px] bg-white px-5 py-24"
              style={cardShadow}
            >
              <ActivityIndicator color="#0ca9f2" size="large" />
              <Text className="mt-4 text-sm font-extrabold text-neutral-600">
                Naptár betöltése...
              </Text>
            </View>
          </View>
        ) : errorText ? (
          <View className="-mt-16 px-5">
            <View className="items-center rounded-[30px] bg-white px-5 py-10" style={cardShadow}>
              <Text className="text-center text-base font-extrabold text-red-600">{errorText}</Text>
              <Pressable
                className="mt-5 rounded-full bg-black px-5 py-3"
                onPress={() => loadSubscriptions({ silent: false })}
              >
                <Text className="text-sm font-extrabold text-white">Újrapróbálom</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <AnimatedScreen className="-mt-16 px-5">
            <OfflineStatusBanner
              visible={isOffline}
              updatedAt={cacheUpdatedAt}
              retrying={retryingOffline}
              onRetry={handleOfflineRetry}
              className="mb-4"
            />

            {/* 1. Havi összegző kártya */}
            <View className="rounded-[30px] bg-[#0ca9f2] px-5 py-5" style={blueShadow}>
              <View className="flex-row items-center justify-between">
                <Pressable
                  className="h-10 w-10 items-center justify-center rounded-2xl bg-white/15"
                  onPress={() => changeMonth(-1)}
                >
                  <Text className="text-base font-extrabold text-white">◀</Text>
                </Pressable>

                <View className="flex-1 flex-row items-center justify-center px-2">
                  <Text className="text-base font-extrabold text-white" numberOfLines={1}>
                    {monthTitle}
                  </Text>
                  {!isViewingCurrentMonth ? (
                    <Pressable
                      className="ml-2 rounded-full bg-white px-2.5 py-1"
                      onPress={jumpToToday}
                    >
                      <Text className="text-[11px] font-extrabold text-[#19386e]">Ma</Text>
                    </Pressable>
                  ) : null}
                </View>

                <Pressable
                  className="h-10 w-10 items-center justify-center rounded-2xl bg-white/15"
                  onPress={() => changeMonth(1)}
                >
                  <Text className="text-base font-extrabold text-white">▶</Text>
                </Pressable>
              </View>

              <View className="mt-4">
                <Text className="text-xs font-bold uppercase tracking-wide text-white/80">
                  Havi várható levonás
                </Text>
                <Text className="mt-1 text-4xl font-extrabold text-white">
                  {formatMoney(calendarData.monthTotalHuf)}
                </Text>
                <Text className="mt-1 text-xs font-semibold text-white/85">
                  {calendarData.billingCount} levonás
                  {calendarData.trialCount > 0 ? ` · ${calendarData.trialCount} próbaidő` : ''}
                </Text>
              </View>

              <View className="mt-4 flex-row">
                <SummaryPill label="Még hátravan" value={formatMoney(calendarData.remainingTotalHuf)} />
                <View className="w-3" />
                <SummaryPill label="Már lement" value={formatMoney(calendarData.paidTotalHuf)} />
              </View>
            </View>

            {/* 2. Interaktív havi naptárrács */}
            <View className="mt-5 rounded-[30px] bg-white px-4 py-5" style={cardShadow}>
              <View className="mb-2 flex-row">
                {WEEKDAY_LABELS_HU.map((label) => (
                  <View key={label} className="flex-1 items-center py-1">
                    <Text className="text-xs font-extrabold text-neutral-400">{label}</Text>
                  </View>
                ))}
              </View>

              {weeks.map((week, weekIndex) => (
                <View key={`week-${weekIndex}`} className="mt-1 flex-row">
                  {week.map((cell) => {
                    const dayEvents = cell.isCurrentMonth
                      ? calendarData.eventsByDate[cell.dateKey] || []
                      : [];
                    const isSelected = cell.dateKey === selectedDateKey;
                    const visibleDots = dayEvents.slice(0, 3);
                    const hasOverflow = dayEvents.length > 3;

                    return (
                      <Pressable
                        key={cell.dateKey}
                        className="flex-1 items-center py-0.5"
                        onPress={() => handleSelectCell(cell)}
                      >
                        <View
                          className={`h-11 w-10 items-center justify-center rounded-2xl ${
                            isSelected
                              ? 'bg-[#0ca9f2]'
                              : cell.isToday
                                ? 'border border-[#0ca9f2] bg-[#eef7ff]'
                                : ''
                          }`}
                        >
                          <Text
                            className={`text-sm font-extrabold ${
                              isSelected
                                ? 'text-white'
                                : !cell.isCurrentMonth
                                  ? 'text-neutral-300'
                                  : cell.isToday
                                    ? 'text-[#19386e]'
                                    : 'text-black'
                            }`}
                          >
                            {cell.dayNumber}
                          </Text>

                          <View className="mt-0.5 h-2 flex-row items-center justify-center">
                            {visibleDots.map((event) => (
                              <View
                                key={event.key}
                                className="mx-[1.5px] h-1.5 w-1.5 rounded-full"
                                style={{
                                  backgroundColor: isSelected
                                    ? event.eventType === 'trial'
                                      ? '#fde68a'
                                      : '#ffffff'
                                    : event.categoryColor,
                                }}
                              />
                            ))}
                            {hasOverflow ? (
                              <Text
                                className={`ml-0.5 text-[8px] font-extrabold leading-3 ${
                                  isSelected ? 'text-white' : 'text-neutral-500'
                                }`}
                              >
                                +
                              </Text>
                            ) : null}
                          </View>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>

            {/* 3. Kiválasztott nap részletei */}
            <View className="mt-5 rounded-[30px] bg-white p-5" style={cardShadow}>
              <View className="mb-3 flex-row items-center justify-between">
                <View className="flex-1 pr-3">
                  <Text className="text-base font-extrabold text-black">
                    {formatDateShort(selectedDateKey)} · {selectedEvents.length} esemény
                  </Text>
                  <Text className="mt-0.5 text-xs font-semibold text-neutral-500">
                    Kiválasztott nap részletei
                  </Text>
                </View>
                {selectedDayTotalHuf > 0 ? (
                  <Text className="text-sm font-extrabold text-[#0ca9f2]">
                    {formatMoney(selectedDayTotalHuf)}
                  </Text>
                ) : null}
              </View>

              {selectedEvents.length === 0 ? (
                <View className="rounded-2xl bg-[#f3f5f8] px-4 py-4">
                  <Text className="text-sm font-bold text-neutral-500">
                    Ezen a napon nincs esedékes levonás.
                  </Text>
                </View>
              ) : (
                selectedEvents.map((event, index) => (
                  <CalendarEventRow
                    key={event.key}
                    event={event}
                    isLast={index === selectedEvents.length - 1}
                    onPress={() => openSubscriptionDetails(event.subscription)}
                  />
                ))
              )}
            </View>

            {/* 4. Hónap összes eseménye */}
            <View className="mt-5 rounded-[30px] bg-white p-5" style={cardShadow}>
              <View className="mb-3 flex-row items-center justify-between">
                <View className="flex-1 pr-3">
                  <Text className="text-base font-extrabold text-black">
                    Hónap összes eseménye
                  </Text>
                  <Text className="mt-0.5 text-xs font-semibold text-neutral-500">
                    Időrendi áttekintés ({calendarData.chronologicalEvents.length} tétel)
                  </Text>
                </View>
              </View>

              {calendarData.chronologicalEvents.length === 0 ? (
                <View className="rounded-2xl bg-[#f3f5f8] px-4 py-4">
                  <Text className="text-sm font-bold text-neutral-500">
                    Ebben a hónapban nincs esedékes levonás vagy próbaidő.
                  </Text>
                </View>
              ) : (
                calendarData.chronologicalEvents.map((event, index) => (
                  <CalendarEventRow
                    key={`all-${event.key}`}
                    event={event}
                    showDateBadge
                    isLast={index === calendarData.chronologicalEvents.length - 1}
                    onPress={() => openSubscriptionDetails(event.subscription)}
                  />
                ))
              )}
            </View>
          </AnimatedScreen>
        )}
      </ScrollView>

      <BottomNavigation />
    </View>
  );
}

function CalendarEventRow({ event, isLast, showDateBadge = false, onPress }) {
  const { subscription, eventType, amountHuf, plannedAmountHuf, date } = event;
  const isTrial = eventType === 'trial';
  const logoUrl = resolveSubscriptionLogoUrl(subscription);
  const subtitle = isTrial
    ? 'Próbaidő vége'
    : `${getCategoryLabel(subscription?.category)} · ${getBillingCycleLabel(subscription?.billing_cycle)}${
        subscription?.is_shared ? ' · Közös' : ''
      }`;

  return (
    <Pressable
      className={`flex-row items-center rounded-2xl px-3.5 py-3 ${
        isTrial ? 'bg-orange-50' : 'bg-[#f3f5f8]'
      } ${!isLast ? 'mb-2.5' : ''}`}
      style={({ pressed }) => [pressed && { opacity: 0.84 }]}
      onPress={onPress}
    >
      {showDateBadge ? (
        <View
          className={`mr-3 h-10 w-11 items-center justify-center rounded-xl ${
            isTrial ? 'bg-orange-100' : 'bg-white'
          }`}
        >
          <Text
            className={`text-xs font-extrabold ${
              isTrial ? 'text-orange-600' : 'text-[#19386e]'
            }`}
          >
            {date.getDate()}.
          </Text>
        </View>
      ) : null}

      <EventLogo logoUrl={logoUrl} />

      <View className="ml-3 flex-1 pr-2">
        <Text className="text-sm font-extrabold text-black" numberOfLines={1}>
          {subscription?.name || 'Előfizetés'}
        </Text>
        <Text
          className={`mt-0.5 text-xs font-semibold ${
            isTrial ? 'text-orange-600' : 'text-neutral-500'
          }`}
          numberOfLines={1}
        >
          {subtitle}
        </Text>
      </View>

      <View className="items-end">
        {isTrial ? (
          <>
            <View className="rounded-full bg-orange-100 px-2.5 py-1">
              <Text className="text-[11px] font-extrabold text-orange-600">Próbaidő</Text>
            </View>
            {plannedAmountHuf > 0 ? (
              <Text className="mt-1 text-[10px] font-bold text-neutral-500">
                utána {formatMoney(plannedAmountHuf)}
              </Text>
            ) : null}
          </>
        ) : (
          <Text className="text-sm font-extrabold text-black">{formatMoney(amountHuf)}</Text>
        )}
      </View>
    </Pressable>
  );
}

function EventLogo({ logoUrl }) {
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
        <SubscriptionIcon />
      )}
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

function getStoredUserId() {
  try {
    const storedUser = storage.getString('appUser');
    return storedUser ? JSON.parse(storedUser)?.id : null;
  } catch {
    return null;
  }
}

function BackIcon() {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15 5 8 12l7 7"
        stroke="#111"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
      />
    </Svg>
  );
}

function SubscriptionIcon() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Rect x="4" y="5" width="16" height="14" rx="3" stroke="#19386e" strokeWidth="1.8" />
      <Path d="M8 10h8M8 14h5" stroke="#19386e" strokeLinecap="round" strokeWidth="1.8" />
    </Svg>
  );
}

const cardShadow = {
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 10 },
  shadowOpacity: 0.07,
  shadowRadius: 18,
  elevation: 4,
};

const blueShadow = {
  shadowColor: '#0ca9f2',
  shadowOffset: { width: 0, height: 12 },
  shadowOpacity: 0.2,
  shadowRadius: 20,
  elevation: 5,
};
