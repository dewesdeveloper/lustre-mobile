import { themedStyles } from '@/theme/themedStyles';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';

import { L } from '@/constants/lustre';

/** Верхняя панель экрана: «←», заголовок по центру, необязательное действие справа. */
export default function ScreenHeader({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <View style={styles.topbar}>
      <Pressable onPress={() => router.back()} hitSlop={10} style={styles.side}>
        <Text style={styles.backText}>←</Text>
      </Pressable>
      <Text style={styles.title} numberOfLines={1}>{title}</Text>
      <View style={styles.side}>{right}</View>
    </View>
  );
}

const styles = themedStyles(() => ({
  topbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 10 },
  side: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  backText: { color: L.text, fontSize: 22, fontFamily: 'Tiny5' },
  title: { color: L.text, fontSize: 14, fontFamily: 'JetBrainsMono_700Bold', textTransform: 'uppercase', letterSpacing: 2, flex: 1, textAlign: 'center' },
}));
