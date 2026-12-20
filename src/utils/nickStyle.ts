// Стиль ника подписчика Lustre Pro — тот же формат, что у десктопа (LustreHub/src/utils/proNick.ts),
// хранится на сервере строкой (controllers/pro_style.go):
//   ""                      — стандартный градиент Pro (фиолетовый → розовый)
//   "solid:#RRGGBB"         — один цвет
//   "grad:#A,#B[,#C][;anim]" — градиент из 2–3 цветов; ;anim — переливается

export type ParsedNickStyle =
  | { kind: 'default' }
  | { kind: 'solid'; color: string }
  | { kind: 'grad'; colors: string[]; anim: boolean };

const HEX = /^#[0-9A-F]{6}$/i;

export const PRO_DEFAULT_COLORS = ['#8338EC', '#FF2D8F'];

export function parseNickStyle(raw?: string): ParsedNickStyle {
  const s = (raw || '').trim();
  if (s.startsWith('solid:')) {
    const color = s.slice(6);
    if (HEX.test(color)) return { kind: 'solid', color };
  }
  if (s.startsWith('grad:')) {
    const [body, flag] = s.slice(5).split(';');
    const colors = body.split(',').filter((c) => HEX.test(c));
    if (colors.length >= 2 && colors.length <= 3) return { kind: 'grad', colors, anim: flag === 'anim' };
  }
  return { kind: 'default' };
}

/** Цвета ника: у не-Pro — null (обычный цвет текста) */
export function nickColors(isPro?: boolean, style?: string): string[] | null {
  if (!isPro) return null;
  const p = parseNickStyle(style);
  if (p.kind === 'solid') return [p.color];
  if (p.kind === 'grad') return p.colors;
  return PRO_DEFAULT_COLORS;
}

export const NICK_PRESETS: { id: string; name: string; value: string }[] = [
  { id: 'default', name: 'Lustre Pro', value: '' },
  { id: 'gold', name: 'Золото', value: 'grad:#FACC15,#FEF08A,#F59E0B;anim' },
  { id: 'ice', name: 'Лёд', value: 'grad:#22D3EE,#E0F2FE,#3B82F6' },
  { id: 'toxic', name: 'Токсик', value: 'grad:#A3E635,#22C55E' },
  { id: 'sunset', name: 'Закат', value: 'grad:#FB7185,#F97316,#FACC15' },
  { id: 'aurora', name: 'Сияние', value: 'grad:#22D3EE,#A855F7,#22C55E;anim' },
  { id: 'blood', name: 'Кровь', value: 'grad:#F43F5E,#FF8A8A' },
  { id: 'white', name: 'Белый', value: 'solid:#FFFFFF' },
];

/** Яркость цвета #RRGGBB по WCAG: слишком тёмный ник не читается (сервер требует ≥ 0.06) */
export function luminance(hex: string): number {
  const ch = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * ch(1) + 0.7152 * ch(3) + 0.0722 * ch(5);
}
export const MIN_NICK_LUMINANCE = 0.06;
export const isHexColor = (s: string) => HEX.test(s);

function hexToRgb(hex: string): [number, number, number] {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

/** Цвет в точке t ∈ [0,1] градиента из нескольких цветов */
export function gradientAt(colors: string[], t: number): string {
  if (colors.length === 1) return colors[0];
  const pos = Math.max(0, Math.min(1, t)) * (colors.length - 1);
  const i = Math.min(colors.length - 2, Math.floor(pos));
  const f = pos - i;
  const a = hexToRgb(colors[i]);
  const b = hexToRgb(colors[i + 1]);
  const mix = a.map((v, k) => Math.round(v + (b[k] - v) * f));
  return `rgb(${mix[0]},${mix[1]},${mix[2]})`;
}
