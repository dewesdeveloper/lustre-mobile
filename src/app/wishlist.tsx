import { themedStyles } from '@/theme/themedStyles';
import { useCallback, useState } from 'react';
import { Alert, FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, type Href } from 'expo-router';
import { ExternalLink, Trash2 } from 'lucide-react-native';

import { addToWishlist, getWishlist, markWishlistSeen, removeFromWishlist, type WishlistItem } from '@/api/wishlist';
import DataState from '@/components/ui/DataState';
import ScreenHeader from '@/components/ui/ScreenHeader';
import { L } from '@/constants/lustre';
import { apiError } from '@/utils/apiError';
import { openExternalUrl } from '@/utils/openUrl';

/**
 * Вишлист — как в десктопном лаунчере: игры каталога и игры по ссылке на Steam / itch.io.
 * Когда игра появится в каталоге или у неё выйдет новая версия, запись помечается.
 */
export default function WishlistScreen() {
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [url, setUrl] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    getWishlist()
      .then((list) => {
        setItems(list);
        // уведомления увидены — снимаем отметку на сервере (в списке метки остаются до следующего захода)
        if (list.some((i) => i.notice_kind && !i.notice_seen)) void markWishlistSeen();
      })
      .catch((e) => setError(apiError(e, 'Не удалось загрузить вишлист')))
      .finally(() => setLoading(false));
  }, []);

  useFocusEffect(load);

  const add = async () => {
    const link = url.trim();
    if (!link || adding) return;
    setAdding(true);
    setAddError('');
    try {
      const res = await addToWishlist({ url: link });
      setUrl('');
      if (res.already) setAddError('Эта игра уже в вишлисте');
      load();
    } catch (e) {
      setAddError(apiError(e, 'Не удалось добавить игру'));
    } finally {
      setAdding(false);
    }
  };

  const remove = (item: WishlistItem) => {
    Alert.alert('Убрать из вишлиста?', item.title, [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Убрать',
        style: 'destructive',
        onPress: () => {
          removeFromWishlist(item.id)
            .then(() => setItems((prev) => prev.filter((i) => i.id !== item.id)))
            .catch((e) => Alert.alert('Ошибка', apiError(e, 'Не удалось убрать игру')));
        },
      },
    ]);
  };

  const open = (item: WishlistItem) => {
    if (item.game_id) router.push(`/game/${item.game_id}` as Href);
    else if (item.url) openExternalUrl(item.url);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title="Вишлист" />

      <View style={styles.addBox}>
        <Text style={styles.hint}>
          Добавляйте игры со страницы игры в каталоге или по ссылке на Steam / itch.io — Lustre сообщит, когда появится
          раздача или новая версия.
        </Text>
        <View style={styles.addRow}>
          <TextInput
            value={url}
            onChangeText={(t) => {
              setUrl(t);
              setAddError('');
            }}
            placeholder="https://store.steampowered.com/app/…"
            placeholderTextColor={L.muted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            style={styles.input}
            onSubmitEditing={() => void add()}
          />
          <Pressable
            disabled={adding || !url.trim()}
            onPress={() => void add()}
            style={({ pressed }) => [styles.addBtn, (adding || !url.trim()) && styles.disabled, pressed && styles.pressed]}>
            <Text style={styles.addBtnText}>{adding ? '…' : 'Добавить'}</Text>
          </Pressable>
        </View>
        {addError ? <Text style={styles.error}>{addError}</Text> : null}
      </View>

      {loading || error ? (
        <DataState loading={loading} error={error} onRetry={load} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(i) => String(i.id)}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<DataState empty emptyText="Вишлист пуст" />}
          renderItem={({ item }) => (
            <Pressable onPress={() => open(item)} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
              {item.cover ? (
                <Image source={{ uri: item.cover }} style={styles.cover} contentFit="cover" cachePolicy="memory-disk" />
              ) : (
                <View style={styles.cover} />
              )}
              <View style={styles.body}>
                <Text style={styles.title} numberOfLines={2}>{item.title || item.url}</Text>
                <View style={styles.chips}>
                  {item.notice_kind === 'added' ? (
                    <Text style={[styles.chip, styles.chipOk]}>Можно скачать</Text>
                  ) : item.notice_kind === 'updated' ? (
                    <Text style={[styles.chip, styles.chipNew]}>Новая версия</Text>
                  ) : item.in_catalog ? (
                    <Text style={styles.chip}>В каталоге</Text>
                  ) : (
                    <Text style={styles.chip}>Ждём раздачу</Text>
                  )}
                  {!item.game_id && item.url ? <ExternalLink size={12} color={L.muted} /> : null}
                </View>
              </View>
              <Pressable onPress={() => remove(item)} hitSlop={10} style={styles.trash}>
                <Trash2 size={16} color={L.muted} />
              </Pressable>
            </Pressable>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = themedStyles(() => ({
  safe: { flex: 1, backgroundColor: L.bg },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.5 },
  addBox: { paddingHorizontal: 16, paddingBottom: 12, gap: 8 },
  hint: { color: L.muted, fontSize: 12, fontFamily: 'JetBrainsMono_400Regular', lineHeight: 17 },
  addRow: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1, borderWidth: 1, borderColor: L.border, backgroundColor: L.card, color: L.text,
    fontFamily: 'JetBrainsMono_400Regular', fontSize: 13, paddingHorizontal: 12, paddingVertical: 9,
  },
  addBtn: { backgroundColor: L.accent, paddingHorizontal: 14, justifyContent: 'center' },
  addBtnText: { color: '#fff', fontSize: 11, fontFamily: 'JetBrainsMono_700Bold', textTransform: 'uppercase' },
  error: { color: L.danger, fontSize: 12, fontFamily: 'JetBrainsMono_400Regular' },
  list: { paddingHorizontal: 16, paddingBottom: 32, gap: 10 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: L.card, borderWidth: 1, borderColor: L.border, padding: 10 },
  cover: { width: 92, height: 43, backgroundColor: L.cardAlt },
  body: { flex: 1, minWidth: 0, gap: 6 },
  title: { color: L.text, fontSize: 13, fontFamily: 'JetBrainsMono_700Bold' },
  chips: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chip: {
    color: L.muted, fontSize: 9, fontFamily: 'JetBrainsMono_700Bold', textTransform: 'uppercase', letterSpacing: 1,
    borderWidth: 1, borderColor: L.border, paddingHorizontal: 6, paddingVertical: 2,
  },
  chipOk: { color: L.success, borderColor: 'rgba(52,211,153,0.4)' },
  chipNew: { color: '#22d3ee', borderColor: 'rgba(34,211,238,0.4)' },
  trash: { padding: 6 },
}));
