import { themedStyles } from '@/theme/themedStyles';
import { Pressable, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router, type Href } from 'expo-router';
import { Crown, Flame, Gamepad2, Star, Trophy } from 'lucide-react-native';

import {
  fmtPlaytime,
  useProShowcase,
  useProfileSummary,
  type ShowcaseGame,
  type SummaryGame,
} from '@/api/profileSummary';
import { L } from '@/constants/lustre';

const DNA_COLORS = ['#FF2D8F', '#8338EC', '#22D3EE', '#FACC15', '#34D399', '#F97316'];
const DAY_LABELS = ['Пн', '', 'Ср', '', 'Пт', '', 'Вс'];

const openGame = (id?: number) => {
  if (id) router.push(`/game/${id}` as Href);
};

/**
 * Сводка профиля, как в десктопном лаунчере: сейчас играет, любимая игра, топ недели,
 * карта активности за 16 недель, ДНК игрока по жанрам и недавние игры.
 */
export function ProfileSummaryBlocks({ username }: { username: string }) {
  const s = useProfileSummary(username);
  if (!s || s.hidden) return null;

  const hasAny =
    !!s.now_playing || !!s.favorite || !!s.week_top?.length || !!s.heatmap || !!s.dna?.length || !!s.recent?.length;
  if (!hasAny) return null;

  return (
    <View style={styles.wrap}>
      {s.now_playing ? (
        <Pressable
          onPress={() => openGame(s.now_playing?.game_id)}
          style={({ pressed }) => [styles.nowCard, pressed && styles.pressed]}>
          {s.now_playing.cover ? <Image source={{ uri: s.now_playing.cover }} style={styles.nowCover} contentFit="cover" /> : null}
          <View style={styles.flex}>
            <Text style={styles.nowLabel}>Сейчас играет</Text>
            <Text style={styles.nowTitle} numberOfLines={1}>{s.now_playing.title}</Text>
          </View>
          <Gamepad2 size={18} color={L.success} />
        </Pressable>
      ) : null}

      {s.favorite ? (
        <Block title="Любимая игра" icon={<Star size={13} color="#FACC15" />}>
          <GameRow g={s.favorite} big />
        </Block>
      ) : null}

      {s.week_top?.length ? (
        <Block title="Топ недели" icon={<Flame size={13} color={L.accent} />}>
          {s.week_top.map((g, i) => (
            <GameRow key={g.game_id} g={g} rank={i + 1} />
          ))}
        </Block>
      ) : null}

      {s.heatmap ? <Heatmap data={s.heatmap} /> : null}

      {s.dna?.length ? (
        <Block title="ДНК игрока">
          <View style={styles.dnaBar}>
            {s.dna.map((d, i) => (
              <View key={d.name} style={{ flex: Math.max(1, d.pct), backgroundColor: DNA_COLORS[i % DNA_COLORS.length] }} />
            ))}
          </View>
          <View style={styles.dnaLegend}>
            {s.dna.map((d, i) => (
              <View key={d.name} style={styles.dnaItem}>
                <View style={[styles.dnaDot, { backgroundColor: DNA_COLORS[i % DNA_COLORS.length] }]} />
                <Text style={styles.dnaText}>
                  {d.name} <Text style={styles.muted}>{Math.round(d.pct)}%</Text>
                </Text>
              </View>
            ))}
          </View>
        </Block>
      ) : null}

      {s.recent?.length ? (
        <Block title="Недавние игры">
          {s.recent.slice(0, 5).map((g) => (
            <GameRow key={g.game_id} g={g} showAch />
          ))}
        </Block>
      ) : null}
    </View>
  );
}

function Heatmap({ data }: { data: { start: string; days: number[]; best_ms: number; streak: number } }) {
  const weeks: number[][] = [];
  for (let i = 0; i < data.days.length; i += 7) weeks.push(data.days.slice(i, i + 7));
  const best = Math.max(1, data.best_ms);
  const activeDays = data.days.filter((d) => d > 0).length;

  const cellColor = (ms: number) => {
    if (ms < 0) return 'transparent';
    if (ms === 0) return 'rgba(255,255,255,0.05)';
    const r = ms / best;
    const alpha = r > 0.75 ? 'FF' : r > 0.5 ? 'BB' : r > 0.25 ? '80' : '4D';
    return `${L.accent}${alpha}`;
  };

  return (
    <Block title="Карта активности">
      <View style={styles.heatRow}>
        <View style={styles.heatLabels}>
          {DAY_LABELS.map((d, i) => (
            <Text key={i} style={styles.heatLabel}>{d}</Text>
          ))}
        </View>
        <View style={styles.heatGrid}>
          {weeks.map((w, wi) => (
            <View key={wi} style={styles.heatCol}>
              {w.map((ms, di) => (
                <View key={di} style={[styles.heatCell, { backgroundColor: cellColor(ms) }]} />
              ))}
            </View>
          ))}
        </View>
      </View>
      <Text style={styles.heatFoot}>
        Активных дней: {activeDays}
        {data.streak > 0 ? `  ·  серия: ${data.streak} дн.` : ''}
        {data.best_ms > 0 ? `  ·  рекорд: ${fmtPlaytime(data.best_ms)}` : ''}
      </Text>
    </Block>
  );
}

function GameRow({ g, rank, big, showAch }: { g: SummaryGame | ShowcaseGame; rank?: number; big?: boolean; showAch?: boolean }) {
  const sg = g as SummaryGame;
  return (
    <Pressable onPress={() => openGame(g.game_id)} style={({ pressed }) => [styles.gameRow, pressed && styles.pressed]}>
      {rank ? <Text style={styles.rank}>{rank}</Text> : null}
      {g.cover ? (
        <Image source={{ uri: g.cover }} style={big ? styles.coverBig : styles.cover} contentFit="cover" />
      ) : (
        <View style={big ? styles.coverBig : styles.cover} />
      )}
      <View style={styles.flex}>
        <Text style={styles.gameTitle} numberOfLines={1}>{g.title}</Text>
        <Text style={styles.gameMeta} numberOfLines={1}>
          {fmtPlaytime(g.playtime_ms)}
          {showAch && sg.achievements_total ? `  ·  ${sg.achievements_unlocked ?? 0}/${sg.achievements_total} дост.` : ''}
        </Text>
      </View>
    </Pressable>
  );
}

function Block({ title, icon, children }: { title: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <View style={styles.block}>
      <View style={styles.blockHead}>
        {icon}
        <Text style={styles.blockTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

/** Pro-витрина: сводка времени, топ игр за всё время, неделя и редкие достижения */
export function ProShowcaseBlock({ username, isPro }: { username: string; isPro?: boolean }) {
  const s = useProShowcase(username, isPro);
  if (!s || !s.enabled || s.hidden) return null;
  const nf = new Intl.NumberFormat('ru-RU');

  return (
    <View style={[styles.block, styles.proBlock]}>
      <View style={styles.blockHead}>
        <Crown size={13} color="#FACC15" />
        <Text style={[styles.blockTitle, { color: '#FACC15' }]}>Pro-витрина</Text>
      </View>
      <View style={styles.proStats}>
        <ProStat value={fmtPlaytime(s.total_ms)} label="Всего" />
        <ProStat value={fmtPlaytime(s.week_ms)} label="За неделю" />
        <ProStat value={nf.format(s.games_played ?? 0)} label="Игр" />
        <ProStat value={nf.format(s.achievements ?? 0)} label="Достиж." />
      </View>
      {s.top_games?.length ? (
        <>
          <Text style={styles.subTitle}>Больше всего времени</Text>
          {s.top_games.map((g, i) => (
            <GameRow key={g.game_id} g={g} rank={i + 1} />
          ))}
        </>
      ) : null}
      {s.rare?.length ? (
        <>
          <Text style={styles.subTitle}>Редкие достижения</Text>
          {s.rare.map((a) => (
            <View key={`${a.game_id}-${a.display_name}`} style={styles.achRow}>
              {a.icon ? <Image source={{ uri: a.icon }} style={styles.achIcon} /> : <Trophy size={20} color={L.muted} />}
              <View style={styles.flex}>
                <Text style={styles.gameTitle} numberOfLines={1}>{a.display_name}</Text>
                <Text style={styles.gameMeta} numberOfLines={1}>{a.title}</Text>
              </View>
              <Text style={styles.achPct}>{a.global_percent.toFixed(1)}%</Text>
            </View>
          ))}
        </>
      ) : null}
    </View>
  );
}

function ProStat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.proStat}>
      <Text style={styles.proStatValue} numberOfLines={1}>{value}</Text>
      <Text style={styles.proStatLabel} numberOfLines={1}>{label}</Text>
    </View>
  );
}

const styles = themedStyles(() => ({
  wrap: { gap: 14, paddingHorizontal: 20, marginTop: 20 },
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.7 },
  muted: { color: L.muted },

  nowCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10,
    backgroundColor: 'rgba(52,211,153,0.08)', borderWidth: 1, borderColor: 'rgba(52,211,153,0.35)',
  },
  nowCover: { width: 64, height: 30, backgroundColor: L.card },
  nowLabel: { color: L.success, fontSize: 10, fontFamily: 'JetBrainsMono_700Bold', textTransform: 'uppercase', letterSpacing: 1 },
  nowTitle: { color: L.text, fontSize: 14, fontFamily: 'JetBrainsMono_700Bold', marginTop: 2 },

  block: { backgroundColor: L.card, borderWidth: 1, borderColor: L.border, padding: 14, gap: 10 },
  proBlock: { borderColor: 'rgba(250,204,21,0.35)', marginHorizontal: 20, marginTop: 20 },
  blockHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  blockTitle: { color: L.muted, fontSize: 10, fontFamily: 'JetBrainsMono_700Bold', textTransform: 'uppercase', letterSpacing: 2 },
  subTitle: { color: L.muted, fontSize: 10, fontFamily: 'JetBrainsMono_700Bold', textTransform: 'uppercase', letterSpacing: 1, marginTop: 4 },

  gameRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rank: { color: L.accent, fontSize: 14, fontFamily: 'Tiny5', width: 16, textAlign: 'center' },
  cover: { width: 72, height: 34, backgroundColor: L.cardAlt },
  coverBig: { width: 120, height: 56, backgroundColor: L.cardAlt },
  gameTitle: { color: L.text, fontSize: 13, fontFamily: 'JetBrainsMono_700Bold' },
  gameMeta: { color: L.muted, fontSize: 11, fontFamily: 'JetBrainsMono_400Regular', marginTop: 2 },

  heatRow: { flexDirection: 'row', gap: 4 },
  heatLabels: { gap: 2 },
  heatLabel: { color: L.muted, fontSize: 8, height: 14, lineHeight: 14, fontFamily: 'JetBrainsMono_400Regular', width: 16 },
  heatGrid: { flex: 1, flexDirection: 'row', gap: 2, justifyContent: 'space-between' },
  heatCol: { flex: 1, gap: 2, maxWidth: 16 },
  heatCell: { height: 14 },
  heatFoot: { color: L.muted, fontSize: 11, fontFamily: 'JetBrainsMono_400Regular' },

  dnaBar: { flexDirection: 'row', height: 10, overflow: 'hidden', gap: 2 },
  dnaLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  dnaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dnaDot: { width: 8, height: 8 },
  dnaText: { color: L.text, fontSize: 12, fontFamily: 'JetBrainsMono_400Regular' },

  proStats: { flexDirection: 'row', gap: 6 },
  proStat: { flex: 1, backgroundColor: L.cardAlt, paddingVertical: 10, alignItems: 'center' },
  proStatValue: { color: '#FACC15', fontSize: 12, fontFamily: 'JetBrainsMono_700Bold' },
  proStatLabel: { color: L.muted, fontSize: 9, fontFamily: 'JetBrainsMono_700Bold', textTransform: 'uppercase', marginTop: 4 },
  achRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  achIcon: { width: 32, height: 32, backgroundColor: L.cardAlt },
  achPct: { color: '#FACC15', fontSize: 12, fontFamily: 'JetBrainsMono_700Bold' },
}));
