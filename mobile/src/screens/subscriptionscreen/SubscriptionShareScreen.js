import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StatusBar,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import QRCode from 'react-native-qrcode-svg';
import Svg, { Path } from 'react-native-svg';
import axios from 'axios';
import { MMKV } from 'react-native-mmkv';
import BottomNavigation, { getBottomNavScrollPadding } from '../../components/layout/BottomNavigation';
import CurvedHeader, { HeaderIconButton } from '../../components/layout/CurvedHeader';
import AnimatedScreen from '../../components/layout/AnimatedScreen';
import MonthlySettlementCard from '../../components/share/MonthlySettlementCard';
import PaymentSheetModal from '../../components/share/PaymentSheetModal';
import PayoutInfoForm from '../../components/share/PayoutInfoForm';
import useKeyboardSafeScroll from '../../hooks/useKeyboardSafeScroll';
import {
  comparePeriodKeys,
  formatCurrencyAmount,
  getCurrentPeriodKey,
  shiftPeriodKey,
} from '../../utils/paymentHelpers';

const storage = new MMKV();
const COLORS = {
  blue: '#0ca9f2',
  navy: '#19386e',
};

export default function SubscriptionShareScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const insets = useSafeAreaInsets();
  const initialSubscription = route.params?.subscription;
  const subscriptionId = route.params?.subscriptionId || initialSubscription?.id;
  const profileId = getStoredUser()?.id;
  const [subscription, setSubscription] = useState(initialSubscription || null);
  const [role, setRole] = useState(route.params?.role || null);
  const [periodKey, setPeriodKey] = useState(() => {
    const incoming = route.params?.periodKey;
    return typeof incoming === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(incoming)
      ? incoming
      : getCurrentPeriodKey();
  });
  const [settlementData, setSettlementData] = useState(null);
  const [settlementLoading, setSettlementLoading] = useState(true);
  const [settlementBusy, setSettlementBusy] = useState(false);
  const [payModalMember, setPayModalMember] = useState(null);
  const [payoutModalOpen, setPayoutModalOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [messageBody, setMessageBody] = useState('');
  const [loading, setLoading] = useState(true);
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteLink, setInviteLink] = useState(null);
  const [inviteLoading, setInviteLoading] = useState(false);
  const {
    scrollRef,
    contentContainerStyle,
    scrollToEndAfterKeyboard,
  } = useKeyboardSafeScroll({
    defaultBottomPadding: getBottomNavScrollPadding(insets.bottom),
    keyboardBottomPadding: Math.max(insets.bottom, 20) + 320,
    includeBottomInset: false,
  });

  const participants = useMemo(() => subscription?.participants || [], [subscription]);
  const acceptedParticipants = participants.filter(
    (participant) => participant.status === 'accepted' || participant.is_owner
  );
  const pendingInvites = participants.filter((participant) => participant.status === 'pending');
  const isOwner = role === 'owner';
  const summary = settlementData?.summary;

  const loadOverview = useCallback(async ({ silent = false } = {}) => {
    if (!subscriptionId) {
      setErrorText('Hiányzó előfizetés azonosító.');
      setLoading(false);
      return;
    }

    try {
      if (!silent) {
        setLoading(true);
      }
      setErrorText('');
      const response = await axios.get(`/subscriptions/${subscriptionId}/share/overview`);
      setSubscription(response.data?.data?.subscription || null);
      setRole(response.data?.data?.role || null);
    } catch (err) {
      console.log('Failed to load shared subscription:', err?.response?.data || err?.message);
      if (!silent) {
        setErrorText(err?.response?.data?.error || 'Nem sikerült betölteni a közös előfizetést.');
      }
    } finally {
      setLoading(false);
    }
  }, [subscriptionId]);

  const loadSettlements = useCallback(
    async ({ silent = false, targetPeriod = periodKey } = {}) => {
      if (!subscriptionId) {
        return;
      }

      try {
        if (!silent) {
          setSettlementLoading(true);
        }
        const response = await axios.get(`/subscriptions/${subscriptionId}/share/settlements`, {
          params: { period: targetPeriod },
        });
        setSettlementData(response.data?.data || null);
      } catch (err) {
        console.log('Failed to load monthly settlements:', err?.response?.data || err?.message);
      } finally {
        if (!silent) {
          setSettlementLoading(false);
        }
      }
    },
    [periodKey, subscriptionId]
  );

  const loadMessages = useCallback(async ({ silent = false } = {}) => {
    if (!subscriptionId) {
      return;
    }

    try {
      if (!silent) {
        setMessagesLoading(true);
      }
      const response = await axios.get(`/subscriptions/${subscriptionId}/share/messages`);
      setMessages(response.data?.data || []);
    } catch (err) {
      console.log('Failed to load shared messages:', err?.response?.data || err?.message);
    } finally {
      if (!silent) {
        setMessagesLoading(false);
      }
    }
  }, [subscriptionId]);

  useEffect(() => {
    const incomingPeriod = route.params?.periodKey;

    if (
      typeof incomingPeriod === 'string' &&
      /^\d{4}-(0[1-9]|1[0-2])$/.test(incomingPeriod)
    ) {
      setPeriodKey(incomingPeriod);
    }
  }, [route.params?.periodKey]);

  useFocusEffect(
    useCallback(() => {
      loadOverview();
      loadMessages();
    }, [loadMessages, loadOverview])
  );

  useFocusEffect(
    useCallback(() => {
      loadSettlements({ targetPeriod: periodKey });
    }, [loadSettlements, periodKey])
  );

  useFocusEffect(
    useCallback(() => {
      if (!subscriptionId) {
        return undefined;
      }

      let intervalId = null;

      const startPolling = () => {
        if (intervalId) {
          return;
        }
        intervalId = setInterval(() => {
          loadMessages({ silent: true });
          loadSettlements({ silent: true, targetPeriod: periodKey });
        }, 15000);
      };

      const stopPolling = () => {
        if (intervalId) {
          clearInterval(intervalId);
          intervalId = null;
        }
      };

      if (AppState.currentState === 'active') {
        startPolling();
      }

      const appStateSub = AppState.addEventListener('change', (nextState) => {
        if (nextState === 'active') {
          loadMessages({ silent: true });
          loadSettlements({ silent: true, targetPeriod: periodKey });
          startPolling();
        } else {
          stopPolling();
        }
      });

      return () => {
        stopPolling();
        appStateSub.remove();
      };
    }, [loadMessages, loadSettlements, periodKey, subscriptionId])
  );

  const handlePrevMonth = () => {
    setPeriodKey((current) => shiftPeriodKey(current, -1));
  };

  const handleNextMonth = () => {
    const currentMonth = getCurrentPeriodKey();
    setPeriodKey((current) => {
      const next = shiftPeriodKey(current, 1);
      return comparePeriodKeys(next, currentMonth) > 0 ? currentMonth : next;
    });
  };

  const handleMarkPaid = async (member, paymentMethod = null) => {
    if (!member?.memberId || settlementBusy) {
      return;
    }

    try {
      setSettlementBusy(true);
      await axios.post(
        `/subscriptions/${subscriptionId}/share/settlements/${member.memberId}/mark-paid`,
        {
          periodKey,
          paymentMethod,
        }
      );
      setPayModalMember(null);
      await loadSettlements({ silent: true, targetPeriod: periodKey });
    } catch (err) {
      Alert.alert('Hiba', err?.response?.data?.error || 'Nem sikerült jelezni a befizetést.');
    } finally {
      setSettlementBusy(false);
    }
  };

  const handleConfirmMember = async (member, paymentMethod) => {
    if (!member?.memberId || settlementBusy) {
      return;
    }

    try {
      setSettlementBusy(true);
      await axios.post(
        `/subscriptions/${subscriptionId}/share/settlements/${member.memberId}/confirm`,
        {
          periodKey,
          ...(paymentMethod ? { paymentMethod } : {}),
        }
      );
      await loadSettlements({ silent: true, targetPeriod: periodKey });
    } catch (err) {
      Alert.alert('Hiba', err?.response?.data?.error || 'Nem sikerült jóváhagyni a befizetést.');
    } finally {
      setSettlementBusy(false);
    }
  };

  const handleRevertMember = async (member) => {
    if (!member?.memberId || settlementBusy) {
      return;
    }

    try {
      setSettlementBusy(true);
      await axios.post(
        `/subscriptions/${subscriptionId}/share/settlements/${member.memberId}/revert`,
        { periodKey }
      );
      await loadSettlements({ silent: true, targetPeriod: periodKey });
    } catch (err) {
      Alert.alert('Hiba', err?.response?.data?.error || 'Nem sikerült visszaállítani a státuszt.');
    } finally {
      setSettlementBusy(false);
    }
  };

  const handleRemindMember = async (member) => {
    if (!member?.memberId || settlementBusy) {
      return;
    }

    try {
      setSettlementBusy(true);
      const response = await axios.post(
        `/subscriptions/${subscriptionId}/share/settlements/${member.memberId}/remind`,
        { periodKey }
      );
      const result = response.data?.data;
      await loadSettlements({ silent: true, targetPeriod: periodKey });

      if (result?.delivered === false) {
        Alert.alert(
          'Nem kézbesíthető',
          result?.message || 'A tagnál jelenleg nincs aktív push értesítés beállítva.'
        );
      } else {
        Alert.alert('Emlékeztető elküldve', 'Push értesítést küldtünk a tagnak.');
      }
    } catch (err) {
      Alert.alert(
        'Emlékeztető',
        err?.response?.data?.error || 'Nem sikerült elküldeni az emlékeztetőt.'
      );
    } finally {
      setSettlementBusy(false);
    }
  };

  const handlePayoutSaved = (_savedPayoutInfo, updatedUser) => {
    if (updatedUser) {
      storage.set('appUser', JSON.stringify(updatedUser));
    }
    setPayoutModalOpen(false);
    loadSettlements({ silent: false, targetPeriod: periodKey });
  };

  const sendMessage = async () => {
    const cleanBody = messageBody.trim();

    if (!cleanBody || saving) {
      return;
    }

    try {
      setSaving(true);
      await axios.post(`/subscriptions/${subscriptionId}/share/messages`, { body: cleanBody });
      setMessageBody('');
      await loadMessages();
      scrollToEndAfterKeyboard();
    } catch (err) {
      console.log('Failed to send shared message:', err?.response?.data || err?.message);
      setErrorText(err?.response?.data?.error || 'Nem sikerült elküldeni az üzenetet.');
    } finally {
      setSaving(false);
    }
  };

  const loadInviteLink = async () => {
    if (!subscriptionId || inviteLoading) {
      return;
    }

    try {
      setInviteLoading(true);
      setErrorText('');
      const response = await axios.post(`/subscriptions/${subscriptionId}/share/link`);
      const token = response.data?.data?.token;

      if (!token) {
        throw new Error('Missing invite token');
      }

      const deepLink = `spendfox://subscription-share/${token}`;
      setInviteLink({
        token,
        deepLink,
      });
      setInviteModalOpen(true);
    } catch (err) {
      console.log('Failed to create invite link:', err?.response?.data || err?.message);
      setErrorText(err?.response?.data?.error || 'Nem sikerült létrehozni a meghívót.');
    } finally {
      setInviteLoading(false);
    }
  };

  const shareInviteLink = async () => {
    if (!inviteLink?.deepLink) {
      return;
    }

    await Share.share({
      message: `Csatlakozz ehhez a SpendFox közös előfizetéshez: ${inviteLink.deepLink}`,
    });
  };

  const handlePullRefresh = useCallback(async () => {
    setPullRefreshing(true);
    try {
      await Promise.all([
        loadOverview({ silent: true }),
        loadSettlements({ silent: true, targetPeriod: periodKey }),
        loadMessages({ silent: true }),
      ]);
    } finally {
      setPullRefreshing(false);
    }
  }, [loadMessages, loadOverview, loadSettlements, periodKey]);

  const ownerDisplayName = getUserName(settlementData?.owner);

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-[#f3f5f8]"
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <StatusBar barStyle="light-content" backgroundColor={COLORS.navy} />

      <ScrollView
        ref={scrollRef}
        className="flex-1"
        contentContainerStyle={contentContainerStyle}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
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
          title="Közös előfizetés"
          subtitle="Havi elszámolás, fizetés és chat"
          left={
            <HeaderIconButton onPress={() => navigation.goBack()} dark>
              <BackIcon />
            </HeaderIconButton>
          }
          right={
            isOwner ? (
              <HeaderIconButton onPress={loadInviteLink} dark>
                {inviteLoading ? <ActivityIndicator color="#fff" size="small" /> : <QrIcon />}
              </HeaderIconButton>
            ) : null
          }
          compact
        />

        <AnimatedScreen className="-mt-10 px-5">
          {loading ? (
            <View className="items-center rounded-[30px] bg-white px-5 py-12" style={cardShadow}>
              <ActivityIndicator color={COLORS.blue} />
              <Text className="mt-4 text-sm font-extrabold text-neutral-500">Betöltés...</Text>
            </View>
          ) : errorText ? (
            <View className="rounded-[30px] bg-white px-5 py-8" style={cardShadow}>
              <Text className="text-base font-extrabold text-red-600">{errorText}</Text>
              <Pressable className="mt-5 rounded-2xl bg-black py-4" onPress={loadOverview}>
                <Text className="text-center text-sm font-extrabold text-white">Újrapróbálom</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View className="overflow-hidden rounded-[32px] bg-white" style={cardShadow}>
                <View className="bg-[#eaf7ff] px-5 pb-5 pt-5">
                  <Text className="text-xs font-extrabold uppercase tracking-[2px] text-[#0b84c6]">
                    Megosztott előfizetés
                  </Text>
                  <Text className="mt-2 text-3xl font-extrabold text-black">
                    {subscription?.name || 'Előfizetés'}
                  </Text>
                  <Text className="mt-2 text-sm font-semibold leading-5 text-[#4f6274]">
                    {acceptedParticipants.length} résztvevő kezeli együtt. A havi részeket 1 koppintással vagy MNB QR-kóddal tudjátok elszámolni.
                  </Text>
                </View>

                <View className="p-5">
                  <View className="flex-row">
                    <SummaryBox
                      label="Saját részed"
                      value={formatCurrencyAmount(subscription?.my_share_price_huf, 'HUF')}
                      highlighted
                    />
                    <View className="w-3" />
                    <SummaryBox
                      label="Havi státusz"
                      value={
                        summary
                          ? `${summary.paidCount}/${summary.totalCount}`
                          : `0/${Math.max(acceptedParticipants.length - 1, 0)}`
                      }
                    />
                  </View>

                  <View className="mt-3 flex-row">
                    <SummaryBox
                      label="Teljes összeg"
                      value={formatCurrencyAmount(subscription?.price_huf, 'HUF')}
                    />
                    <View className="w-3" />
                    <SummaryBox label="Szereped" value={isOwner ? 'Tulajdonos' : 'Résztvevő'} />
                  </View>
                </View>

                {isOwner ? (
                  <Pressable
                    className="mx-5 mb-5 rounded-2xl bg-black px-4 py-4"
                    disabled={inviteLoading}
                    onPress={loadInviteLink}
                  >
                    <Text className="text-center text-sm font-extrabold text-white">
                      QR meghívó megnyitása
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              <MonthlySettlementCard
                periodKey={periodKey}
                settlementData={settlementData}
                loading={settlementLoading}
                actionBusy={settlementBusy}
                isOwner={isOwner}
                currentUserId={profileId}
                onPrevMonth={handlePrevMonth}
                onNextMonth={handleNextMonth}
                onOpenPayoutSetup={() => setPayoutModalOpen(true)}
                onOpenPayModal={(member) => setPayModalMember(member)}
                onQuickMarkPaid={(member) => handleMarkPaid(member, 'other')}
                onConfirmMember={handleConfirmMember}
                onRevertMember={handleRevertMember}
                onRemindMember={handleRemindMember}
              />

              {pendingInvites.length > 0 ? (
                <View className="mt-5 rounded-[28px] bg-white p-5" style={cardShadow}>
                  <Text className="text-sm font-extrabold text-black">Függőben lévő meghívók</Text>
                  <View className="mt-3">
                    {pendingInvites.map((invite) => (
                      <View
                        key={`pending-${invite.user_id}`}
                        className="mb-2 flex-row items-center justify-between rounded-2xl bg-[#f7f8fa] px-4 py-3"
                      >
                        <Text className="text-sm font-bold text-black">
                          {getUserName(invite.user)}
                        </Text>
                        <Text className="text-xs font-extrabold text-neutral-500">Meghívva</Text>
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}

              <View className="mt-6 rounded-[30px] bg-white p-5" style={cardShadow}>
                <View className="flex-row items-center justify-between">
                  <Text className="text-lg font-extrabold text-black">Közös chat</Text>
                  {messagesLoading ? <ActivityIndicator color={COLORS.blue} size="small" /> : null}
                </View>

                <View className="mt-4">
                  {messages.length === 0 ? (
                    <Text className="rounded-2xl bg-[#f7f8fa] px-4 py-4 text-sm font-semibold text-neutral-500">
                      Még nincs üzenet. Írj egy rövid egyeztetést a közös előfizetéshez.
                    </Text>
                  ) : (
                    messages.map((message) => {
                      const isMine = String(message.sender_id) === String(profileId);

                      return (
                        <View
                          key={String(message.id)}
                          className={`mb-3 max-w-[86%] rounded-2xl px-4 py-3 ${
                            isMine ? 'self-end bg-[#0ca9f2]' : 'self-start bg-[#f7f8fa]'
                          }`}
                        >
                          <Text
                            className={`text-xs font-extrabold ${
                              isMine ? 'text-white/80' : 'text-neutral-500'
                            }`}
                          >
                            {getUserName(message.sender)} · {formatTime(message.created_at)}
                          </Text>
                          <Text
                            className={`mt-1 shrink text-sm font-semibold leading-5 ${
                              isMine ? 'text-white' : 'text-black'
                            }`}
                          >
                            {message.body}
                          </Text>
                        </View>
                      );
                    })
                  )}
                </View>

                <View className="mt-4 flex-row items-end rounded-2xl bg-[#f7f8fa] p-2">
                  <TextInput
                    className="max-h-28 flex-1 px-3 py-2 text-sm font-semibold text-black"
                    placeholder="Írj üzenetet..."
                    placeholderTextColor="#9b9ba1"
                    multiline
                    value={messageBody}
                    onChangeText={setMessageBody}
                    onFocus={scrollToEndAfterKeyboard}
                  />
                  <Pressable
                    className={`rounded-xl px-4 py-3 ${
                      messageBody.trim() ? 'bg-black' : 'bg-neutral-300'
                    }`}
                    disabled={!messageBody.trim() || saving}
                    onPress={sendMessage}
                  >
                    <Text className="text-xs font-extrabold text-white">Küldés</Text>
                  </Pressable>
                </View>
              </View>
            </>
          )}
        </AnimatedScreen>
      </ScrollView>

      <PaymentSheetModal
        visible={Boolean(payModalMember)}
        onClose={() => setPayModalMember(null)}
        subscriptionName={subscription?.name}
        periodKey={periodKey}
        amount={payModalMember?.expectedAmount}
        currency={payModalMember?.currency || settlementData?.currency || 'HUF'}
        ownerName={ownerDisplayName}
        payoutInfo={settlementData?.payoutInfo}
        submitting={settlementBusy}
        onMarkPaid={(method) => handleMarkPaid(payModalMember, method)}
      />

      <Modal
        visible={payoutModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setPayoutModalOpen(false)}
      >
        <KeyboardAvoidingView
          className="flex-1 justify-end bg-black/50"
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View
            className="max-h-[88%] rounded-t-[32px] bg-white px-5 pt-5"
            style={[cardShadow, { paddingBottom: Math.max(insets.bottom, 16) + 16 }]}
          >
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <PayoutInfoForm
                standalone
                value={settlementData?.payoutInfo}
                onSaved={handlePayoutSaved}
                onCancel={() => setPayoutModalOpen(false)}
              />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={inviteModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setInviteModalOpen(false)}
      >
        <View
          className="flex-1 justify-end bg-black/45 px-5"
          style={{ paddingBottom: Math.max(insets.bottom, 16) + 16 }}
        >
          <View className="rounded-[32px] bg-white p-5" style={cardShadow}>
            <View className="flex-row items-start justify-between">
              <View className="flex-1 pr-4">
                <Text className="text-xs font-extrabold uppercase tracking-[2px] text-[#0ca9f2]">
                  QR meghívó
                </Text>
                <Text className="mt-2 text-2xl font-extrabold text-black">
                  Csatlakozás közös előfizetéshez
                </Text>
                <Text className="mt-2 text-sm font-semibold leading-5 text-neutral-500">
                  A másik fél olvassa be a QR-t, vagy küldd át neki a linket. Belépés után automatikusan csatlakozhat.
                </Text>
              </View>
              <Pressable
                className="h-11 w-11 items-center justify-center rounded-2xl bg-[#f2f4f7]"
                onPress={() => setInviteModalOpen(false)}
              >
                <Text className="text-lg font-extrabold text-black">×</Text>
              </Pressable>
            </View>

            {inviteLink?.deepLink ? (
              <View className="mt-5 items-center rounded-[28px] bg-[#f7f8fa] p-5">
                <View className="rounded-3xl bg-white p-4">
                  <QRCode
                    value={inviteLink.deepLink}
                    size={228}
                    color="#111111"
                    backgroundColor="#ffffff"
                  />
                </View>
                <Text className="mt-4 text-center text-xs font-bold text-neutral-500">
                  {inviteLink.deepLink}
                </Text>
              </View>
            ) : null}

            <Pressable className="mt-5 rounded-2xl bg-[#0ca9f2] py-4" onPress={shareInviteLink}>
              <Text className="text-center text-sm font-extrabold text-white">Link küldése</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
      <BottomNavigation />
    </KeyboardAvoidingView>
  );
}

const cardShadow = {
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 8 },
  shadowOpacity: 0.07,
  shadowRadius: 16,
  elevation: 4,
};

function SummaryBox({ label, value, highlighted = false }) {
  return (
    <View className={`flex-1 rounded-2xl px-4 py-4 ${highlighted ? 'bg-[#0ca9f2]' : 'bg-[#f3f7fb]'}`}>
      <Text className={`text-xs font-bold ${highlighted ? 'text-white/80' : 'text-[#6c7a89]'}`}>
        {label}
      </Text>
      <Text
        className={`mt-1 text-lg font-extrabold ${highlighted ? 'text-white' : 'text-black'}`}
        numberOfLines={1}
      >
        {value}
      </Text>
    </View>
  );
}

function getStoredUser() {
  try {
    const storedUser = storage.getString('appUser');

    return storedUser ? JSON.parse(storedUser) : null;
  } catch (err) {
    console.log('Failed to parse stored user:', err?.message);
    return null;
  }
}

function getUserName(user) {
  return user?.full_name || user?.username || user?.email || 'Felhasználó';
}

function formatTime(value) {
  const date = parseTimestamp(value);

  if (!date) {
    return '';
  }

  return date.toLocaleTimeString('hu-HU', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function parseTimestamp(value) {
  if (!value) {
    return null;
  }

  if (value._seconds) {
    return new Date(value._seconds * 1000);
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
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

function QrIcon() {
  return (
    <Svg width={19} height={19} viewBox="0 0 24 24" fill="none">
      <Path d="M4 4h6v6H4V4Zm10 0h6v6h-6V4ZM4 14h6v6H4v-6Z" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
      <Path d="M14 14h2v2h-2v-2Zm4 0h2v6h-6v-2h4v-4Z" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
