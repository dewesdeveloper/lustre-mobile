import { themedStyles } from '@/theme/themedStyles';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, type Href } from 'expo-router';

import { fmtPlaytime, getUserTop, type TopBoard, type TopResult } from '@/api/profileSummary';
import ProNick from '@/components/profile/ProNick';
import DataState from '@/components/ui/DataState';
import ScreenHeader from '@/components/ui/ScreenHeader';
import { L } from '@/constants/lustre';
import { apiError } from '@/utils/apiError';

const BOARDS: { id: TopBoard; label: string }[] = [
  { id: 'level', label: 'Уровень' },
  { id: 'playtime', label: 'Время в играх' },
  { id: 'badges', label: 'Значки' },
  { id: 'reviews', label: 'Отзывы' },
];

const nf = new Intl.NumberFormat('ru-RU');
const MEDALS = ['#FACC15', '#CBD5E1', '#F59E0B'];

function fmtValue(board: TopBoard, v: number): string {
  if (board === 'playtime') return fmtPlaytime(v);
  // сервер кодирует уровень и опыт одним числом: level * 1 000 000 + xp
  if (board === 'level') return `${nf.format(Math.floor(v / 1000000))} ур.`;
  return nf.format(v);
}

/** Топы игроков — как в лаунчере: уровень, время в играх, значки, отзывы. Только открытые профили. */
export default function TopsScreen() {
  const [board, setBoard] = useState<TopBoard>('level');
  const [data, setData] = useState<TopResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    getUserTop(board)
      .then(setData)
      .catch((e) => {
        setData(null);
        setError(apiError(e, 'Не удалось загрузить рейтинг'));
      })
      .finally(() => setLoading(false));
  }, [board]);

  useFocusEffect(load);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title="Топы игроков" />

      <View style={styles.tabs}>
        {BOARDS.map((b) => {
          const active = b.id === board;
          return (
            <Pressable key={b.id} onPress={() => setBoard(b.id)} style={[styles.tab, active && styles.tabActive]}>
              <Text style={[styles.tabText, active && styles.tabTextActive]} numberOfLines={1}>{b.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {data?.me ? (
        <View style={styles.me}>
          <Text style={styles.meText}>
            {data.me.rank > 0 ? `Вы на ${data.me.rank} месте` : 'Вы пока вне топа'}
          </Text>
          <Text style={styles.meValue}>{fmtValue(board, data.me.value)}</Text>
        </View>
      ) : null}

      {loading || error ? (
        <DataState loading={loading} error={error} onRetry={load} />
      ) : (
        <FlatList
          data={data?.entries || []}
          keyExtractor={(e) => String(e.user.id)}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<DataState empty emptyText="Рейтинг пока пуст" />}
          ListFooterComponent={
            data?.updated_at ? (
              <Text style={styles.foot}>
                Обновлено {new Date(data.updated_at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })} · пересчёт
                раз в 10 минут
              </Text>
            ) : null
          }
          renderItem={({ item: e }) => (
            <Pressable
              onPress={() => router.push(`/profile/${e.user.username}` as Href)}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
              <Text style={[styles.rank, e.rank <= 3 && { color: MEDALS[e.rank - 1] }]}>{e.rank}</Text>
              {e.user.avatar_url ? (
                <Image source={{ uri: e.user.avatar_url }} style={styles.avatar} cachePolicy="memory-disk" />
              ) : (
                <View style={[styles.avatar, styles.avatarFallback]}>
                  <Text style={styles.avatarText}>{(e.user.username || '?')[0]?.toUpperCase()}</Text>
                </View>
              )}
              <View style={styles.body}>
                <ProNick
                  name={e.user.display_name || e.user.username}
                  isPro={e.user.is_pro}
                  nickStyle={e.user.nick_style}
                  style={styles.name}
                  numberOfLines={1}
                />
                <Text style={styles.uname} numberOfLines={1}>@{e.user.username}</Text>
              </View>
              <Text style={styles.value}>{fmtValue(board, e.value)}</Text>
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
  tabs: { flexDirection: 'row', gap: 6, paddingHorizontal: 16, paddingBottom: 12 },
  tab: { flex: 1, borderWidth: 1, borderColor: L.border, backgroundColor: L.card, paddingVertical: 8, alignItems: 'center' },
  tabActive: { borderColor: L.accent, backgroundColor: 'rgba(255,0,110,0.16)' },
  tabText: { color: L.muted, fontSize: 10, fontFamily: 'JetBrainsMono_700Bold' },
  tabTextActive: { color: '#fff' },
  me: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginHorizontal: 16, marginBottom: 10, padding: 12, borderWidth: 1, borderColor: L.borderStrong, backgroundColor: L.card,
  },
  meText: { color: L.text, fontSize: 12, fontFamily: 'JetBrainsMono_700Bold' },
  meValue: { color: L.accent, fontSize: 12, fontFamily: 'JetBrainsMono_700Bold' },
  list: { paddingHorizontal: 16, paddingBottom: 32, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: L.card, borderWidth: 1, borderColor: L.border, padding: 10 },
  rank: { color: L.muted, fontSize: 16, fontFamily: 'Tiny5', width: 28, textAlign: 'center' },
  avatar: { width: 36, height: 36, backgroundColor: L.cardAlt },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: L.text, fontSize: 16, fontFamily: 'Tiny5' },
  body: { flex: 1, minWidth: 0 },
  name: { color: L.text, fontSize: 13, fontFamily: 'JetBrainsMono_700Bold' },
  uname: { color: L.muted, fontSize: 11, fontFamily: 'JetBrainsMono_400Regular', marginTop: 2 },
  value: { color: L.accent, fontSize: 12, fontFamily: 'JetBrainsMono_700Bold' },
  foot: { color: L.muted, fontSize: 11, fontFamily: 'JetBrainsMono_400Regular', textAlign: 'center', marginTop: 12 },
}));
