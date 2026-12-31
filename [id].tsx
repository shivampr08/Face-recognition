import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeInDown } from "react-native-reanimated";
import { router, useLocalSearchParams } from "expo-router";
import Feather from "@react-native-vector-icons/feather";

import { api, CheckIn } from "@/src/api";
import { makeStyles, useTheme } from "@/src/theme";
import { Button, ErrorNote, fonts, kindLabel, PressableScale } from "@/src/ui";

export default function Result() {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [item, setItem] = useState<CheckIn | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    api<CheckIn>(`/checkins/${id}`).then(setItem).catch((e) => setErr(e.message));
  }, [id]);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(tabs)"));

  return (
    <View style={s.root}>
      <View style={[s.top, { paddingTop: insets.top + 8 }]}>
        <PressableScale testID="result-back-button" onPress={back} style={s.iconBtn}>
          <Feather name="arrow-left" size={22} color={colors.onSurface} />
        </PressableScale>
        <Text style={s.topTitle}>Reflection</Text>
        <View style={s.iconBtn} />
      </View>
      {!item ? (
        err ? <View style={{ padding: 24 }}><ErrorNote testID="result-error" message={err} /></View> : <ActivityIndicator testID="result-loading" style={{ marginTop: 48 }} color={colors.brandPrimary} />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 24, gap: 16, paddingBottom: insets.bottom + 24 }}>
          <Animated.View entering={FadeInDown} style={s.page}>
            <Text style={s.meta}>{kindLabel[item.kind]} · {new Date(item.created_at).toLocaleString()}</Text>
            <View style={s.tagRow}>
              <View style={s.tag}><Text style={s.tagText} testID="result-mood">{item.mood}</Text></View>
              <Text style={s.intensity} testID="result-intensity">Intensity {item.intensity}/10</Text>
            </View>
            <View style={s.bar}><View style={[s.barFill, { width: `${item.intensity * 10}%` }]} /></View>
            <Text style={s.summary} testID="result-summary">{item.summary}</Text>
          </Animated.View>

          <Text style={s.section}>Gentle solutions</Text>
          {item.solutions.map((sol, i) => (
            <Animated.View key={i} entering={FadeInDown.delay(100 + i * 80)} style={s.sol} testID={`result-solution-${i}`}>
              <View style={s.num}><Text style={s.numText}>{i + 1}</Text></View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={s.solTitle}>{sol.title}</Text>
                <Text style={s.solText}>{sol.detail}</Text>
              </View>
            </Animated.View>
          ))}

          {!!item.affirmation && (
            <View style={s.affirm}>
              <Feather name="sun" size={18} color={colors.onSurfaceInverse} />
              <Text style={s.affirmText} testID="result-affirmation">{item.affirmation}</Text>
            </View>
          )}
          {!!item.input_text && item.kind === "voice" && (
            <View style={s.page}>
              <Text style={s.meta}>What you said</Text>
              <Text style={s.solText}>“{item.input_text}”</Text>
            </View>
          )}
          <Text style={s.disclaimer}>MindMend offers wellbeing suggestions, not medical advice. If you feel unsafe, contact local emergency services.</Text>
          <Button testID="result-done-button" title="Done" onPress={() => router.replace("/(tabs)")} />
          <Button
            testID="result-delete-button"
            title="Delete entry"
            variant="ghost"
            icon="trash-2"
            loading={deleting}
            onPress={async () => {
              setDeleting(true);
              try { await api(`/checkins/${item.id}`, { method: "DELETE" }); back(); } catch (e: any) { setErr(e.message); setDeleting(false); }
            }}
          />
        </ScrollView>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 8 },
  topTitle: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  page: { backgroundColor: c.surfaceSecondary, borderRadius: 24, padding: 24, gap: 12, borderWidth: 1, borderColor: c.border },
  meta: { fontFamily: fonts.text, fontSize: 12, color: c.muted },
  tagRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  tag: { backgroundColor: c.brandTertiary, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 },
  tagText: { fontFamily: fonts.display, fontSize: 22, color: c.onBrandTertiary },
  intensity: { fontFamily: fonts.text, fontSize: 14, color: c.onSurfaceSecondary, fontWeight: "700" },
  bar: { height: 8, borderRadius: 4, backgroundColor: c.surfaceTertiary, overflow: "hidden" },
  barFill: { height: 8, backgroundColor: c.brandPrimary },
  summary: { fontFamily: fonts.text, fontSize: 16, color: c.onSurfaceSecondary, lineHeight: 24 },
  section: { fontFamily: fonts.display, fontSize: 22, color: c.onSurface, marginTop: 8 },
  sol: { flexDirection: "row", gap: 12, backgroundColor: c.surfaceSecondary, borderRadius: 20, padding: 16 },
  num: { width: 32, height: 32, borderRadius: 16, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  numText: { color: c.onBrandPrimary, fontFamily: fonts.text, fontWeight: "700" },
  solTitle: { fontFamily: fonts.text, fontSize: 16, fontWeight: "700", color: c.onSurfaceSecondary },
  solText: { fontFamily: fonts.text, fontSize: 14, color: c.onSurfaceSecondary, lineHeight: 20 },
  affirm: { flexDirection: "row", gap: 12, alignItems: "center", backgroundColor: c.surfaceInverse, borderRadius: 20, padding: 16 },
  affirmText: { flex: 1, fontFamily: fonts.display, fontSize: 16, color: c.onSurfaceInverse, lineHeight: 22 },
  disclaimer: { fontFamily: fonts.text, fontSize: 12, color: c.muted, lineHeight: 18 },
}));
