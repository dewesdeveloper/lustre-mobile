import { themedStyles } from '@/theme/themedStyles';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, AppState, FlatList, Modal, Pressable, Text, TextInput, View,
  type NativeScrollEvent, type NativeSyntheticEvent,
} from 'react-native';
import { Image } from 'expo-image';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import {
  ArrowDown, Copy, Download, FileText, Lock, Paperclip, Pencil, Pin, PinOff, Play, Reply, Send, SmilePlus, Trash2, X,
} from 'lucide-react-native';

import { onChatEvent, type PickedFile } from '@/api/chat';
import {
  ALL_REACTIONS, CHANNEL_MAX_LENGTH, CHANNEL_PAGE, attachmentLabel, channelAuthorName, deleteChannelMessage,
  editChannelMessage, getChannelMessages, markChannelReadWS, mentionsUser, mergeChannelMessages, pinChannelMessage,
  reactChannelMessage, sendChannelMessage, uploadChannelAttachment, type ChannelMessage,
} from '@/api/communityChannels';
import { getCommunityMembers, type CommunityMember } from '@/api/community';
import { clearChannelUnread, getVoiceState, setViewingChannel, useVoice, type VoiceChannelInfo } from '@/api/voiceChannel';
import AvatarFrame from '@/components/profile/AvatarFrame';
import ProNick from '@/components/profile/ProNick';
import { L } from '@/constants/lustre';
import { useAuth } from '@/context/AuthContext';
import { apiError } from '@/utils/apiError';
import { openExternalUrl } from '@/utils/openUrl';
import { canModerate } from '@/utils/roles';

/** Сообщения одного автора подряд в пределах 5 минут — без повторной шапки */
const GROUP_GAP_MS = 5 * 60 * 1000;
const MENTION_RE = /(?:^|\s)@([A-Za-z0-9_.-]{0,32})$/;

export type ChatJump = { id: number; nonce: number } | null;

interface Props {
  communityId: number;
  channel: VoiceChannelInfo;
  /** panel — чат под голосовым каналом, full — текстовый канал целиком */
  variant: 'panel' | 'full';
  /** Перейти к сообщению (из поиска или закрепов); nonce — чтобы повторный переход сработал */
  jump?: ChatJump;
}

/**
 * Чат канала сообщества (как ChannelChat в лаунчере). Список перевёрнут: новые снизу, старые
 * подгружаются при прокрутке вверх. Сообщения из WS сливаются с загруженными по ID. Ответы, правка,
 * реакции, закреп, вложения, упоминания @логин и отметка прочтения.
 */
export default function ChannelChat({ communityId, channel, variant, jump }: Props) {
  const { user } = useAuth();
  const voice = useVoice();
  const com = voice.communities[communityId];
  const canManage = !!com?.canManage;
  const canWrite = !!com?.canJoin && (!channel.read_only || canManage);
  const canDeleteAny = canManage || canModerate(user?.role);
  const meId = user?.id ?? 0;

  const [messages, setMessages] = useState<ChannelMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  /** Показан кусок истории не у конца (переход к старому сообщению): новые не дописываются */
  const [detached, setDetached] = useState(false);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<ChannelMessage | null>(null);
  const [editing, setEditing] = useState<ChannelMessage | null>(null);
  const [uploading, setUploading] = useState(0);
  const [actionsFor, setActionsFor] = useState<ChannelMessage | null>(null);
  const [pickerFor, setPickerFor] = useState<ChannelMessage | null>(null);
  const [viewer, setViewer] = useState<string | null>(null);
  const [atBottom, setAtBottom] = useState(true);
  const [flash, setFlash] = useState<number | null>(null);
  const [dividerAfter, setDividerAfter] = useState(0);
  const [mention, setMention] = useState<{ q: string; list: CommunityMember[]; loaded: boolean } | null>(null);

  const listRef = useRef<FlatList<ChannelMessage>>(null);
  const inputRef = useRef<TextInput>(null);
  const atBottomRef = useRef(true);
  const lastRead = useRef(0);
  const detachedRef = useRef(false);
  const caret = useRef(0);
  useEffect(() => {
    detachedRef.current = detached;
  }, [detached]);

  // --- загрузка ---

  const loadLatest = useCallback(async () => {
    const list = await getChannelMessages(channel.id);
    setMessages((prev) => mergeChannelMessages(detachedRef.current ? [] : prev, list));
    setHasOlder(list.length >= CHANNEL_PAGE);
    setDetached(false);
  }, [channel.id]);

  useEffect(() => {
    let alive = true;
    // где остановились: всё новее — под разделителем «Новые сообщения»
    const lastReadAtOpen = getVoiceState().communities[communityId]?.unread[channel.id]?.lastReadId ?? 0;
    const reset = setTimeout(() => {
      if (!alive) return;
      setLoading(true);
      setMessages([]);
      setError('');
      setReplyTo(null);
      setEditing(null);
      setDetached(false);
      setDividerAfter(lastReadAtOpen);
    }, 0);
    lastRead.current = 0;
    setViewingChannel(channel.id);

    // подписка до загрузки: пришедшее во время запроса сольётся, а не потеряется
    const off = onChatEvent((raw) => {
      const d = raw as Record<string, any>;
      if (d.type === '__open') {
        if (alive && !detachedRef.current) void loadLatest().catch(() => {});
        return;
      }
      if (d.channel_id !== channel.id) return;
      switch (d.type) {
        case 'voice.chat':
          if (!detachedRef.current) setMessages((prev) => mergeChannelMessages(prev, [d.message as ChannelMessage]));
          break;
        case 'channel.message.updated':
          setMessages((prev) =>
            prev.some((m) => m.ID === d.message.ID) ? mergeChannelMessages(prev, [d.message as ChannelMessage]) : prev,
          );
          break;
        case 'channel.reactions':
          setMessages((prev) => prev.map((m) => (m.ID === d.message_id ? { ...m, reactions: d.reactions || [] } : m)));
          break;
        case 'voice.chat.deleted':
          setMessages((prev) => prev.filter((m) => m.ID !== d.message_id));
          break;
        case 'chat.rate_limited':
          setError(d.error || 'Слишком часто — подождите немного');
          break;
      }
    });

    loadLatest()
      .catch((e) => {
        if (alive) setError(apiError(e, 'Не удалось загрузить сообщения'));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
      clearTimeout(reset);
      off();
      setViewingChannel(null);
    };
  }, [channel.id, communityId, loadLatest]);

  const loadOlder = async () => {
    if (loadingOlder || !hasOlder || !messages.length) return;
    setLoadingOlder(true);
    try {
      const list = await getChannelMessages(channel.id, { beforeId: messages[0].ID });
      setMessages((prev) => mergeChannelMessages(prev, list));
      setHasOlder(list.length >= CHANNEL_PAGE);
    } catch {
      // попробуем при следующей прокрутке
    } finally {
      setLoadingOlder(false);
    }
  };

  const loadNewer = async () => {
    if (!detached || !messages.length) return;
    try {
      const list = await getChannelMessages(channel.id, { afterId: messages[messages.length - 1].ID });
      setMessages((prev) => mergeChannelMessages(prev, list));
      if (list.length < CHANNEL_PAGE) setDetached(false);
    } catch {
      // не критично
    }
  };

  const scrollToMessage = (id: number, list: ChannelMessage[]) => {
    // список перевёрнут: индекс считается от последнего сообщения
    const idx = list.length - 1 - list.findIndex((m) => m.ID === id);
    if (idx < 0 || idx >= list.length) return;
    setFlash(id);
    setTimeout(() => {
      listRef.current?.scrollToIndex({ index: idx, viewPosition: 0.5, animated: true });
    }, 60);
    setTimeout(() => setFlash((f) => (f === id ? null : f)), 2000);
  };

  // переход к сообщению: если его нет среди загруженных — грузим кусок вокруг
  useEffect(() => {
    if (!jump) return;
    const target = jump.id;
    if (messages.some((m) => m.ID === target)) {
      const t = setTimeout(() => scrollToMessage(target, messages), 0);
      return () => clearTimeout(t);
    }
    let alive = true;
    void Promise.all([
      getChannelMessages(channel.id, { beforeId: target + 1, limit: 25 }),
      getChannelMessages(channel.id, { afterId: target, limit: 25 }),
    ])
      .then(([before, after]) => {
        if (!alive) return;
        const merged = mergeChannelMessages([], [...before, ...after]);
        setMessages(merged);
        setHasOlder(before.length >= 25);
        setDetached(after.length >= 25);
        scrollToMessage(target, merged);
      })
      .catch(() => setError('Не удалось открыть сообщение'));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- срабатывает только на новый переход
  }, [jump?.nonce]);

  // --- прочтение ---

  const markRead = useCallback(() => {
    if (!com?.canJoin || detached || !atBottomRef.current || AppState.currentState !== 'active') return;
    const last = messages[messages.length - 1];
    if (!last || last.ID <= lastRead.current) return;
    lastRead.current = last.ID;
    markChannelReadWS(channel.id, last.ID);
    clearChannelUnread(communityId, channel.id, last.ID);
  }, [com?.canJoin, detached, messages, channel.id, communityId]);

  useEffect(() => {
    markRead();
  }, [markRead]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') markRead();
    });
    return () => sub.remove();
  }, [markRead]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    // перевёрнутый список: низ чата — это offset 0
    const bottom = e.nativeEvent.contentOffset.y < 60;
    if (bottom !== atBottomRef.current) {
      atBottomRef.current = bottom;
      setAtBottom(bottom);
      if (bottom) {
        if (detached) void loadNewer();
        else markRead();
      }
    }
  };

  const toBottom = () => {
    if (detached) void loadLatest().catch(() => {});
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  };

  // --- отправка ---

  const submit = () => {
    const content = text.trim();
    if (editing) {
      if (content && content !== editing.content) editChannelMessage(editing.ID, content);
      setEditing(null);
      setText('');
      return;
    }
    if (!content) return;
    if (!sendChannelMessage(channel.id, content, { replyToId: replyTo?.ID })) {
      setError('Нет соединения с сервером');
      return;
    }
    setText('');
    setMention(null);
    setReplyTo(null);
    setError('');
    if (detached) void loadLatest().catch(() => {});
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  };

  const sendFile = async (file: PickedFile) => {
    const caption = text.trim();
    const reply = replyTo?.ID;
    setText('');
    setReplyTo(null);
    setUploading((n) => n + 1);
    setError('');
    try {
      const att = await uploadChannelAttachment(file, channel.id);
      if (!sendChannelMessage(channel.id, caption, { attachment: att, replyToId: reply })) setError('Нет соединения с сервером');
    } catch (e) {
      setError(apiError(e, 'Не удалось загрузить файл'));
    } finally {
      setUploading((n) => n - 1);
    }
  };

  const attach = () => {
    Alert.alert('Вложение', undefined, [
      {
        text: 'Фото или видео',
        onPress: async () => {
          const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 1 });
          const a = res.canceled ? null : res.assets?.[0];
          if (!a) return;
          const ext = (a.uri.split('.').pop() || 'jpg').split('?')[0];
          await sendFile({ uri: a.uri, name: a.fileName || `media_${Date.now()}.${ext}`, mimeType: a.mimeType });
        },
      },
      {
        text: 'Файл',
        onPress: async () => {
          const res = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
          const a = res.canceled ? null : res.assets?.[0];
          if (!a) return;
          await sendFile({ uri: a.uri, name: a.name, mimeType: a.mimeType || undefined });
        },
      },
      { text: 'Отмена', style: 'cancel' },
    ]);
  };

  const remove = (m: ChannelMessage) => {
    Alert.alert('Удалить сообщение?', 'Сообщение удалится у всех.', [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: () => void deleteChannelMessage(m.ID).catch((e) => setError(apiError(e, 'Не удалось удалить сообщение'))),
      },
    ]);
  };

  const startEdit = (m: ChannelMessage) => {
    setReplyTo(null);
    setEditing(m);
    setText(m.content);
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const startReply = (m: ChannelMessage) => {
    setEditing(null);
    setReplyTo(m);
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  // --- упоминания: подсказка логинов участников ---

  useEffect(() => {
    if (!mention || mention.loaded) return;
    const q = mention.q;
    let alive = true;
    const t = setTimeout(() => {
      getCommunityMembers(communityId, { q, limit: 6 })
        .then((r) => r.members.filter((x) => x.user_id !== meId))
        .catch(() => [] as CommunityMember[])
        .then((list) => {
          if (alive) setMention((cur) => (cur && cur.q === q ? { ...cur, list, loaded: true } : cur));
        });
    }, 180);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [mention, communityId, meId]);

  const onTextChange = (value: string) => {
    setText(value);
    const pos = Math.min(caret.current, value.length) || value.length;
    const m = MENTION_RE.exec(value.slice(0, pos));
    setMention(m ? (cur) => (cur && cur.q === m[1] ? cur : { q: m[1], list: [], loaded: false }) : null);
  };

  const pickMention = (u: CommunityMember) => {
    const pos = Math.min(caret.current, text.length) || text.length;
    const before = text.slice(0, pos).replace(/@([A-Za-z0-9_.-]{0,32})$/, `@${u.username} `);
    setText(before + text.slice(pos));
    setMention(null);
    inputRef.current?.focus();
  };

  // --- рендер ---

  const firstUnread = dividerAfter > 0 ? messages.find((m) => m.ID > dividerAfter && m.author_id !== meId)?.ID : undefined;
  const reversed = [...messages].reverse();

  const renderItem = ({ item: m, index }: { item: ChannelMessage; index: number }) => {
    // reversed: предыдущее по времени сообщение — следующее в массиве
    const prev = reversed[index + 1];
    const grouped =
      !!prev && prev.author_id === m.author_id && !m.reply_to_id && m.ID !== firstUnread &&
      new Date(m.CreatedAt).getTime() - new Date(prev.CreatedAt).getTime() < GROUP_GAP_MS;
    const mentioned = m.author_id !== meId && mentionsUser(m.content, user?.username);
    const profile = m.author?.profile;
    return (
      <View>
        {m.ID === firstUnread ? (
          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>Новые сообщения</Text>
            <View style={styles.dividerLine} />
          </View>
        ) : null}
        <Pressable
          onLongPress={() => setActionsFor(m)}
          delayLongPress={250}
          style={[styles.msg, grouped && styles.msgGrouped, mentioned && styles.msgMention, flash === m.ID && styles.msgFlash]}>
          <View style={styles.msgAvatarCol}>
            {grouped ? null : (
              <AvatarFrame
                avatarUrl={profile?.avatar_url}
                frameId={profile?.frame_id}
                frameUrl={profile?.avatar_frame_url}
                isPro={!!profile?.is_pro}
                size={34}
                fallback={channelAuthorName(m)}
              />
            )}
          </View>
          <View style={styles.msgBody}>
            {grouped ? null : (
              <View style={styles.msgHead}>
                <ProNick
                  name={channelAuthorName(m)}
                  isPro={!!profile?.is_pro}
                  nickStyle={profile?.nick_style}
                  style={styles.msgAuthor}
                  numberOfLines={1}
                />
                <Text style={styles.msgTime}>{formatTime(m.CreatedAt)}</Text>
                {m.pinned_at ? <Pin size={10} color={L.accent} /> : null}
              </View>
            )}
            {m.reply_to ? (
              <Pressable onPress={() => m.reply_to && !m.reply_to.deleted && scrollToMessage(m.reply_to.id, messages)} style={styles.replyQuote}>
                <Text style={styles.replyAuthor} numberOfLines={1}>{m.reply_to.author_name || 'Игрок'}</Text>
                <Text style={styles.replyText} numberOfLines={1}>
                  {m.reply_to.deleted ? 'Сообщение удалено' : m.reply_to.content || attachmentLabel(m.reply_to.attachment_kind) || '…'}
                </Text>
              </Pressable>
            ) : null}
            {m.attachment_url ? <Attachment message={m} onImage={setViewer} /> : null}
            {m.content ? (
              <Text style={styles.msgText} selectable>
                {renderMentions(m.content)}
                {m.edited_at ? <Text style={styles.edited}> (изм.)</Text> : null}
              </Text>
            ) : null}
            {m.reactions?.length ? (
              <View style={styles.reactions}>
                {m.reactions.map((r) => {
                  const mine = r.user_ids?.includes(meId);
                  return (
                    <Pressable
                      key={r.emoji}
                      onPress={() => com?.canJoin && reactChannelMessage(m.ID, r.emoji)}
                      style={[styles.reaction, mine && styles.reactionMine]}>
                      <Text style={styles.reactionEmoji}>{r.emoji}</Text>
                      <Text style={[styles.reactionCount, mine && styles.reactionCountMine]}>{r.count}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </View>
        </Pressable>
      </View>
    );
  };

  const target = actionsFor;
  const canEdit = !!target && target.author_id === meId && !!target.content;
  const canDelete = !!target && (target.author_id === meId || canDeleteAny);

  return (
    <View style={[styles.wrap, variant === 'panel' && styles.wrapPanel]}>
      {loading ? (
        <ActivityIndicator color={L.accent} style={styles.spinner} />
      ) : (
        <FlatList
          ref={listRef}
          data={reversed}
          inverted
          keyExtractor={(m) => String(m.ID)}
          renderItem={renderItem}
          style={styles.list}
          contentContainerStyle={styles.listContent}
          onScroll={onScroll}
          scrollEventThrottle={64}
          onEndReached={() => void loadOlder()}
          onEndReachedThreshold={0.3}
          keyboardShouldPersistTaps="handled"
          onScrollToIndexFailed={(info) => {
            listRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: false });
          }}
          ListFooterComponent={loadingOlder ? <ActivityIndicator color={L.accent} style={styles.spinner} /> : null}
          ListEmptyComponent={
            <Text style={[styles.empty, styles.emptyFlip]}>
              {channel.kind === 'text' ? 'Здесь пока тихо — напишите первым' : 'Сообщений пока нет'}
            </Text>
          }
        />
      )}

      {!atBottom || detached ? (
        <Pressable onPress={toBottom} style={styles.toBottom} accessibilityLabel="К последним сообщениям">
          <ArrowDown size={16} color="#fff" />
        </Pressable>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {mention && mention.list.length > 0 ? (
        <View style={styles.mentionBox}>
          {mention.list.map((u) => (
            <Pressable key={u.user_id} onPress={() => pickMention(u)} style={styles.mentionRow}>
              <AvatarFrame avatarUrl={u.avatar_url} size={24} fallback={u.display_name || u.username} />
              <Text style={styles.mentionName} numberOfLines={1}>{u.display_name || u.username}</Text>
              <Text style={styles.mentionLogin} numberOfLines={1}>@{u.username}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {canWrite ? (
        <View style={styles.composerWrap}>
          {replyTo || editing ? (
            <View style={styles.contextBar}>
              {editing ? <Pencil size={12} color={L.accent} /> : <Reply size={12} color={L.accent} />}
              <Text style={styles.contextText} numberOfLines={1}>
                {editing
                  ? 'Редактирование'
                  : `Ответ ${channelAuthorName(replyTo!)}: ${replyTo!.content || attachmentLabel(replyTo!.attachment_kind)}`}
              </Text>
              <Pressable
                onPress={() => {
                  if (editing) setText('');
                  setEditing(null);
                  setReplyTo(null);
                }}
                hitSlop={8}
                accessibilityLabel="Отменить">
                <X size={14} color={L.muted} />
              </Pressable>
            </View>
          ) : null}
          <View style={styles.composer}>
            {editing ? null : (
              <Pressable onPress={attach} style={styles.attachBtn} accessibilityLabel="Прикрепить файл" disabled={uploading > 0}>
                {uploading > 0 ? <ActivityIndicator size="small" color={L.accent} /> : <Paperclip size={18} color={L.muted} />}
              </Pressable>
            )}
            <TextInput
              ref={inputRef}
              value={text}
              onChangeText={onTextChange}
              onSelectionChange={(e) => {
                caret.current = e.nativeEvent.selection.end;
              }}
              placeholder={channel.kind === 'text' ? `Написать в #${channel.name}` : 'Сообщение в канал…'}
              placeholderTextColor={L.muted}
              maxLength={CHANNEL_MAX_LENGTH}
              multiline
              style={styles.input}
            />
            <Pressable
              onPress={submit}
              disabled={!text.trim()}
              style={[styles.send, !text.trim() && styles.disabled]}
              accessibilityLabel={editing ? 'Сохранить' : 'Отправить'}>
              <Send size={16} color="#0b0210" />
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.readOnly}>
          <Lock size={13} color={L.muted} />
          <Text style={styles.readOnlyText}>
            {com?.banned
              ? 'Вы забанены в этом сообществе'
              : !com?.canJoin
                ? 'Вступите в сообщество, чтобы писать'
                : 'В этом канале пишут только модераторы'}
          </Text>
        </View>
      )}

      {/* Действия над сообщением */}
      <Modal visible={!!target} transparent animationType="fade" onRequestClose={() => setActionsFor(null)}>
        <Pressable style={styles.backdrop} onPress={() => setActionsFor(null)}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            {target && com?.canJoin ? (
              <View style={styles.quickReactions}>
                {ALL_REACTIONS.slice(0, 7).map((e) => (
                  <Pressable
                    key={e}
                    onPress={() => {
                      reactChannelMessage(target.ID, e);
                      setActionsFor(null);
                    }}
                    style={styles.quickReaction}>
                    <Text style={styles.quickReactionText}>{e}</Text>
                  </Pressable>
                ))}
                <Pressable
                  onPress={() => {
                    setPickerFor(target);
                    setActionsFor(null);
                  }}
                  style={styles.quickReaction}
                  accessibilityLabel="Все реакции">
                  <SmilePlus size={18} color={L.muted} />
                </Pressable>
              </View>
            ) : null}
            {target && canWrite ? (
              <SheetItem icon={<Reply size={16} color={L.muted} />} label="Ответить" onPress={() => { startReply(target); setActionsFor(null); }} />
            ) : null}
            {target && canEdit ? (
              <SheetItem icon={<Pencil size={16} color={L.muted} />} label="Редактировать" onPress={() => { startEdit(target); setActionsFor(null); }} />
            ) : null}
            {target && canManage ? (
              <SheetItem
                icon={target.pinned_at ? <PinOff size={16} color={L.muted} /> : <Pin size={16} color={L.muted} />}
                label={target.pinned_at ? 'Открепить' : 'Закрепить'}
                onPress={() => { pinChannelMessage(target.ID, !target.pinned_at); setActionsFor(null); }}
              />
            ) : null}
            {target?.content ? (
              <SheetItem
                icon={<Copy size={16} color={L.muted} />}
                label="Копировать текст"
                onPress={() => { void Clipboard.setStringAsync(target.content); setActionsFor(null); }}
              />
            ) : null}
            {target && canDelete ? (
              <SheetItem icon={<Trash2 size={16} color={L.danger} />} label="Удалить" danger onPress={() => { remove(target); setActionsFor(null); }} />
            ) : null}
            <SheetItem icon={<X size={16} color={L.muted} />} label="Отмена" onPress={() => setActionsFor(null)} />
          </Pressable>
        </Pressable>
      </Modal>

      {/* Все реакции */}
      <Modal visible={!!pickerFor} transparent animationType="fade" onRequestClose={() => setPickerFor(null)}>
        <Pressable style={styles.backdrop} onPress={() => setPickerFor(null)}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.pickerGrid}>
              {ALL_REACTIONS.map((e) => (
                <Pressable
                  key={e}
                  onPress={() => {
                    if (pickerFor) reactChannelMessage(pickerFor.ID, e);
                    setPickerFor(null);
                  }}
                  style={styles.pickerCell}>
                  <Text style={styles.quickReactionText}>{e}</Text>
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Просмотр картинки */}
      <Modal visible={!!viewer} transparent animationType="fade" onRequestClose={() => setViewer(null)}>
        <Pressable style={styles.viewer} onPress={() => setViewer(null)}>
          {viewer ? <Image source={{ uri: viewer }} style={styles.viewerImage} contentFit="contain" /> : null}
        </Pressable>
      </Modal>
    </View>
  );
}

function SheetItem({ icon, label, onPress, danger }: { icon: React.ReactNode; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.sheetItem, pressed && styles.pressed]}>
      {icon}
      <Text style={[styles.sheetText, danger && styles.sheetTextDanger]}>{label}</Text>
    </Pressable>
  );
}

function Attachment({ message, onImage }: { message: ChannelMessage; onImage: (url: string) => void }) {
  const url = message.attachment_url || '';
  if (message.attachment_kind === 'image') {
    return (
      <Pressable onPress={() => onImage(url)}>
        <Image source={{ uri: url }} style={styles.attImage} contentFit="cover" cachePolicy="memory-disk" />
      </Pressable>
    );
  }
  if (message.attachment_kind === 'video') {
    return (
      <Pressable onPress={() => openExternalUrl(url)} style={styles.attVideo}>
        <Play size={24} color="#fff" fill="#fff" />
        <Text style={styles.attVideoText} numberOfLines={1}>{message.attachment_name || 'Видео'}</Text>
      </Pressable>
    );
  }
  return (
    <Pressable onPress={() => openExternalUrl(url)} style={styles.attFile}>
      <FileText size={18} color={L.violet} />
      <View style={styles.attFileBody}>
        <Text style={styles.attFileName} numberOfLines={1}>{message.attachment_name || 'Файл'}</Text>
        {message.attachment_size ? <Text style={styles.attFileSize}>{formatBytes(message.attachment_size)}</Text> : null}
      </View>
      <Download size={14} color={L.muted} />
    </Pressable>
  );
}

/** Подсветка @упоминаний в тексте */
function renderMentions(text: string): React.ReactNode {
  const parts = text.split(/(@[A-Za-z0-9_.-]{2,32})/g);
  if (parts.length === 1) return text;
  return parts.map((p, i) =>
    p.startsWith('@') && /^@[A-Za-z0-9_.-]{2,32}$/.test(p) ? (
      <Text key={i} style={styles.mention}>{p}</Text>
    ) : (
      p
    ),
  );
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const time = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return time;
  return `${d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })} ${time}`;
}

function formatBytes(n?: number): string {
  if (!n || n <= 0) return '';
  const units = ['Б', 'КБ', 'МБ', 'ГБ'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i ? 1 : 0)} ${units[i]}`;
}

const styles = themedStyles(() => ({
  wrap: { flex: 1 },
  wrapPanel: { borderTopWidth: 1, borderTopColor: L.border, marginTop: 6 },
  list: { flex: 1 },
  listContent: { paddingVertical: 10 },
  spinner: { marginVertical: 16 },
  empty: { color: L.muted, fontSize: 12, fontFamily: 'JetBrainsMono_400Regular', textAlign: 'center', paddingVertical: 24 },
  // ListEmptyComponent в перевёрнутом списке тоже перевёрнут
  emptyFlip: { transform: [{ scaleY: -1 }] },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, marginVertical: 8 },
  dividerLine: { flex: 1, height: 1, backgroundColor: L.danger },
  dividerText: { color: L.danger, fontSize: 10, fontFamily: 'JetBrainsMono_700Bold', textTransform: 'uppercase', letterSpacing: 1 },
  msg: { flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 2 },
  msgGrouped: { paddingTop: 1 },
  msgMention: { backgroundColor: 'rgba(250,204,21,0.08)', borderLeftWidth: 2, borderLeftColor: '#facc15' },
  msgFlash: { backgroundColor: 'rgba(131,56,236,0.22)' },
  msgAvatarCol: { width: 34 },
  msgBody: { flex: 1, minWidth: 0 },
  msgHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
  msgAuthor: { color: L.text, fontSize: 12, fontFamily: 'JetBrainsMono_700Bold', flexShrink: 1 },
  msgTime: { color: L.muted, fontSize: 10, fontFamily: 'JetBrainsMono_400Regular' },
  msgText: { color: 'rgba(244,244,246,0.88)', fontSize: 13, fontFamily: 'JetBrainsMono_400Regular', lineHeight: 19 },
  edited: { color: L.muted, fontSize: 10 },
  mention: { color: L.accent, fontFamily: 'JetBrainsMono_700Bold' },
  replyQuote: { borderLeftWidth: 2, borderLeftColor: L.violet, paddingLeft: 8, paddingVertical: 2, marginBottom: 4 },
  replyAuthor: { color: L.violet, fontSize: 10, fontFamily: 'JetBrainsMono_700Bold' },
  replyText: { color: L.muted, fontSize: 11, fontFamily: 'JetBrainsMono_400Regular' },
  reactions: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4 },
  reaction: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, paddingVertical: 3, borderWidth: 1, borderColor: L.border, backgroundColor: L.cardAlt },
  reactionMine: { borderColor: L.accent, backgroundColor: 'rgba(255,0,110,0.14)' },
  reactionEmoji: { fontSize: 13 },
  reactionCount: { color: L.muted, fontSize: 11, fontFamily: 'JetBrainsMono_700Bold' },
  reactionCountMine: { color: L.text },
  attImage: { width: 220, height: 160, backgroundColor: L.cardAlt, marginVertical: 4 },
  attVideo: { width: 220, height: 120, alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#000', marginVertical: 4, paddingHorizontal: 10 },
  attVideoText: { color: '#fff', fontSize: 11, fontFamily: 'JetBrainsMono_400Regular' },
  attFile: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderWidth: 1, borderColor: L.border, backgroundColor: L.cardAlt, marginVertical: 4, maxWidth: 280 },
  attFileBody: { flex: 1, minWidth: 0 },
  attFileName: { color: L.text, fontSize: 12, fontFamily: 'JetBrainsMono_700Bold' },
  attFileSize: { color: L.muted, fontSize: 10, fontFamily: 'JetBrainsMono_400Regular' },
  toBottom: { position: 'absolute', right: 14, bottom: 76, width: 38, height: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: L.violet },
  error: { color: L.danger, fontSize: 11, fontFamily: 'JetBrainsMono_400Regular', paddingHorizontal: 16, paddingVertical: 4 },
  mentionBox: { borderTopWidth: 1, borderTopColor: L.border, backgroundColor: L.card },
  mentionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 8 },
  mentionName: { color: L.text, fontSize: 12, fontFamily: 'JetBrainsMono_700Bold', flexShrink: 1 },
  mentionLogin: { color: L.muted, fontSize: 11, fontFamily: 'JetBrainsMono_400Regular', flexShrink: 1 },
  composerWrap: { borderTopWidth: 1, borderTopColor: L.border },
  contextBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingTop: 8 },
  contextText: { flex: 1, color: L.muted, fontSize: 11, fontFamily: 'JetBrainsMono_400Regular' },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 10 },
  attachBtn: { width: 38, height: 40, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, maxHeight: 120, backgroundColor: L.cardAlt, borderWidth: 1, borderColor: L.border, paddingHorizontal: 12, paddingVertical: 9, color: L.text, fontSize: 13, fontFamily: 'JetBrainsMono_400Regular' },
  send: { width: 42, height: 40, alignItems: 'center', justifyContent: 'center', backgroundColor: L.accent },
  disabled: { opacity: 0.5 },
  readOnly: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 14, borderTopWidth: 1, borderTopColor: L.border },
  readOnlyText: { color: L.muted, fontSize: 12, fontFamily: 'JetBrainsMono_400Regular' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: L.card, borderTopWidth: 1, borderTopColor: L.borderStrong, paddingVertical: 8, paddingBottom: 24 },
  sheetItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 13 },
  sheetText: { color: L.text, fontSize: 14, fontFamily: 'JetBrainsMono_400Regular' },
  sheetTextDanger: { color: L.danger },
  pressed: { opacity: 0.7 },
  quickReactions: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: L.border, marginBottom: 4 },
  quickReaction: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  quickReactionText: { fontSize: 22 },
  pickerGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', padding: 10 },
  pickerCell: { width: '16.6%', height: 52, alignItems: 'center', justifyContent: 'center' },
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.95)', justifyContent: 'center' },
  viewerImage: { width: '100%', height: '80%' },
}));
