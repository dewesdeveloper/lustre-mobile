import { themedStyles } from '@/theme/themedStyles';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, TextInput, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { Crown, MoreHorizontal, Search, Shield } from 'lucide-react-native';

import {
  addCommunityModerator, banCommunityMember, getCommunityBans, getCommunityMembers, kickCommunityMember,
  removeCommunityModerator, unbanCommunityMember, type CommunityBanEntry, type CommunityMember, type CommunityRole,
} from '@/api/community';
import AvatarFrame from '@/components/profile/AvatarFrame';
import { L } from '@/constants/lustre';
import { useAuth } from '@/context/AuthContext';
import { apiError } from '@/utils/apiError';
import { canModerate } from '@/utils/roles';

const PAGE = 50;

/**
 * Участники сообщества (как в лаунчере): владелец, модераторы, остальные. Владелец назначает
 * модераторов; владелец и модераторы исключают и банят обычных участников (модератор — не других
 * модераторов). Модератор может сам сложить с себя полномочия.
 */
export default function CommunityMembersSection({ communityId, onChanged }: { communityId: number; onChanged?: () => void }) {
  const { user } = useAuth();
  const [view, setView] = useState<'members' | 'bans'>('members');
  const [q, setQ] = useState('');
  const [members, setMembers] = useState<CommunityMember[]>([]);
  const [total, setTotal] = useState(0);
  const [myRole, setMyRole] = useState<CommunityRole>('');
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [bans, setBans] = useState<CommunityBanEntry[] | null>(null);
  const reqId = useRef(0);

  const staff = canModerate(user?.role);
  const isOwner = myRole === 'owner' || staff;

  const load = useCallback(async (offset = 0) => {
    const id = ++reqId.current;
    setLoading(true);
    try {
      const page = await getCommunityMembers(communityId, { q: q.trim() || undefined, limit: PAGE, offset });
      if (id !== reqId.current) return;
      setMembers((prev) => (offset ? [...prev, ...page.members] : page.members));
      setTotal(page.total);
      setMyRole(page.my_role);
      setCanManage(page.can_manage);
    } catch {
      // список останется прежним
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, [communityId, q]);

  useEffect(() => {
    const t = setTimeout(() => void load(0), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  const loadBans = useCallback(() => {
    setBans(null);
    getCommunityBans(communityId).then(setBans).catch(() => setBans([]));
  }, [communityId]);

  useEffect(() => {
    if (view !== 'bans') return;
    const t = setTimeout(loadBans, 0);
    return () => clearTimeout(t);
  }, [view, loadBans]);

  /** Может ли текущий пользователь исключать/банить этого участника */
  const canActOn = (m: CommunityMember) => {
    if (!canManage || m.user_id === user?.id || m.role === 'owner') return false;
    if (isOwner) return true;
    return m.role === 'member';
  };

  const run = async (fn: () => Promise<unknown>, title: string) => {
    try {
      await fn();
      await load(0);
      onChanged?.();
    } catch (e) {
      Alert.alert(title, apiError(e, 'Ошибка'));
    }
  };

  const confirm = (title: string, message: string, action: string, fn: () => Promise<unknown>, failTitle: string) =>
    Alert.alert(title, message, [
      { text: 'Отмена', style: 'cancel' },
      { text: action, style: 'destructive', onPress: () => void run(fn, failTitle) },
    ]);

  const openMenu = (m: CommunityMember) => {
    const name = m.display_name || m.username;
    const self = m.user_id === user?.id;
    const buttons: { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }[] = [];
    buttons.push({ text: 'Открыть профиль', onPress: () => router.push(`/profile/${m.username}` as Href) });
    if (isOwner && m.role === 'member') {
      buttons.push({
        text: 'Назначить модератором',
        onPress: () => void run(() => addCommunityModerator(communityId, m.user_id), 'Не удалось назначить'),
      });
    }
    if (m.role === 'moderator' && (isOwner || self)) {
      buttons.push({
        text: self ? 'Сложить полномочия' : 'Снять модератора',
        onPress: () => void run(() => removeCommunityModerator(communityId, m.user_id), 'Не удалось снять модератора'),
      });
    }
    if (canActOn(m)) {
      buttons.push({
        text: 'Исключить',
        style: 'destructive',
        onPress: () => confirm('Исключить участника?', `Исключить ${name}? Он сможет вступить снова.`, 'Исключить',
          () => kickCommunityMember(communityId, m.user_id), 'Не удалось исключить'),
      });
      buttons.push({
        text: 'Забанить',
        style: 'destructive',
        onPress: () => confirm('Забанить участника?',
          `Забанить ${name}? Он будет исключён и не сможет вступить снова, пока бан не снимут.`, 'Забанить',
          () => banCommunityMember(communityId, m.user_id), 'Не удалось забанить'),
      });
    }
    buttons.push({ text: 'Отмена', style: 'cancel' });
    Alert.alert(name, `@${m.username}`, buttons);
  };

  const unban = (b: CommunityBanEntry) => {
    const name = b.user?.profile?.display_name || b.user?.username || `#${b.user_id}`;
    Alert.alert('Снять бан?', `${name} снова сможет вступить в сообщество.`, [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Снять бан',
        onPress: () =>
          void unbanCommunityMember(communityId, b.user_id)
            .then(loadBans)
            .catch((e) => Alert.alert('Не удалось снять бан', apiError(e, 'Ошибка'))),
      },
    ]);
  };

  return (
    <View style={styles.box}>
      <View style={styles.tabs}>
        <Pressable onPress={() => setView('members')} style={[styles.tab, view === 'members' && styles.tabOn]}>
          <Text style={[styles.tabText, view === 'members' && styles.tabTextOn]}>Участники ({total})</Text>
        </Pressable>
        {canManage ? (
          <Pressable onPress={() => setView('bans')} style={[styles.tab, view === 'bans' && styles.tabOn]}>
            <Text style={[styles.tabText, view === 'bans' && styles.tabTextOn]}>Баны</Text>
          </Pressable>
        ) : null}
      </View>

      {view === 'members' ? (
        <>
          <View style={styles.search}>
            <Search size={14} color={L.muted} />
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder="Ник или логин"
              placeholderTextColor={L.muted}
              style={styles.searchInput}
              autoCapitalize="none"
            />
          </View>
          {members.map((m) => {
            const hasMenu = canActOn(m) || (isOwner && m.role !== 'owner') || (m.role === 'moderator' && m.user_id === user?.id);
            return (
              <Pressable
                key={m.user_id}
                onPress={() => (hasMenu ? openMenu(m) : router.push(`/profile/${m.username}` as Href))}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                <AvatarFrame avatarUrl={m.avatar_url} size={36} fallback={m.display_name || m.username} />
                <View style={styles.rowInfo}>
                  <Text style={styles.name} numberOfLines={1}>{m.display_name || m.username}</Text>
                  <Text style={styles.login} numberOfLines={1}>@{m.username}</Text>
                </View>
                {m.role === 'owner' ? (
                  <View style={[styles.role, styles.roleOwner]}>
                    <Crown size={10} color="#fcd34d" />
                    <Text style={[styles.roleText, styles.roleOwnerText]}>владелец</Text>
                  </View>
                ) : m.role === 'moderator' ? (
                  <View style={[styles.role, styles.roleMod]}>
                    <Shield size={10} color="#22d3ee" />
                    <Text style={[styles.roleText, styles.roleModText]}>модератор</Text>
                  </View>
                ) : null}
                {hasMenu ? <MoreHorizontal size={16} color={L.muted} /> : null}
              </Pressable>
            );
          })}
          {loading ? <ActivityIndicator color={L.accent} style={styles.spinner} /> : null}
          {!loading && members.length === 0 ? <Text style={styles.note}>{q ? 'Никого не нашлось' : 'Участников пока нет'}</Text> : null}
          {!loading && members.length < total ? (
            <Pressable onPress={() => void load(members.length)} style={styles.more}>
              <Text style={styles.moreText}>Показать ещё ({total - members.length})</Text>
            </Pressable>
          ) : null}
        </>
      ) : bans === null ? (
        <ActivityIndicator color={L.accent} style={styles.spinner} />
      ) : bans.length === 0 ? (
        <Text style={styles.note}>Забаненных нет</Text>
      ) : (
        bans.map((b) => (
          <View key={b.user_id} style={styles.row}>
            <AvatarFrame avatarUrl={b.user?.profile?.avatar_url} size={36} fallback={b.user?.username} />
            <View style={styles.rowInfo}>
              <Text style={styles.name} numberOfLines={1}>{b.user?.profile?.display_name || b.user?.username || `#${b.user_id}`}</Text>
              <Text style={styles.login} numberOfLines={2}>
                {new Date(b.created_at).toLocaleDateString('ru-RU')}
                {b.banned_by ? ` · ${b.banned_by.profile?.display_name || b.banned_by.username}` : ''}
                {b.reason ? ` · ${b.reason}` : ''}
              </Text>
            </View>
            <Pressable onPress={() => unban(b)} style={styles.unban} hitSlop={6}>
              <Text style={styles.unbanText}>Снять</Text>
            </Pressable>
          </View>
        ))
      )}
    </View>
  );
}

const styles = themedStyles(() => ({
  box: { marginTop: 4 },
  tabs: { flexDirection: 'row', gap: 6, marginBottom: 10 },
  tab: { paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1, borderColor: L.border },
  tabOn: { borderColor: L.accent, backgroundColor: 'rgba(255,0,110,0.14)' },
  tabText: { color: L.muted, fontSize: 11, fontFamily: 'JetBrainsMono_700Bold' },
  tabTextOn: { color: L.text },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderWidth: 1, borderColor: L.border, backgroundColor: L.cardAlt, marginBottom: 6 },
  searchInput: { flex: 1, color: L.text, fontSize: 13, fontFamily: 'JetBrainsMono_400Regular', paddingVertical: 9 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: L.border },
  pressed: { opacity: 0.7 },
  rowInfo: { flex: 1, minWidth: 0 },
  name: { color: L.text, fontSize: 13, fontFamily: 'JetBrainsMono_700Bold' },
  login: { color: L.muted, fontSize: 11, fontFamily: 'JetBrainsMono_400Regular' },
  role: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, paddingVertical: 2, borderWidth: 1 },
  roleOwner: { borderColor: 'rgba(252,211,77,0.5)' },
  roleMod: { borderColor: 'rgba(34,211,238,0.5)' },
  roleText: { fontSize: 9, fontFamily: 'JetBrainsMono_700Bold', textTransform: 'uppercase', letterSpacing: 1 },
  roleOwnerText: { color: '#fcd34d' },
  roleModText: { color: '#22d3ee' },
  spinner: { marginVertical: 16 },
  note: { color: L.muted, fontSize: 12, fontFamily: 'JetBrainsMono_400Regular', textAlign: 'center', paddingVertical: 16 },
  more: { alignItems: 'center', paddingVertical: 12 },
  moreText: { color: L.accent, fontSize: 12, fontFamily: 'JetBrainsMono_700Bold' },
  unban: { paddingHorizontal: 12, height: 32, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: L.border },
  unbanText: { color: L.text, fontSize: 11, fontFamily: 'JetBrainsMono_700Bold' },
}));
