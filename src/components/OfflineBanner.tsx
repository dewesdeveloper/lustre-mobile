import { themedStyles } from '@/theme/themedStyles';
import { Text, Pressable } from 'react-native';

import { useConnectivity } from '@/context/ConnectivityContext';
import { L } from '@/constants/lustre';

/** Тонкая полоса о недоступности сервера (аналог оффлайн-режима в десктопе). */
export default function OfflineBanner() {
  const { online, checking, problem, check } = useConnectivity();
  if (online) return null;

  return (
    <Pressable accessibilityRole="button" disabled={checking} onPress={() => void check()} style={styles.bar}>
      <Text style={styles.text}>{checking ? 'Проверка соединения…' : problem + ' · Повторить'}</Text>
    </Pressable>
  );
}

const styles = themedStyles(() => ({
  bar: { backgroundColor: L.danger, paddingVertical: 8, paddingHorizontal: 10, alignItems: 'center' },
  text: { color: '#fff', fontSize: 11, fontFamily: 'JetBrainsMono_700Bold', textAlign: 'center', letterSpacing: 1 },
}));
