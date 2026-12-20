// Сводка профиля, Pro-витрина и топы игроков — те же эндпоинты, что у десктопного лаунчера:
//   GET /profile-summary/:username — сейчас играет, любимая/недавние игры, топ недели, карта активности, ДНК
//   GET /pro-showcase/:username    — витрина подписчика Pro
//   GET /users/top?board=          — рейтинги игроков
import { useEffect, useState } from 'react';

import api from './client';

export type SummaryGame = {
  game_id: number;
  title: string;
  cover: string;
  playtime_ms: number;
  last_played_at?: string;
  achievements_unlocked?: number;
  achievements_total?: number;
  favorite?: boolean;
};

export type ProfileSummary = {
  hidden?: boolean;
  now_playing?: { title: string; game_id?: number; cover?: string };
  favorite?: SummaryGame;
  recent?: SummaryGame[];
  /** топ недели: игры с наибольшим временем за последние 7 дней */
  week_top?: SummaryGame[];
  /** days — мс за сутки с понедельника start, 16 недель; -1 — день ещё не наступил */
  heatmap?: { start: string; days: number[]; best_ms: number; streak: number };
  dna?: { name: string; pct: number }[];
};

export type ShowcaseGame = { game_id: number; title: string; cover: string; playtime_ms: number };
export type ShowcaseAchievement = {
  game_id: number;
  title: string;
  display_name: string;
  description: string;
  icon: string;
  global_percent: number;
  unlocked_at: string;
};

export type ProShowcase = {
  enabled: boolean;
  hidden?: boolean;
  total_ms?: number;
  games_played?: number;
  week_ms?: number;
  week_top?: ShowcaseGame[];
  top_games?: ShowcaseGame[];
  rare?: ShowcaseAchievement[];
  achievements?: number;
};

/** null — загружается; {} — ошибка или нет данных */
function useFetch<T>(url: string | null): T | null {
  // ответ хранится вместе с адресом: при смене адреса старые данные не показываются
  const [state, setState] = useState<{ url: string; data: T } | null>(null);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    api
      .get<T>(url)
      .then((r) => {
        if (alive) setState({ url, data: r.data });
      })
      .catch(() => {
        if (alive) setState({ url, data: {} as T });
      });
    return () => {
      alive = false;
    };
  }, [url]);
  return state && state.url === url ? state.data : null;
}

export function useProfileSummary(username?: string): ProfileSummary | null {
  return useFetch<ProfileSummary>(username ? `/profile-summary/${encodeURIComponent(username)}` : null);
}

export function useProShowcase(username?: string, isPro?: boolean): ProShowcase | null {
  return useFetch<ProShowcase>(username && isPro ? `/pro-showcase/${encodeURIComponent(username)}` : null);
}

export type TopBoard = 'level' | 'playtime' | 'badges' | 'reviews';

export type TopEntry = {
  rank: number;
  value: number;
  user: {
    id: number;
    username: string;
    display_name: string;
    avatar_url: string;
    avatar_frame_url: string;
    frame_id: string;
    level: number;
    is_pro: boolean;
    nick_style?: string;
  };
};

export type TopResult = {
  board: TopBoard;
  updated_at: string;
  entries: TopEntry[];
  /** только для вошедшего: rank = 0 — вне топа */
  me?: { rank: number; value: number };
};

export async function getUserTop(board: TopBoard): Promise<TopResult> {
  return (await api.get<TopResult>('/users/top', { params: { board } })).data;
}

const nf = new Intl.NumberFormat('ru-RU');

/** «12 ч 30 мин», «45 мин» */
export function fmtPlaytime(ms?: number): string {
  if (!ms || ms < 60000) return '0 мин';
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  if (!h) return `${m} мин`;
  return m && h < 10 ? `${nf.format(h)} ч ${m} мин` : `${nf.format(h)} ч`;
}
