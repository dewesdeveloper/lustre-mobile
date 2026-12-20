import { themedStyles } from '@/theme/themedStyles';
import { useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import api from '@/api/client';
import { Button, ErrorText, Input, Label, Screen } from '@/components/ui/form';
import { L } from '@/constants/lustre';
import { errorText } from '@/utils/apiError';

function errMsg(e: unknown, fallback: string): string {
  return errorText(e, fallback);
}

/**
 * Восстановление пароля прямо в приложении (как на сайте):
 * 1) почта → POST /auth/forgot-password — на почту приходит код;
 * 2) код + новый пароль → POST /auth/reset-password.
 */
export default function ResetPasswordScreen() {
  const params = useLocalSearchParams<{ email?: string }>();
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState(params.email && params.email.includes('@') ? params.email : '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [done, setDone] = useState(false);

  const sendCode = async () => {
    const mail = email.trim();
    if (!mail.includes('@')) {
      setError('Введите почту, указанную в аккаунте');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/auth/forgot-password', { email: mail });
      setInfo(data?.message || 'Если аккаунт с такой почтой есть, мы отправили на неё код.');
      setStep('code');
    } catch (e) {
      setError(errMsg(e, 'Не удалось отправить код'));
    } finally {
      setLoading(false);
    }
  };

  const reset = async () => {
    if (code.trim().length < 4) {
      setError('Введите код из письма');
      return;
    }
    if (password.length < 8) {
      setError('Пароль — не короче 8 символов');
      return;
    }
    if (password !== password2) {
      setError('Пароли не совпадают');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await api.post('/auth/reset-password', { email: email.trim(), code: code.trim(), new_password: password });
      setDone(true);
      setInfo('Пароль изменён. Войдите с новым паролем.');
    } catch (e) {
      setError(errMsg(e, 'Не удалось сменить пароль'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Восстановление пароля</Text>
        <Text style={styles.subtitle}>
          {step === 'email'
            ? 'Укажите почту аккаунта — пришлём код для смены пароля. Входили через Google — укажите свою Gmail.'
            : `Код отправлен на ${email.trim()}. Проверьте папку «Спам», если письма нет.`}
        </Text>

        {step === 'email' ? (
          <>
            <Label>Почта</Label>
            <Input
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              placeholder="you@example.com"
            />
            <ErrorText>{error}</ErrorText>
            <Button title="Получить код" onPress={sendCode} loading={loading} />
          </>
        ) : done ? (
          <>
            <Text style={styles.info}>{info}</Text>
            <Button title="Ко входу" onPress={() => router.replace('/login')} />
          </>
        ) : (
          <>
            <Label>Код из письма</Label>
            <Input value={code} onChangeText={setCode} keyboardType="number-pad" autoCorrect={false} placeholder="123456" />
            <Label>Новый пароль</Label>
            <Input value={password} onChangeText={setPassword} secureTextEntry placeholder="не короче 8 символов" />
            <Label>Повторите пароль</Label>
            <Input value={password2} onChangeText={setPassword2} secureTextEntry placeholder="••••••••" />
            <ErrorText>{error}</ErrorText>
            <Button title="Сменить пароль" onPress={reset} loading={loading} />
            <Button title="Отправить код ещё раз" variant="ghost" onPress={sendCode} disabled={loading} />
          </>
        )}

        <Text style={styles.back} onPress={() => router.back()}>
          ← Назад ко входу
        </Text>
      </ScrollView>
    </Screen>
  );
}

const styles = themedStyles(() => ({
  scroll: { paddingBottom: 48 },
  title: { color: L.text, fontSize: 22, fontFamily: 'Tiny5', textAlign: 'center', marginTop: 24 },
  subtitle: {
    color: L.muted, fontSize: 13, fontFamily: 'JetBrainsMono_400Regular', textAlign: 'center',
    marginTop: 8, marginBottom: 20, lineHeight: 19,
  },
  info: { color: L.success, fontSize: 13, fontFamily: 'JetBrainsMono_400Regular', textAlign: 'center', marginBottom: 16 },
  back: { color: L.accent, fontSize: 13, fontFamily: 'JetBrainsMono_700Bold', textAlign: 'center', marginTop: 24 },
}));
