import { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function useKeyboardSafeScroll({
  defaultBottomPadding = 128,
  keyboardBottomPadding = 300,
  includeBottomInset = true,
  delay = Platform.OS === 'ios' ? 140 : 280,
} = {}) {
  const scrollRef = useRef(null);
  const insets = useSafeAreaInsets();
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const bottomInset = includeBottomInset ? Math.max(Number(insets?.bottom) || 0, 0) : 0;

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSubscription = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hideSubscription = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  const scrollToEndAfterKeyboard = useCallback(() => {
    setTimeout(() => {
      scrollRef.current?.scrollToEnd?.({ animated: true });
    }, delay);
  }, [delay]);

  return {
    scrollRef,
    scrollToEndAfterKeyboard,
    contentContainerStyle: {
      paddingBottom: (keyboardVisible ? keyboardBottomPadding : defaultBottomPadding) + bottomInset,
    },
  };
}
