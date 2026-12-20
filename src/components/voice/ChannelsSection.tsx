import { themedStyles } from '@/theme/themedStyles';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { Hash, Headphones, Lock, MicOff, Monitor, Plus, Video, Volume2 } from 'lucide-react-native';

import {
  createChannel, deleteVoiceChannel, joinVoiceChannel, membersOf, textChannelsOf, updateChannel, useVoice, voiceChannelsOf,
  watchCommunity, type ChannelKind, type VoiceChannelInfo,
} from '@/api/voiceChannel';
import VoiceAvatar from '@/components/voice/VoiceAvatar';
import { apiError } from '@/utils/apiError';
import { L } from '@/constants/lustre';

type Draft = { channel: VoiceChannelInfo | null; kind: ChannelKind; name: string; topic: string; limit: string; readOnly: boolean };

/**
 * Каналы сообщества (вкладка «Каналы»), как в лаунчере: текстовые — с непрочитанным и упоминаниями,
 * голосовые — с участниками. Владелец и модераторы создают, меняют и удаляют каналы.
 */
export default function ChannelsSection({ communityId, communityName }: { communityId: number; communityName: string }) {
  const voice = useVoice();
  const info = voice.communities[communityId];
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => watchCommunity(communityId), [communityId]);

  if (!info?.loaded) return <ActivityIndicator color={L.accent} style={styles.spinner} />;
  if (info.banned) return <Text style={[styles.note, styles.box]}>Вы забанены в этом сообществе — каналы недоступны.</Text>;

  const texts = textChannelsOf(info);
  const voices = voiceChannelsOf(info);

  const openText = (ch: VoiceChannelInfo) =>
    router.push(`/community/channel/${ch.id}?community=${communityId}` as Href);

  const join = async (ch: VoiceChannelInfo) => {
    if (voice.channelId !== ch.id) await joinVoiceChannel(ch, communityName);
    router.push('/voice' as Href);
  };

  const startCreate = (kind: ChannelKind) => {
    setError('');
    setDraft({ channel: null, kind, name: '', topic: '', limit: '', readOnly: false });
  };

  const startEdit = (ch: VoiceChannelInfo) => {
    setError('');
    setDraft({
      channel: ch, kind: ch.kind === 'text' ? 'text' : 'voice', name: ch.name, topic: ch.topic || '',
      limit: ch.user_limit ? String(ch.user_limit) : '', readOnly: !!ch.read_only,
    });
  };

  const save = async () => {
    if (!draft) return;
    const name = draft.name.trim();
    if (!name) return;
    const limit = Math.max(0, Math.min(99, Number(draft.limit) || 0));
    setBusy(true);
    setError('');
    try {
      if (draft.channel) {
        await updateChannel(draft.channel, { name, topic: draft.topic.trim(), user_limit: limit, read_only: draft.readOnly });
      } else {
        await createChannel(communityId, { name, kind: draft.kind, topic: draft.topic.trim(), user_limit: limit, read_only: draft.readOnly });
      }
      setDraft(null);
    } catch (e) {
      setError(apiError(e, draft.channel ? 'Не удалось сохранить канал' : 'Не удалось создать канал'));
    } finally {
      setBusy(false);
    }
  };

  const manage = (ch: VoiceChannelInfo) => {
    if (!info.canManage) return;
    Alert.alert(ch.kind === 'text' ? `#${ch.name}` : ch.name, 'Управление каналом', [
      { text: 'Изменить', onPress: () => startEdit(ch) },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: () =>
          Alert.alert('Удалить канал?', ch.kind === 'text'
            ? `«${ch.name}» будет удалён вместе с сообщениями.`
            : `«${ch.name}» будет удалён, все участники отключатся.`, [
            { text: 'Отмена', style: 'cancel' },
            {
              text: 'Удалить',
              style: 'destructive',
              onPress: () => void deleteVoiceChannel(ch).catch((e) => Alert.alert('Не удалось удалить', apiError(e, 'Ошибка'))),
            },
          ]),
      },
      { text: 'Отмена', style: 'cancel' },
    ]);
  };

  return (
    <View style={styles.box}>
      {/* Текстовые каналы */}
      <View style={styles.head}>
        <Text style={styles.headText}>Текстовые каналы</Text>
        {info.canManage ? (
          <Pressable onPress={() => startCreate('text')} hitSlop={8} accessibilityLabel="Создать текстовый канал" style={styles.addBtn}>
            <Plus size={14} color={L.accent} />
            <Text style={styles.addText}>Канал</Text>
          </Pressable>
        ) : null}
      </View>
      {texts.length === 0 ? <Text style={styles.note}>Текстовых каналов пока нет.</Text> : null}
      {texts.map((ch) => {
        const u = info.unread[ch.id];
        const unread = u?.unread ?? 0;
        const mentions = u?.mentions ?? 0;
        return (
          <Pressable
            key={ch.id}
            onPress={() => openText(ch)}
            onLongPress={() => manage(ch)}
            style={({ pressed }) => [styles.channel, styles.channelRow, pressed && styles.pressed]}>
            {ch.read_only ? <Lock size={15} color={L.muted} /> : <Hash size={16} color={unread ? L.text : L.muted} />}
            <View style={styles.channelInfo}>
              <Text style={[styles.channelName, unread > 0 && styles.channelNameUnread]} numberOfLines={1}>{ch.name}</Text>
              {ch.topic ? <Text style={styles.topic} numberOfLines={1}>{ch.topic}</Text> : null}
            </View>
            {mentions > 0 ? (
              <View style={[styles.badge, styles.badgeMention]}>
                <Text style={styles.badgeText}>@{mentions > 99 ? '99+' : mentions}</Text>
              </View>
            ) : unread > 0 ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{unread > 99 ? '99+' : unread}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}

      {/* Голосовые каналы */}
      <View style={[styles.head, styles.headGap]}>
        <Text style={styles.headText}>Голосовые каналы</Text>
        {info.canManage ? (
          <Pressable onPress={() => startCreate('voice')} hitSlop={8} accessibilityLabel="Создать голосовой канал" style={styles.addBtn}>
            <Plus size={14} color={L.accent} />
            <Text style={styles.addText}>Канал</Text>
          </Pressable>
        ) : null}
      </View>

      {!info.livekit ? <Text style={styles.note}>Голосовые каналы недоступны: сервер звонков не настроен.</Text> : null}
      {info.livekit && !info.canJoin ? <Text style={styles.note}>Вступите в сообщество, чтобы заходить в голосовые каналы.</Text> : null}
      {voices.length === 0 ? <Text style={styles.note}>Голосовых каналов пока нет.</Text> : null}

      {voices.map((ch) => {
        const members = membersOf(communityId, ch.id);
        const here = voice.channelId === ch.id && voice.status !== 'idle';
        const full = ch.user_limit > 0 && members.length >= ch.user_limit && !here;
        const unread = (info.unread[ch.id]?.unread ?? 0) + (info.unread[ch.id]?.mentions ?? 0);
        return (
          <View key={ch.id} style={[styles.channel, here && styles.channelOn]}>
            <Pressable
              onPress={() => void join(ch)}
              onLongPress={() => manage(ch)}
              disabled={!info.livekit || !info.canJoin || full}
              style={({ pressed }) => [styles.channelRow, pressed && styles.pressed]}>
              <Volume2 size={16} color={here ? L.accent : L.muted} />
              <Text style={[styles.channelName, here && styles.channelNameOn]} numberOfLines={1}>{ch.name}</Text>
              {unread > 0 ? <View style={styles.dot} /> : null}
              <Text style={styles.count}>
                {members.length}{ch.user_limit > 0 ? `/${ch.user_limit}` : ''}
              </Text>
            </Pressable>
            {members.map((m) => {
              const speaking = voice.speaking.includes(m.user_id) || (m.user_id === voice.selfId && voice.localSpeaking);
              return (
                <View key={m.user_id} style={styles.member}>
                  <VoiceAvatar user={m.user} size={24} speaking={speaking} />
                  <Text style={styles.memberName} numberOfLines={1}>{m.user.display_name || m.user.username}</Text>
                  {m.stream ? <Monitor size={12} color={L.accent} /> : null}
                  {m.video ? <Video size={12} color={L.accent} /> : null}
                  {m.server_mute || m.self_mute ? <MicOff size={12} color={m.server_mute ? L.danger : L.muted} /> : null}
                  {m.self_deaf ? <Headphones size={12} color={L.muted} /> : null}
                </View>
              );
            })}
          </View>
        );
      })}
      {info.canManage && info.channels.length > 0 ? <Text style={styles.hint}>Долгое нажатие на канал — изменить или удалить</Text> : null}

      <Modal visible={!!draft} transparent animationType="fade" onRequestClose={() => setDraft(null)}>
        <Pressable style={styles.backdrop} onPress={() => setDraft(null)}>
          <Pressable style={styles.dialog} onPress={() => {}}>
            <ScrollView contentContainerStyle={styles.dialogBody} keyboardShouldPersistTaps="handled">
              <Text style={styles.dialogTitle}>
                {draft?.channel ? 'Настройки канала' : draft?.kind === 'text' ? 'Новый текстовый канал' : 'Новый голосовой канал'}
              </Text>
              <TextInput
                value={draft?.name ?? ''}
                onChangeText={(name) => setDraft((d) => (d ? { ...d, name } : d))}
                placeholder="Название канала"
                placeholderTextColor={L.muted}
                maxLength={40}
                autoFocus
                style={styles.input}
              />
              {draft?.kind === 'text' ? (
                <>
                  <TextInput
                    value={draft.topic}
                    onChangeText={(topic) => setDraft((d) => (d ? { ...d, topic } : d))}
                    placeholder="Тема канала (необязательно)"
                    placeholderTextColor={L.muted}
                    maxLength={200}
                    style={styles.input}
                  />
                  <View style={styles.switchRow}>
                    <View style={styles.flex}>
                      <Text style={styles.switchLabel}>Только для чтения</Text>
                      <Text style={styles.switchHint}>Писать смогут владелец и модераторы</Text>
                    </View>
                    <Switch
                      value={draft.readOnly}
                      onValueChange={(readOnly) => setDraft((d) => (d ? { ...d, readOnly } : d))}
                      trackColor={{ true: L.accent, false: L.cardAlt }}
                    />
                  </View>
                </>
              ) : (
                <TextInput
                  value={draft?.limit ?? ''}
                  onChangeText={(limit) => setDraft((d) => (d ? { ...d, limit: limit.replace(/\D/g, '') } : d))}
                  placeholder="Лимит участников (0 — без лимита)"
                  placeholderTextColor={L.muted}
                  keyboardType="number-pad"
                  maxLength={2}
                  style={styles.input}
                />
              )}
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <View style={styles.dialogActions}>
                <Pressable onPress={() => setDraft(null)} style={styles.ghostBtn}>
                  <Text style={styles.ghostText}>Отмена</Text>
                </Pressable>
                <Pressable
                  onPress={() => void save()}
                  disabled={busy || !draft?.name.trim()}
                  style={[styles.primaryBtn, (busy || !draft?.name.trim()) && styles.disabled]}>
                  {busy ? (
                    <ActivityIndicator size="small" color="#0b0210" />
                  ) : (
                    <Text style={styles.primaryText}>{draft?.channel ? 'Сохранить' : 'Создать'}</Text>
                  )}
                </Pressable>
              </View>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = themedStyles(() => ({
  spinner: { marginVertical: 24 },
  flex: { flex: 1 },
  box: { marginHorizontal: 16, marginTop: 8, gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  headGap: { marginTop: 14 },
  headText: { color: L.text, fontSize: 12, fontFamily: 'JetBrainsMono_700Bold', textTransform: 'uppercase', letterSpacing: 1 },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: L.border, paddingHorizontal: 10, paddingVertical: 6 },
  addText: { color: L.accent, fontSize: 11, fontFamily: 'JetBrainsMono_700Bold' },
  note: { color: L.muted, fontSize: 12, fontFamily: 'JetBrainsMono_400Regular' },
  hint: { color: L.muted, fontSize: 10, fontFamily: 'JetBrainsMono_400Regular', textAlign: 'center', marginTop: 4 },
  channel: { borderWidth: 1, borderColor: L.border, backgroundColor: L.card },
  channelOn: { borderColor: L.accent },
  channelRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 12 },
  channelInfo: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.75 },
  channelName: { flex: 1, color: L.text, fontSize: 14, fontFamily: 'JetBrainsMono_700Bold' },
  channelNameUnread: { color: '#fff' },
  channelNameOn: { color: L.accent },
  topic: { color: L.muted, fontSize: 11, fontFamily: 'JetBrainsMono_400Regular', marginTop: 2 },
  badge: { minWidth: 22, height: 20, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: L.violet },
  badgeMention: { backgroundColor: L.accent },
  badgeText: { color: '#fff', fontSize: 10, fontFamily: 'JetBrainsMono_700Bold' },
  dot: { width: 8, height: 8, backgroundColor: L.violet },
  count: { color: L.muted, fontSize: 11, fontFamily: 'JetBrainsMono_400Regular' },
  member: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 38, paddingRight: 12, paddingBottom: 8 },
  memberName: { flex: 1, color: 'rgba(244,244,246,0.8)', fontSize: 12, fontFamily: 'JetBrainsMono_400Regular' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  dialog: { width: '100%', maxWidth: 380, maxHeight: '85%', backgroundColor: L.card, borderWidth: 1, borderColor: L.borderStrong },
  dialogBody: { padding: 16, gap: 12 },
  dialogTitle: { color: L.text, fontSize: 14, fontFamily: 'Tiny5', textTransform: 'uppercase', letterSpacing: 1 },
  input: { backgroundColor: L.cardAlt, borderWidth: 1, borderColor: L.border, paddingHorizontal: 12, paddingVertical: 10, color: L.text, fontSize: 14, fontFamily: 'JetBrainsMono_400Regular' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  switchLabel: { color: L.text, fontSize: 13, fontFamily: 'JetBrainsMono_700Bold' },
  switchHint: { color: L.muted, fontSize: 11, fontFamily: 'JetBrainsMono_400Regular' },
  error: { color: L.danger, fontSize: 12, fontFamily: 'JetBrainsMono_400Regular' },
  dialogActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  ghostBtn: { paddingHorizontal: 14, height: 38, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: L.border },
  ghostText: { color: L.text, fontSize: 11, fontFamily: 'JetBrainsMono_700Bold' },
  primaryBtn: { backgroundColor: L.accent, paddingHorizontal: 18, height: 38, alignItems: 'center', justifyContent: 'center', minWidth: 100 },
  primaryText: { color: '#0b0210', fontSize: 11, fontFamily: 'Tiny5', textTransform: 'uppercase', letterSpacing: 1 },
  disabled: { opacity: 0.5 },
}));
