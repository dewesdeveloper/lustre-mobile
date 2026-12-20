// Наигранное время — тот же формат, что в лаунчере (LustreHub/src/utils/playtime.ts):
// «45 мин», «3 ч 20 мин», «12 ч». Часы — вниз, без округления вверх.
const nf = new Intl.NumberFormat('ru-RU');

export const formatPlaytime = (ms?: number | null): string => {
  const v = Math.max(0, Number(ms) || 0);
  if (v < 60000) return '0 мин';
  const h = Math.floor(v / 3600000);
  const m = Math.floor((v % 3600000) / 60000);
  if (!h) return `${m} мин`;
  return m && h < 10 ? `${h} ч ${m} мин` : `${nf.format(h)} ч`;
};
