import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { AlertTriangle, CheckCircle2, MonitorDown, Pause, Play, PackageCheck, XCircle } from 'lucide-react-native';

import api from '@/api/client';
import DataState from '@/components/ui/DataState';
import { apiError } from '@/utils/apiError';
import { L } from '@/constants/lustre';
import { themedStyles } from '@/theme/themedStyles';

// Загрузки на компьютере: лаунчер Lustre присылает серверу состояние своих загрузок, здесь оно
// видно с прогрессом и скоростью. Скачанную игру можно поставить, загрузку — приостановить или
// продолжить. Окно прав администратора Windows подтверждается только за компьютером.

type Device = { device_id: string; name: string; online: boolean; last_seen_at: string };
type InstallState = { phase: string; percent: number; bytes?: number; queued?: boolean; attention?: string };
type Item = {
  id: string; title: string; game_id: number; status: string; progress: number;
  size: number; downloaded: number; speed: number; eta: number; source: string; auto: boolean;
  error?: string; install?: InstallState;
};
type Finished = { id: string; title: string; ok: boolean; error?: string; at: number };
type State = {
  device: Device; items: Item[]; finished: Finished[]; disabled: boolean;
  updated_at: string | null; supported: boolean;
};

const POLL_MS = 3000;

const ATTENTION_TEXT: Record<string, string> = {
  admin: 'Установщик ждёт подтверждения прав администратора Windows — подтвердите на компьютере',
  threat: 'Защитник Windows нашёл угрозу — решение принимается на компьютере',
  crack: 'Нужно выбрать вариант кряка на компьютере',
  wizard: 'Открыт мастер установки — завершите его на компьютере',
  folder: 'Лаунчер спрашивает папку установки на компьютере',
};

function fmtBytes(n: number): string {
  if (!n || n < 0) return '0 Б';
  const u = ['Б', 'КБ', 'МБ', 'ГБ', 'ТБ'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${u[i]}`;
}

function fmtEta(s: number): string {
  if (!s) return '';
  if (s < 60) return `${s} с`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} мин`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h} ч ${m % 60} мин` : `${Math.round(h / 24)} дн`;
}

function ago(iso: string | null): string {
  const t = iso ? new Date(iso).getTime() : 0;
  if (!t) return '';
  const min = Math.round((Date.now() - t) / 60000);
  if (min < 1) return 'только что';
  if (min < 60) return `${min} мин назад`;
  const h = Math.round(min / 60);
  return h < 48 ? `${h} ч назад` : `${Math.round(h / 24)} дн назад`;
}

function statusText(it: Item): string {
  if (it.install) {
    if (it.install.queued) return 'Ждёт окончания другой установки';
    if (it.install.phase === 'scan') return 'Проверка Защитником Windows';
    if (it.install.phase === 'installer') return 'Установка в мастере';
    return it.install.percent >= 0 ? `Установка — ${Math.round(it.install.percent)}%` : 'Установка';
  }
  switch (it.status) {
    case 'downloading': return it.speed > 0 ? 'Загрузка' : 'Ищем, у кого скачать';
    case 'paused': return 'Пауза';
    case 'completed': case 'seeding': return it.auto ? 'Скачано — установится автоматически' : 'Скачано — ждёт установки';
    case 'error': return it.error || 'Ошибка';
    case 'queued': return 'В очереди';
    case 'checking': return 'Проверка файлов';
    case 'metadata': return 'Получение данных раздачи';
    default: return it.status;
  }
}

export default function PcDownloadsScreen() {
  const params = useLocalSearchParams<{ device?: string }>();
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [deviceId, setDeviceId] = useState(typeof params.device === 'string' ? params.device : '');
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string>(''); // id загрузки, для которой идёт команда
  const [cmdError, setCmdError] = useState<Record<string, string>>({});
  const alive = useRef(true);

  useEffect(() => () => { alive.current = false; }, []);

  const loadDevices = useCallback(() => {
    setError('');
    api.get('/remote/devices')
      .then(({ data }) => {
        const list: Device[] = data?.devices || [];
        if (!alive.current) return;
        setDevices(list);
        setDeviceId((cur) => (cur && list.some((d) => d.device_id === cur) ? cur : (list.find((d) => d.online) || list[0])?.device_id || ''));
      })
      .catch((e) => { if (alive.current) { setDevices([]); setError(apiError(e, 'Не удалось загрузить компьютеры')); } });
  }, []);

  const loadState = useCallback(() => {
    if (!deviceId) return;
    api.get(`/remote/devices/${encodeURIComponent(deviceId)}/downloads`)
      .then(({ data }) => { if (alive.current) { setState(data as State); setError(''); } })
      .catch((e) => { if (alive.current) setError(apiError(e, 'Не удалось получить загрузки')); });
  }, [deviceId]);

  useFocusEffect(useCallback(() => { loadDevices(); }, [loadDevices]));

  // опрос, пока экран открыт
  useFocusEffect(useCallback(() => {
    setState(null);
    loadState();
    const t = setInterval(loadState, POLL_MS);
    return () => clearInterval(t);
  }, [loadState]));

  const command = async (item: Item, action: 'install' | 'pause' | 'resume') => {
    setBusy(item.id);
    setCmdError((p) => ({ ...p, [item.id]: '' }));
    try {
      await api.post(`/remote/devices/${encodeURIComponent(deviceId)}/downloads/command`, { action, download_id: item.id });
      loadState();
    } catch (e) {
      setCmdError((p) => ({ ...p, [item.id]: apiError(e, 'Не удалось отправить команду') }));
    } finally {
      setBusy('');
    }
  };

  const device = state?.device || devices?.find((d) => d.device_id === deviceId);
  const online = !!state?.device.online;

  const renderItem = ({ item }: { item: Item }) => {
    const pct = item.install && item.install.percent >= 0 ? item.install.percent / 100 : item.progress;
    const canInstall = online && !item.install && (item.status === 'completed' || item.status === 'seeding') && !item.auto;
    const canPause = online && !item.install && item.status === 'downloading';
    const canResume = online && !item.install && item.status === 'paused';
    const attention = item.install?.attention;
    const working = busy === item.id;
    return (
      <View style={[styles.card, attention ? styles.cardAttention : null]}>
        <Text style={styles.gameTitle} numberOfLines={2}>{item.title || 'Игра'}</Text>
        <Text style={[styles.status, item.status === 'error' && styles.statusError]}>{statusText(item)}</Text>
        <View style={styles.bar}><View style={[styles.barFill, { width: `${Math.max(0, Math.min(1, pct)) * 100}%` }]} /></View>
        <View style={styles.metaRow}>
          <Text style={styles.meta}>
            {item.install
              ? item.install.bytes ? `записано ${fmtBytes(item.install.bytes)}` : ''
              : `${fmtBytes(item.downloaded)} из ${fmtBytes(item.size)} · ${Math.floor(item.progress * 100)}%`}
          </Text>
          {!item.install && item.status === 'downloading' && online ? (
            <Text style={styles.meta}>
              {fmtBytes(item.speed)}/с{item.eta ? ` · ещё ${fmtEta(item.eta)}` : ''}
            </Text>
          ) : null}
        </View>
        {attention ? (
          <View style={styles.attention}>
            <AlertTriangle size={14} color={L.neutral} />
            <Text style={styles.attentionText}>{ATTENTION_TEXT[attention] || 'Нужно действие на компьютере'}</Text>
          </View>
        ) : null}
        {cmdError[item.id] ? <Text style={styles.cmdError}>{cmdError[item.id]}</Text> : null}
        {canInstall || canPause || canResume ? (
          <View style={styles.actions}>
            {canInstall ? (
              <Pressable disabled={working} onPress={() => command(item, 'install')} style={({ pressed }) => [styles.btnPrimary, (pressed || working) && styles.pressed]}>
                {working ? <ActivityIndicator size="small" color="#000" /> : <PackageCheck size={16} color="#000" />}
                <Text style={styles.btnPrimaryText}>Установить</Text>
              </Pressable>
            ) : null}
            {canPause ? (
              <Pressable disabled={working} onPress={() => command(item, 'pause')} style={({ pressed }) => [styles.btn, (pressed || working) && styles.pressed]}>
                <Pause size={16} color={L.text} />
                <Text style={styles.btnText}>Пауза</Text>
              </Pressable>
            ) : null}
            {canResume ? (
              <Pressable disabled={working} onPress={() => command(item, 'resume')} style={({ pressed }) => [styles.btn, (pressed || working) && styles.pressed]}>
                <Play size={16} color={L.text} />
                <Text style={styles.btnText}>Продолжить</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>
    );
  };

  const header = (
    <View>
      {devices && devices.length > 1 ? (
        <View style={styles.devices}>
          {devices.map((d) => (
            <Pressable key={d.device_id} onPress={() => setDeviceId(d.device_id)} style={[styles.chip, d.device_id === deviceId && styles.chipActive]}>
              <View style={[styles.dot, { backgroundColor: d.online ? L.success : L.muted }]} />
              <Text style={styles.chipText} numberOfLines={1}>{d.name}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {device ? (
        <View style={styles.deviceRow}>
          <View style={[styles.dot, { backgroundColor: online ? L.success : L.muted }]} />
          <Text style={styles.deviceText} numberOfLines={1}>
            {device.name} · {online ? 'в сети' : `не в сети${state?.updated_at ? `, данные ${ago(state.updated_at)}` : ''}`}
          </Text>
        </View>
      ) : null}
      {state && !state.supported ? (
        <Text style={styles.notice}>Лаунчер на этом компьютере ещё не присылал загрузки — обновите его до последней версии и запустите.</Text>
      ) : null}
      {state?.disabled ? (
        <Text style={styles.notice}>Загрузки на телефоне выключены в лаунчере: Настройки → Хранилище → «Загрузки на телефоне».</Text>
      ) : null}
    </View>
  );

  const footer = state?.finished?.length ? (
    <View style={styles.finished}>
      <Text style={styles.sectionTitle}>Недавние установки</Text>
      {state.finished.map((f) => (
        <View key={`${f.id}@${f.at}`} style={styles.finishedRow}>
          {f.ok ? <CheckCircle2 size={14} color={L.success} /> : <XCircle size={14} color={L.danger} />}
          <Text style={styles.finishedText} numberOfLines={2}>
            {f.title || 'Игра'} — {f.ok ? 'установлена' : f.error || 'не удалось'}
          </Text>
        </View>
      ))}
    </View>
  ) : null;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} style={styles.back} hitSlop={8}>
          <Text style={styles.backText}>Назад</Text>
        </Pressable>
      </View>
      <View style={styles.head}>
        <View style={styles.titleRow}>
          <MonitorDown size={22} color={L.accent} />
          <Text style={styles.title}>Загрузки на ПК</Text>
        </View>
      </View>

      {devices === null || (deviceId && !state && !error) ? (
        <DataState loading />
      ) : devices.length === 0 ? (
        <DataState empty emptyText="Нет компьютеров — войдите в лаунчер Lustre на ПК под этим аккаунтом" />
      ) : error && !state ? (
        <DataState error={error} onRetry={() => { loadDevices(); loadState(); }} />
      ) : (
        <FlatList
          data={state?.items || []}
          keyExtractor={(it) => it.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          ListHeaderComponent={header}
          ListFooterComponent={footer}
          ListEmptyComponent={state?.disabled ? null : <DataState empty emptyText="На компьютере нет загрузок" />}
        />
      )}
    </SafeAreaView>
  );
}

const styles = themedStyles(() => ({
  safe: { flex: 1, backgroundColor: L.bg },
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  back: { padding: 4 },
  backText: { color: L.accent, fontSize: 14, fontFamily: 'JetBrainsMono_700Bold' },
  head: { paddingHorizontal: 16, paddingBottom: 4 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { color: L.text, fontSize: 26, fontFamily: 'Tiny5', fontStyle: 'italic', textTransform: 'uppercase', letterSpacing: -0.8 },

  list: { padding: 16, gap: 12 },
  devices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: L.border, paddingHorizontal: 10, paddingVertical: 6, maxWidth: '100%' },
  chipActive: { borderColor: L.accent, backgroundColor: L.cardAlt },
  chipText: { color: L.text, fontSize: 12, fontFamily: 'JetBrainsMono_400Regular' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  deviceRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  deviceText: { flex: 1, color: L.muted, fontSize: 12, fontFamily: 'JetBrainsMono_400Regular' },
  notice: {
    color: 'rgba(244,244,246,0.7)', fontSize: 12, fontFamily: 'JetBrainsMono_400Regular', lineHeight: 18,
    borderWidth: 1, borderColor: 'rgba(131,56,236,0.25)', backgroundColor: 'rgba(131,56,236,0.08)', padding: 12, marginBottom: 8,
  },

  card: { backgroundColor: L.card, borderWidth: 1, borderColor: L.border, padding: 12, gap: 6 },
  cardAttention: { borderColor: L.neutral },
  gameTitle: { color: L.text, fontSize: 14, fontFamily: 'JetBrainsMono_700Bold' },
  status: { color: L.accent, fontSize: 11, fontFamily: 'JetBrainsMono_700Bold', textTransform: 'uppercase', letterSpacing: 1 },
  statusError: { color: L.danger },
  bar: { height: 6, backgroundColor: L.cardAlt, overflow: 'hidden' },
  barFill: { height: 6, backgroundColor: L.accent },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  meta: { color: L.muted, fontSize: 11, fontFamily: 'JetBrainsMono_400Regular' },
  attention: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 4 },
  attentionText: { flex: 1, color: L.neutral, fontSize: 12, fontFamily: 'JetBrainsMono_400Regular', lineHeight: 17 },
  cmdError: { color: L.danger, fontSize: 12, fontFamily: 'JetBrainsMono_400Regular' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 6, flexWrap: 'wrap' },
  btnPrimary: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: L.accent, paddingHorizontal: 14, paddingVertical: 9 },
  btnPrimaryText: { color: '#000', fontSize: 12, fontFamily: 'JetBrainsMono_700Bold', textTransform: 'uppercase' },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: L.border, paddingHorizontal: 14, paddingVertical: 9 },
  btnText: { color: L.text, fontSize: 12, fontFamily: 'JetBrainsMono_700Bold', textTransform: 'uppercase' },
  pressed: { opacity: 0.7 },

  finished: { marginTop: 8, gap: 8 },
  sectionTitle: { color: L.muted, fontSize: 10, fontFamily: 'JetBrainsMono_700Bold', textTransform: 'uppercase', letterSpacing: 2 },
  finishedRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  finishedText: { flex: 1, color: L.text, fontSize: 12, fontFamily: 'JetBrainsMono_400Regular' },
}));
