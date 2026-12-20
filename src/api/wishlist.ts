// Вишлист (сервер: controllers/wishlist.go) — как в десктопном лаунчере: игры каталога и игры,
// которых в каталоге ещё нет (по ссылке на Steam или itch.io). Когда игру добавят в каталог
// или у неё выйдет новая раздача, у записи появляется notice_kind.
import api from './client';

export type WishlistItem = {
  id: number;
  key: string;
  game_id: number | null;
  store_key: string;
  title: string;
  cover: string;
  url: string;
  in_catalog: boolean;
  notice_kind: '' | 'added' | 'updated';
  notice_at: string | null;
  notice_seen: boolean;
  created_at: string;
};

export async function getWishlist(): Promise<WishlistItem[]> {
  const res = await api.get<{ items?: WishlistItem[] }>('/wishlist');
  return res.data?.items || [];
}

/** Добавить игру каталога (game_id) или игру по ссылке на Steam / itch.io (url) */
export async function addToWishlist(body: { game_id?: number; url?: string }): Promise<{ item: WishlistItem; already?: boolean }> {
  const res = await api.post('/wishlist', body);
  return res.data as { item: WishlistItem; already?: boolean };
}

export async function removeFromWishlist(id: number): Promise<void> {
  await api.delete(`/wishlist/${id}`);
}

export async function removeGameFromWishlist(gameId: number): Promise<void> {
  await api.delete(`/wishlist/game/${gameId}`);
}

/** Отметить уведомления вишлиста просмотренными */
export async function markWishlistSeen(): Promise<void> {
  await api.post('/wishlist/seen').catch(() => {});
}
