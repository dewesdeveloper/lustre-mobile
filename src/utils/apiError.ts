// Часть ответов сервера и все ошибки axios приходят по-английски — показываем их по-русски.
const SERVER_RU: Record<string, string> = {
  'Authentication required': 'Нужно войти в аккаунт',
  'Cannot add yourself': 'Нельзя добавить в друзья самого себя',
  'Cannot chat with yourself': 'Нельзя написать самому себе',
  'Code is required': 'Введите код',
  'Comment not found': 'Комментарий не найден',
  'Community not found': 'Сообщество не найдено',
  'File storage not configured': 'Хранилище файлов недоступно',
  'File type not allowed': 'Такой тип файла загружать нельзя',
  'Friendship not found': 'Пользователь не в друзьях',
  'Game not found': 'Игра не найдена',
  'Game not in library': 'Игры нет в библиотеке',
  'Image not found': 'Изображение не найдено',
  'Invalid conversation id': 'Чат не найден',
  'Invalid input': 'Некорректные данные',
  'Invalid login or password': 'Неверный логин или пароль',
  'Invalid or expired ticket': 'Ссылка недействительна или устарела',
  'Invalid session length': 'Некорректная длина сессии',
  'Invalid settings': 'Некорректные настройки',
  'Invalid token': 'Сессия недействительна, войдите заново',
  'Invalid user id': 'Пользователь не найден',
  'Key is required': 'Введите ключ',
  'No file provided': 'Файл не выбран',
  'Not your comment': 'Это не ваш комментарий',
  'Not your review': 'Это не ваш отзыв',
  'Please provide all fields': 'Заполните все поля',
  'Post not found': 'Публикация не найдена',
  'Profile not found': 'Профиль не найден',
  'Provide friend_id or friend_code': 'Укажите код друга',
  'Request already exists or invalid': 'Заявка уже отправлена',
  'Request not found or already accepted': 'Заявка не найдена или уже принята',
  'Request not found': 'Заявка не найдена',
  'Review not found': 'Отзыв не найден',
  'User not found': 'Пользователь не найден',
  'User with this code not found': 'Пользователь с таким кодом не найден',
};

const STATUS_RU: Record<number, string> = {
  400: 'Некорректный запрос',
  401: 'Нужно войти в аккаунт',
  403: 'Недостаточно прав',
  404: 'Не найдено',
  409: 'Конфликт данных, обновите страницу',
  413: 'Файл слишком большой',
  429: 'Слишком много попыток, подождите немного',
  500: 'Ошибка сервера, попробуйте позже',
  502: 'Сервер недоступен, попробуйте позже',
  503: 'Сервис временно недоступен, попробуйте позже',
  504: 'Сервер не отвечает, попробуйте позже',
};

/** Перевод английского сообщения сервера или axios; русский текст возвращается как есть. */
export function ruError(msg: string, status?: number): string {
  const m = msg.trim();
  if (SERVER_RU[m]) return SERVER_RU[m];
  if (/^Failed to /i.test(m)) return 'Не удалось выполнить действие, попробуйте позже';
  if (m === 'Network Error') return 'Нет соединения с сервером';
  if (/^timeout of \d+ms exceeded$/i.test(m) || m === 'Request aborted') return 'Сервер не отвечает, попробуйте позже';
  const st = /^Request failed with status code (\d+)$/.exec(m);
  if (st) return STATUS_RU[Number(st[1])] || `Ошибка сервера (${st[1]})`;
  // осталось английское без перевода — лучше общий текст по статусу, чем английская фраза
  if (!/[а-яё]/i.test(m) && status && STATUS_RU[status]) return STATUS_RU[status];
  return m;
}

type AxiosLike = {
  response?: { status?: number; data?: { error?: string } };
  message?: string;
};

/** Текст ошибки для пользователя — всегда по-русски, без кода статуса. */
export function errorText(e: unknown, fallback = 'Ошибка сети'): string {
  const err = e as AxiosLike;
  const status = err?.response?.status;
  const msg = err?.response?.data?.error;
  if (msg) return ruError(msg, status);
  if (status) return STATUS_RU[status] || fallback;
  return err?.message ? ruError(err.message) : fallback;
}

/** Человекочитаемая ошибка запроса: статус + сообщение сервера (по-русски). */
export function apiError(e: unknown, fallback = 'Ошибка сети'): string {
  const err = e as AxiosLike;
  const status = err?.response?.status;
  const msg = err?.response?.data?.error;
  if (msg) return status ? `${status}: ${ruError(msg, status)}` : ruError(msg);
  if (status) return STATUS_RU[status] ? `${status}: ${STATUS_RU[status]}` : `HTTP ${status}`;
  return err?.message ? ruError(err.message) : fallback;
}
