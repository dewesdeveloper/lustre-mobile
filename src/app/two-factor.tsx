import { themedStyles } from '@/theme/themedStyles';
import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';
import { ArrowLeft, ShieldCheck, ShieldOff, Send, QrCode } from 'lucide-react-native';
import QRCode from 'react-native-qrcode-svg';
import * as Clipboard from 'expo-clipboard';

import { totpDisable, totpEnable, totpSetup, totpStatus } from '@/api/totp';
import { disableDeviceApproval, getDeviceApprovalStatus } from '@/api/deviceApproval';
import api from '@/api/client';
import { Button, ErrorText, Input, Label } from '@/components/ui/form';
import { L } from '@/constants/lustre';
import { errorText } from '@/utils/apiError';

function errMsg(e: unknown): string {
  return errorText(e, 'Ошибка');
}

type Stage = 'idle' | 'setup' | 'done';

export default function SecurityScreen() {
  const [loading, setLoading] = useState(true);

  // TOTP
  const [enabled, setEnabled] = useState(false);
  const [stage, setStage] = useState<Stage>('idle');
  const [secret, setSecret] = useState('');
  const [otpauth, setOtpauth] = useState('');
  const [code, setCode] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [recovery, setRecovery] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Подтверждение входа (device approval)
  const [daEnabled, setDaEnabled] = useState(false);
  const [linked, setLinked] = useState<boolean | null>(null);
  const [daError, setDaError] = useState('');

  const [daBusy, setDaBusy] = useState(false);

  const loadStatus = async () => {
    setDaError('');
    await Promise.all([
      totpStatus().then(setEnabled),
      getDeviceApprovalStatus().then(s => setDaEnabled(s.enabled)),
      api.get('/telegram-bot/').then(({ data }) => setLinked(Boolean(data.linked))),
    ]).catch(e => setDaError(errMsg(e)));
  };

  useEffect(() => {
    void loadStatus().finally(() => setLoading(false));
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') void loadStatus();
    });
    return () => sub.remove();
  }, []);

  const startSetup = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await totpSetup();
      setSecret(res.secret);
      setOtpauth(res.otpauth_url);
      setStage('setup');
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const confirmEnable = async () => {
    setBusy(true);
    setError('');
    try {
      const codes = await totpEnable(code.trim());
      setRecovery(codes);
      setEnabled(true);
      setStage('done');
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const doDisableTotp = async () => {
    setBusy(true);
    setError('');
    try {
      await totpDisable(disableCode.trim());
      setEnabled(false);
      setStage('idle');
      setDisableCode('');
      setSecret('');
      setOtpauth('');
      setRecovery([]);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const openBot = async () => {
    setDaBusy(true);
    setDaError('');
    try {
      const url = linked ? 'https://t.me/LustreHUB_bot' : (await api.post('/telegram-bot/link')).data.url;
      if (typeof url !== 'string' || !/^https:\/\/t\.me\/LustreHUB_bot(?:\?start=[a-z0-9_-]+)?$/i.test(url)) throw new Error('Проверьте адрес бота');
      await Linking.openURL(url);
    } catch (e) { setDaError(errMsg(e)); }
    finally { setDaBusy(false); }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.back} hitSlop={8}>
          <ArrowLeft size={20} color={L.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Безопасность</Text>
      </View>

      {loading ? (
        <ActivityIndicator color={L.accent} style={styles.loader} />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.card}>
            <View style={styles.headRow}><Send size={18} color={L.accent} /><Text style={styles.headTitle}>Telegram</Text></View>
            <Text style={styles.paragraph}>{linked ? 'Бот привязан. Проверьте статус защиты в разделе «Безопасность».' : 'Подключите бота Lustre и нажмите «Запустить». Номер телефона и SMS не нужны.'}</Text>
            <Text style={styles.paragraph}>Отправьте /security, выберите «Включить подтверждения» и следуйте инструкции в письме. После включения войдите заново.</Text>
            <Button title={linked === null ? 'Проверить подключение' : linked ? 'Открыть бота' : 'Подключить Telegram'} onPress={linked === null ? loadStatus : openBot} loading={daBusy} />
            <ErrorText>{daError}</ErrorText>
          </View>
          {daEnabled && <View style={styles.card}>
            <Text style={styles.paragraph}>Подтверждение с устройства уже включено. Для перехода на Telegram сначала привяжите бота.</Text>
            <Pressable style={styles.scanRow} onPress={() => router.push('/scan' as Href)}>
              <QrCode size={15} color={L.accent} /><Text style={styles.scanText}>Сканировать QR для подтверждения входа</Text>
            </Pressable>
            {linked && <Button title="Отключить подтверждение с устройства" variant="ghost" onPress={async () => {
              try { await disableDeviceApproval(); await loadStatus(); } catch(e) { setDaError(errMsg(e)); }
            }} />}
          </View>}

          {/* ===== TOTP ===== */}
          <View style={styles.card}>
            <SectionHead
              title="Аутентификатор (TOTP)"
              on={enabled}
              icon={enabled ? <ShieldCheck size={16} color={L.success} /> : <ShieldOff size={16} color={L.muted} />}
            />

            {!enabled && stage === 'idle' && (
              <>
                <Text style={styles.paragraph}>
                  Дополнительно можно подключить TOTP (Google Authenticator, Authy).
                </Text>
                <Button title="Включить TOTP" onPress={startSetup} loading={busy} variant="ghost" />
              </>
            )}

            {!enabled && stage === 'setup' && (
              <>
                <Text style={styles.paragraph}>Отсканируйте QR-код в приложении-аутентификаторе:</Text>
                <View style={styles.qrBox}>
                  <QRCode value={otpauth} size={190} backgroundColor="#ffffff" color="#000000" />
                </View>
                <Pressable onPress={() => Clipboard.setStringAsync(secret)} style={styles.secretRow}>
                  <Text style={styles.secretLabel}>Ключ (если нет QR) — нажмите, чтобы скопировать:</Text>
                  <Text style={styles.secretValue}>{secret}</Text>
                </Pressable>
                <Label>Код из приложения</Label>
                <Input value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} placeholder="000000" style={styles.codeInput} />
                <Button title="Подтвердить и включить" onPress={confirmEnable} loading={busy} />
              </>
            )}

            {enabled && stage === 'done' && (
              <>
                <Text style={styles.paragraph}>
                  Готово! Сохраните резервные коды — каждый можно использовать один раз.
                </Text>
                <View style={styles.recovery}>
                  {recovery.map((rc) => <Text key={rc} style={styles.recoveryCode}>{rc}</Text>)}
                </View>
              </>
            )}

            {enabled && stage !== 'done' && (
              <>
                <Label>Код для отключения</Label>
                <Input value={disableCode} onChangeText={setDisableCode} keyboardType="number-pad" maxLength={6} placeholder="000000" style={styles.codeInput} />
                <Button title="Отключить TOTP" onPress={doDisableTotp} loading={busy} variant="ghost" />
              </>
            )}

            <ErrorText>{error}</ErrorText>
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

/** Заголовок секции в стиле TL: розовая риска, пиксельный тайтл и чип статуса. */
function SectionHead({ title, on, icon }: { title: string; on: boolean; icon: React.ReactNode }) {
  return (
    <View style={styles.headRow}>
      <View style={styles.headBar} />
      {icon}
      <Text style={styles.headTitle}>{title}</Text>
      <View style={[styles.chip, on ? styles.chipOn : styles.chipOff]}>
        <Text style={[styles.chipText, on ? styles.chipTextOn : styles.chipTextOff]}>{on ? 'ВКЛ' : 'ВЫКЛ'}</Text>
      </View>
    </View>
  );
}

const styles = themedStyles(() => ({
  safe: { flex: 1, backgroundColor: L.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: L.border,
  },
  back: { padding: 4 },
  headerTitle: { color: L.text, fontSize: 12, fontFamily: 'Tiny5', lineHeight: 20 },
  loader: { marginTop: 40 },
  content: { padding: 16, paddingBottom: 48, gap: 16 },
  card: { backgroundColor: L.card, borderRadius: 0, borderWidth: 1, borderColor: L.border, padding: 18 },

  headRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  headBar: { width: 3, height: 16, backgroundColor: L.accent },
  headTitle: {
    flex: 1,
    color: L.text,
    fontSize: 10,
    lineHeight: 16,
    fontFamily: 'Tiny5',
    textTransform: 'uppercase',
  },
  chip: { paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1, borderRadius: 0 },
  chipOn: { borderColor: 'rgba(52,211,153,0.5)', backgroundColor: 'rgba(52,211,153,0.10)' },
  chipOff: { borderColor: L.border, backgroundColor: 'rgba(255,255,255,0.04)' },
  chipText: { fontSize: 10, fontFamily: 'JetBrainsMono_700Bold', letterSpacing: 1 },
  chipTextOn: { color: L.success },
  chipTextOff: { color: L.muted },

  paragraph: { color: L.muted, fontSize: 13, fontFamily: 'JetBrainsMono_400Regular', lineHeight: 19 },
  phoneRow: { flexDirection: 'row', alignItems: 'center' },
  codeInput: { fontSize: 22, fontFamily: 'JetBrainsMono_400Regular', letterSpacing: 8, textAlign: 'center' },
  okBox: {
    marginTop: 14,
    borderWidth: 1,
    borderColor: 'rgba(52,211,153,0.5)',
    backgroundColor: 'rgba(52,211,153,0.08)',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  ok: { color: L.success, fontSize: 12, fontFamily: 'JetBrainsMono_700Bold' },
  info: { color: L.violet, fontSize: 12, fontFamily: 'JetBrainsMono_400Regular', marginTop: 12 },
  scanRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 18,
    minHeight: 44,
    borderWidth: 1,
    borderColor: L.border,
    borderRadius: 0,
    paddingHorizontal: 12,
  },
  scanText: {
    color: L.accent,
    fontSize: 11,
    fontFamily: 'JetBrainsMono_700Bold',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  qrBox: {
    alignSelf: 'center',
    backgroundColor: '#fff',
    padding: 14,
    borderRadius: 0,
    borderWidth: 1,
    borderColor: L.border,
    marginTop: 14,
    marginBottom: 14,
  },
  secretRow: { marginBottom: 8, alignItems: 'center' },
  secretLabel: { color: L.muted, fontSize: 11, fontFamily: 'JetBrainsMono_400Regular', textTransform: 'uppercase', letterSpacing: 1 },
  secretValue: { color: L.text, fontSize: 13, fontFamily: 'monospace', marginTop: 4 },
  recovery: {
    backgroundColor: L.cardAlt,
    borderRadius: 0,
    borderWidth: 1,
    borderColor: L.border,
    padding: 16,
    marginTop: 14,
    gap: 8,
  },
  recoveryCode: { color: L.text, fontSize: 15, fontFamily: 'monospace', letterSpacing: 2 },
}));
