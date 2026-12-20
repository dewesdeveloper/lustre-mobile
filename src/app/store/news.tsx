import { themedStyles } from '@/theme/themedStyles';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, type Href } from 'expo-router';
import { RefreshCw, Search, X } from 'lucide-react-native';

import { getNewsPage, type NewsItem } from '@/api/news';
import NewsCard, { NewsFlags } from '@/components/news/NewsCard';
import { NEWS_CATEGORIES, fmtNewsDate, newsCatMeta, newsExcerpt } from '@/components/news/newsMeta';
import DataState from '@/components/ui/DataState';
import { apiError } from '@/utils/apiError';
import { L } from '@/constants/lustre';

const PAGE = 12;

export default function NewsScreen() {
  const [category, setCategory] = useState('all');
  const [news, setNews] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  // защита от гонки: ответ устаревшего запроса (сменили рубрику/поиск) не применяем
  const reqId = useRef(0);

  // поиск уходит на сервер с задержкой
  useEffect(() => {
    const t = setTimeout(() => setSearch(q.trim()), 350);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(() => {
    const my = ++reqId.current;
    setLoading(true);
    setError('');
    getNewsPage({ category, q: search, offset: 0, limit: PAGE })
      .then((p) => {
        if (my !== reqId.current) return;
        setNews(p.items);
        setHasMore(p.has_more);
        setTotal(p.total);
      })
      .catch((e) => {
        if (my !== reqId.current) return;
        setNews([]);
        setHasMore(false);
        setError(apiError(e, 'Не удалось загрузить новости'));
      })
      .finally(() => {
        if (my === reqId.current) setLoading(false);
      });
  }, [category, search]);

  const loadMore = () => {
    if (!hasMore || loading || loadingMoreRef.current) return;
    const my = reqId.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    getNewsPage({ category, q: search, offset: news.length, limit: PAGE })
      .then((p) => {
        if (my !== reqId.current) return;
        setNews((prev) => {
          const seen = new Set(prev.map((n) => n.id));
          return [...prev, ...p.items.filter((n) => !seen.has(n.id))];
        });
        setHasMore(p.has_more);
      })
      .catch(() => {})
      .finally(() => {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      });
  };

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const open = (item: NewsItem) => router.push(`/store/news/${item.id}` as Href);
  // при поиске главную новость не выделяем — все результаты одним списком
  const [banner, ...rest] = search ? [undefined, ...news] : news;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} style={styles.back} hitSlop={8}>
          <Text style={styles.backText}>Назад</Text>
        </Pressable>
        <Pressable onPress={load} style={styles.refresh} hitSlop={8}>
          <RefreshCw size={16} color={L.muted} />
        </Pressable>
      </View>

      <View style={styles.head}>
        <Text style={styles.title}>
          Новости <Text style={styles.titleAccent}>Lustre</Text>
        </Text>
        <Text style={styles.subtitle}>
          Персональная лента: обновления, игры, оформление и подписки
        </Text>
      </View>

      <View style={styles.searchRow}>
        <Search size={14} color={L.muted} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Поиск по всем новостям"
          placeholderTextColor={L.muted}
          style={styles.searchInput}
          returnKeyType="search"
        />
        {q ? (
          <Pressable onPress={() => setQ('')} hitSlop={8}>
            <X size={14} color={L.muted} />
          </Pressable>
        ) : null}
      </View>
      {search && !loading ? <Text style={styles.found}>Найдено: {total}</Text> : null}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.catRow}
        style={styles.catScroll}>
        {NEWS_CATEGORIES.map((c) => {
          const active = category === c.id;
          return (
            <Pressable
              key={c.id}
              onPress={() => setCategory(c.id)}
              style={({ pressed }) => [styles.cat, active && styles.catActive, pressed && styles.pressed]}>
              <Text style={[styles.catText, active && styles.catTextActive]}>{c.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {loading || error ? (
        <DataState loading={loading} error={error} onRetry={load} />
      ) : (
        <FlatList
          data={rest as NewsItem[]}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          ListFooterComponent={loadingMore ? <ActivityIndicator color={L.accent} style={styles.more} /> : null}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            banner ? (
              <Pressable
                onPress={() => open(banner)}
                style={({ pressed }) => [styles.banner, pressed && styles.pressed]}>
                <View style={styles.chipRow}>
                  <View
                    style={[
                      styles.chip,
                      { backgroundColor: newsCatMeta(banner.category).bg, borderColor: newsCatMeta(banner.category).border },
                    ]}>
                    <Text style={[styles.chipText, { color: newsCatMeta(banner.category).fg }]}>
                      {newsCatMeta(banner.category).label}
                    </Text>
                  </View>
                  <NewsFlags item={banner} />
                  {banner.created_at ? <Text style={styles.bannerDate}>{fmtNewsDate(banner.created_at)}</Text> : null}
                </View>

                {banner.image_url ? <Image source={{ uri: banner.image_url }} style={styles.bannerImage} /> : null}
                <Text style={styles.bannerTitle} numberOfLines={2}>{banner.title}</Text>
                {banner.content ? (
                  <Text style={styles.bannerExcerpt} numberOfLines={3}>{newsExcerpt(banner.content)}</Text>
                ) : null}
              </Pressable>
            ) : null
          }
          ListEmptyComponent={
            banner ? null : <DataState empty emptyText={search ? 'Ничего не найдено' : 'Новостей пока нет'} />
          }
          renderItem={({ item }) => <NewsCard item={item} onPress={() => open(item)} />}
        />
      )}
    </SafeAreaView>
  );
}

const styles = themedStyles(() => ({
  safe: { flex: 1, backgroundColor: L.bg },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  back: { padding: 4 },
  backText: { color: L.accent, fontSize: 14, fontFamily: 'JetBrainsMono_700Bold', },
  refresh: {
    width: 36,
    height: 36,
    borderRadius: 0,
    borderWidth: 1,
    borderColor: L.border,
    backgroundColor: 'rgba(255,255,255,0.04)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  head: { paddingHorizontal: 16, paddingBottom: 4 },
  title: { color: L.text, fontSize: 28, fontFamily: 'Tiny5', fontStyle: 'italic', textTransform: 'uppercase', letterSpacing: -1 },
  titleAccent: { color: L.accent },
  subtitle: {
    color: 'rgba(244,244,246,0.6)',
    fontSize: 10, fontFamily: 'JetBrainsMono_700Bold',
    textTransform: 'uppercase',
    letterSpacing: 3,
    marginTop: 6,
  },

  searchRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginTop: 12,
    borderWidth: 1, borderColor: L.border, backgroundColor: 'rgba(255,255,255,0.03)', paddingHorizontal: 12,
  },
  searchInput: { flex: 1, color: L.text, fontSize: 13, fontFamily: 'JetBrainsMono_400Regular', paddingVertical: 9 },
  found: { color: L.muted, fontSize: 11, fontFamily: 'JetBrainsMono_400Regular', marginHorizontal: 16, marginTop: 6 },
  more: { marginVertical: 16 },
  catScroll: { flexGrow: 0 },
  catRow: { gap: 8, paddingHorizontal: 16, paddingVertical: 14 },
  cat: {
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    backgroundColor: 'rgba(255,255,255,0.02)',
    borderRadius: 0,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  catActive: { backgroundColor: L.accent, borderColor: L.accent },
  catText: { color: 'rgba(244,244,246,0.4)', fontSize: 10, fontFamily: 'Tiny5', textTransform: 'uppercase', letterSpacing: 1.5 },
  catTextActive: { color: '#fff' },
  pressed: { opacity: 0.75 },

  list: { paddingHorizontal: 16, paddingBottom: 32, gap: 12 },

  banner: {
    backgroundColor: '#09070c',
    borderWidth: 1,
    borderColor: 'rgba(255,0,110,0.18)',
    borderRadius: 0,
    padding: 16,
    marginBottom: 12,
  },
  chipRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  chip: { borderWidth: 1, borderRadius: 0, paddingHorizontal: 8, paddingVertical: 4 },
  chipText: { fontSize: 10, fontFamily: 'Tiny5', textTransform: 'uppercase', letterSpacing: 1 },
  bannerDate: {
    marginLeft: 'auto',
    color: 'rgba(244,244,246,0.6)',
    fontSize: 10, fontFamily: 'JetBrainsMono_700Bold',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  bannerImage: {
    width: '100%',
    height: 190,
    borderRadius: 0,
    backgroundColor: '#000',
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  bannerTitle: { color: L.text, fontSize: 19, fontFamily: 'Tiny5', textTransform: 'uppercase', letterSpacing: -0.5 },
  bannerExcerpt: { color: 'rgba(244,244,246,0.45)', fontSize: 13, fontFamily: 'JetBrainsMono_400Regular', lineHeight: 19, marginTop: 8 },
}));
