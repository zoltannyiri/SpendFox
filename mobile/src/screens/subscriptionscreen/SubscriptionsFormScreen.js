import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import axios from 'axios';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Dropdown } from 'react-native-element-dropdown';
import DateTimePicker from '@react-native-community/datetimepicker';
import BottomNavigation, { getBottomNavScrollPadding } from '../../components/layout/BottomNavigation';
import CurvedHeader, { HeaderIconButton } from '../../components/layout/CurvedHeader';
import AnimatedScreen from '../../components/layout/AnimatedScreen';
import ServiceTemplatePicker from '../../components/subscription/ServiceTemplatePicker';
import { findDefaultCancelUrl } from '../../data/subscriptionTemplates';
import useKeyboardSafeScroll from '../../hooks/useKeyboardSafeScroll';
import {
  formatDateIso,
  getNextBillingDate,
  parseDateValue,
  startOfDay,
} from '../../utils/subscriptionHelpers';

const BILLING_CYCLES = [
  { label: 'Havi', value: 'monthly' },
  { label: 'Éves', value: 'yearly' },
  { label: 'Heti', value: 'weekly' },
];

export default function SubscriptionsFormScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const insets = useSafeAreaInsets();
  const editingSubscription = route.params?.subscription || null;
  const isEditMode = Boolean(editingSubscription?.id);

  const [currencies, setCurrencies] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState(null);
  const [name, setName] = useState(editingSubscription?.name || '');
  const [price, setPrice] = useState(
    editingSubscription?.price === undefined ? '' : String(editingSubscription.price)
  );
  const [currency, setCurrency] = useState(editingSubscription?.currency || 'HUF');
  const [billingCycle, setBillingCycle] = useState(
    editingSubscription?.billing_cycle || 'monthly'
  );
  const [category, setCategory] = useState(editingSubscription?.category || 'other');
  const [startDate, setStartDate] = useState(
    formatDateIso(editingSubscription?.start_date || editingSubscription?.next_billing_date || '')
  );
  const [showStartDatePicker, setShowStartDatePicker] = useState(false);
  const [nextBillingDate, setNextBillingDate] = useState(() =>
    resolveInitialNextBillingDate(editingSubscription)
  );
  const [showNextBillingDatePicker, setShowNextBillingDatePicker] = useState(false);
  const [trialEnabled, setTrialEnabled] = useState(editingSubscription?.trial_enabled ?? false);
  const [trialEndDate, setTrialEndDate] = useState(
    formatDateIso(editingSubscription?.trial_end_date || '')
  );
  const [showTrialDatePicker, setShowTrialDatePicker] = useState(false);
  const [cancelUrl, setCancelUrl] = useState(editingSubscription?.cancel_url || '');
  const [isActive, setIsActive] = useState(editingSubscription?.is_active ?? true);
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState('');

  const {
    scrollRef,
    contentContainerStyle,
    scrollToEndAfterKeyboard,
  } = useKeyboardSafeScroll({
    defaultBottomPadding: getBottomNavScrollPadding(insets.bottom),
    keyboardBottomPadding: Math.max(insets.bottom, 20) + 320,
    includeBottomInset: false,
  });

  const suggestedCancelUrl = useMemo(() => findDefaultCancelUrl(name), [name]);

  useEffect(() => {
    const loadDictionaries = async () => {
      try {
        const [currencyResponse, categoryResponse] = await Promise.all([
          axios.get('/dictionary/currency'),
          axios.get('/dictionary/subscription-category'),
        ]);
        const currencyItems = currencyResponse.data?.data || [];
        const categoryItems = categoryResponse.data?.data || [];

        setCurrencies(currencyItems);
        setCategories(categoryItems);
        setCurrency((currentCurrency) => currentCurrency || currencyItems[0]?.code || 'HUF');
        setCategory((currentCategory) => currentCategory || categoryItems[0]?.code || 'other');
      } catch (err) {
        console.log('Failed to load dictionaries:', err?.response?.data || err?.message);
      }
    };

    loadDictionaries();
  }, []);

  const handleSelectTemplate = (template) => {
    if (!template) {
      return;
    }

    setSelectedTemplateId(template.id);
    setName(template.name || '');
    setPrice(template.price !== undefined ? String(template.price) : '');
    setCurrency(template.currency || 'HUF');
    setCategory(template.category || 'other');
    setBillingCycle(template.billing_cycle || 'monthly');
    setCancelUrl(template.cancel_url || '');
    setStartDate((current) => (current.trim() ? current : formatDateIso(new Date())));
    setErrorText('');
  };

  const handleDeleteSubscription = () => {
    Alert.alert(
      'Előfizetés törlése',
      'Biztosan törölni szeretnéd ezt az előfizetést?',
      [
        { text: 'Mégse', style: 'cancel' },
        {
          text: 'Törlés',
          style: 'destructive',
          onPress: deleteSubscription,
        },
      ]
    );
  };

  const deleteSubscription = async () => {
    try {
      setSaving(true);
      await axios.delete(`/subscriptions/${editingSubscription.id}`);
      navigation.goBack();
    } catch (err) {
      console.log('Failed to delete subscription:', err?.response?.data || err?.message);
      setErrorText('Nem sikerült törölni az előfizetést.');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    const trimmedName = name.trim();
    const normalizedPriceText = price.trim().replace(',', '.');
    const parsedPrice = Number(normalizedPriceText);
    const trimmedCancelUrl = cancelUrl.trim();
    const normalizedStartDate = startDate.trim();

    if (!trimmedName) {
      setErrorText('Add meg az előfizetés nevét.');
      return;
    }

    if (!normalizedPriceText || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setErrorText('Adj meg érvényes árat.');
      return;
    }

    if (
      trimmedCancelUrl &&
      !/^https?:\/\//i.test(trimmedCancelUrl)
    ) {
      setErrorText('A lemondási link https:// kezdetű legyen.');
      return;
    }

    if (!normalizedStartDate) {
      setErrorText('Add meg a kezdő napot.');
      return;
    }

    if (trialEnabled && !trialEndDate.trim()) {
      setErrorText('Add meg a próbaidő végét.');
      return;
    }

    try {
      setSaving(true);
      setErrorText('');

      const payload = {
        name: trimmedName,
        price: parsedPrice,
        currency,
        category,
        billing_cycle: billingCycle,
        start_date: normalizedStartDate,
        next_billing_date: !trialEnabled && nextBillingDate.trim()
          ? nextBillingDate.trim()
          : undefined,
        trial_enabled: trialEnabled,
        trial_end_date: trialEnabled ? trialEndDate.trim() || null : null,
        cancel_url: trimmedCancelUrl || null,
        is_shared: editingSubscription?.is_shared || false,
        is_active: isActive,
      };

      if (isEditMode) {
        await axios.patch(`/subscriptions/${editingSubscription.id}`, payload);
      } else {
        await axios.post('/subscriptions', payload);
      }

      navigation.goBack();
    } catch (err) {
      console.log('Failed to save subscription:', err?.response?.data || err?.message);
      setErrorText(err?.response?.data?.error || 'Nem sikerült menteni az előfizetést.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-[#f3f5f8]"
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={0}
    >
      <StatusBar barStyle="light-content" backgroundColor="#19386e" />

      <ScrollView
        ref={scrollRef}
        className="flex-1"
        contentContainerStyle={contentContainerStyle}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <CurvedHeader
          title={isEditMode ? 'Előfizetés szerkesztése' : 'Új előfizetés'}
          subtitle="Szolgáltatás, ár és számlázási ciklus"
          left={
            <HeaderIconButton onPress={() => navigation.goBack()}>
              <BackIcon />
            </HeaderIconButton>
          }
          compact
        />

        <AnimatedScreen className="-mt-10 px-5">
          {!isEditMode ? (
            <ServiceTemplatePicker
              onSelectTemplate={handleSelectTemplate}
              selectedTemplateId={selectedTemplateId}
            />
          ) : null}

          {!!errorText && (
            <View className="mb-4 rounded-2xl bg-red-50 px-4 py-3">
              <Text className="text-sm font-bold text-red-600">{errorText}</Text>
            </View>
          )}

          <View className="rounded-[28px] bg-white p-4" style={cardShadow}>
            <FieldLabel label="Név" />
            <TextInput
              className="h-14 rounded-2xl bg-[#f7f8fa] px-4 text-base font-semibold text-black"
              placeholder="Netflix, Spotify, YouTube..."
              placeholderTextColor="#9b9ba1"
              value={name}
              onChangeText={setName}
              returnKeyType="next"
            />

            <View className="mt-5 flex-row">
              <View className="mr-3 flex-1">
                <FieldLabel label="Ár" />
                <TextInput
                  className="h-14 rounded-2xl bg-[#f7f8fa] px-4 text-base font-semibold text-black"
                  placeholder="3990"
                  placeholderTextColor="#9b9ba1"
                  keyboardType="decimal-pad"
                  value={price}
                  onChangeText={setPrice}
                  returnKeyType="done"
                />
              </View>

              <View className="w-28">
                <FieldLabel label="Deviza" />
                <Dropdown
                  data={currencies.map((c) => ({ label: c.code, value: c.code }))}
                  labelField="label"
                  valueField="value"
                  value={currency}
                  onChange={(item) => setCurrency(item.value)}
                  style={styles.dropdown}
                  selectedTextStyle={styles.dropdownText}
                  itemTextStyle={styles.dropdownItemText}
                  placeholderStyle={styles.dropdownText}
                />
              </View>
            </View>

            <View className="mt-5">
              <FieldLabel label="Kategória" />
              <Dropdown
                data={categories.map((item) => ({
                  label: item.name || item.code,
                  value: item.code,
                }))}
                labelField="label"
                valueField="value"
                value={category}
                onChange={(item) => setCategory(item.value)}
                style={styles.dropdown}
                selectedTextStyle={styles.dropdownText}
                itemTextStyle={styles.dropdownItemText}
                placeholder="Válassz kategóriát"
                placeholderStyle={styles.dropdownText}
              />
            </View>

            <View className="mt-5">
              <FieldLabel label="Számlázási ciklus" />
              <View className="flex-row rounded-2xl bg-[#f7f8fa] p-1">
                {BILLING_CYCLES.map((item) => {
                  const active = item.value === billingCycle;

                  return (
                    <Pressable
                      key={item.value}
                      className={`h-12 flex-1 items-center justify-center rounded-xl ${
                        active ? 'bg-[#0ca9f2]' : ''
                      }`}
                      onPress={() => setBillingCycle(item.value)}
                    >
                      <Text
                        className={`text-sm font-extrabold ${
                          active ? 'text-white' : 'text-neutral-500'
                        }`}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View className="mt-5">
              <FieldLabel label="Kezdő nap" />
              <Pressable
                className="h-14 justify-center rounded-2xl bg-[#f7f8fa] px-4"
                onPress={() => {
                  setShowStartDatePicker(true);
                  scrollToEndAfterKeyboard();
                }}
              >
                <Text className="text-base font-semibold text-black">
                  {startDate || 'Válassz dátumot'}
                </Text>
              </Pressable>

              {showStartDatePicker ? (
                <View className="mt-2 overflow-hidden rounded-2xl bg-white">
                  <DateTimePicker
                    display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                    mode="date"
                    value={parseDateValue(startDate) || new Date()}
                    onChange={(event, selectedDate) => {
                      if (Platform.OS === 'android') {
                        setShowStartDatePicker(false);
                      }

                      if (selectedDate) {
                        setStartDate(formatDateIso(selectedDate));
                      }
                    }}
                  />
                  {Platform.OS === 'ios' ? (
                    <Pressable
                      className="h-12 items-center justify-center border-t border-neutral-100"
                      onPress={() => setShowStartDatePicker(false)}
                    >
                      <Text className="text-sm font-extrabold text-[#0ca9f2]">Kész</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </View>

            {!trialEnabled ? (
              <View className="mt-5">
                <FieldLabel label="Következő fizetés" />
                <Pressable
                  className="h-14 justify-center rounded-2xl bg-[#f7f8fa] px-4"
                  onPress={() => {
                    setShowNextBillingDatePicker(true);
                    scrollToEndAfterKeyboard();
                  }}
                >
                  <Text className="text-base font-semibold text-black">
                    {nextBillingDate || 'Automatikus számítás'}
                  </Text>
                </Pressable>
                <Text className="mt-2 text-xs font-semibold leading-4 text-neutral-500">
                  Csak akkor módosítsd, ha a tényleges fizetési dátum elcsúszott.
                </Text>
                {!!nextBillingDate && (
                  <Pressable className="mt-2 self-start" onPress={() => setNextBillingDate('')}>
                    <Text className="text-xs font-extrabold text-[#0ca9f2]">
                      Automatikusra állítás
                    </Text>
                  </Pressable>
                )}

                {showNextBillingDatePicker ? (
                  <View className="mt-2 overflow-hidden rounded-2xl bg-white">
                    <DateTimePicker
                      display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                      mode="date"
                      value={parseDateValue(nextBillingDate) || parseDateValue(startDate) || new Date()}
                      onChange={(event, selectedDate) => {
                        if (Platform.OS === 'android') {
                          setShowNextBillingDatePicker(false);
                        }

                        if (selectedDate) {
                          setNextBillingDate(formatDateIso(selectedDate));
                        }
                      }}
                    />
                    {Platform.OS === 'ios' ? (
                      <Pressable
                        className="h-12 items-center justify-center border-t border-neutral-100"
                        onPress={() => setShowNextBillingDatePicker(false)}
                      >
                        <Text className="text-sm font-extrabold text-[#0ca9f2]">Kész</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
              </View>
            ) : null}

            <View className="mt-5 rounded-2xl bg-[#f7f8fa] p-4">
              <View className="flex-row items-center justify-between">
                <View className="mr-4 flex-1">
                  <Text className="text-sm font-extrabold text-black">Próbaidő figyelés</Text>
                  <Text className="mt-1 text-xs font-semibold leading-4 text-neutral-500">
                    Szólunk a trial lejárata előtt is.
                  </Text>
                </View>
                <Pressable
                  className={
                    trialEnabled
                      ? 'h-10 w-20 items-center justify-center rounded-full bg-[#0ca9f2]'
                      : 'h-10 w-20 items-center justify-center rounded-full bg-white'
                  }
                  onPress={() => setTrialEnabled((current) => !current)}
                >
                  <Text
                    className={
                      trialEnabled
                        ? 'text-sm font-extrabold text-white'
                        : 'text-sm font-extrabold text-neutral-500'
                    }
                  >
                    {trialEnabled ? 'Igen' : 'Nem'}
                  </Text>
                </Pressable>
              </View>

              {trialEnabled ? (
                <View className="mt-4">
                  <FieldLabel label="Próbaidő vége" />
                  <Pressable
                    className="h-14 justify-center rounded-2xl bg-white px-4"
                    onPress={() => {
                      setShowTrialDatePicker(true);
                      scrollToEndAfterKeyboard();
                    }}
                  >
                    <Text className="text-base font-semibold text-black">
                      {trialEndDate || 'Válassz dátumot'}
                    </Text>
                  </Pressable>

                  {showTrialDatePicker ? (
                    <View className="mt-2 overflow-hidden rounded-2xl bg-white">
                      <DateTimePicker
                        display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                        mode="date"
                        value={parseDateValue(trialEndDate) || new Date()}
                        onChange={(event, selectedDate) => {
                          if (Platform.OS === 'android') {
                            setShowTrialDatePicker(false);
                          }

                          if (selectedDate) {
                            setTrialEndDate(formatDateIso(selectedDate));
                          }
                        }}
                      />
                      {Platform.OS === 'ios' ? (
                        <Pressable
                          className="h-12 items-center justify-center border-t border-neutral-100"
                          onPress={() => setShowTrialDatePicker(false)}
                        >
                          <Text className="text-sm font-extrabold text-[#0ca9f2]">Kész</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>

            <View className="mt-5">
              <FieldLabel label="Lemondási / kezelési link (opcionális)" />
              <TextInput
                className="h-14 rounded-2xl bg-[#f7f8fa] px-4 text-sm font-semibold text-black"
                placeholder="https://..."
                placeholderTextColor="#9b9ba1"
                keyboardType="url"
                autoCapitalize="none"
                autoCorrect={false}
                value={cancelUrl}
                onChangeText={setCancelUrl}
                onFocus={scrollToEndAfterKeyboard}
              />
              {!cancelUrl.trim() && suggestedCancelUrl ? (
                <Pressable
                  className="mt-2 self-start rounded-full bg-[#e8f5fe] px-3 py-1.5"
                  onPress={() => setCancelUrl(suggestedCancelUrl)}
                >
                  <Text className="text-xs font-extrabold text-[#0b8fd8]">
                    Alapértelmezett link kitöltése
                  </Text>
                </Pressable>
              ) : null}
            </View>

            <View className="mt-5">
              <FieldLabel label="Aktív előfizetés?" />
              <View className="flex-row rounded-2xl bg-[#f7f8fa] p-1">
                <SegmentButton label="Igen" active={isActive} onPress={() => setIsActive(true)} />
                <SegmentButton label="Nem" active={!isActive} onPress={() => setIsActive(false)} />
              </View>
            </View>
          </View>

          {isEditMode ? (
            <Pressable
              className={`mt-6 h-14 items-center justify-center rounded-2xl ${
                saving ? 'bg-neutral-400' : 'bg-red-600'
              }`}
              disabled={saving}
              onPress={handleDeleteSubscription}
            >
              <Text className="text-base font-extrabold text-white">
                {saving ? 'Mentés...' : 'Előfizetés törlése'}
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            className={`mt-4 h-14 items-center justify-center rounded-2xl ${
              saving ? 'bg-neutral-400' : 'bg-black'
            }`}
            disabled={saving}
            onPress={handleSave}
          >
            <Text className="text-base font-extrabold text-white">
              {saving ? 'Mentés...' : 'Előfizetés mentése'}
            </Text>
          </Pressable>
        </AnimatedScreen>
      </ScrollView>
      <BottomNavigation />
    </KeyboardAvoidingView>
  );
}

const cardShadow = {
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 10 },
  shadowOpacity: 0.07,
  shadowRadius: 18,
  elevation: 4,
};

function FieldLabel({ label }) {
  return <Text className="mb-2 text-sm font-extrabold text-neutral-700">{label}</Text>;
}

function SegmentButton({ label, active, onPress }) {
  return (
    <Pressable
      className={`h-12 flex-1 items-center justify-center rounded-xl ${
        active ? 'bg-[#0ca9f2]' : ''
      }`}
      onPress={onPress}
    >
      <Text className={`text-sm font-extrabold ${active ? 'text-white' : 'text-neutral-500'}`}>
        {label}
      </Text>
    </Pressable>
  );
}

function resolveInitialNextBillingDate(subscription) {
  if (!subscription) {
    return '';
  }

  const today = startOfDay(new Date());
  const nextDate = getNextBillingDate(subscription, today);

  if (nextDate) {
    return formatDateIso(nextDate);
  }

  return formatDateIso(subscription.next_billing_date || '');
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

const styles = StyleSheet.create({
  dropdown: {
    backgroundColor: '#f7f8fa',
    borderRadius: 16,
    height: 56,
    paddingHorizontal: 12,
  },
  dropdownItemText: {
    color: '#111',
    fontSize: 15,
    fontWeight: '700',
  },
  dropdownText: {
    color: '#111',
    fontSize: 16,
    fontWeight: '800',
  },
});
