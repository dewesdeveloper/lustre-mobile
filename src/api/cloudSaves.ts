// Облачные сохранения игр (Lustre Pro). Загрузку и восстановление делает десктопный лаунчер,
// на телефоне — только просмотр версий, закрепление и удаление (сервер: controllers/cloud_saves.go).
import api from './client';

export type CloudSaveVersion = {
  id: number;
  game_id: number;
  size: number;
  files: number;
  device_name: string;
  saved_at: string;
  created_at: string;
  /** закреплённая версия не удаляется при ротации старых */
  pinned?: boolean;
};

export type CloudSavesInfo = {
  enabled: boolean;
  used: number;
  quota: number;
  max_size: number;
  versions: CloudSaveVersion[];
  max_versions?: number;
  max_pinned?: number;
};

export type CloudSavesGame = {
  game_id: number;
  title: string;
  cover: string;
  versions: number;
  size: number;
  last_saved: string;
};

export type CloudSavesSummary = {
  enabled: boolean;
  used: number;
  quota: number;
  max_size: number;
  versions_per_game: number;
  games: CloudSavesGame[];
};

export async function getCloudSavesSummary(): Promise<CloudSavesSummary> {
  return (await api.get<CloudSavesSummary>('/cloud-saves')).data;
}

export async function getCloudSaves(gameId: number): Promise<CloudSavesInfo> {
  return (await api.get<CloudSavesInfo>(`/cloud-saves/${gameId}`)).data;
}

export async function pinCloudSave(gameId: number, id: number, pinned: boolean): Promise<void> {
  await api.post(`/cloud-saves/${gameId}/${id}/pin`, { pinned });
}

export async function deleteCloudSave(gameId: number, id: number): Promise<void> {
  await api.delete(`/cloud-saves/${gameId}/${id}`);
}

export function formatBytes(n: number): string {
  if (n >= 1 << 30) return `${(n / (1 << 30)).toFixed(1)} ГБ`;
  if (n >= 1 << 20) return `${(n / (1 << 20)).toFixed(1)} МБ`;
  return `${Math.max(1, Math.round(n / 1024))} КБ`;
}
