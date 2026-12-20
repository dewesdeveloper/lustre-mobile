import { themedStyles } from '@/theme/themedStyles';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import {
  ChevronLeft, Headphones, Maximize2, Mic, MicOff, Monitor, MonitorOff, PhoneOff, SwitchCamera, UserPlus, Video, VideoOff, X,
} from 'lucide-react-native';

import api from '@/api/client';
import { onChatEvent } from '@/api/chat';
import { getPresence } from '@/api/presence';
import {
  inviteToVoiceChannel, leaveVoiceChannel, membersOf, moderateVoice, moveVoiceMember, switchVoiceCamera, toggleVoiceDeaf,
  toggleVoiceMute, toggleVoiceScreenShare, toggleVoiceVideo, useVoice, voiceChannelsOf, voiceVideoTiles,
  type VoiceMember,
} from '@/api/voiceChannel';
import RtcVideoView, { isVideoSupported } from '@/components/RtcVideoView';
import ChannelChat from '@/components/voice/ChannelChat';
import VoiceAvatar from '@/components/voice/VoiceAvatar';
import { L } from '@/constants/lustre';

/** Экран голосового канала: участники, управление звуком, приглашения и чат канала. */
export default function VoiceRoomScreen() {
  const voice = useVoice();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [focus, setFocus] = useState<string | null>(null);

  const channelId = voice.channelId;
  const communityId = voice.communityId;
  const members = channelId && communityId ? membersOf(communityId, channelId) : [];
  const canManage = !!(communityId && voice.communities[communityId]?.canManage);
  const channel = communityId ? voice.communities[communityId]?.channels.find((c) => c.id === channelId) : undefined;

  // вышли из канала (сами, кик, удаление) — экран больше не нужен
  useEffect(() => {
    if (voice.status === 'idle' && router.canGoBack()) router.back();
  }, [voice.status]);

  const otherChannels = voiceChannelsOf(communityId ? voice.communities[communityId] : undefined).filter((c) => c.id !== channelId);

  const moveMenu = (m: VoiceMember) => {
    const name = m.user.display_name || m.user.username;
    Alert.alert(`Перенести ${name}`, 'В какой канал?', [
      ...otherChannels.slice(0, 6).map((c) => ({ text: c.name, onPress: () => moveVoiceMember(m.user_id, c.id) })),
      { text: 'Отмена', style: 'cancel' as const },
    ]);
  };

  const memberMenu = (m: VoiceMember) => {
    if (!canManage || m.user_id === voice.selfId) return;
    const name = m.user.display_name || m.user.username;
    Alert.alert(name, 'Модерация голосового канала', [
      { text: m.server_mute ? 'Разрешить микрофон' : 'Выключить микрофон', onPress: () => moderateVoice(m.user_id, m.server_mute ? 'unmute' : 'mute') },
      ...(otherChannels.length ? [{ text: 'Перенести в другой канал', onPress: () => moveMenu(m) }] : []),
      { text: 'Отключить от канала', style: 'destructive' as const, onPress: () => moderateVoice(m.user_id, 'disconnect') },
      { text: 'Отмена', style: 'cancel' as const },
    ]);
  };

  // videoVersion в зависимостях: потоки живут в LiveKit, стор только сигналит об изменениях
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tiles = useMemo(() => (isVideoSupported() ? voiceVideoTiles() : []), [voice.videoVersion, voice.video, voice.status, members.length]);
  const nameOf = (id: number) => {
    const m = members.find((x) => x.user_id === id);
    return id === voice.selfId ? 'Вы' : m?.user.display_name || m?.user.username || 'Участник';
  };
  const focused = tiles.find((t) => `${t.userId}-${t.kind}` === focus);

  if (!channelId) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.empty}>
          <Text style={styles.emptyText}>Вы не в голосовом канале.</Text>
          <Pressable onPress={() => router.back()} style={styles.ghostBtn}><Text style={styles.ghostText}>Назад</Text></Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.head}>
          <Pressable onPress={() => router.back()} style={styles.back} hitSlop={8}>
            <ChevronLeft size={16} color={L.accent} />
            <Text style={styles.backText}>Назад</Text>
          </Pressable>
          <Text style={styles.title} numberOfLines={1}>{voice.channelName}</Text>
          <Text style={styles.sub} numberOfLines={1}>
            {voice.communityName} · {voice.status === 'connecting' ? 'подключение…' : `в канале: ${members.length}`}
          </Text>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.members}>
          {members.map((m) => {
            const speaking = voice.speaking.includes(m.user_id) || (m.user_id === voice.selfId && voice.localSpeaking);
            return (
              <Pressable key={m.user_id} onLongPress={() => memberMenu(m)} style={styles.member}>
                <VoiceAvatar user={m.user} size={52} speaking={speaking} />
                <Text style={styles.memberName} numberOfLines={1}>{m.user.display_name || m.user.username}</Text>
                <View style={styles.memberIcons}>
                  {m.server_mute || m.self_mute ? <MicOff size={11} color={m.server_mute ? L.danger : L.muted} /> : null}
                  {m.self_deaf ? <Headphones size={11} color={L.muted} /> : null}
                </View>
              </Pressable>
            );
          })}
          {voice.status === 'connecting' ? <ActivityIndicator color={L.accent} style={styles.spinner} /> : null}
        </ScrollView>

        {tiles.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tiles}>
            {tiles.map((t) => (
              <Pressable key={`${t.userId}-${t.kind}`} onPress={() => setFocus(`${t.userId}-${t.kind}`)} style={styles.tile}>
                {t.stream ? (
                  <RtcVideoView
                    streamURL={t.stream.toURL()}
                    style={styles.tileVideo}
                    objectFit={t.kind === 'screen' ? 'contain' : 'cover'}
                    mirror={t.local}
                    zOrder={1}
                  />
                ) : null}
                <View style={styles.tileLabel}>
                  {t.kind === 'screen' ? <Monitor size={10} color="#fff" /> : null}
                  <Text style={styles.tileText} numberOfLines={1}>{nameOf(t.userId)}</Text>
                  <Maximize2 size={10} color="#fff" />
                </View>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

        <View style={styles.controls}>
          <Ctrl
            label={voice.serverMute ? 'Выкл. модер.' : voice.selfMute ? 'Микрофон' : 'Микрофон'}
            on={!voice.selfMute && !voice.serverMute}
            danger={voice.selfMute || voice.serverMute}
            icon={voice.selfMute || voice.serverMute ? <MicOff size={18} color="#fff" /> : <Mic size={18} color="#fff" />}
            onPress={toggleVoiceMute}
          />
          <Ctrl
            label="Не слышать"
            on={voice.selfDeaf}
            danger={voice.selfDeaf}
            icon={<Headphones size={18} color="#fff" />}
            onPress={toggleVoiceDeaf}
          />
          {isVideoSupported() ? (
            <Ctrl
              label="Камера"
              on={voice.video}
              icon={voice.video ? <Video size={18} color="#fff" /> : <VideoOff size={18} color="#fff" />}
              onPress={() => void toggleVoiceVideo()}
              onLongPress={voice.video ? switchVoiceCamera : undefined}
            />
          ) : null}
          {isVideoSupported() && Platform.OS === 'android' ? (
            <Ctrl
              label="Экран"
              on={voice.stream}
              icon={voice.stream ? <MonitorOff size={18} color="#fff" /> : <Monitor size={18} color="#fff" />}
              onPress={() => void toggleVoiceScreenShare()}
            />
          ) : null}
          <Ctrl label="Позвать" icon={<UserPlus size={18} color="#fff" />} onPress={() => setInviteOpen(true)} />
          <Ctrl label="Выйти" danger icon={<PhoneOff size={18} color="#fff" />} onPress={() => void leaveVoiceChannel()} />
        </View>
        {canManage || voice.video ? (
          <Text style={styles.hint}>
            {[canManage ? 'Долгое нажатие на участника — модерация' : '', voice.video ? 'долгое на «Камера» — сменить камеру' : '']
              .filter(Boolean)
              .join(' · ')}
          </Text>
        ) : null}

        {channel ? <ChannelChat communityId={communityId!} channel={channel} variant="panel" /> : null}
      </KeyboardAvoidingView>

      <Modal visible={!!focused} transparent animationType="fade" onRequestClose={() => setFocus(null)}>
        <View style={styles.stage}>
          {focused?.stream ? (
            <RtcVideoView
              streamURL={focused.stream.toURL()}
              style={styles.stageVideo}
              objectFit="contain"
              mirror={focused.local}
              zOrder={2}
            />
          ) : null}
          <View style={styles.stageBar}>
            <Text style={styles.stageText} numberOfLines={1}>
              {focused ? `${nameOf(focused.userId)}${focused.kind === 'screen' ? ' · экран' : ''}` : ''}
            </Text>
            {focused?.local ? (
              <Pressable onPress={switchVoiceCamera} hitSlop={10} accessibilityLabel="Сменить камеру">
                <SwitchCamera size={20} color="#fff" />
              </Pressable>
            ) : null}
            <Pressable onPress={() => setFocus(null)} hitSlop={10} accessibilityLabel="Закрыть">
              <X size={22} color="#fff" />
            </Pressable>
          </View>
        </View>
      </Modal>

      <InviteDialog
        visible={inviteOpen}
        channelId={channelId}
        memberIds={members.map((m) => m.user_id)}
        onClose={() => setInviteOpen(false)}
      />
    </SafeAreaView>
  );
}

function Ctrl({
  label, icon, onPress, onLongPress, on, danger,
}: { label: string; icon: React.ReactNode; onPress: () => void; onLongPress?: () => void; on?: boolean; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} style={styles.ctrl} accessibilityLabel={label}>
      <View style={[styles.ctrlBtn, on && styles.ctrlOn, danger && styles.ctrlDanger]}>{icon}</View>
      <Text style={styles.ctrlLabel} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

type Friend = { id: number; friend_details?: { id: number; username: string; profile?: { display_name?: string; avatar_url?: string } } };

/** Пригласить друзей в канал (как VoiceInviteDialog в лаунчере). */
function InviteDialog({ visible, channelId, memberIds, onClose }: { visible: boolean; channelId: number; memberIds: number[]; onClose: () => void }) {
  const [friends, setFriends] = useState<Friend[] | null>(null);
  const [status, setStatus] = useState<Record<number, { state: 'sent' | 'failed'; error?: string }>>({});

  useEffect(() => {
    if (!visible) return;
    const t = setTimeout(() => {
      setStatus({});
      api.get('/friends/list')
        .then((r) => setFriends(Array.isArray(r.data) ? r.data : []))
        .catch(() => setFriends([]));
    }, 0);
    return () => clearTimeout(t);
  }, [visible]);

  useEffect(() => onChatEvent((raw) => {
    const d = raw as Record<string, any>;
    if (d.type === 'voice.invite.sent') setStatus((p) => ({ ...p, [d.target_user_id]: { state: 'sent' } }));
    else if (d.type === 'voice.invite.failed') setStatus((p) => ({ ...p, [d.target_user_id]: { state: 'failed', error: d.error || 'Не удалось пригласить' } }));
  }), []);

  const list = useMemo(
    () => (friends ?? [])
      .filter((f) => f.friend_details && !memberIds.includes(f.friend_details.id))
      .sort((a, b) => Number(!getPresence(a.friend_details!.id)?.online) - Number(!getPresence(b.friend_details!.id)?.online)),
    [friends, memberIds],
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.dialog} onPress={() => {}}>
          <View style={styles.dialogHead}>
            <Text style={styles.dialogTitle}>Пригласить в канал</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Закрыть"><X size={18} color={L.muted} /></Pressable>
          </View>
          {friends === null ? <ActivityIndicator color={L.accent} style={styles.spinner} /> : null}
          {friends && list.length === 0 ? <Text style={styles.chatEmpty}>Некого пригласить</Text> : null}
          <ScrollView style={styles.inviteList}>
            {list.map((f) => {
              const u = f.friend_details!;
              const st = status[u.id];
              const online = !!getPresence(u.id)?.online;
              return (
                <View key={u.id} style={styles.inviteRow}>
                  <VoiceAvatar user={{ id: u.id, username: u.username, display_name: u.profile?.display_name, avatar_url: u.profile?.avatar_url }} size={30} />
                  <View style={styles.flex}>
                    <Text style={styles.inviteName} numberOfLines={1}>{u.profile?.display_name || u.username}</Text>
                    <Text style={[styles.inviteSub, st?.state === 'failed' && { color: L.danger }]} numberOfLines={1}>
                      {st?.state === 'sent' ? 'Приглашение отправлено' : st?.error || (online ? 'В сети' : 'Не в сети')}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => { if (!inviteToVoiceChannel(channelId, u.id)) setStatus((p) => ({ ...p, [u.id]: { state: 'failed', error: 'Нет соединения' } })); }}
                    disabled={st?.state === 'sent'}
                    style={[styles.inviteBtn, st?.state === 'sent' && styles.disabled]}>
                    <Text style={styles.inviteBtnText}>{st?.state === 'sent' ? 'Готово' : 'Позвать'}</Text>
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = themedStyles(() => ({
  safe: { flex: 1, backgroundColor: L.bg },
  flex: { flex: 1 },
  head: { paddingHorizontal: 16, paddingTop: 8 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 8 },
  backText: { color: L.accent, fontSize: 12, fontFamily: 'JetBrainsMono_700Bold', textTransform: 'uppercase', letterSpacing: 1 },
  title: { color: L.text, fontSize: 20, fontFamily: 'Tiny5', textTransform: 'uppercase' },
  sub: { color: L.muted, fontSize: 12, fontFamily: 'JetBrainsMono_400Regular', marginTop: 4 },
  members: { paddingHorizontal: 16, paddingVertical: 14, gap: 14 },
  member: { width: 64, alignItems: 'center', gap: 4 },
  memberName: { color: L.text, fontSize: 10, fontFamily: 'JetBrainsMono_400Regular', maxWidth: 64 },
  memberIcons: { flexDirection: 'row', gap: 3, height: 12 },
  spinner: { marginVertical: 12 },
  tiles: { paddingHorizontal: 16, paddingBottom: 12, gap: 10 },
  tile: { width: 200, height: 120, backgroundColor: '#000', borderWidth: 1, borderColor: L.border, overflow: 'hidden' },
  tileVideo: { width: '100%', height: '100%' },
  tileLabel: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 6, paddingVertical: 3, backgroundColor: 'rgba(0,0,0,0.55)' },
  tileText: { flex: 1, color: '#fff', fontSize: 10, fontFamily: 'JetBrainsMono_700Bold' },
  stage: { flex: 1, backgroundColor: '#000', justifyContent: 'center' },
  stageVideo: { width: '100%', height: '100%' },
  stageBar: { position: 'absolute', top: 44, left: 16, right: 16, flexDirection: 'row', alignItems: 'center', gap: 16 },
  stageText: { flex: 1, color: '#fff', fontSize: 13, fontFamily: 'JetBrainsMono_700Bold' },
  controls: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 8, paddingBottom: 6 },
  ctrl: { alignItems: 'center', gap: 4, width: 62 },
  ctrlBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: L.cardAlt, borderWidth: 1, borderColor: L.border },
  ctrlOn: { borderColor: L.success },
  ctrlDanger: { backgroundColor: L.danger, borderColor: L.danger },
  ctrlLabel: { color: L.muted, fontSize: 10, fontFamily: 'JetBrainsMono_700Bold' },
  hint: { color: L.muted, fontSize: 10, fontFamily: 'JetBrainsMono_400Regular', textAlign: 'center', marginBottom: 4 },
  chatEmpty: { color: L.muted, fontSize: 12, fontFamily: 'JetBrainsMono_400Regular', textAlign: 'center', paddingVertical: 16 },
  disabled: { opacity: 0.5 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  emptyText: { color: L.muted, fontSize: 14, fontFamily: 'JetBrainsMono_400Regular' },
  ghostBtn: { paddingHorizontal: 16, height: 38, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: L.border },
  ghostText: { color: L.text, fontSize: 11, fontFamily: 'JetBrainsMono_700Bold' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  dialog: { width: '100%', maxWidth: 400, maxHeight: '75%', backgroundColor: L.card, borderWidth: 1, borderColor: L.borderStrong, padding: 16, gap: 10 },
  dialogHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dialogTitle: { color: L.text, fontSize: 14, fontFamily: 'Tiny5', textTransform: 'uppercase', letterSpacing: 1 },
  inviteList: { flexGrow: 0 },
  inviteRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  inviteName: { color: L.text, fontSize: 13, fontFamily: 'JetBrainsMono_700Bold' },
  inviteSub: { color: L.muted, fontSize: 11, fontFamily: 'JetBrainsMono_400Regular' },
  inviteBtn: { backgroundColor: L.accent, paddingHorizontal: 12, height: 32, alignItems: 'center', justifyContent: 'center' },
  inviteBtnText: { color: '#0b0210', fontSize: 10, fontFamily: 'Tiny5', textTransform: 'uppercase' },
}));
