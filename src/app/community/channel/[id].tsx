import { themedStyles } from '@/theme/themedStyles';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { ChevronLeft, Hash, Lock, Pin, Search, Volume2, X } from 'lucide-react-native';

import {
  attachmentLabel, channelAuthorName, getChannelPins, searchCommunityMessages, type ChannelMessage,
} from '@/api/communityChannels';
import { useVoice, watchCommunity } from '@/api/voiceChannel';
import ChannelChat, { type ChatJump } from '@/components/voice/ChannelChat';
import { L } from '@/constants/lustre';
import { apiError } from '@/utils/apiError';

/** Текстовый канал сообщества: чат на весь экран, закреплённые сообщения и поиск. */
export default function TextChannelScreen() {
  const params = useLocalSearchParams<{ id: string; community: string; jump?: string }>();
  const channelId = Number(params.id);
  const communityId = Number(params.community);
  const voice = useVoice();
  const info = voice.communities[communityId];
  const channel = info?.channels.find((c) => c.id === channelId);

  const [jump, setJump] = useState<ChatJump>(null);
  const [panel, setPanel] = useState<'pins' | 'search' | null>(null);

  useEffect(() => (communityId ? watchCommunity(communityId) : undefined), [communityId]);

  const goTo = (m: ChannelMessage) => {
    setPanel(null);
    if (m.channel_id !== channelId) {
      // результат поиска из другого канала сообщества
      const other = info?.channels.find((c) => c.id === m.channel_id);
      if (other?.kind === 'text') {
        router.replace(`/community/channel/${other.id}?community=${communityId}&jump=${m.ID}` as Href);
      }
      return;
    }
    setJump({ id: m.ID, nonce: Date.now() });
  };

  // переход к сообщению при открытии (из поиска в другом канале или из уведомления)
  const jumpParam = Number(params.jump || 0);
  useEffect(() => {
    if (!jumpParam || !channel) return;
    const t = setTimeout(() => setJump({ id: jumpParam, nonce: Date.now() }), 300);
    return () => clearTimeout(t);
  }, [jumpParam, channel]);

  const header = (
    <View style={styles.head}>
      <Pressable onPress={() => router.back()} style={styles.back} hitSlop={8} accessibilityLabel="Назад">
        <ChevronLeft size={18} color={L.accent} />
      </Pressable>
      <View style={styles.headInfo}>
        <View style={styles.titleRow}>
          {channel?.kind === 'voice' ? (
            <Volume2 size={14} color={L.muted} />
          ) : channel?.read_only ? (
            <Lock size={13} color={L.muted} />
          ) : (
            <Hash size={14} color={L.muted} />
          )}
          <Text style={styles.title} numberOfLines={1}>{channel?.name || 'Канал'}</Text>
        </View>
        {channel?.topic ? <Text style={styles.topic} numberOfLines={1}>{channel.topic}</Text> : null}
      </View>
      {channel ? (
        <>
          <Pressable onPress={() => setPanel('pins')} style={styles.headBtn} hitSlop={6} accessibilityLabel="Закреплённые">
            <Pin size={17} color={L.text} />
          </Pressable>
          <Pressable onPress={() => setPanel('search')} style={styles.headBtn} hitSlop={6} accessibilityLabel="Поиск">
            <Search size={17} color={L.text} />
          </Pressable>
        </>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      {header}
      {!info?.loaded ? (
        <ActivityIndicator color={L.accent} style={styles.spinner} />
      ) : info.banned ? (
        <Text style={styles.note}>Вы забанены в этом сообществе</Text>
      ) : !channel ? (
        <Text style={styles.note}>Канал не найден или удалён</Text>
      ) : (
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ChannelChat communityId={communityId} channel={channel} variant="full" jump={jump} />
        </KeyboardAvoidingView>
      )}

      {channel ? (
        <MessagesPanel
          mode={panel}
          communityId={communityId}
          channelId={channelId}
          channelName={channel.name}
          onPick={goTo}
          onClose={() => setPanel(null)}
          channelNames={Object.fromEntries((info?.channels ?? []).map((c) => [c.id, c.name]))}
        />
      ) : null}
    </SafeAreaView>
  );
}

/** Закреплённые сообщения канала или поиск по сообществу */
function MessagesPanel({
  mode, communityId, channelId, channelName, channelNames, onPick, onClose,
}: {
  mode: 'pins' | 'search' | null;
  communityId: number;
  channelId: number;
  channelName: string;
  channelNames: Record<number, string>;
  onPick: (m: ChannelMessage) => void;
  onClose: () => void;
}) {
  const [items, setItems] = useState<ChannelMessage[] | null>(null);
  const [q, setQ] = useState('');
  const [onlyHere, setOnlyHere] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (mode !== 'pins') return;
    let alive = true;
    const t = setTimeout(() => {
      setItems(null);
      setError('');
      getChannelPins(channelId)
        .then((list) => { if (alive) setItems(list); })
        .catch((e) => { if (alive) { setItems([]); setError(apiError(e, 'Не удалось загрузить')); } });
    }, 0);
    return () => { alive = false; clearTimeout(t); };
  }, [mode, channelId]);

  useEffect(() => {
    if (mode !== 'search') return;
    const query = q.trim();
    let alive = true;
    const t = setTimeout(() => {
      if (query.length < 2) {
        setItems([]);
        setError('');
        return;
      }
      setItems(null);
      searchCommunityMessages(communityId, query, onlyHere ? channelId : undefined)
        .then((list) => { if (alive) { setItems(list); setError(''); } })
        .catch((e) => { if (alive) { setItems([]); setError(apiError(e, 'Не удалось выполнить поиск')); } });
    }, 350);
    return () => { alive = false; clearTimeout(t); };
  }, [mode, q, onlyHere, communityId, channelId]);

  return (
    <Modal visible={!!mode} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.panel}>
          <View style={styles.panelHead}>
            <Text style={styles.panelTitle}>{mode === 'pins' ? 'Закреплённые' : 'Поиск сообщений'}</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Закрыть">
              <X size={18} color={L.muted} />
            </Pressable>
          </View>
          {mode === 'search' ? (
            <View style={styles.searchBox}>
              <TextInput
                value={q}
                onChangeText={setQ}
                placeholder="От 2 символов"
                placeholderTextColor={L.muted}
                autoFocus
                style={styles.searchInput}
              />
              <View style={styles.scopeRow}>
                <Pressable onPress={() => setOnlyHere(true)} style={[styles.scope, onlyHere && styles.scopeOn]}>
                  <Text style={[styles.scopeText, onlyHere && styles.scopeTextOn]} numberOfLines={1}>#{channelName}</Text>
                </Pressable>
                <Pressable onPress={() => setOnlyHere(false)} style={[styles.scope, !onlyHere && styles.scopeOn]}>
                  <Text style={[styles.scopeText, !onlyHere && styles.scopeTextOn]}>Всё сообщество</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {items === null ? (
            <ActivityIndicator color={L.accent} style={styles.spinner} />
          ) : (
            <FlatList
              data={items}
              keyExtractor={(m) => String(m.ID)}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                <Text style={styles.note}>
                  {mode === 'pins' ? 'Закреплённых сообщений нет' : q.trim().length < 2 ? 'Введите запрос' : 'Ничего не найдено'}
                </Text>
              }
              renderItem={({ item: m }) => (
                <Pressable onPress={() => onPick(m)} style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
                  <View style={styles.itemHead}>
                    <Text style={styles.itemAuthor} numberOfLines={1}>{channelAuthorName(m)}</Text>
                    {m.channel_id !== channelId ? (
                      <Text style={styles.itemChannel} numberOfLines={1}>#{channelNames[m.channel_id] || 'канал'}</Text>
                    ) : null}
                    <Text style={styles.itemTime}>{new Date(m.CreatedAt).toLocaleDateString('ru-RU')}</Text>
                  </View>
                  <Text style={styles.itemText} numberOfLines={3}>
                    {m.content || attachmentLabel(m.attachment_kind) || '…'}
                  </Text>
                </Pressable>
              )}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = themedStyles(() => ({
  safe: { flex: 1, backgroundColor: L.bg },
  flex: { flex: 1 },
  spinner: { marginVertical: 24 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: L.border },
  back: { padding: 4 },
  headInfo: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { color: L.text, fontSize: 15, fontFamily: 'JetBrainsMono_700Bold', flexShrink: 1 },
  topic: { color: L.muted, fontSize: 11, fontFamily: 'JetBrainsMono_400Regular', marginTop: 2 },
  headBtn: { padding: 8 },
  note: { color: L.muted, fontSize: 12, fontFamily: 'JetBrainsMono_400Regular', textAlign: 'center', padding: 24 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  panel: { height: '80%', backgroundColor: L.card, borderTopWidth: 1, borderTopColor: L.borderStrong },
  panelHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1, borderBottomColor: L.border },
  panelTitle: { color: L.text, fontSize: 14, fontFamily: 'Tiny5', textTransform: 'uppercase', letterSpacing: 1 },
  searchBox: { padding: 12, gap: 8 },
  searchInput: { backgroundColor: L.cardAlt, borderWidth: 1, borderColor: L.border, paddingHorizontal: 12, paddingVertical: 9, color: L.text, fontSize: 13, fontFamily: 'JetBrainsMono_400Regular' },
  scopeRow: { flexDirection: 'row', gap: 6 },
  scope: { flex: 1, paddingVertical: 7, paddingHorizontal: 8, borderWidth: 1, borderColor: L.border, alignItems: 'center' },
  scopeOn: { borderColor: L.accent, backgroundColor: 'rgba(255,0,110,0.14)' },
  scopeText: { color: L.muted, fontSize: 11, fontFamily: 'JetBrainsMono_700Bold' },
  scopeTextOn: { color: L.text },
  error: { color: L.danger, fontSize: 11, fontFamily: 'JetBrainsMono_400Regular', paddingHorizontal: 16 },
  item: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: L.border, gap: 4 },
  pressed: { opacity: 0.7 },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemAuthor: { color: L.text, fontSize: 12, fontFamily: 'JetBrainsMono_700Bold', flexShrink: 1 },
  itemChannel: { color: L.violet, fontSize: 11, fontFamily: 'JetBrainsMono_400Regular', flexShrink: 1 },
  itemTime: { color: L.muted, fontSize: 10, fontFamily: 'JetBrainsMono_400Regular', marginLeft: 'auto' },
  itemText: { color: 'rgba(244,244,246,0.8)', fontSize: 12, fontFamily: 'JetBrainsMono_400Regular', lineHeight: 17 },
}));
