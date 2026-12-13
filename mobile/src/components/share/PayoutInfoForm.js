import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import axios from 'axios';
import {
  EMPTY_PAYOUT_INFO,
  normalizeRevolutTag,
  parseHungarianBankAccount,
} from '../../utils/paymentHelpers';

export default function PayoutInfoForm({
  value,
  onChange,
  onInputFocus,
  standalone = false,
  showSaveButton = false,
  saveButtonLabel = 'Mentés',
  onSaved,
  onCancel,
}) {
  const [internalValue, setInternalValue] = useState(() => ({
    ...EMPTY_PAYOUT_INFO,
    ...(value || {}),
  }));
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [successText, setSuccessText] = useState('');
  const [bicEditedManually, setBicEditedManually] = useState(false);

  const formValue = onChange ? { ...EMPTY_PAYOUT_INFO, ...(value || {}) } : internalValue;
  const shouldRenderSaveButton = standalone || showSaveButton;

  const updateForm = (patch) => {
    setSuccessText('');

    if (onChange) {
      onChange({
        ...formValue,
        ...patch,
      });
    } else {
      setInternalValue((prev) => ({
        ...prev,
        ...patch,
      }));
    }
  };

  const parsedAccount = useMemo(
    () => parseHungarianBankAccount(formValue.bankAccountNumber || formValue.iban),
    [formValue.bankAccountNumber, formValue.iban]
  );

  const handleBankAccountChange = (text) => {
    const parsed = parseHungarianBankAccount(text);
    const patch = {
      bankAccountNumber: text,
      iban: parsed.isValid ? parsed.iban : '',
    };

    if (parsed.isValid && parsed.bic && !bicEditedManually) {
      patch.bic = parsed.bic;
    } else if (!text.trim() && !bicEditedManually) {
      patch.bic = '';
    }

    updateForm(patch);
  };

  const handleBicChange = (text) => {
    setBicEditedManually(Boolean(text.trim()));
    updateForm({ bic: text.replace(/\s+/g, '').toUpperCase() });
  };

  const handleStandaloneSave = async () => {
    try {
      setSaving(true);
      setErrorText('');

      const payload = {
        revolutTag: normalizeRevolutTag(formValue.revolutTag),
        wiseLink: String(formValue.wiseLink || '').trim(),
        beneficiaryName: String(formValue.beneficiaryName || '').trim(),
        bankAccountNumber: String(formValue.bankAccountNumber || '').trim(),
        iban: parsedAccount.isValid ? parsedAccount.iban : String(formValue.iban || '').trim(),
        bic: String(formValue.bic || parsedAccount.bic || '')
          .replace(/\s+/g, '')
          .toUpperCase(),
        note: String(formValue.note || '').trim(),
      };

      const response = await axios.put('/profile/payout-info', { payoutInfo: payload });
      const savedPayoutInfo = response.data?.data || payload;
      const updatedUser = response.data?.user || null;

      if (!standalone) {
        setSuccessText('Fizetési adatok elmentve!');
      }

      onSaved?.(savedPayoutInfo, updatedUser);
    } catch (err) {
      console.log('Failed to save payout info:', err?.response?.data || err?.message);
      setErrorText(err?.response?.data?.error || 'Nem sikerült menteni a fizetési adatokat.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View>
      <Text className="text-base font-extrabold text-black">
        Fizetési adatok (megosztásokhoz)
      </Text>
      <Text className="mt-1 text-sm font-semibold leading-5 text-neutral-500">
        Csak a közös előfizetéseid aktív tagjai láthatják. Így 1 koppintással vagy QR-kóddal tudnak utalni neked.
      </Text>

      {!!errorText && (
        <View className="mt-4 rounded-2xl bg-red-50 px-4 py-3">
          <Text className="text-xs font-bold text-red-600">{errorText}</Text>
        </View>
      )}

      {!!successText && (
        <View className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3">
          <Text className="text-xs font-extrabold text-emerald-700">✓ {successText}</Text>
        </View>
      )}

      <View className="mt-4">
        <FieldLabel label="Revolut tag" />
        <View className="h-14 flex-row items-center rounded-2xl bg-[#f7f8fa] px-4">
          <Text className="mr-1 text-base font-extrabold text-[#0ca9f2]">@</Text>
          <TextInput
            className="flex-1 text-base font-semibold text-black"
            placeholder="kovacspeti"
            placeholderTextColor="#9b9ba1"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={50}
            value={formValue.revolutTag}
            onChangeText={(text) => updateForm({ revolutTag: text.replace(/^@+/, '') })}
            onFocus={onInputFocus}
            returnKeyType="next"
          />
        </View>
      </View>

      <View className="mt-4">
        <FieldLabel label="Wise fizetési link" />
        <TextInput
          className="h-14 rounded-2xl bg-[#f7f8fa] px-4 text-base font-semibold text-black"
          placeholder="https://wise.com/pay/me/..."
          placeholderTextColor="#9b9ba1"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          value={formValue.wiseLink}
          onChangeText={(text) => updateForm({ wiseLink: text })}
          onFocus={onInputFocus}
          returnKeyType="next"
        />
      </View>

      <View className="mt-4">
        <FieldLabel label="Kedvezményezett neve (átutaláshoz)" />
        <TextInput
          className="h-14 rounded-2xl bg-[#f7f8fa] px-4 text-base font-semibold text-black"
          placeholder="Kovács Péter"
          placeholderTextColor="#9b9ba1"
          maxLength={70}
          value={formValue.beneficiaryName}
          onChangeText={(text) => updateForm({ beneficiaryName: text })}
          onFocus={onInputFocus}
          returnKeyType="next"
        />
      </View>

      <View className="mt-4">
        <FieldLabel label="Bankszámlaszám vagy IBAN" />
        <TextInput
          className="h-14 rounded-2xl bg-[#f7f8fa] px-4 text-base font-semibold text-black"
          placeholder="11773016-11111018 vagy HU42..."
          placeholderTextColor="#9b9ba1"
          autoCapitalize="characters"
          autoCorrect={false}
          value={formValue.bankAccountNumber}
          onChangeText={handleBankAccountChange}
          onFocus={onInputFocus}
          returnKeyType="next"
        />

        {parsedAccount.inputType !== 'empty' ? (
          parsedAccount.isValid ? (
            <View className="mt-2 rounded-2xl bg-[#eef7ff] px-3.5 py-2.5">
              {!!parsedAccount.bankName && (
                <Text className="text-xs font-extrabold text-[#0b84c6]">
                  Felismert bank: {parsedAccount.bankName} ({parsedAccount.bic})
                </Text>
              )}
              <Text className="mt-0.5 text-xs font-semibold text-[#334e68]">
                IBAN: {parsedAccount.formattedIban}
              </Text>
            </View>
          ) : (
            <Text className="mt-1.5 text-xs font-semibold text-orange-600">
              {parsedAccount.error}
            </Text>
          )
        ) : null}
      </View>

      <View className="mt-4">
        <FieldLabel label="BIC / SWIFT kód (opcionális)" />
        <TextInput
          className="h-14 rounded-2xl bg-[#f7f8fa] px-4 text-base font-semibold text-black"
          placeholder="OTPVHUHB"
          placeholderTextColor="#9b9ba1"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={11}
          value={formValue.bic}
          onChangeText={handleBicChange}
          onFocus={onInputFocus}
          returnKeyType="next"
        />
      </View>

      <View className="mt-4">
        <FieldLabel label="Rövid megjegyzés a tagoknak (opcionális)" />
        <TextInput
          className="min-h-20 rounded-2xl bg-[#f7f8fa] px-4 py-3 text-base font-semibold leading-5 text-black"
          placeholder="Pl. Kérlek minden hónap 5-ig utald el!"
          placeholderTextColor="#9b9ba1"
          multiline
          maxLength={200}
          textAlignVertical="top"
          value={formValue.note}
          onChangeText={(text) => updateForm({ note: text })}
          onFocus={onInputFocus}
        />
      </View>

      {shouldRenderSaveButton ? (
        <View className="mt-5 flex-row">
          {onCancel ? (
            <Pressable
              className="mr-3 h-12 flex-1 items-center justify-center rounded-2xl bg-[#f2f4f7]"
              disabled={saving}
              onPress={onCancel}
            >
              <Text className="text-sm font-extrabold text-neutral-700">Mégse</Text>
            </Pressable>
          ) : null}
          <Pressable
            className={`h-12 flex-1 items-center justify-center rounded-2xl ${
              saving ? 'bg-neutral-400' : 'bg-[#0ca9f2]'
            }`}
            disabled={saving}
            onPress={handleStandaloneSave}
          >
            {saving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text className="text-sm font-extrabold text-white">{saveButtonLabel}</Text>
            )}
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function FieldLabel({ label }) {
  return (
    <Text className="mb-2 text-sm font-extrabold text-neutral-700">{label}</Text>
  );
}
