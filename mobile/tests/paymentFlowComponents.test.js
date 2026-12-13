import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Linking, Text, TextInput } from 'react-native';
import axios from 'axios';
import Clipboard from '@react-native-clipboard/clipboard';
import MonthlySettlementCard from '../src/components/share/MonthlySettlementCard';
import PaymentSheetModal from '../src/components/share/PaymentSheetModal';
import PayoutInfoForm from '../src/components/share/PayoutInfoForm';
import { getCurrentPeriodKey } from '../src/utils/paymentHelpers';

jest.mock('@react-native-clipboard/clipboard', () => ({
  setString: jest.fn(),
  getString: jest.fn(),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 48, left: 0 }),
}));

jest.mock('react-native-qrcode-svg', () => {
  const ReactLib = require('react');
  const { Text: RNText } = require('react-native');
  return function MockQRCode(props) {
    return ReactLib.createElement(RNText, { testID: 'mock-qr-code' }, props.value);
  };
});

jest.mock('react-native-svg', () => {
  const ReactLib = require('react');
  const { View: RNView } = require('react-native');
  return {
    __esModule: true,
    default: (props) => ReactLib.createElement(RNView, props),
    Path: () => null,
    Rect: () => null,
  };
});

jest.mock('axios', () => ({
  put: jest.fn(),
}));

function getAllText(root) {
  return root
    .findAllByType(Text)
    .map((node) => {
      const children = node.props.children;
      return Array.isArray(children) ? children.join('') : String(children ?? '');
    })
    .join(' ');
}

function findPressableByLabel(root, textMatch) {
  const candidates = root.findAll((node) => typeof node.props?.onPress === 'function');

  return candidates.find((node) => {
    const texts = node.findAllByType(Text).map((t) => {
      const c = t.props.children;
      return Array.isArray(c) ? c.join('') : String(c ?? '');
    });
    return texts.some((txt) => txt.includes(textMatch));
  });
}

describe('MonthlySettlementCard', () => {
  const currentPeriod = getCurrentPeriodKey();

  test('renders owner payout setup banner when owner has no payoutInfo and shows owner actions', () => {
    const onOpenPayoutSetup = jest.fn();
    const onConfirmMember = jest.fn();
    const onRevertMember = jest.fn();
    const onRemindMember = jest.fn();

    let tree;
    act(() => {
      tree = ReactTestRenderer.create(
        <MonthlySettlementCard
          periodKey={currentPeriod}
          isOwner
          currentUserId="1"
          settlementData={{
            hasPayoutInfo: false,
            summary: {
              totalExpected: 3000,
              totalConfirmed: 0,
              paidCount: 0,
              totalCount: 2,
              currency: 'HUF',
            },
            members: [
              {
                memberId: '2',
                expectedAmount: 1500,
                currency: 'HUF',
                status: 'marked_paid',
                paymentMethod: 'revolut',
                canRemind: false,
                user: { id: 2, full_name: 'Nagy Anna' },
              },
              {
                memberId: '3',
                expectedAmount: 1500,
                currency: 'HUF',
                status: 'pending',
                paymentMethod: null,
                canRemind: true,
                user: { id: 3, full_name: 'Tóth Béla' },
              },
            ],
          }}
          onOpenPayoutSetup={onOpenPayoutSetup}
          onConfirmMember={onConfirmMember}
          onRevertMember={onRevertMember}
          onRemindMember={onRemindMember}
        />
      );
    });

    const fullText = getAllText(tree.root);
    expect(fullText).toContain('Fizetési adatok beállítása');
    expect(fullText).toContain('0 / 2 kifizetve');
    expect(fullText).toContain('Nagy Anna');
    expect(fullText).toContain('Jóváhagyásra vár');
    expect(fullText).toContain('Tóth Béla');
    expect(fullText).toContain('Függőben');

    const bannerBtn = findPressableByLabel(tree.root, 'Fizetési adatok beállítása');
    act(() => bannerBtn.props.onPress());
    expect(onOpenPayoutSetup).toHaveBeenCalledTimes(1);

    const confirmBtn = findPressableByLabel(tree.root, 'Jóváhagyás');
    act(() => confirmBtn.props.onPress());
    expect(onConfirmMember).toHaveBeenCalledTimes(1);

    const remindBtn = findPressableByLabel(tree.root, 'Emlékeztető');
    act(() => remindBtn.props.onPress());
    expect(onRemindMember).toHaveBeenCalledTimes(1);

    // Next-month arrow should be disabled on current month
    const disabledNodes = tree.root.findAll(
      (node) => node.props?.disabled === true || node.props?.accessibilityState?.disabled === true
    );
    const nextArrowDisabled = disabledNodes.some((node) =>
      node.findAllByType(Text).some((t) => String(t.props.children ?? '').includes('▶'))
    );
    expect(nextArrowDisabled).toBe(true);
  });

  test('shows Fizetés button for member own pending row and hides owner banner', () => {
    const onOpenPayModal = jest.fn();

    let tree;
    act(() => {
      tree = ReactTestRenderer.create(
        <MonthlySettlementCard
          periodKey={currentPeriod}
          isOwner={false}
          currentUserId="2"
          settlementData={{
            hasPayoutInfo: false,
            summary: {
              totalExpected: 1500,
              totalConfirmed: 0,
              paidCount: 0,
              totalCount: 1,
              currency: 'HUF',
            },
            members: [
              {
                memberId: '2',
                expectedAmount: 1500,
                currency: 'HUF',
                status: 'pending',
                canRemind: false,
                user: { id: 2, full_name: 'Nagy Anna' },
              },
            ],
          }}
          onOpenPayModal={onOpenPayModal}
        />
      );
    });

    const fullText = getAllText(tree.root);
    expect(fullText).not.toContain('Fizetési adatok beállítása');
    expect(fullText).toContain('Nagy Anna (Te)');

    const payBtn = findPressableByLabel(tree.root, 'Fizetés');
    expect(payBtn).toBeTruthy();
    act(() => payBtn.props.onPress());
    expect(onOpenPayModal).toHaveBeenCalledTimes(1);
  });
});

describe('PaymentSheetModal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('renders MNB HCT QR code, opens Revolut URL with reference copied, and submits mark-paid', async () => {
    const openUrlSpy = jest.spyOn(Linking, 'openURL').mockResolvedValueOnce(true);
    const onMarkPaid = jest.fn();

    let tree;
    act(() => {
      tree = ReactTestRenderer.create(
        <PaymentSheetModal
          visible
          onClose={jest.fn()}
          subscriptionName="Spotify"
          periodKey="2026-12"
          amount={1500}
          currency="HUF"
          ownerName="Kovács Péter"
          payoutInfo={{
            revolutTag: 'kovacspeti',
            wiseLink: 'https://wise.com/pay/me/kovacspeti',
            beneficiaryName: 'Kovács Péter',
            bankAccountNumber: '11773016-11111018',
            iban: 'HU42117730161111101800000000',
            bic: 'OTPVHUHB',
            note: 'Köszi!',
          }}
          onMarkPaid={onMarkPaid}
        />
      );
    });

    // QR code should render valid MNB HCT payload
    const qrNode = tree.root.findByProps({ testID: 'mock-qr-code' });
    expect(qrNode.props.children).toContain('HCT\n001\n1\nOTPVHUHB\nKovács Péter\nHU42117730161111101800000000\nHUF1500');

    // Tapping Revolut copies reference & opens revolut.me URL
    const revolutBtn = findPressableByLabel(tree.root, 'Fizetés Revoluttal');
    await act(async () => {
      await revolutBtn.props.onPress();
    });

    expect(Clipboard.setString).toHaveBeenCalledWith('SpendFox Spotify 2026-12');
    expect(openUrlSpy).toHaveBeenCalledWith('https://revolut.me/kovacspeti/huf1500');

    // Tapping Elutaltam triggers onMarkPaid with 'revolut'
    const markPaidBtn = findPressableByLabel(tree.root, 'Elutaltam');
    act(() => markPaidBtn.props.onPress());
    expect(onMarkPaid).toHaveBeenCalledWith('revolut');

    act(() => tree.unmount());
    openUrlSpy.mockRestore();
  });

  test('shows friendly fallback message when owner has not configured payoutInfo', () => {
    const onMarkPaid = jest.fn();

    let tree;
    act(() => {
      tree = ReactTestRenderer.create(
        <PaymentSheetModal
          visible
          onClose={jest.fn()}
          subscriptionName="Netflix"
          periodKey="2026-12"
          amount={2000}
          currency="HUF"
          ownerName="Kovács Péter"
          payoutInfo={{}}
          onMarkPaid={onMarkPaid}
        />
      );
    });

    const fullText = getAllText(tree.root);
    expect(fullText).toContain('A tulajdonos még nem adott meg fizetési adatokat');

    const markPaidBtn = findPressableByLabel(tree.root, 'Elutaltam');
    act(() => markPaidBtn.props.onPress());
    expect(onMarkPaid).toHaveBeenCalledWith('other');
  });
});

describe('PayoutInfoForm', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('live-detects Hungarian bank & IBAN and saves directly via PUT /profile/payout-info', async () => {
    axios.put.mockResolvedValueOnce({
      data: {
        data: {
          revolutTag: 'zoltnvpd1',
          wiseLink: '',
          beneficiaryName: 'Kovács Péter',
          bankAccountNumber: '11773016-11111018',
          iban: 'HU42117730161111101800000000',
          bic: 'OTPVHUHB',
          note: '',
        },
      },
    });
    const onSaved = jest.fn();

    let tree;
    act(() => {
      tree = ReactTestRenderer.create(
        <PayoutInfoForm
          showSaveButton
          saveButtonLabel="Fizetési adatok mentése"
          onSaved={onSaved}
        />
      );
    });

    const inputs = tree.root.findAllByType(TextInput);
    // Input 0: Revolut tag, Input 2: Beneficiary name, Input 3: Bank account
    act(() => {
      inputs[0].props.onChangeText('@zoltnvpd1');
      inputs[2].props.onChangeText('Kovács Péter');
      inputs[3].props.onChangeText('11773016-11111018');
    });

    const fullTextAfterInput = getAllText(tree.root);
    expect(fullTextAfterInput).toContain('OTP Bank');
    expect(fullTextAfterInput).toContain('HU42 1177 3016 1111 1018 0000 0000');

    const saveBtn = findPressableByLabel(tree.root, 'Fizetési adatok mentése');
    await act(async () => {
      await saveBtn.props.onPress();
    });

    expect(axios.put).toHaveBeenCalledWith('/profile/payout-info', {
      payoutInfo: expect.objectContaining({
        revolutTag: 'zoltnvpd1',
        beneficiaryName: 'Kovács Péter',
        iban: 'HU42117730161111101800000000',
        bic: 'OTPVHUHB',
      }),
    });
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(getAllText(tree.root)).toContain('Fizetési adatok elmentve!');
  });
});
