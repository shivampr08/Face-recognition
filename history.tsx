import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { router, useFocusEffect } from "expo-router";
import Feather from "@react-native-vector-icons/feather";

import { api, CheckIn } from "@/src/api";
import { usesNativeTabs } from "@/src/navigation";
import { makeStyles, useTheme } from "@/src/theme";
import { ErrorNote, fonts, kindIcon, kindLabel, PressableScale } from "@/src/ui";

const EMPTY = "https://images.unsplash.com/photo-1598620617137-2ab990aadd37?crop=entropy&cs=srgb&fm=jpg&ixlib=rb-4.1.0&q=85&w=600";

export default function History() {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<CheckIn[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setErr(null);
      setItems(await api<CheckIn[]>("/checkins"));
    } catch (e: any) {
      setErr(e.message);
      setItems((p) => p ?? []);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <View style={s.root}>
      <View style={[s.header, { paddingTop: insets.top + 16 }]}>
        <Text style={s.title}>Your Journal</Text>
        <Text style={s.sub}>Every check-in, gently kept.</Text>
      </View>
      {items === null ? (
        <ActivityIndicator testID="history-loading" style={{ marginTop: 48 }} color={colors.brandPrimary} />
      ) : (
        <FlatList
          testID="history-list"
          data={items}
          keyExtractor={(i) => i.id}
          contentContainerStyle={{ padding: 24, paddingTop: 8, gap: 12, paddingBottom: (usesNativeTabs ? insets.bottom : 0) + 24, flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
          ListHeaderComponent={<ErrorNote testID="history-error" message={err} />}
          ListEmptyComponent={
            <View style={s.empty} testID="history-empty">
              <Image source={EMPTY} style={s.emptyImg} contentFit="cover" />
              <Text style={s.emptyText}>Your journal is waiting. Start your first check-in.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <PressableScale testID={`history-item-${item.id}`} onPress={() => router.push(`/result/${item.id}`)} style={s.row}>
              <View style={s.iconWrap}><Feather name={kindIcon[item.kind]} size={18} color={colors.onBrandTertiary} /></View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={s.mood}>{item.mood} <Text style={s.intensity}>· {item.intensity}/10</Text></Text>
                <Text style={s.meta}>
                  {kindLabel[item.kind]} · {new Date(item.created_at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                </Text>
              </View>
              <Feather name="chevron-right" size={18} color={colors.muted} />
            </PressableScale>
          )}
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: 24, paddingBottom: 16 },
  title: { fontFamily: fonts.display, fontSize: 32, color: c.onSurface },
  sub: { fontFamily: fonts.text, fontSize: 14, color: c.muted, marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: c.surfaceSecondary, borderRadius: 20, padding: 16, minHeight: 72 },
  iconWrap: { width: 40, height: 40, borderRadius: 20, backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center" },
  mood: { fontFamily: fonts.text, fontSize: 16, fontWeight: "700", color: c.onSurfaceSecondary },
  intensity: { fontWeight: "400", color: c.muted, fontSize: 14 },
  meta: { fontFamily: fonts.text, fontSize: 12, color: c.muted },
  empty: { alignItems: "center", gap: 16, paddingTop: 24 },
  emptyImg: { width: 220, height: 160, borderRadius: 20 },
  emptyText: { fontFamily: fonts.text, fontSize: 16, color: c.muted, textAlign: "center", maxWidth: 260 },
}));
