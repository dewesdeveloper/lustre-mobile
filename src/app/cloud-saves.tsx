import { themedStyles } from '@/theme/themedStyles';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, type Href } from 'expo-router';
import { ChevronDown, ChevronUp, Pin, PinOff, Trash2 } from 'lucide-react-native';

import {
  deleteCloudSave,
  formatBytes,
  getCloudSaves,
  getCloudSavesSummary,
  pinCloudSave,
  type CloudSavesGame,
  type CloudSavesInfo,
  type CloudSavesSummary,
} from '@/api/cloudSaves';
import DataState from '@/components/ui/DataState';
import ScreenHeader from '@/components/ui/ScreenHeader';
import { L } from '@/constants/lustre';
import { apiError } from '@/utils/apiError';

const fmtDate = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '—';

/**
 * Облачные сохранения (Lustre Pro). Сами сохранения загружает и восстанавливает лаунчер на ПК;
 * на телефоне видно, что лежит в облаке, и можно закрепить или удалить версию.
 */
export default function CloudSavesScreen() {
  const [summary, setSummary] = useState<CloudSavesSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<number | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    getCloudSavesSummary()
      .then(setSummary)
      .catch((e) => setError(apiError(e, 'Не удалось загрузить облачные сохранения')))
      .finally(() => setLoading(false));
  }, []);

  useFocusEffect(load);

  const usedPct = summary && summary.quota > 0 ? Math.min(100, Math.round((summary.used / summary.quota) * 100)) : 0;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title="Облачные сохранения" />

      {loading || error ? (
        <DataState loading={loading} error={error} onRetry={load} />
      ) : !summary?.enabled && !summary?.games?.length ? (
        <View style={styles.center}>
          <Text style={styles.centerTitle}>Нужна подписка Lustre Pro</Text>
          <Text style={styles.centerText}>
            Лаунчер на ПК сохраняет файлы игр в облако после каждой сессии — до 20 версий на игру. Здесь можно смотреть
            версии, закреплять важные и удалять лишние.
          </Text>
          <Pressable onPress={() => router.push('/shop/subscriptions' as Href)} style={styles.cta}>
            <Text style={styles.ctaText}>Подробнее о Lustre Pro</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={summary?.games || []}
          keyExtractor={(g) => String(g.game_id)}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            summary ? (
              <View style={styles.quota}>
                <View style={styles.quotaHead}>
                  <Text style={styles.quotaLabel}>Занято</Text>
                  <Text style={styles.quotaValue}>
                    {formatBytes(summary.used)} из {formatBytes(summary.quota)}
                  </Text>
                </View>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${usedPct}%` }]} />
                </View>
                <Text style={styles.hint}>
                  Загружает и восстанавливает сохранения лаунчер на ПК. До {summary.versions_per_game} версий на игру,
                  старые удаляются автоматически — кроме закреплённых.
                  {!summary.enabled ? ' Подписка закончилась: новые версии не загружаются.' : ''}
                </Text>
              </View>
            ) : null
          }
          ListEmptyComponent={<DataState empty emptyText="В облаке пока нет сохранений" />}
          renderItem={({ item }) => (
            <GameSaves
              game={item}
              expanded={open === item.game_id}
              onToggle={() => setOpen((v) => (v === item.game_id ? null : item.game_id))}
              onChanged={load}
            />
          )}
        />
      )}
    </SafeAreaView>
  );
}

function GameSaves({
  game,
  expanded,
  onToggle,
  onChanged,
}: {
  game: CloudSavesGame;
  expanded: boolean;
  onToggle: () => void;
  onChanged: () => void;
}) {
  const [info, setInfo] = useState<CloudSavesInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const loadVersions = useCallback(() => {
    setError('');
    getCloudSaves(game.game_id)
      .then(setInfo)
      .catch((e) => setError(apiError(e, 'Не удалось загрузить версии')));
  }, [game.game_id]);

  const toggle = () => {
    if (!expanded && !info) loadVersions();
    onToggle();
  };

  const pin = async (id: number, pinned: boolean) => {
    setBusy(true);
    try {
      await pinCloudSave(game.game_id, id, pinned);
      loadVersions();
    } catch (e) {
      Alert.alert('Не удалось', apiError(e, 'Не удалось изменить закрепление'));
    } finally {
      setBusy(false);
    }
  };

  const remove = (id: number) => {
    Alert.alert('Удалить версию?', 'Эту версию сохранений нельзя будет восстановить.', [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await deleteCloudSave(game.game_id, id);
            loadVersions();
            onChanged();
          } catch (e) {
            Alert.alert('Не удалось', apiError(e, 'Не удалось удалить версию'));
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  const pinnedCount = info?.versions.filter((v) => v.pinned).length ?? 0;
  const maxPinned = info?.max_pinned ?? 0;

  return (
    <View style={styles.card}>
      <Pressable onPress={toggle} style={({ pressed }) => [styles.cardHead, pressed && styles.pressed]}>
        {game.cover ? (
          <Image source={{ uri: game.cover }} style={styles.cover} contentFit="cover" cachePolicy="memory-disk" />
        ) : (
          <View style={styles.cover} />
        )}
        <View style={styles.body}>
          <Text style={styles.title} numberOfLines={1}>{game.title}</Text>
          <Text style={styles.meta} numberOfLines={1}>
            {game.versions} верс. · {formatBytes(game.size)} · {fmtDate(game.last_saved)}
          </Text>
        </View>
        {expanded ? <ChevronUp size={16} color={L.muted} /> : <ChevronDown size={16} color={L.muted} />}
      </Pressable>

      {expanded ? (
        <View style={styles.versions}>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {!info && !error ? <ActivityIndicator color={L.accent} style={styles.loader} /> : null}
          {info?.versions.map((v, i) => (
            <View key={v.id} style={styles.version}>
              <View style={styles.body}>
                <Text style={styles.vTitle} numberOfLines={1}>
                  {fmtDate(v.saved_at || v.created_at)}
                  {i === 0 ? '  · последняя' : ''}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {v.device_name || 'ПК'} · {formatBytes(v.size)} · файлов: {v.files}
                </Text>
              </View>
              <Pressable
                disabled={busy || (!v.pinned && maxPinned > 0 && pinnedCount >= maxPinned)}
                onPress={() => void pin(v.id, !v.pinned)}
                hitSlop={8}
                style={styles.iconBtn}>
                {v.pinned ? <Pin size={16} color={L.accent} fill={L.accent} /> : <PinOff size={16} color={L.muted} />}
              </Pressable>
              <Pressable disabled={busy} onPress={() => remove(v.id)} hitSlop={8} style={styles.iconBtn}>
                <Trash2 size={16} color={L.muted} />
              </Pressable>
            </View>
          ))}
          {info && maxPinned > 0 ? (
            <Text style={styles.hint}>
              Закреплено {pinnedCount} из {maxPinned}: закреплённые версии не удаляются при ротации.
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = themedStyles(() => ({
  safe: { flex: 1, backgroundColor: L.bg },
  pressed: { opacity: 0.7 },
  loader: { marginVertical: 10 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  centerTitle: { color: L.text, fontSize: 18, fontFamily: 'Tiny5', textAlign: 'center' },
  centerText: { color: L.muted, fontSize: 13, fontFamily: 'JetBrainsMono_400Regular', textAlign: 'center', lineHeight: 20 },
  cta: { backgroundColor: L.accent, paddingHorizontal: 18, paddingVertical: 12, marginTop: 6 },
  ctaText: { color: '#fff', fontSize: 12, fontFamily: 'JetBrainsMono_700Bold', textTransform: 'uppercase' },

  list: { paddingHorizontal: 16, paddingBottom: 32, gap: 10 },
  quota: { backgroundColor: L.card, borderWidth: 1, borderColor: L.border, padding: 14, gap: 8, marginBottom: 6 },
  quotaHead: { flexDirection: 'row', justifyContent: 'space-between' },
  quotaLabel: { color: L.muted, fontSize: 11, fontFamily: 'JetBrainsMono_700Bold', textTransform: 'uppercase', letterSpacing: 1 },
  quotaValue: { color: L.text, fontSize: 12, fontFamily: 'JetBrainsMono_700Bold' },
  track: { height: 6, backgroundColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: L.accent },
  hint: { color: L.muted, fontSize: 11, fontFamily: 'JetBrainsMono_400Regular', lineHeight: 16 },
  error: { color: L.danger, fontSize: 12, fontFamily: 'JetBrainsMono_400Regular' },

  card: { backgroundColor: L.card, borderWidth: 1, borderColor: L.border },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10 },
  cover: { width: 80, height: 37, backgroundColor: L.cardAlt },
  body: { flex: 1, minWidth: 0 },
  title: { color: L.text, fontSize: 13, fontFamily: 'JetBrainsMono_700Bold' },
  meta: { color: L.muted, fontSize: 11, fontFamily: 'JetBrainsMono_400Regular', marginTop: 2 },
  versions: { borderTopWidth: 1, borderTopColor: L.border, padding: 10, gap: 8 },
  version: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  vTitle: { color: L.text, fontSize: 12, fontFamily: 'JetBrainsMono_700Bold' },
  iconBtn: { padding: 6 },
}));
