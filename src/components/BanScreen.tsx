import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { ShieldBan } from 'lucide-react-native';

import { onChatEvent } from '@/api/chat';
import { useAuth } from '@/context/AuthContext';
import { L } from '@/constants/lustre';
import { themedStyles } from '@/theme/themedStyles';
import { banFromPayload, banUntilText, clearBan, getBan, reportBan, subscribeBan, type BanInfo } from '@/utils/banState';

const SUPPORT_EMAIL = 'developerdewes@gmail.com';

const fmt = (iso: string) =>
  new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/**
 * Экран бана поверх приложения: сервер ответил 403 account_banned / ip_banned или прислал
 * по WebSocket account.banned. Показывает причину и срок. Бан отзывает все сессии,
 * поэтому после разбана или окончания срока нужно войти заново.
 */
export default function BanScreen() {
  const { user, logout } = useAuth();
  const [ban, setBan] = useState<BanInfo | null>(getBan());
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => subscribeBan((b) => { setBan(b); setNow(Date.now()); }), []);
  useEffect(
    () =>
      onChatEvent((data) => {
        if (data?.type === 'account.banned') {
          const b = banFromPayload(data);
          if (b) reportBan(b);
        }
      }),
    [],
  );

  const expiresAt = ban?.expires_at ? new Date(ban.expires_at).getTime() : 0;
  useEffect(() => {
    if (!expiresAt) return;
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [expiresAt]);

  if (!ban) return null;

  const expired = !!expiresAt && expiresAt <= now;
  const isIP = ban.kind === 'ip';
  const canClose = isIP && !user && !expired;

  const leave = () => {
    clearBan();
    if (user) void logout();
  };

  return (
    <Modal transparent animationType="fade" visible statusBarTranslucent onRequestClose={canClose ? clearBan : () => {}}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.iconBox}><ShieldBan size={22} color={L.danger} /></View>
          <Text style={styles.title}>
            {expired ? 'Срок блокировки истёк' : isIP ? 'Доступ с вашего IP заблокирован' : 'Аккаунт заблокирован'}
          </Text>

          {expired ? (
            <Text style={styles.sub}>Блокировка закончилась. Войдите в аккаунт заново.</Text>
          ) : (
            <>
              {ban.reason ? (
                <ScrollView style={styles.reasonBox} contentContainerStyle={{ padding: 12 }}>
                  <Text style={styles.label}>ПРИЧИНА</Text>
                  <Text style={styles.reason}>{ban.reason}</Text>
                </ScrollView>
              ) : null}
              <Text style={styles.sub}>Срок: {banUntilText(ban)}</Text>
              {ban.created_at ? <Text style={styles.sub}>Выдан: {fmt(ban.created_at)}</Text> : null}
              <Text style={styles.hint}>Если вы считаете блокировку ошибочной, напишите в поддержку: {SUPPORT_EMAIL}</Text>
            </>
          )}

          {canClose ? (
            <Pressable style={styles.secondary} onPress={clearBan}>
              <Text style={styles.secondaryText}>Закрыть</Text>
            </Pressable>
          ) : (
            <Pressable style={styles.primary} onPress={leave}>
              <Text style={styles.primaryText}>{expired ? 'Войти' : user ? 'Выйти из аккаунта' : 'Понятно'}</Text>
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = themedStyles(() => ({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 360, backgroundColor: L.card, borderWidth: 1, borderColor: L.borderStrong, padding: 22, alignItems: 'center' },
  iconBox: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: L.border, marginBottom: 12 },
  title: { color: L.text, fontSize: 15, fontFamily: 'Tiny5', textTransform: 'uppercase', letterSpacing: 2, textAlign: 'center' },
  sub: { color: L.muted, fontSize: 12, fontFamily: 'JetBrainsMono_400Regular', marginTop: 8, textAlign: 'center' },
  reasonBox: { alignSelf: 'stretch', maxHeight: 180, marginTop: 14, borderWidth: 1, borderColor: L.border },
  label: { color: L.muted, fontSize: 10, fontFamily: 'JetBrainsMono_700Bold', letterSpacing: 1 },
  reason: { color: L.text, fontSize: 13, fontFamily: 'JetBrainsMono_400Regular', lineHeight: 19, marginTop: 4 },
  hint: { color: L.muted, fontSize: 11, fontFamily: 'JetBrainsMono_400Regular', marginTop: 14, textAlign: 'center', lineHeight: 16 },
  primary: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', marginTop: 18, paddingVertical: 12, backgroundColor: L.accent },
  primaryText: { color: '#fff', fontSize: 13, fontFamily: 'JetBrainsMono_700Bold' },
  secondary: { alignSelf: 'stretch', alignItems: 'center', paddingVertical: 11, marginTop: 18, borderWidth: 1, borderColor: L.border },
  secondaryText: { color: L.text, fontSize: 12, fontFamily: 'JetBrainsMono_700Bold' },
}));
