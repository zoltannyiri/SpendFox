import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import SettlementMemberRow from './SettlementMemberRow';
import {
  comparePeriodKeys,
  formatCurrencyAmount,
  formatPeriodLabel,
  getCurrentPeriodKey,
} from '../../utils/paymentHelpers';

export default function MonthlySettlementCard({
  periodKey,
  settlementData,
  loading = false,
  actionBusy = false,
  isOwner = false,
  currentUserId,
  onPrevMonth,
  onNextMonth,
  onOpenPayoutSetup,
  onOpenPayModal,
  onQuickMarkPaid,
  onConfirmMember,
  onRevertMember,
  onRemindMember,
}) {
  const currentPeriodKey = getCurrentPeriodKey();
  const canGoNext = comparePeriodKeys(periodKey, currentPeriodKey) < 0;
  const summary = settlementData?.summary || {
    totalExpected: 0,
    totalConfirmed: 0,
    paidCount: 0,
    totalCount: 0,
    currency: 'HUF',
  };
  const members = settlementData?.members || [];
  const hasPayoutInfo = Boolean(settlementData?.hasPayoutInfo);
  const progressRatio =
    summary.totalCount > 0 ? Math.min(summary.paidCount / summary.totalCount, 1) : 0;
  const progressPercent = Math.round(progressRatio * 100);

  return (
    <View className="mt-6 rounded-[30px] bg-white p-5" style={cardShadow}>
      <View className="flex-row items-center justify-between">
        <View className="flex-1 pr-3">
          <Text className="text-lg font-extrabold text-black">Havi elszámolás</Text>
          <Text className="mt-1 text-xs font-semibold text-neutral-500">
            Kövesd hónapról hónapra, ki rendezte a részét.
          </Text>
        </View>
        {loading ? <ActivityIndicator color="#0ca9f2" size="small" /> : null}
      </View>

      <View className="mt-4 flex-row items-center justify-between rounded-2xl bg-[#f3f5f8] p-1.5">
        <Pressable
          className="h-10 w-10 items-center justify-center rounded-xl bg-white"
          disabled={loading}
          onPress={onPrevMonth}
        >
          <Text className="text-sm font-extrabold text-black">◀</Text>
        </Pressable>

        <Text className="text-sm font-extrabold capitalize text-black">
          {formatPeriodLabel(periodKey)}
        </Text>

        <Pressable
          className={`h-10 w-10 items-center justify-center rounded-xl ${
            canGoNext ? 'bg-white' : 'bg-transparent'
          }`}
          disabled={loading || !canGoNext}
          onPress={onNextMonth}
        >
          <Text
            className={`text-sm font-extrabold ${
              canGoNext ? 'text-black' : 'text-neutral-300'
            }`}
          >
            ▶
          </Text>
        </Pressable>
      </View>

      {isOwner && !loading && settlementData && !hasPayoutInfo ? (
        <Pressable
          className="mt-4 rounded-2xl border border-[#bde6fc] bg-[#eef8ff] px-4 py-3.5"
          onPress={onOpenPayoutSetup}
        >
          <Text className="text-xs font-extrabold text-[#0b84c6]">
            Fizetési adatok beállítása
          </Text>
          <Text className="mt-1 text-xs font-semibold leading-4 text-[#3a556a]">
            Add meg a Revolutod vagy számlaszámod, hogy a tagok 1 koppintással tudjanak utalni.
          </Text>
        </Pressable>
      ) : null}

      <View className="mt-4 rounded-2xl bg-[#f7f8fa] px-4 py-3.5">
        <View className="flex-row items-center justify-between">
          <Text className="text-xs font-extrabold text-black">
            {summary.paidCount} / {summary.totalCount} kifizetve
          </Text>
          <Text className="text-xs font-extrabold text-[#0b84c6]">
            {formatCurrencyAmount(summary.totalConfirmed, summary.currency)} /{' '}
            {formatCurrencyAmount(summary.totalExpected, summary.currency)} beérkezett
          </Text>
        </View>
        <View className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-neutral-200">
          <View
            className={`h-full rounded-full ${
              progressPercent >= 100 && summary.totalCount > 0
                ? 'bg-emerald-500'
                : 'bg-[#0ca9f2]'
            }`}
            style={{ width: `${progressPercent}%` }}
          />
        </View>
      </View>

      <View className="mt-4">
        {loading && members.length === 0 ? (
          <View className="items-center py-6">
            <ActivityIndicator color="#0ca9f2" />
            <Text className="mt-2 text-xs font-bold text-neutral-500">
              Elszámolás betöltése...
            </Text>
          </View>
        ) : members.length === 0 ? (
          <View className="rounded-2xl bg-[#f7f8fa] px-4 py-5">
            <Text className="text-center text-sm font-semibold text-neutral-500">
              Még nincs elfogadott résztvevő ebben a megosztásban. Hívd meg a tagokat a QR meghívóval!
            </Text>
          </View>
        ) : (
          members.map((member) => (
            <SettlementMemberRow
              key={`${periodKey}-${member.memberId}`}
              member={member}
              isOwner={isOwner}
              isCurrentUser={String(member.memberId) === String(currentUserId)}
              busy={actionBusy}
              onOpenPayModal={onOpenPayModal}
              onQuickMarkPaid={onQuickMarkPaid}
              onConfirm={onConfirmMember}
              onRevert={onRevertMember}
              onRemind={onRemindMember}
            />
          ))
        )}
      </View>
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
