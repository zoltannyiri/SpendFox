import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  computePriceHistoryStats,
  formatDateIso,
  formatMoney,
} from '../../utils/subscriptionHelpers';

export default function PriceHistoryCard({ priceHistory }) {
  const stats = useMemo(() => computePriceHistoryStats(priceHistory), [priceHistory]);

  if (!stats) {
    return null;
  }

  const isIncrease = stats.percentChange > 0;
  const isDecrease = stats.percentChange < 0;

  const badgeBg = isIncrease
    ? 'bg-[#fee2e2]'
    : isDecrease
      ? 'bg-[#dcfce7]'
      : 'bg-[#edf0f5]';
  const badgeText = isIncrease
    ? 'text-[#b91c1c]'
    : isDecrease
      ? 'text-[#15803d]'
      : 'text-[#555d6e]';
  const badgeLabel = isIncrease
    ? `+${stats.percentChange}% drágulás`
    : isDecrease
      ? `${stats.percentChange}% olcsóbb`
      : 'Változatlan ár';

  return (
    <View className="mt-4 rounded-[30px] bg-white p-5" style={styles.cardShadow}>
      <View className="flex-row items-center justify-between gap-2">
        <View className="flex-1">
          <Text className="text-[16px] font-bold text-[#14171f]">Ártörténet</Text>
          <Text className="mt-0.5 text-[12px] text-[#7a8295]">
            {stats.entriesNewestFirst.length} rögzített árszint (HUF alapon)
          </Text>
        </View>
        <View className={`rounded-full px-3 py-1.5 ${badgeBg}`}>
          <Text className={`text-[12px] font-bold ${badgeText}`}>{badgeLabel}</Text>
        </View>
      </View>

      <View className="mt-4">
        {stats.entriesNewestFirst.map((entry, index) => {
          const hasDelta = !entry.isInitial && entry.deltaHuf !== null;
          const deltaPositive = hasDelta && entry.deltaHuf > 0;
          const deltaNegative = hasDelta && entry.deltaHuf < 0;
          const deltaLabel = entry.isInitial
            ? 'Kezdeti ár'
            : deltaPositive
              ? `+${formatMoney(entry.deltaHuf, 'HUF')}`
              : deltaNegative
                ? `-${formatMoney(Math.abs(entry.deltaHuf), 'HUF')}`
                : '0 Ft';

          return (
            <View
              key={`${entry.changed_at || index}-${index}`}
              className={`flex-row items-center justify-between rounded-2xl bg-[#f7f9fc] px-3.5 py-3 ${
                index > 0 ? 'mt-2' : ''
              }`}
            >
              <View className="flex-1 pr-3">
                <Text className="text-[14px] font-bold text-[#151822]">
                  {formatMoney(entry.price, entry.currency)}
                  {entry.currency !== 'HUF' ? ` (${formatMoney(entry.price_huf, 'HUF')})` : ''}
                </Text>
                <Text className="mt-0.5 text-[12px] text-[#7a8295]">
                  {formatDateIso(entry.changed_at) || '-'}
                </Text>
              </View>

              <Text
                className={`text-[12px] font-bold ${
                  deltaPositive
                    ? 'text-[#dc2626]'
                    : deltaNegative
                      ? 'text-[#15803d]'
                      : 'text-[#6c7486]'
                }`}
              >
                {deltaLabel}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cardShadow: {
    shadowColor: '#0e1726',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.05,
    shadowRadius: 18,
    elevation: 4,
  },
});
