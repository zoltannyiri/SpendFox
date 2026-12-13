import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import QRCode from 'react-native-qrcode-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import {
  buildMnbHctQrPayload,
  buildPaymentReference,
  buildRevolutPayUrl,
  buildWisePayUrl,
  formatCurrencyAmount,
  formatIbanForDisplay,
  formatPeriodLabel,
  hasAnyPayoutInfo,
  parseHungarianBankAccount,
} from '../../utils/paymentHelpers';

export default function PaymentSheetModal({
  visible,
  onClose,
  subscriptionName,
  periodKey,
  amount,
  currency = 'HUF',
  ownerName,
  payoutInfo,
  submitting = false,
  onMarkPaid,
}) {
  const insets = useSafeAreaInsets();
  const [copiedKey, setCopiedKey] = useState('');
  const [toastMessage, setToastMessage] = useState('');
  const [selectedMethod, setSelectedMethod] = useState('bank_transfer');
  const copyTimerRef = useRef(null);
  const toastTimerRef = useRef(null);

  useEffect(() => {
    if (!visible) {
      setCopiedKey('');
      setToastMessage('');
      setSelectedMethod('bank_transfer');
    }

    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, [visible]);

  const reference = useMemo(
    () => buildPaymentReference(subscriptionName, periodKey),
    [periodKey, subscriptionName]
  );

  const revolutUrl = useMemo(
    () => buildRevolutPayUrl(payoutInfo?.revolutTag, amount, currency),
    [amount, currency, payoutInfo?.revolutTag]
  );

  const wiseUrl = useMemo(
    () => buildWisePayUrl(payoutInfo?.wiseLink),
    [payoutInfo?.wiseLink]
  );

  const parsedBank = useMemo(
    () => parseHungarianBankAccount(payoutInfo?.iban || payoutInfo?.bankAccountNumber || ''),
    [payoutInfo?.bankAccountNumber, payoutInfo?.iban]
  );

  const hasBankTransfer = Boolean(
    payoutInfo?.iban || payoutInfo?.bankAccountNumber
  );

  const qrPayload = useMemo(
    () =>
      buildMnbHctQrPayload({
        bic: payoutInfo?.bic || parsedBank.bic,
        beneficiaryName: payoutInfo?.beneficiaryName || ownerName,
        iban: payoutInfo?.iban || parsedBank.iban,
        bankAccountNumber: payoutInfo?.bankAccountNumber,
        amount,
        currency,
        reference,
        periodKey,
      }),
    [
      amount,
      currency,
      ownerName,
      parsedBank.bic,
      parsedBank.iban,
      payoutInfo?.bankAccountNumber,
      payoutInfo?.beneficiaryName,
      payoutInfo?.bic,
      payoutInfo?.iban,
      periodKey,
      reference,
    ]
  );

  const hasPayout = hasAnyPayoutInfo(payoutInfo);
  const displayAccount =
    payoutInfo?.bankAccountNumber ||
    (payoutInfo?.iban ? formatIbanForDisplay(payoutInfo.iban) : '');
  const copyableAccount = payoutInfo?.iban || parsedBank.iban || payoutInfo?.bankAccountNumber || '';
  const displayBeneficiary = payoutInfo?.beneficiaryName || ownerName || '';
  const copyableAmount =
    String(currency || 'HUF').toUpperCase() === 'HUF'
      ? String(Math.round(Number(amount) || 0))
      : String(Number(Number(amount || 0).toFixed(2)));

  const showToast = (message) => {
    setToastMessage(message);

    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }

    toastTimerRef.current = setTimeout(() => {
      setToastMessage('');
    }, 2200);
  };

  const copyText = (key, text, customToast) => {
    if (!text) {
      return;
    }

    Clipboard.setString(String(text));
    setCopiedKey(key);

    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
    }

    copyTimerRef.current = setTimeout(() => {
      setCopiedKey('');
    }, 1800);

    if (customToast) {
      showToast(customToast);
    }
  };

  const openExternalPayment = async (url, method) => {
    if (!url) {
      return;
    }

    setSelectedMethod(method);
    copyText('reference_auto', reference, 'Közlemény a vágólapra másolva!');

    try {
      await Linking.openURL(url);
    } catch (err) {
      console.log('Failed to open payment url:', err?.message || err);
      Alert.alert('Nem nyitható meg', 'Nem sikerült megnyitni a fizetési linket.');
    }
  };

  const handleConfirmPaid = () => {
    const inferredMethod = hasBankTransfer
      ? selectedMethod
      : revolutUrl
        ? 'revolut'
        : wiseUrl
          ? 'wise'
          : 'other';

    onMarkPaid?.(inferredMethod);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View className="flex-1 justify-end bg-black/50">
        <View
          className="max-h-[90%] rounded-t-[32px] bg-white px-5 pt-5"
          style={[sheetShadow, { paddingBottom: Math.max(insets.bottom, 16) + 12 }]}
        >
          <View className="mb-4 flex-row items-start justify-between">
            <View className="flex-1 pr-3">
              <Text className="text-xs font-extrabold uppercase tracking-[1.5px] text-[#0ca9f2]">
                {formatPeriodLabel(periodKey)} · Elszámolás
              </Text>
              <Text className="mt-1 text-xl font-extrabold text-black" numberOfLines={1}>
                {subscriptionName || 'Közös előfizetés'}
              </Text>
              <Text className="mt-0.5 text-xs font-semibold text-neutral-500">
                Kedvezményezett: {ownerName || 'Tulajdonos'}
              </Text>
            </View>
            <Pressable
              className="h-10 w-10 items-center justify-center rounded-2xl bg-[#f2f4f7]"
              onPress={onClose}
            >
              <Text className="text-lg font-extrabold text-black">×</Text>
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            <View className="items-center rounded-3xl bg-[#eaf7ff] px-5 py-5">
              <Text className="text-xs font-extrabold uppercase tracking-wide text-[#0b84c6]">
                Fizetendő összeg
              </Text>
              <Text className="mt-1 text-4xl font-extrabold text-[#19386e]">
                {formatCurrencyAmount(amount, currency)}
              </Text>
              {!!payoutInfo?.note && (
                <Text className="mt-2 text-center text-xs font-semibold leading-4 text-[#476072]">
                  „{payoutInfo.note}”
                </Text>
              )}
            </View>

            {!!toastMessage && (
              <View className="mt-3 rounded-2xl bg-emerald-50 px-4 py-2.5">
                <Text className="text-center text-xs font-extrabold text-emerald-700">
                  ✓ {toastMessage}
                </Text>
              </View>
            )}

            {!hasPayout ? (
              <View className="mt-4 rounded-2xl bg-[#f7f8fa] px-4 py-5">
                <Text className="text-center text-sm font-semibold leading-5 text-neutral-600">
                  A tulajdonos még nem adott meg fizetési adatokat, de az utalás után itt jelezheted, hogy kifizetted.
                </Text>
              </View>
            ) : (
              <>
                {revolutUrl || wiseUrl ? (
                  <View className="mt-4">
                    <Text className="mb-2.5 text-xs font-extrabold uppercase tracking-wide text-neutral-400">
                      Gyors fizetés appból
                    </Text>

                    {revolutUrl ? (
                      <Pressable
                        className="mb-2.5 flex-row items-center justify-center rounded-2xl bg-black py-4"
                        onPress={() => openExternalPayment(revolutUrl, 'revolut')}
                      >
                        <Text className="text-sm font-extrabold text-white">
                          Fizetés Revoluttal (@{payoutInfo.revolutTag})
                        </Text>
                      </Pressable>
                    ) : null}

                    {wiseUrl ? (
                      <Pressable
                        className="flex-row items-center justify-center rounded-2xl bg-[#9fe870] py-4"
                        onPress={() => openExternalPayment(wiseUrl, 'wise')}
                      >
                        <Text className="text-sm font-extrabold text-[#163300]">
                          Fizetés Wise-zal
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}

                {hasBankTransfer ? (
                  <View className="mt-5">
                    <Text className="mb-2.5 text-xs font-extrabold uppercase tracking-wide text-neutral-400">
                      Banki átutalás
                    </Text>

                    {qrPayload ? (
                      <View className="mb-4 items-center rounded-3xl bg-[#f7f8fa] px-4 py-5">
                        <View className="rounded-2xl bg-white p-4">
                          <QRCode
                            value={qrPayload}
                            size={196}
                            color="#111111"
                            backgroundColor="#ffffff"
                          />
                        </View>
                        <Text className="mt-3 text-center text-xs font-bold leading-4 text-neutral-500">
                          {String(currency).toUpperCase() === 'EUR'
                            ? 'EUR EPC átutalási QR-kód – olvasd be a banki appoddal, vagy másold ki az adatokat.'
                            : 'MNB azonnali átutalási QR-kód – olvasd be a banki appoddal, vagy másold ki az adatokat.'}
                        </Text>
                      </View>
                    ) : null}

                    {!!displayBeneficiary && (
                      <CopyRow
                        label="Kedvezményezett neve"
                        value={displayBeneficiary}
                        copied={copiedKey === 'beneficiary'}
                        onPress={() => {
                          setSelectedMethod('bank_transfer');
                          copyText('beneficiary', displayBeneficiary);
                        }}
                      />
                    )}

                    {!!displayAccount && (
                      <CopyRow
                        label={payoutInfo?.iban ? 'Számlaszám / IBAN' : 'Számlaszám'}
                        value={displayAccount}
                        subValue={
                          payoutInfo?.iban && payoutInfo?.bankAccountNumber !== payoutInfo?.iban
                            ? formatIbanForDisplay(payoutInfo.iban)
                            : ''
                        }
                        copied={copiedKey === 'account'}
                        onPress={() => {
                          setSelectedMethod('bank_transfer');
                          copyText('account', copyableAccount);
                        }}
                      />
                    )}

                    <CopyRow
                      label="Összeg"
                      value={formatCurrencyAmount(amount, currency)}
                      copied={copiedKey === 'amount'}
                      onPress={() => {
                        setSelectedMethod('bank_transfer');
                        copyText('amount', copyableAmount);
                      }}
                    />

                    <CopyRow
                      label="Közlemény"
                      value={reference}
                      copied={copiedKey === 'reference'}
                      onPress={() => {
                        setSelectedMethod('bank_transfer');
                        copyText('reference', reference);
                      }}
                    />
                  </View>
                ) : null}
              </>
            )}

            <View className="h-4" />
          </ScrollView>

          <Pressable
            className={`mt-3 h-14 items-center justify-center rounded-2xl ${
              submitting ? 'bg-neutral-400' : 'bg-[#0ca9f2]'
            }`}
            disabled={submitting}
            onPress={handleConfirmPaid}
          >
            {submitting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text className="text-sm font-extrabold text-white">
                Elutaltam – értesítés küldése
              </Text>
            )}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function CopyRow({ label, value, subValue = '', copied = false, onPress }) {
  return (
    <Pressable
      className="mb-2.5 flex-row items-center justify-between rounded-2xl bg-[#f7f8fa] px-4 py-3.5"
      onPress={onPress}
    >
      <View className="flex-1 pr-3">
        <Text className="text-[11px] font-bold text-neutral-500">{label}</Text>
        <Text className="mt-0.5 text-sm font-extrabold text-black">{value}</Text>
        {!!subValue && (
          <Text className="mt-0.5 text-[11px] font-semibold text-neutral-500">
            {subValue}
          </Text>
        )}
      </View>

      <View
        className={`flex-row items-center rounded-xl px-3 py-2 ${
          copied ? 'bg-emerald-100' : 'bg-white'
        }`}
      >
        {copied ? (
          <Text className="text-xs font-extrabold text-emerald-700">Másolva!</Text>
        ) : (
          <>
            <CopyIcon />
            <Text className="ml-1.5 text-xs font-extrabold text-black">Másolás</Text>
          </>
        )}
      </View>
    </Pressable>
  );
}

function CopyIcon() {
  return (
    <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
      <Rect
        x="9"
        y="9"
        width="11"
        height="11"
        rx="2"
        stroke="#111"
        strokeWidth="2"
      />
      <Path
        d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"
        stroke="#111"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </Svg>
  );
}

const sheetShadow = {
  shadowColor: '#000',
  shadowOffset: { width: 0, height: -8 },
  shadowOpacity: 0.12,
  shadowRadius: 20,
  elevation: 10,
};
