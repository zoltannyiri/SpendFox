import React from 'react';
import { Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { formatDateShort, formatMoney } from '../../utils/subscriptionHelpers';

export default function SpendingHeroCard({ summary, nextAction }) {
  const hasShared = Boolean(summary?.hasSharedSubscriptions);
  const incomingMonthly = Number(summary?.incomingMonthlyTotal) || 0;
  const sharedSavingsYearly = Number(summary?.sharedSavingsYearly) || 0;

  return (
    <View className="mt-5 rounded-[30px] bg-[#0ca9f2] px-5 py-5" style={blueShadow}>
      <View className="flex-row items-start justify-between">
        <View className="flex-1 pr-4">
          <Text className="text-sm font-bold text-white/80">
            {hasShared ? 'Havi nettó költséged' : 'Havi kiadás'}
          </Text>
          <Text className="mt-1 text-4xl font-extrabold text-white">
            {formatMoney(summary?.netMonthlyTotal)}
          </Text>
          <Text className="mt-2 text-xs font-semibold text-white/75">
            {hasShared
              ? 'A saját részed az aktív előfizetésekből.'
              : 'Aktív előfizetések becsült havi összege.'}
          </Text>
        </View>
        <View className="h-14 w-14 items-center justify-center rounded-2xl bg-white/15">
          <WalletIcon />
        </View>
      </View>

      {hasShared && incomingMonthly > 0 ? (
        <View className="mt-4 flex-row rounded-2xl bg-white/15 px-4 py-3">
          <View className="flex-1 pr-3">
            <Text className="text-[11px] font-bold text-white/75">Tőled levonva</Text>
            <Text className="mt-0.5 text-base font-extrabold text-white" numberOfLines={1}>
              {formatMoney(summary?.grossMonthlyTotal)}
            </Text>
          </View>
          <View className="w-[1px] bg-white/25" />
          <View className="flex-1 pl-3">
            <Text className="text-[11px] font-bold text-white/75">Tagoktól visszajár</Text>
            <Text className="mt-0.5 text-base font-extrabold text-[#d1fae5]" numberOfLines={1}>
              +{formatMoney(incomingMonthly)}
            </Text>
          </View>
        </View>
      ) : null}

      <View className="mt-4 flex-row">
        <SummaryPill label="Éves becslés" value={formatMoney(summary?.netYearlyTotal)} />
        <View className="w-3" />
        {hasShared && sharedSavingsYearly > 0 ? (
          <SummaryPill
            label="Éves megtakarítás"
            value={formatMoney(sharedSavingsYearly)}
          />
        ) : (
          <SummaryPill
            label={nextAction?.type === 'trial' ? 'Trial vége' : 'Következő'}
            value={nextAction ? formatDateShort(nextAction.date) : '-'}
          />
        )}
      </View>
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

function WalletIcon() {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
      <Rect x="3" y="6" width="18" height="13" rx="3" stroke="#fff" strokeWidth="1.9" />
      <Path d="M16 12.5h5" stroke="#fff" strokeLinecap="round" strokeWidth="1.9" />
    </Svg>
  );
}

const blueShadow = {
  shadowColor: '#0ca9f2',
  shadowOffset: { width: 0, height: 12 },
  shadowOpacity: 0.2,
  shadowRadius: 20,
  elevation: 5,
};
