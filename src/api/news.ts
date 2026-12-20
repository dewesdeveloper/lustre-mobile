import api from './client';

export interface NewsTag {
  id: number;
  name: string;
  category?: string;
}

export interface NewsItem {
  id: number;
  title: string;
  content: string;
  category: string;
  image_url: string;
  link: string;
  tags?: NewsTag[];
  created_at: string;
  updated_at?: string;
  score: number;
  for_you: boolean;
  /** сколько разных пользователей открыли новость */
  views?: number;
  important?: boolean;
}

/**
 * Лента новостей. Ошибки пробрасываются — обрабатывайте через apiError().
 * @param category категория из NEWS_CATEGORIES (необязательно, 'all' — вся лента)
 */
export async function getNews(category?: string): Promise<NewsItem[]> {
  const res = await api.get('/news/', {
    params: category && category !== 'all' ? { category } : undefined,
  });
  return Array.isArray(res.data) ? (res.data as NewsItem[]) : [];
}

export interface NewsPage {
  items: NewsItem[];
  total: number;
  has_more: boolean;
  for_you_count: number;
}

/** Страница ленты (как в лаунчере): поиск по всем новостям, подгрузка при прокрутке. */
export async function getNewsPage(opts: {
  category?: string;
  q?: string;
  forYou?: boolean;
  offset: number;
  limit: number;
}): Promise<NewsPage> {
  const params: Record<string, string | number> = { limit: opts.limit, offset: opts.offset };
  if (opts.category && opts.category !== 'all') params.category = opts.category;
  if (opts.q) params.q = opts.q;
  if (opts.forYou) params.for_you = '1';
  const res = await api.get('/news/', { params });
  const d = res.data as Partial<NewsPage> | NewsItem[];
  if (Array.isArray(d)) return { items: d, total: d.length, has_more: false, for_you_count: 0 };
  return {
    items: Array.isArray(d?.items) ? d.items : [],
    total: d?.total ?? 0,
    has_more: !!d?.has_more,
    for_you_count: d?.for_you_count ?? 0,
  };
}

/**
 * Новость по id. На бэкенде нет GET /news/:id — ищем в общей ленте.
 * null — новость не найдена (удалена или неверный id).
 */
/** Отметить, что новость открыта (один раз на пользователя); вернёт число просмотров */
export async function viewNews(id: number): Promise<number | null> {
  try {
    const res = await api.post(`/news/${id}/view`);
    return typeof res.data?.views === 'number' ? res.data.views : null;
  } catch {
    return null;
  }
}

export async function getNewsById(id: number): Promise<NewsItem | null> {
  const items = await getNews();
  return items.find((n) => n.id === id) ?? null;
}
