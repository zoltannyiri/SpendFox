import React from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import {
  computeBudgetProgress,
  formatDateShort,
  formatMoney,
} from '../../utils/subscriptionHelpers';

export default function SpendingHeroCard({
  summary,
  nextAction,
  monthlyBudgetHuf = null,
  onPressBudget = null,
}) {
  const hasShared = Boolean(summary?.hasSharedSubscriptions);
  const incomingMonthly = Number(summary?.incomingMonthlyTotal) || 0;
  const sharedSavingsYearly = Number(summary?.sharedSavingsYearly) || 0;
  const budgetProgress = computeBudgetProgress(summary?.netMonthlyTotal, monthlyBudgetHuf);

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

      {budgetProgress ? (
        <BudgetProgressBlock progress={budgetProgress} onPress={onPressBudget} />
      ) : null}
    </View>
  );
}

function BudgetProgressBlock({ progress, onPress }) {
  const isExceeded = progress.status === 'exceeded';
  const isWarning = progress.status === 'warning';

  const badgeClass = isExceeded
    ? 'bg-red-100'
    : isWarning
      ? 'bg-amber-100'
      : 'bg-white/20';
  const badgeTextClass = isExceeded
    ? 'text-red-700'
    : isWarning
      ? 'text-amber-800'
      : 'text-white';
  const barColor = isExceeded ? '#f87171' : isWarning ? '#fbbf24' : '#ffffff';

  const content = (
    <View className="mt-4 rounded-2xl bg-white/15 px-4 py-3">
      <View className="flex-row items-center justify-between">
        <Text className="text-xs font-extrabold text-white">Havi keret</Text>
        <View className={`rounded-full px-2.5 py-0.5 ${badgeClass}`}>
          <Text className={`text-[11px] font-extrabold ${badgeTextClass}`}>
            {progress.rawPercent}%
          </Text>
        </View>
      </View>

      <View className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-white/20">
        <View
          className="h-2.5 rounded-full"
          style={{
            width: `${Math.max(progress.clampedPercent, progress.spentHuf > 0 ? 4 : 0)}%`,
            backgroundColor: barColor,
          }}
        />
      </View>

      <Text className="mt-2 text-[11px] font-semibold text-white/90">
        {isExceeded
          ? `Túllépés: +${formatMoney(progress.overByHuf)} · Keret: ${formatMoney(progress.budgetHuf)}`
          : `Még ${formatMoney(progress.remainingHuf)} maradt a(z) ${formatMoney(progress.budgetHuf)} keretből`}
      </Text>
    </View>
  );

  if (onPress) {
    return (
      <Pressable style={({ pressed }) => [pressed && { opacity: 0.88 }]} onPress={onPress}>
        {content}
      </Pressable>
    );
  }

  return content;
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
