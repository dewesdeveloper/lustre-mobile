import { themedStyles } from '@/theme/themedStyles';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { Check } from 'lucide-react-native';

import { updateNickStyle } from '@/api/profile';
import ProNick from '@/components/profile/ProNick';
import { L } from '@/constants/lustre';
import { useAuth } from '@/context/AuthContext';
import { apiError } from '@/utils/apiError';
import { MIN_NICK_LUMINANCE, NICK_PRESETS, isHexColor, luminance } from '@/utils/nickStyle';

/**
 * Цвет ника Lustre Pro: готовые стили, как в лаунчере, и свой цвет (#RRGGBB).
 * Сохраняется сразу — отдельно от формы профиля.
 */
export default function NickStyleSection() {
  const { user, refreshUser } = useAuth();
  const isPro = !!user?.profile?.is_pro;
  const current = user?.profile?.nick_style || '';
  const [value, setValue] = useState(current);
  const [hex, setHex] = useState(current.startsWith('solid:') ? current.slice(6) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  const name = user?.profile?.display_name || user?.username || '';

  if (!isPro) {
    return (
      <View style={styles.wrap}>
        <Text style={styles.hint}>Свой цвет или градиент ника доступен с подпиской Lustre Pro.</Text>
        <Pressable onPress={() => router.push('/shop/subscriptions' as Href)} hitSlop={6}>
          <Text style={styles.link}>Подробнее о Lustre Pro →</Text>
        </Pressable>
      </View>
    );
  }

  const apply = async (next: string) => {
    setValue(next);
    setError('');
    setSaved(false);
    setBusy(true);
    try {
      await updateNickStyle(next);
      await refreshUser();
      setSaved(true);
    } catch (e) {
      setError(apiError(e, 'Не удалось сохранить стиль ника'));
      setValue(current);
    } finally {
      setBusy(false);
    }
  };

  const applyHex = () => {
    const h = hex.trim().toUpperCase();
    const color = h.startsWith('#') ? h : `#${h}`;
    if (!isHexColor(color)) {
      setError('Цвет — в формате #RRGGBB, например #FF2D8F');
      return;
    }
    if (luminance(color) < MIN_NICK_LUMINANCE) {
      setError('Слишком тёмный цвет: ник не будет читаться на тёмном фоне');
      return;
    }
    void apply(`solid:${color}`);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.preview}>
        <ProNick name={name} isPro nickStyle={value} style={styles.previewText} numberOfLines={1} />
      </View>

      <View style={styles.grid}>
        {NICK_PRESETS.map((p) => {
          const active = value === p.value;
          return (
            <Pressable
              key={p.id}
              disabled={busy}
              onPress={() => void apply(p.value)}
              style={({ pressed }) => [styles.preset, active && styles.presetActive, pressed && styles.pressed]}>
              <ProNick name={p.name} isPro nickStyle={p.value} style={styles.presetText} numberOfLines={1} />
              {active ? <Check size={12} color={L.accent} /> : null}
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.label}>Свой цвет</Text>
      <View style={styles.hexRow}>
        <TextInput
          value={hex}
          onChangeText={setHex}
          placeholder="#FF2D8F"
          placeholderTextColor={L.muted}
          autoCapitalize="characters"
          maxLength={7}
          style={styles.hexInput}
        />
        <Pressable disabled={busy} onPress={applyHex} style={({ pressed }) => [styles.hexBtn, pressed && styles.pressed]}>
          <Text style={styles.hexBtnText}>Применить</Text>
        </Pressable>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {saved && !error ? <Text style={styles.saved}>Стиль ника сохранён</Text> : null}
      <Text style={styles.hint}>Градиенты с анимацией переливаются в лаунчере; на телефоне ник показывается без анимации.</Text>
    </View>
  );
}

const styles = themedStyles(() => ({
  wrap: { gap: 10 },
  pressed: { opacity: 0.7 },
  preview: { backgroundColor: L.bg, borderWidth: 1, borderColor: L.border, padding: 14, alignItems: 'center' },
  previewText: { fontSize: 20, fontFamily: 'Tiny5', color: L.text },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  preset: {
    width: '48%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    borderWidth: 1, borderColor: L.border, backgroundColor: L.cardAlt, paddingHorizontal: 10, paddingVertical: 10,
  },
  presetActive: { borderColor: L.accent },
  presetText: { fontSize: 13, fontFamily: 'JetBrainsMono_700Bold', color: L.text, flexShrink: 1 },
  label: { color: L.muted, fontSize: 10, fontFamily: 'JetBrainsMono_700Bold', textTransform: 'uppercase', letterSpacing: 1, marginTop: 4 },
  hexRow: { flexDirection: 'row', gap: 8 },
  hexInput: {
    flex: 1, borderWidth: 1, borderColor: L.border, backgroundColor: L.bg, color: L.text,
    fontFamily: 'JetBrainsMono_400Regular', fontSize: 14, paddingHorizontal: 12, paddingVertical: 8,
  },
  hexBtn: { borderWidth: 1, borderColor: L.accent, paddingHorizontal: 14, justifyContent: 'center' },
  hexBtnText: { color: L.accent, fontSize: 11, fontFamily: 'JetBrainsMono_700Bold', textTransform: 'uppercase' },
  error: { color: L.danger, fontSize: 12, fontFamily: 'JetBrainsMono_400Regular' },
  saved: { color: L.success, fontSize: 12, fontFamily: 'JetBrainsMono_400Regular' },
  hint: { color: L.muted, fontSize: 12, fontFamily: 'JetBrainsMono_400Regular', lineHeight: 17 },
  link: { color: L.accent, fontSize: 12, fontFamily: 'JetBrainsMono_700Bold' },
}));
