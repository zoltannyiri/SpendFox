import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  SUBSCRIPTION_TEMPLATES,
  getTemplateLogoUrl,
  normalizeTemplateText,
} from '../../data/subscriptionTemplates';
import {
  CATEGORY_META,
  formatMoney,
  getBillingCycleLabel,
  getCategoryLabel,
} from '../../utils/subscriptionHelpers';

const CATEGORY_FILTER_OPTIONS = [
  { key: 'all', label: 'Összes' },
  ...Object.entries(CATEGORY_META).map(([key, meta]) => ({
    key,
    label: meta.label,
  })),
];

function TemplateLogo({ template, size = 34 }) {
  const [failed, setFailed] = useState(false);
  const logoUrl = getTemplateLogoUrl(template);

  if (logoUrl && !failed) {
    return (
      <View
        className="items-center justify-center overflow-hidden rounded-xl bg-white"
        style={{ width: size, height: size }}
      >
        <Image
          source={{ uri: logoUrl }}
          style={{ width: size - 6, height: size - 6 }}
          resizeMode="contain"
          onError={() => setFailed(true)}
        />
      </View>
    );
  }

  return (
    <View
      className="items-center justify-center rounded-xl bg-[#e8f5fe]"
      style={{ width: size, height: size }}
    >
      <Text className="text-[13px] font-bold text-[#0b8fd8]">
        {String(template?.name || '?')
          .trim()
          .slice(0, 1)
          .toUpperCase()}
      </Text>
    </View>
  );
}

export default function ServiceTemplatePicker({ onSelectTemplate, selectedTemplateId = null }) {
  const insets = useSafeAreaInsets();
  const [modalOpen, setModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');

  const popularTemplates = useMemo(
    () => SUBSCRIPTION_TEMPLATES.filter((template) => template.popular),
    []
  );

  const filteredTemplates = useMemo(() => {
    const normalizedSearch = normalizeTemplateText(searchQuery);

    return SUBSCRIPTION_TEMPLATES.filter((template) => {
      if (selectedCategory !== 'all' && template.category !== selectedCategory) {
        return false;
      }

      if (!normalizedSearch) {
        return true;
      }

      const haystack = [
        template.name,
        getCategoryLabel(template.category),
        ...(template.keywords || []),
      ]
        .map(normalizeTemplateText)
        .join(' ');

      return haystack.includes(normalizedSearch);
    });
  }, [searchQuery, selectedCategory]);

  const handleSelect = (template) => {
    onSelectTemplate?.(template);
    setModalOpen(false);
    setSearchQuery('');
    setSelectedCategory('all');
  };

  return (
    <View className="mb-5 rounded-[28px] bg-white p-4" style={styles.cardShadow}>
      <View className="flex-row items-center justify-between gap-2">
        <View className="flex-1">
          <Text className="text-[15px] font-bold text-[#14171f]">Gyors sablonok</Text>
          <Text className="mt-0.5 text-[11px] text-[#7c8497]">
            1 koppintásos kitöltés · az árak tájékoztató jellegűek és szabadon átírhatók
          </Text>
        </View>

        <Pressable
          onPress={() => setModalOpen(true)}
          className="rounded-full bg-[#e8f5fe] px-3 py-1.5"
        >
          <Text className="text-[12px] font-bold text-[#0b8fd8]">Összes sablon</Text>
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className="mt-3"
        contentContainerStyle={styles.horizontalList}
      >
        {popularTemplates.map((template) => {
          const isSelected = selectedTemplateId === template.id;

          return (
            <Pressable
              key={template.id}
              onPress={() => handleSelect(template)}
              className={`mr-2.5 w-[132px] rounded-2xl border p-2.5 ${
                isSelected
                  ? 'border-[#0ca9f2] bg-[#edf8ff]'
                  : 'border-[#edf0f5] bg-[#f8fafc]'
              }`}
            >
              <View className="flex-row items-center gap-2">
                <TemplateLogo template={template} size={30} />
                <Text
                  numberOfLines={1}
                  className="flex-1 text-[12px] font-bold text-[#151822]"
                >
                  {template.name}
                </Text>
              </View>
              <Text className="mt-2 text-[11px] font-semibold text-[#5f687a]">
                {formatMoney(template.price, template.currency)} /{' '}
                {getBillingCycleLabel(template.billing_cycle).toLowerCase()}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <Modal
        visible={modalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setModalOpen(false)}
      >
        <View className="flex-1 justify-end bg-black/45">
          <View
            className="max-h-[85%] rounded-t-[30px] bg-[#f3f5f8] px-4 pt-4"
            style={{ paddingBottom: Math.max(insets.bottom, 16) + 12 }}
          >
            <View className="mb-3 flex-row items-center justify-between">
              <View className="flex-1">
                <Text className="text-[18px] font-bold text-[#14171f]">
                  Szolgáltatás-sablonok
                </Text>
                <Text className="mt-0.5 text-[12px] text-[#737c90]">
                  Az árak tájékoztató jellegűek, kiválasztás után szabadon módosíthatók.
                </Text>
              </View>
              <Pressable
                onPress={() => setModalOpen(false)}
                className="ml-3 rounded-full bg-white px-3.5 py-2"
              >
                <Text className="text-[12px] font-bold text-[#3f4656]">Bezárás</Text>
              </Pressable>
            </View>

            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Keresés (pl. Netflix, zene, mobil, AI)..."
              placeholderTextColor="#959dad"
              className="rounded-2xl bg-white px-4 py-3 text-[14px] text-[#17191f]"
            />

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              className="mt-3 max-h-10"
              contentContainerStyle={styles.filterRow}
            >
              {CATEGORY_FILTER_OPTIONS.map((option) => {
                const active = selectedCategory === option.key;

                return (
                  <Pressable
                    key={option.key}
                    onPress={() => setSelectedCategory(option.key)}
                    className={`mr-2 rounded-full px-3.5 py-1.5 ${
                      active ? 'bg-[#0ca9f2]' : 'bg-white'
                    }`}
                  >
                    <Text
                      className={`text-[12px] font-bold ${
                        active ? 'text-white' : 'text-[#555e70]'
                      }`}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <FlatList
              data={filteredTemplates}
              keyExtractor={(item) => item.id}
              className="mt-3"
              contentContainerStyle={styles.modalList}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                <View className="items-center rounded-2xl bg-white p-6">
                  <Text className="text-[14px] font-semibold text-[#5b6375]">
                    Nincs a keresésnek megfelelő sablon.
                  </Text>
                </View>
              }
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => handleSelect(item)}
                  className="mb-2.5 flex-row items-center rounded-2xl bg-white p-3.5"
                  style={styles.rowShadow}
                >
                  <TemplateLogo template={item} size={40} />
                  <View className="ml-3 flex-1">
                    <Text className="text-[14px] font-bold text-[#14171f]">{item.name}</Text>
                    <Text className="mt-0.5 text-[12px] text-[#7a8295]">
                      {getCategoryLabel(item.category)} · {getBillingCycleLabel(item.billing_cycle)}
                    </Text>
                  </View>
                  <View className="items-end">
                    <Text className="text-[13px] font-bold text-[#0b8fd8]">
                      {formatMoney(item.price, item.currency)}
                    </Text>
                    <Text className="mt-0.5 text-[10px] font-semibold text-[#8a93a6]">
                      Kiválasztás
                    </Text>
                  </View>
                </Pressable>
              )}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  cardShadow: {
    shadowColor: '#0e1726',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.05,
    shadowRadius: 16,
    elevation: 4,
  },
  rowShadow: {
    shadowColor: '#0e1726',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
  },
  horizontalList: {
    paddingRight: 4,
  },
  filterRow: {
    alignItems: 'center',
    paddingRight: 8,
  },
  modalList: {
    paddingBottom: 12,
  },
});
