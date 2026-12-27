import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { formatCacheUpdatedAt } from '../../utils/offlineCache';

export default function OfflineStatusBanner({
  visible,
  updatedAt = null,
  onRetry,
  retrying = false,
  className = '',
}) {
  if (!visible) {
    return null;
  }

  const updatedLabel = formatCacheUpdatedAt(updatedAt);

  return (
    <View
      className={`flex-row items-center justify-between rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 ${className}`}
    >
      <View className="flex-1 pr-3">
        <Text className="text-xs font-extrabold text-amber-900">
          Offline mód – mentett adatok
        </Text>
        {!!updatedLabel && (
          <Text className="mt-0.5 text-[11px] font-semibold text-amber-700">
            Utolsó frissítés: {updatedLabel}
          </Text>
        )}
      </View>

      {onRetry ? (
        <Pressable
          className="min-w-[60px] items-center justify-center rounded-xl border border-amber-300 bg-white px-3 py-2"
          style={({ pressed }) => [pressed && { opacity: 0.8 }]}
          disabled={retrying}
          onPress={onRetry}
        >
          {retrying ? (
            <ActivityIndicator size="small" color="#b45309" />
          ) : (
            <Text className="text-xs font-extrabold text-amber-900">Újra</Text>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}
