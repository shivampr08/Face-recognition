import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeInDown } from "react-native-reanimated";
import { Image } from "expo-image";
import { router, useFocusEffect } from "expo-router";
import Feather from "@react-native-vector-icons/feather";

import { api, CheckIn } from "@/src/api";
import { useAuth } from "@/src/auth";
import { usesNativeTabs } from "@/src/navigation";
import { makeStyles, useTheme } from "@/src/theme";
import { fonts, kindIcon, PressableScale } from "@/src/ui";

const BG = "https://images.unsplash.com/photo-1563291074-2bf8677ac0e5?crop=entropy&cs=srgb&fm=jpg&ixlib=rb-4.1.0&q=85&w=900";

function last7Days() {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    return d;
  });
}

export default function Home() {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [items, setItems] = useState<CheckIn[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await api<CheckIn[]>("/checkins"));
    } catch {}
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const days = last7Days();
  const hasOn = (d: Date) => items.some((c) => new Date(c.created_at).toDateString() === d.toDateString());
  const latest = items[0];
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <ScrollView
      style={s.root}
      contentContainerStyle={{ paddingBottom: (usesNativeTabs ? insets.bottom : 0) + 24 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
    >
      <View style={[s.header, { paddingTop: insets.top + 24 }]}>
        <Image source={BG} style={s.headerBg} contentFit="cover" />
        <Text style={s.greet} testID="home-greeting">{greet}, {user?.name?.split(" ")[0]}</Text>
        <Text style={s.title}>How are you feeling today?</Text>
        <View style={s.streak} testID="home-streak">
          {days.map((d) => (
            <View key={d.toISOString()} style={[s.day, hasOn(d) && s.dayOn]}>
              <Text style={[s.dayText, hasOn(d) && s.dayTextOn]}>{d.toLocaleDateString(undefined, { weekday: "narrow" })}</Text>
              <Text style={[s.dayNum, hasOn(d) && s.dayTextOn]}>{d.getDate()}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={s.body}>
        <Animated.View entering={FadeInDown.delay(80)}>
          <PressableScale testID="start-face-scan-card" onPress={() => router.push("/scan")} style={s.feature}>
            <View style={s.featureIcon}><Feather name="camera" size={26} color={colors.onBrandPrimary} /></View>
            <Text style={s.featureTitle}>Start Face Mood Scan</Text>
            <Text style={s.featureSub}>Let AI read your expression and suggest gentle ways to feel better.</Text>
          </PressableScale>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(160)} style={s.pair}>
          <PressableScale testID="start-voice-card" onPress={() => router.push("/voice")} style={s.small}>
            <Feather name="mic" size={22} color={colors.onSurfaceSecondary} />
            <Text style={s.smallTitle}>Voice Check-in</Text>
            <Text style={s.smallSub}>Speak your mind</Text>
          </PressableScale>
          <PressableScale testID="start-quiz-card" onPress={() => router.push("/quiz")} style={s.small}>
            <Feather name="edit-3" size={22} color={colors.onSurfaceSecondary} />
            <Text style={s.smallTitle}>Questionnaire</Text>
            <Text style={s.smallSub}>6 quick questions</Text>
          </PressableScale>
        </Animated.View>

        {latest && (
          <Animated.View entering={FadeInDown.delay(240)}>
            <Text style={s.section}>Latest reflection</Text>
            <PressableScale testID="latest-checkin-card" onPress={() => router.push(`/result/${latest.id}`)} style={s.latest}>
              <View style={s.tagRow}>
                <View style={s.tag}><Text style={s.tagText}>{latest.mood}</Text></View>
                <Feather name={kindIcon[latest.kind]} size={16} color={colors.muted} />
              </View>
              <Text style={s.latestText} numberOfLines={3}>{latest.summary}</Text>
            </PressableScale>
          </Animated.View>
        )}
      </View>
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: 24, paddingBottom: 24, overflow: "hidden", borderBottomLeftRadius: 32, borderBottomRightRadius: 32 },
  headerBg: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, opacity: 0.35 },
  greet: { fontFamily: fonts.text, fontSize: 14, color: c.onSurfaceTertiary, fontWeight: "700" },
  title: { fontFamily: fonts.display, fontSize: 30, color: c.onSurface, marginTop: 4, marginBottom: 16, lineHeight: 36 },
  streak: { flexDirection: "row", justifyContent: "space-between" },
  day: { width: 40, paddingVertical: 8, borderRadius: 999, alignItems: "center", backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  dayOn: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  dayText: { fontFamily: fonts.text, fontSize: 12, color: c.muted },
  dayNum: { fontFamily: fonts.text, fontSize: 14, fontWeight: "700", color: c.onSurface },
  dayTextOn: { color: c.onBrandPrimary },
  body: { padding: 24, gap: 16 },
  feature: { backgroundColor: c.brandTertiary, borderRadius: 28, padding: 24, gap: 8 },
  featureIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center", marginBottom: 8 },
  featureTitle: { fontFamily: fonts.display, fontSize: 24, color: c.onBrandTertiary },
  featureSub: { fontFamily: fonts.text, fontSize: 14, color: c.onBrandTertiary, lineHeight: 20 },
  pair: { flexDirection: "row", gap: 12 },
  small: { flex: 1, backgroundColor: c.surfaceSecondary, borderRadius: 20, padding: 16, gap: 6 },
  smallTitle: { fontFamily: fonts.text, fontSize: 16, fontWeight: "700", color: c.onSurfaceSecondary, marginTop: 8 },
  smallSub: { fontFamily: fonts.text, fontSize: 12, color: c.muted },
  section: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface, marginTop: 8, marginBottom: 12 },
  latest: { backgroundColor: c.surfaceSecondary, borderRadius: 20, padding: 16, gap: 8 },
  tagRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  tag: { backgroundColor: c.brandTertiary, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
  tagText: { fontFamily: fonts.text, fontSize: 12, fontWeight: "700", color: c.onBrandTertiary },
  latestText: { fontFamily: fonts.text, fontSize: 14, color: c.onSurfaceSecondary, lineHeight: 20 },
}));
