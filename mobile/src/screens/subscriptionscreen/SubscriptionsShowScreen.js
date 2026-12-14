import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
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
import PriceHistoryCard from '../../components/subscription/PriceHistoryCard';
import { findDefaultCancelUrl } from '../../data/subscriptionTemplates';
import {
  formatDateIso,
  formatDateShort,
  formatMoney,
  getBillingCycleLabel,
  getCategoryLabel,
  getDaysUntil,
  getFullPriceInHuf,
  getMyMonthlyShareInHuf,
  getMySharePriceInHuf,
  getNextBillingDate,
  getSharedParticipantCount,
  getTrialEndDate,
  isSubscriptionOwner,
  resolveSubscriptionLogoUrl,
  startOfDay,
  toYearlyAmount,
} from '../../utils/subscriptionHelpers';

const storage = new MMKV();

export default function SubscriptionsShowScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const insets = useSafeAreaInsets();
  const initialSubscription = route.params?.subscription || null;
  const subscriptionId = route.params?.subscriptionId || initialSubscription?.id;
  const currentUserId = getStoredUser()?.id;

  const [subscription, setSubscription] = useState(initialSubscription);
  const hasSubscriptionRef = useRef(Boolean(initialSubscription));
  const [loading, setLoading] = useState(!initialSubscription);
  const [refreshing, setRefreshing] = useState(false);
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const [busyAction, setBusyAction] = useState('');
  const [errorText, setErrorText] = useState('');
  const [logoFailed, setLogoFailed] = useState(false);

  const loadSubscription = useCallback(async ({ silent = false } = {}) => {
    if (!subscriptionId) {
      setErrorText('Hiányzó előfizetés azonosító.');
      setLoading(false);
      return;
    }

    try {
      if (!silent) {
        setRefreshing(true);
      }
      setErrorText('');
      const response = await axios.get(`/subscriptions/${subscriptionId}`);
      const fresh = response.data?.data;

      if (fresh) {
        hasSubscriptionRef.current = true;
        setSubscription(fresh);
        setLogoFailed(false);
      }
    } catch (err) {
      console.log('Failed to load subscription detail:', err?.response?.data || err?.message);
      if (!hasSubscriptionRef.current) {
        setErrorText(err?.response?.data?.error || 'Nem sikerült betölteni az előfizetést.');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [subscriptionId]);

  useFocusEffect(
    useCallback(() => {
      loadSubscription();
    }, [loadSubscription])
  );

  const handlePullRefresh = useCallback(async () => {
    setPullRefreshing(true);
    try {
      await loadSubscription({ silent: true });
    } finally {
      setPullRefreshing(false);
    }
  }, [loadSubscription]);

  const today = useMemo(() => startOfDay(new Date()), []);
  const isOwner = useMemo(
    () => isSubscriptionOwner(subscription, currentUserId),
    [currentUserId, subscription]
  );
  const isActive = subscription?.is_active !== false;
  const isShared = Boolean(subscription?.is_shared);
  const currency = String(subscription?.currency || 'HUF').toUpperCase();
  const fullPriceHuf = getFullPriceInHuf(subscription);
  const mySharePriceHuf = getMySharePriceInHuf(subscription);
  const myMonthlyHuf = getMyMonthlyShareInHuf(subscription);
  const myYearlyHuf = toYearlyAmount(mySharePriceHuf, subscription?.billing_cycle);
  const participantCount = getSharedParticipantCount(subscription);
  const trialEndDate = useMemo(
    () => getTrialEndDate(subscription, today),
    [subscription, today]
  );
  const trialDaysLeft = useMemo(
    () => (trialEndDate ? getDaysUntil(trialEndDate, today) : null),
    [today, trialEndDate]
  );
  const nextBillingDate = useMemo(
    () => getNextBillingDate(subscription, today),
    [subscription, today]
  );
  const logoUrl = resolveSubscriptionLogoUrl(subscription);
  const rate = Number(subscription?.exchange_rate_to_huf);
  const hasExchangeRate = currency !== 'HUF' && !Number.isNaN(rate) && rate > 0;
  const effectiveCancelUrl = useMemo(
    () => subscription?.cancel_url || findDefaultCancelUrl(subscription?.name),
    [subscription?.cancel_url, subscription?.name]
  );
  const cancelledAtFormatted = useMemo(
    () => (subscription?.cancelled_at ? formatDateIso(subscription.cancelled_at) : ''),
    [subscription?.cancelled_at]
  );

  const handleOpenCancelUrl = async () => {
    if (!effectiveCancelUrl) {
      return;
    }

    try {
      await Linking.openURL(effectiveCancelUrl);
    } catch (err) {
      console.log('Failed to open cancel URL:', err?.message);
      Alert.alert('Hiba', 'Nem sikerült megnyitni a szolgáltató oldalát.');
    }
  };

  const openShareScreen = () => {
    if (!subscription?.id) {
      return;
    }

    navigation.navigate('SubscriptionShare', {
      subscription,
      subscriptionId: subscription.id,
      role: isOwner ? 'owner' : 'participant',
    });
  };

  const handleToggleActive = async () => {
    if (!subscription?.id || busyAction) {
      return;
    }

    try {
      setBusyAction('toggle');
      const nextIsActive = !isActive;
      const response = await axios.patch(`/subscriptions/${subscription.id}`, {
        is_active: nextIsActive,
      });
      const updated = response.data?.data;

      setSubscription((prev) => ({
        ...(prev || {}),
        ...(updated || {}),
        is_active: nextIsActive,
      }));
    } catch (err) {
      console.log('Failed to toggle subscription status:', err?.response?.data || err?.message);
      Alert.alert(
        'Hiba',
        err?.response?.data?.error || 'Nem sikerült módosítani az előfizetés állapotát.'
      );
    } finally {
      setBusyAction('');
    }
  };

  const handleDelete = () => {
    if (!subscription?.id || busyAction) {
      return;
    }

    Alert.alert(
      'Előfizetés törlése',
      `Biztosan törölni szeretnéd a(z) „${subscription.name || 'előfizetés'}” tételt?`,
      [
        { text: 'Mégse', style: 'cancel' },
        {
          text: 'Törlés',
          style: 'destructive',
          onPress: async () => {
            try {
              setBusyAction('delete');
              await axios.delete(`/subscriptions/${subscription.id}`);
              navigation.goBack();
            } catch (err) {
              console.log('Failed to delete subscription:', err?.response?.data || err?.message);
              Alert.alert(
                'Hiba',
                err?.response?.data?.error || 'Nem sikerült törölni az előfizetést.'
              );
            } finally {
              setBusyAction('');
            }
          },
        },
      ]
    );
  };

  const trialCountdownText =
    trialDaysLeft === 0
      ? 'Próbaidő: ma lejár!'
      : trialDaysLeft === 1
        ? 'Próbaidő: holnap lejár'
        : `Próbaidő: ${trialDaysLeft} nap múlva lejár`;

  return (
    <View className="flex-1 bg-[#f3f5f8]">
      <StatusBar barStyle="light-content" backgroundColor="#19386e" />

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
          title="Előfizetés"
          subtitle="Részletek, költségek és műveletek"
          left={
            <HeaderIconButton onPress={() => navigation.goBack()} dark>
              <BackIcon />
            </HeaderIconButton>
          }
          right={
            refreshing ? (
              <View className="h-11 w-11 items-center justify-center">
                <ActivityIndicator color="#fff" size="small" />
              </View>
            ) : null
          }
          compact
        />

        <AnimatedScreen className="-mt-10 px-5">
          {loading ? (
            <View className="items-center rounded-[30px] bg-white px-5 py-16" style={cardShadow}>
              <ActivityIndicator color="#0ca9f2" size="large" />
              <Text className="mt-4 text-sm font-extrabold text-neutral-500">Betöltés...</Text>
            </View>
          ) : errorText || !subscription ? (
            <View className="rounded-[30px] bg-white px-5 py-8" style={cardShadow}>
              <Text className="text-base font-extrabold text-red-600">
                {errorText || 'Az előfizetés nem található.'}
              </Text>
              <Pressable className="mt-5 rounded-2xl bg-black py-4" onPress={loadSubscription}>
                <Text className="text-center text-sm font-extrabold text-white">Újrapróbálom</Text>
              </Pressable>
            </View>
          ) : (
            <>
              {/* 1. Hero kártya */}
              <View className="rounded-[30px] bg-white p-5" style={cardShadow}>
                <View className="flex-row items-center">
                  <View className="h-16 w-16 items-center justify-center overflow-hidden rounded-3xl bg-[#eef7ff]">
                    {logoUrl && !logoFailed ? (
                      <Image
                        source={{ uri: logoUrl }}
                        className="h-full w-full"
                        resizeMode="contain"
                        onError={() => setLogoFailed(true)}
                      />
                    ) : (
                      <SubscriptionIcon />
                    )}
                  </View>

                  <View className="ml-4 flex-1">
                    <Text className="text-2xl font-extrabold text-black" numberOfLines={2}>
                      {subscription.name || 'Névtelen előfizetés'}
                    </Text>
                    <Text className="mt-1 text-xs font-bold text-neutral-500">
                      {getCategoryLabel(subscription.category)} ·{' '}
                      {getBillingCycleLabel(subscription.billing_cycle)}
                    </Text>
                  </View>
                </View>

                <View className="mt-4 flex-row flex-wrap items-center">
                  <View
                    className={`mr-2 rounded-full px-3 py-1.5 ${
                      isActive ? 'bg-emerald-100' : 'bg-neutral-200'
                    }`}
                  >
                    <Text
                      className={`text-xs font-extrabold ${
                        isActive ? 'text-emerald-700' : 'text-neutral-600'
                      }`}
                    >
                      {isActive ? 'Aktív' : 'Szüneteltetve / Lemondva'}
                    </Text>
                  </View>

                  {!isActive && cancelledAtFormatted ? (
                    <View className="mr-2 rounded-full bg-neutral-100 px-3 py-1.5">
                      <Text className="text-xs font-bold text-neutral-600">
                        Lemondva: {cancelledAtFormatted}
                      </Text>
                    </View>
                  ) : null}

                  {isShared ? (
                    <View className="mr-2 rounded-full bg-[#e6f6ff] px-3 py-1.5">
                      <Text className="text-xs font-extrabold text-[#0b84c6]">
                        Közös · {participantCount} fő
                      </Text>
                    </View>
                  ) : null}

                  {trialEndDate ? (
                    <View
                      className={`mt-2 rounded-full px-3 py-1.5 ${
                        trialDaysLeft !== null && trialDaysLeft <= 2
                          ? 'bg-red-100'
                          : 'bg-orange-100'
                      }`}
                    >
                      <Text
                        className={`text-xs font-extrabold ${
                          trialDaysLeft !== null && trialDaysLeft <= 2
                            ? 'text-red-600'
                            : 'text-orange-600'
                        }`}
                      >
                        {trialCountdownText}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>

              {/* 2. Költség és számlázás kártya */}
              <View className="mt-5 rounded-[30px] bg-white p-5" style={cardShadow}>
                <View className="rounded-2xl bg-[#eaf7ff] px-4 py-4">
                  <Text className="text-xs font-extrabold uppercase tracking-wide text-[#0b84c6]">
                    {isShared ? 'Saját részed' : 'Előfizetés ára'}
                  </Text>
                  <Text className="mt-1 text-3xl font-extrabold text-[#19386e]">
                    {formatMoney(isShared ? mySharePriceHuf : fullPriceHuf)}
                  </Text>
                  {isShared ? (
                    <Text className="mt-1 text-xs font-bold text-[#4f6274]">
                      Teljes csomagár: {formatMoney(fullPriceHuf)} (
                      {getBillingCycleLabel(subscription.billing_cycle).toLowerCase()})
                    </Text>
                  ) : null}
                </View>

                <View className="mt-4 flex-row flex-wrap justify-between">
                  <StatBox
                    label={trialEndDate ? 'Próbaidő vége' : 'Következő fizetés'}
                    value={
                      trialEndDate
                        ? formatDateShort(trialEndDate)
                        : nextBillingDate
                          ? formatDateShort(nextBillingDate)
                          : '-'
                    }
                  />
                  <StatBox
                    label="Havi egyenérték"
                    value={formatMoney(myMonthlyHuf)}
                  />
                  <StatBox
                    label="Éves becslés"
                    value={formatMoney(myYearlyHuf)}
                  />
                  {currency !== 'HUF' ? (
                    <StatBox
                      label="Eredeti ár"
                      value={formatMoney(subscription.price, currency)}
                      subValue={hasExchangeRate ? `1 ${currency} = ${Math.round(rate)} Ft` : ''}
                    />
                  ) : (
                    <StatBox
                      label="Kezdő dátum"
                      value={formatDateIso(subscription.start_date) || '-'}
                    />
                  )}
                </View>
              </View>

              {/* Közvetlen lemondási / kezelési link */}
              {effectiveCancelUrl ? (
                trialEndDate ? (
                  <Pressable
                    className="mt-4 rounded-[24px] border-2 border-orange-400 bg-orange-50 px-5 py-4"
                    style={cardShadow}
                    onPress={handleOpenCancelUrl}
                  >
                    <Text className="text-center text-sm font-extrabold text-orange-700">
                      Lemondás a szolgáltatónál ↗
                    </Text>
                    <Text className="mt-1 text-center text-xs font-semibold text-orange-600">
                      A próbaidő lejárata előtt itt tudod gyorsan lemondani
                    </Text>
                  </Pressable>
                ) : (
                  <Pressable
                    className="mt-4 rounded-[24px] border border-[#e3e9f2] bg-white px-5 py-4"
                    style={cardShadow}
                    onPress={handleOpenCancelUrl}
                  >
                    <Text className="text-center text-sm font-extrabold text-[#19386e]">
                      Előfizetés kezelése / lemondása ↗
                    </Text>
                  </Pressable>
                )
              ) : null}

              {/* Ártörténet kártya (legalább 2 bejegyzésnél jelenik meg) */}
              <PriceHistoryCard priceHistory={subscription.price_history} />

              {/* 3. Megosztás blokk */}
              {isShared ? (
                <View className="mt-5 rounded-[30px] bg-[#0ca9f2] p-5" style={blueShadow}>
                  <View className="flex-row items-start justify-between">
                    <View className="flex-1 pr-3">
                      <Text className="text-xs font-extrabold uppercase tracking-wide text-white/80">
                        Közös előfizetés · {isOwner ? 'Tulajdonos' : 'Résztvevő'}
                      </Text>
                      <Text className="mt-1 text-xl font-extrabold text-white">
                        {participantCount} fő osztja meg
                      </Text>
                      <Text className="mt-1 text-xs font-semibold leading-5 text-white/85">
                        Teljes ár: {formatMoney(fullPriceHuf)} · Saját részed:{' '}
                        {formatMoney(mySharePriceHuf)}
                      </Text>
                    </View>
                  </View>

                  <Pressable
                    className="mt-4 rounded-2xl bg-white py-4"
                    onPress={openShareScreen}
                  >
                    <Text className="text-center text-sm font-extrabold text-[#19386e]">
                      Havi elszámolás és közös oldal
                    </Text>
                  </Pressable>
                </View>
              ) : isOwner ? (
                <View className="mt-5 rounded-[30px] bg-white p-5" style={cardShadow}>
                  <Text className="text-base font-extrabold text-black">
                    Megosztod másokkal is?
                  </Text>
                  <Text className="mt-1 text-xs font-semibold leading-5 text-neutral-500">
                    Hívj meg barátokat QR-kóddal vagy linkkel, és kövessétek együtt a havi befizetéseket.
                  </Text>
                  <Pressable
                    className="mt-4 rounded-2xl bg-[#eef7ff] py-3.5"
                    onPress={openShareScreen}
                  >
                    <Text className="text-center text-sm font-extrabold text-[#0b84c6]">
                      Megosztás másokkal
                    </Text>
                  </Pressable>
                </View>
              ) : null}

              {/* 4. Tulajdonosi gyorsműveletek VAGY résztvevői tájékoztató */}
              {isOwner ? (
                <View className="mt-5 rounded-[30px] bg-white p-5" style={cardShadow}>
                  <Text className="mb-3 text-base font-extrabold text-black">Műveletek</Text>

                  <Pressable
                    className="h-14 items-center justify-center rounded-2xl bg-black"
                    disabled={Boolean(busyAction)}
                    onPress={() =>
                      navigation.navigate('SubscriptionsForm', {
                        subscription,
                      })
                    }
                  >
                    <Text className="text-sm font-extrabold text-white">Módosítás</Text>
                  </Pressable>

                  <Pressable
                    className={`mt-3 h-14 items-center justify-center rounded-2xl ${
                      isActive ? 'bg-[#f3f5f8]' : 'bg-emerald-50'
                    }`}
                    disabled={Boolean(busyAction)}
                    onPress={handleToggleActive}
                  >
                    {busyAction === 'toggle' ? (
                      <ActivityIndicator color={isActive ? '#111' : '#047857'} />
                    ) : (
                      <Text
                        className={`text-sm font-extrabold ${
                          isActive ? 'text-black' : 'text-emerald-700'
                        }`}
                      >
                        {isActive ? 'Szüneteltetés / Lemondás' : 'Újraaktiválás'}
                      </Text>
                    )}
                  </Pressable>

                  <Pressable
                    className="mt-3 h-14 items-center justify-center rounded-2xl bg-red-50"
                    disabled={Boolean(busyAction)}
                    onPress={handleDelete}
                  >
                    {busyAction === 'delete' ? (
                      <ActivityIndicator color="#dc2626" />
                    ) : (
                      <Text className="text-sm font-extrabold text-red-600">Törlés</Text>
                    )}
                  </Pressable>
                </View>
              ) : (
                <View className="mt-5 rounded-[28px] bg-white px-5 py-4" style={cardShadow}>
                  <Text className="text-xs font-semibold leading-5 text-neutral-500">
                    Ezt a közös előfizetést a tulajdonos kezeli. A havi elszámolást és fizetést a közös oldalon tudod intézni.
                  </Text>
                </View>
              )}
            </>
          )}
        </AnimatedScreen>
      </ScrollView>

      <BottomNavigation />
    </View>
  );
}

function StatBox({ label, value, subValue = '' }) {
  return (
    <View className="mb-3 w-[48%] rounded-2xl bg-[#f3f5f8] px-4 py-3.5">
      <Text className="text-xs font-bold text-neutral-500">{label}</Text>
      <Text className="mt-1 text-base font-extrabold text-black" numberOfLines={1}>
        {value}
      </Text>
      {!!subValue && (
        <Text className="mt-0.5 text-[11px] font-semibold text-neutral-500" numberOfLines={1}>
          {subValue}
        </Text>
      )}
    </View>
  );
}

function getStoredUser() {
  try {
    const storedUser = storage.getString('appUser');
    return storedUser ? JSON.parse(storedUser) : null;
  } catch {
    return null;
  }
}

function BackIcon() {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15 5 8 12l7 7"
        stroke="#fff"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function SubscriptionIcon() {
  return (
    <Svg width={26} height={26} viewBox="0 0 24 24" fill="none">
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
