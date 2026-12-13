import React from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { formatCurrencyAmount } from '../../utils/paymentHelpers';

const PAYMENT_METHOD_LABELS = {
  revolut: 'Revolut',
  wise: 'Wise',
  bank_transfer: 'Átutalás',
  cash: 'Készpénz',
  other: 'Egyéb',
};

export default function SettlementMemberRow({
  member,
  isOwner,
  isCurrentUser,
  busy = false,
  onOpenPayModal,
  onQuickMarkPaid,
  onConfirm,
  onRevert,
  onRemind,
}) {
  const status = member?.status || 'pending';
  const badge = getStatusBadgeMeta(status);
  const memberName = getMemberName(member);
  const methodLabel = member?.paymentMethod ? PAYMENT_METHOD_LABELS[member.paymentMethod] : '';
  const confirmedDateText = formatShortDate(member?.confirmedAt);
  const markedDateText = formatShortDate(member?.markedPaidAt);
  const remindCooldownText = getRemindCooldownLabel(member);
  const remindDisabled = busy || !member?.canRemind;

  const handleRevertPress = () => {
    Alert.alert(
      'Jóváhagyás visszavonása',
      `Biztosan visszaállítod ${memberName} státuszát függőben állapotra?`,
      [
        { text: 'Mégse', style: 'cancel' },
        {
          text: 'Visszavonás',
          style: 'destructive',
          onPress: () => onRevert?.(member),
        },
      ]
    );
  };

  return (
    <View className="mb-3 rounded-2xl bg-[#f7f8fa] px-4 py-4">
      <View className="flex-row items-start justify-between">
        <View className="flex-1 pr-3">
          <View className="flex-row items-center">
            <View className="mr-2.5 h-8 w-8 items-center justify-center rounded-xl bg-[#e3f4ff]">
              <Text className="text-xs font-extrabold text-[#19386e]">
                {memberName.charAt(0).toUpperCase()}
              </Text>
            </View>
            <View className="flex-1">
              <Text className="text-sm font-extrabold text-black" numberOfLines={1}>
                {memberName}
                {isCurrentUser ? ' (Te)' : ''}
              </Text>
              <View className="mt-1 flex-row flex-wrap items-center">
                <View className={`rounded-full px-2.5 py-0.5 ${badge.bgClass}`}>
                  <Text className={`text-[11px] font-extrabold ${badge.textClass}`}>
                    {badge.label}
                  </Text>
                </View>
                {!!methodLabel && (
                  <Text className="ml-2 text-[11px] font-bold text-neutral-500">
                    {methodLabel}
                  </Text>
                )}
              </View>
            </View>
          </View>
        </View>

        <View className="items-end">
          <Text className="text-sm font-extrabold text-black">
            {formatCurrencyAmount(member?.expectedAmount, member?.currency)}
          </Text>
          {status === 'confirmed' && confirmedDateText ? (
            <Text className="mt-1 text-[11px] font-bold text-emerald-600">
              ✓ {confirmedDateText}
            </Text>
          ) : status === 'marked_paid' && markedDateText ? (
            <Text className="mt-1 text-[11px] font-bold text-[#0b84c6]">
              Jelezve: {markedDateText}
            </Text>
          ) : null}
        </View>
      </View>

      {isOwner ? (
        <View className="mt-3">
          {status === 'marked_paid' ? (
            <View className="flex-row">
              <Pressable
                className={`mr-2 flex-1 rounded-xl py-2.5 ${
                  busy ? 'bg-emerald-300' : 'bg-emerald-500'
                }`}
                disabled={busy}
                onPress={() => onConfirm?.(member)}
              >
                <Text className="text-center text-xs font-extrabold text-white">
                  Jóváhagyás
                </Text>
              </Pressable>
              <Pressable
                className="flex-1 rounded-xl bg-white py-2.5"
                disabled={busy}
                onPress={() => onRevert?.(member)}
              >
                <Text className="text-center text-xs font-extrabold text-neutral-700">
                  Visszautasítás
                </Text>
              </Pressable>
            </View>
          ) : null}

          {status === 'pending' ? (
            <View className="flex-row">
              <Pressable
                className={`mr-2 flex-1 rounded-xl py-2.5 ${
                  remindDisabled ? 'bg-neutral-200' : 'bg-white'
                }`}
                disabled={remindDisabled}
                onPress={() => onRemind?.(member)}
              >
                <Text
                  className={`text-center text-xs font-extrabold ${
                    remindDisabled ? 'text-neutral-500' : 'text-[#19386e]'
                  }`}
                >
                  {remindCooldownText || 'Emlékeztető'}
                </Text>
              </Pressable>
              <Pressable
                className={`flex-1 rounded-xl py-2.5 ${
                  busy ? 'bg-neutral-400' : 'bg-black'
                }`}
                disabled={busy}
                onPress={() => onConfirm?.(member, 'cash')}
              >
                <Text className="text-center text-xs font-extrabold text-white">
                  Kifizetve
                </Text>
              </Pressable>
            </View>
          ) : null}

          {status === 'confirmed' ? (
            <View className="flex-row items-center justify-between pt-1">
              <Text className="text-xs font-bold text-emerald-700">
                ✓ Beérkezett{confirmedDateText ? ` · ${confirmedDateText}` : ''}
              </Text>
              <Pressable disabled={busy} onPress={handleRevertPress}>
                <Text className="text-xs font-extrabold text-neutral-400 underline">
                  Visszavonás
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      {!isOwner && isCurrentUser ? (
        <View className="mt-3">
          {status === 'pending' ? (
            <View className="flex-row">
              <Pressable
                className={`mr-2 flex-1 rounded-xl py-3 ${
                  busy ? 'bg-[#7cd2fa]' : 'bg-[#0ca9f2]'
                }`}
                disabled={busy}
                onPress={() => onOpenPayModal?.(member)}
              >
                <Text className="text-center text-xs font-extrabold text-white">
                  Fizetés
                </Text>
              </Pressable>
              <Pressable
                className="flex-1 rounded-xl bg-white py-3"
                disabled={busy}
                onPress={() => onQuickMarkPaid?.(member)}
              >
                <Text className="text-center text-xs font-extrabold text-black">
                  Elutaltam
                </Text>
              </Pressable>
            </View>
          ) : null}

          {status === 'marked_paid' ? (
            <View className="rounded-xl bg-[#eaf7ff] px-3 py-2.5">
              <Text className="text-center text-xs font-extrabold text-[#0b84c6]">
                Jóváhagyásra vár a tulajdonostól
              </Text>
            </View>
          ) : null}

          {status === 'confirmed' ? (
            <View className="rounded-xl bg-emerald-50 px-3 py-2.5">
              <Text className="text-center text-xs font-extrabold text-emerald-700">
                ✓ Rendezve{confirmedDateText ? ` · ${confirmedDateText}` : ''}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function getStatusBadgeMeta(status) {
  if (status === 'confirmed') {
    return {
      label: 'Kifizetve',
      bgClass: 'bg-emerald-100',
      textClass: 'text-emerald-700',
    };
  }

  if (status === 'marked_paid') {
    return {
      label: 'Jóváhagyásra vár',
      bgClass: 'bg-sky-100',
      textClass: 'text-sky-700',
    };
  }

  return {
    label: 'Függőben',
    bgClass: 'bg-amber-100',
    textClass: 'text-amber-700',
  };
}

function getMemberName(member) {
  return (
    member?.user?.full_name ||
    member?.user?.username ||
    member?.user?.email ||
    'Résztvevő'
  );
}

function formatShortDate(value) {
  if (!value) {
    return '';
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return '';
  }

  return date.toLocaleDateString('hu-HU', {
    month: 'short',
    day: 'numeric',
  });
}

function getRemindCooldownLabel(member) {
  if (!member?.nextRemindAt || member?.canRemind) {
    return '';
  }

  const diffMs = new Date(member.nextRemindAt).getTime() - Date.now();

  if (Number.isNaN(diffMs) || diffMs <= 0) {
    return '';
  }

  const hoursLeft = Math.max(1, Math.ceil(diffMs / (60 * 60 * 1000)));

  return `Emlékeztetve (${hoursLeft}ó)`;
}
