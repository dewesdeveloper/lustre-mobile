import { Image } from 'expo-image';
import { Crown } from 'lucide-react-native';
import { useId } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop, SvgXml } from 'react-native-svg';

import { L } from '@/constants/lustre';

import { THORN_SVG, WINGS_SVG } from './frameOrnaments';

/**
 * Аватар в рамке — мобильный аналог AvatarFrame лаунчера (LustreHub/src/components/AvatarFrame.tsx).
 * Рамка-картинка из магазина (frameUrl) рисуется поверх аватара и важнее пресета; иначе —
 * пресет по frameId. У Pro без своей рамки — рамка Pro, в углу корона.
 * CSS-анимации лаунчера (пульс, вращение) здесь статичны, а conic-градиенты заменены линейными
 * с теми же цветами — в react-native-svg конических градиентов нет.
 */

type Fill =
  | { kind: 'linear'; colors: string[]; x2?: number; y2?: number; x1?: number; y1?: number }
  | { kind: 'radial'; colors: string[]; cy?: number };

type Preset = { fill?: Fill; glow?: string; character?: string; svg?: string };

const diag = (...colors: string[]): Fill => ({ kind: 'linear', colors });

// id рамок совпадают с лаунчером и сервером — менять нельзя.
const PRESETS: Record<string, Preset> = {
  'neon-vibe': { fill: diag('#FF006E', '#8338EC', '#3A86FF', '#FF006E'), glow: '#FF006E', character: '✨' },
  'cyber-tech': { fill: diag('#3A86FF', '#ffffff', '#00f5d4', '#3A86FF'), glow: '#3A86FF', character: '💾' },
  'dragon-soul': { fill: diag('#facc15', '#854d0e', '#fef08a', '#facc15'), glow: '#eab308', character: '🐉' },
  'void-echo': { fill: { kind: 'radial', colors: ['#8338EC', '#111111', '#8338EC'] }, glow: '#8338EC', character: '👁️' },
  inferno: { fill: { kind: 'linear', colors: ['#ff4d00', '#ffae00', '#ff4d00'], x1: 0, y1: 1, x2: 0, y2: 0 }, glow: '#ff4d00', character: '🔥' },
  obsidian: { fill: diag('#111111', '#444444', '#111111'), glow: '#ffffff', character: '💎' },
  'thorn-crown': { fill: diag('#171026', '#0b0210', '#2a0d1c'), glow: '#ff2d8f', svg: THORN_SVG },
  'ornate-wings': { fill: diag('#1a1533', '#0d0b19', '#241a3d'), glow: '#8338EC', svg: WINGS_SVG },
  pro: { fill: diag('#facc15', '#FF006E', '#8338EC', '#22d3ee', '#facc15'), glow: '#facc15' },
  'pro-aurora': { fill: diag('#22d3ee', '#a855f7', '#22c55e', '#22d3ee'), glow: '#22d3ee' },
  'pro-plasma': { fill: diag('#ff006e', '#ffbe0b', '#ff006e', '#8338ec', '#ff006e'), glow: '#ff006e' },
  'pro-prism': { fill: diag('#ff006e', '#ffbe0b', '#3a86ff', '#8338ec'), glow: '#8338ec' },
  'pro-ember': { fill: { kind: 'radial', colors: ['#ffbe0b', '#ff4d00', '#3a0a00'], cy: 1.2 }, glow: '#ff4d00' },
  'pro-glitch': { fill: { kind: 'linear', colors: ['#00f5d4', '#ff006e', '#00f5d4'], x1: 0, y1: 0, x2: 1, y2: 0 }, glow: '#00f5d4' },
  'pro-goldflow': { fill: { kind: 'linear', colors: ['#854d0e', '#facc15', '#fef08a', '#facc15', '#854d0e'], x1: 0, y1: 0, x2: 1, y2: 0 }, glow: '#facc15' },
};

function pickPreset(frameId: string | undefined, frameUrl: string | undefined, isPro: boolean): Preset | null {
  const wantsPro = isPro && !frameUrl && (!frameId || frameId === 'none');
  const id = wantsPro ? 'pro' : frameId;
  return (id && PRESETS[id]) || null;
}

function FrameFill({ fill, size }: { fill: Fill; size: number }) {
  const gid = `af${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const stops = fill.colors.map((c, i) => (
    <Stop key={i} offset={fill.colors.length > 1 ? i / (fill.colors.length - 1) : 0} stopColor={c} />
  ));
  return (
    <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
      <Defs>
        {fill.kind === 'linear' ? (
          <LinearGradient id={gid} x1={fill.x1 ?? 0} y1={fill.y1 ?? 0} x2={fill.x2 ?? 1} y2={fill.y2 ?? 1}>
            {stops}
          </LinearGradient>
        ) : (
          <RadialGradient id={gid} cx={0.5} cy={fill.cy ?? 0.5} r={0.7}>
            {stops}
          </RadialGradient>
        )}
      </Defs>
      <Rect x={0} y={0} width={size} height={size} fill={`url(#${gid})`} />
    </Svg>
  );
}

type Props = {
  avatarUrl?: string;
  /** Рамка-пресет (profile.frame_id) */
  frameId?: string;
  /** Рамка-картинка из магазина (profile.avatar_frame_url) — важнее пресета */
  frameUrl?: string;
  isPro?: boolean;
  size?: number;
  /** Буква-заглушка, если аватара нет */
  fallback?: string;
  style?: StyleProp<ViewStyle>;
};

export default function AvatarFrame({ avatarUrl, frameId, frameUrl, isPro = false, size = 40, fallback, style }: Props) {
  const custom = !!frameUrl;
  const preset = custom ? null : pickPreset(frameId, frameUrl, isPro);
  const inset = custom || preset ? Math.max(2, Math.round(size / 16)) : 0;
  const inner = size - inset * 2;
  const crown = isPro && size >= 28 ? Math.max(14, Math.round(size * 0.38)) : 0;
  const character = !isPro && size >= 56 ? preset?.character : undefined;

  return (
    <View
      style={[
        { width: size, height: size },
        preset?.glow ? { shadowColor: preset.glow, shadowOpacity: 0.6, shadowRadius: size / 5, shadowOffset: { width: 0, height: 0 }, elevation: 4 } : null,
        style,
      ]}>
      {preset?.fill ? <FrameFill fill={preset.fill} size={size} /> : null}

      <View
        style={[
          styles.inner,
          { left: inset, top: inset, width: inner, height: inner },
          !custom && !preset ? styles.plainBorder : null,
        ]}>
        {avatarUrl ? (
          <Image source={{ uri: avatarUrl }} style={styles.fill} contentFit="cover" cachePolicy="memory-disk" />
        ) : (
          <Text style={[styles.fallback, { fontSize: Math.max(10, Math.round(inner * 0.4)) }]}>
            {(fallback || '?')[0]?.toUpperCase()}
          </Text>
        )}
      </View>

      {custom ? <Image source={{ uri: frameUrl }} style={styles.overlay} contentFit="cover" pointerEvents="none" /> : null}
      {preset?.svg ? (
        <View style={styles.overlay} pointerEvents="none">
          <SvgXml xml={preset.svg} width={size} height={size} />
        </View>
      ) : null}

      {character ? (
        <View style={styles.character} pointerEvents="none">
          <Text style={styles.characterText}>{character}</Text>
        </View>
      ) : null}

      {crown ? (
        <View
          style={[styles.crown, { width: crown, height: crown, right: -crown / 4, bottom: -crown / 4 }]}
          pointerEvents="none"
          accessibilityLabel="Lustre Pro">
          <Crown size={Math.round(crown * 0.6)} color="#fff" />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  inner: {
    position: 'absolute',
    overflow: 'hidden',
    backgroundColor: '#1a1926',
    alignItems: 'center',
    justifyContent: 'center',
  },
  plainBorder: { borderWidth: 1, borderColor: L.border },
  fill: { width: '100%', height: '100%' },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  fallback: { color: L.text, fontFamily: 'Tiny5' },
  character: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0a0a0a',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  characterText: { fontSize: 13 },
  crown: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f59e0b',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
});
