import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { API_URL } from '@/api/config';
import api from '@/api/client';

type ConnectivityContextType = {
  online: boolean;
  problem: string;
  checking: boolean;
  check: () => Promise<boolean>;
};

const ConnectivityContext = createContext<ConnectivityContextType>({
  online: true, problem: '',
  checking: false,
  check: async () => true,
});

const HEALTH_INTERVAL = 25000;
const HEALTH_TIMEOUT = 15000;
// Один сорвавшийся запрос — ещё не «нет связи»: в мобильном интернете и через VPN единичные
// обрывы бывают постоянно, и раньше из-за них на 25 с появлялась плашка «Нет соединения»
const HEALTH_RETRY_DELAY = 1500;

async function pingHealth(): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HEALTH_TIMEOUT);
  try {
    const res = await fetch(`${API_URL}/health`, { signal: controller.signal, cache: 'no-store' });
    if (res.ok) return '';
    if (res.status === 429) return 'Лимит запросов сети (429). Повторите позже';
    if (res.status === 403) return 'Сеть получила отказ в доступе (403)';
    return 'Сервер ответил с ошибкой ' + res.status;
  } catch {
    return controller.signal.aborted ? 'Сервер не ответил за 15 секунд' : 'Сбой сети. Проверьте VPN и DNS';
  } finally {
    clearTimeout(timer);
  }
}

/** Проверяет доступность бэкенда (GET /health), как десктопный лаунчер. */
export const ConnectivityProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [problem, setProblem] = useState('');
  const [online, setOnline] = useState(true);
  const [checking, setChecking] = useState(false);
  const onlineRef = useRef(true);
  const successfulRequests = useRef(0);
  // Проверки не накладываются друг на друга (таймер + возврат в приложение)
  const inFlight = useRef<Promise<boolean> | null>(null);

  const check = useCallback((): Promise<boolean> => {
    if (inFlight.current) return inFlight.current;
    const run = (async () => {
      setChecking(true);
      try {
        const before = successfulRequests.current;
        let issue = await pingHealth();
        // пока считаем себя в сети, перед плашкой «нет связи» перепроверяем
        if (issue && !issue.includes('429') && onlineRef.current) {
          await new Promise((r) => setTimeout(r, HEALTH_RETRY_DELAY));
          issue = await pingHealth();
        }
        if (successfulRequests.current !== before) issue = '';
        setProblem(issue);
        const ok = !issue;
        if (ok !== onlineRef.current) {
          onlineRef.current = ok;
          setOnline(ok);
        }
        return ok;
      } finally {
        setChecking(false);
        inFlight.current = null;
      }
    })();
    inFlight.current = run;
    return run;
  }, []);

  useEffect(() => {
    const interceptor = api.interceptors.response.use(response => {
      successfulRequests.current++;
      if (!onlineRef.current) {
        onlineRef.current = true;
        setProblem('');
        setOnline(true);
      }
      return response;
    });
    const kickoff = setTimeout(() => void check(), 0);
    const interval = setInterval(() => void check(), HEALTH_INTERVAL);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    return () => {
      clearTimeout(kickoff);
      clearInterval(interval);
      sub.remove();
      api.interceptors.response.eject(interceptor);
    };
  }, [check]);

  return (
    <ConnectivityContext.Provider value={{ online, checking, check, problem }}>
      {children}
    </ConnectivityContext.Provider>
  );
};

export const useConnectivity = () => useContext(ConnectivityContext);
