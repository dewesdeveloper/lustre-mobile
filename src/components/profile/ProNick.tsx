import { Text, type StyleProp, type TextStyle } from 'react-native';

import { gradientAt, nickColors } from '@/utils/nickStyle';

type Props = {
  name: string;
  isPro?: boolean;
  nickStyle?: string;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
};

/**
 * Ник с оформлением Lustre Pro. В React Native нет background-clip: text, поэтому градиент
 * раскладывается по буквам: каждая буква получает свой цвет из градиента.
 */
export default function ProNick({ name, isPro, nickStyle, style, numberOfLines }: Props) {
  const colors = nickColors(isPro, nickStyle);
  if (!colors) {
    return (
      <Text style={style} numberOfLines={numberOfLines}>
        {name}
      </Text>
    );
  }
  if (colors.length === 1) {
    return (
      <Text style={[style, { color: colors[0] }]} numberOfLines={numberOfLines}>
        {name}
      </Text>
    );
  }
  const chars = Array.from(name);
  const last = Math.max(1, chars.length - 1);
  return (
    <Text style={style} numberOfLines={numberOfLines}>
      {chars.map((ch, i) => (
        <Text key={i} style={{ color: gradientAt(colors, i / last) }}>
          {ch}
        </Text>
      ))}
    </Text>
  );
}
