import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import Feather from "@react-native-vector-icons/feather";

import { api, CheckIn } from "@/src/api";
import { makeStyles, useTheme } from "@/src/theme";
import { Button, ErrorNote, fonts, PressableScale } from "@/src/ui";

const QUESTIONS = [
  { q: "How would you describe your mood right now?", o: ["Great", "Okay", "Low", "Very low"] },
  { q: "How well did you sleep last night?", o: ["Very well", "Fine", "Poorly", "Barely slept"] },
  { q: "How stressed do you feel?", o: ["Not at all", "A little", "Quite", "Overwhelmed"] },
  { q: "How is your energy level?", o: ["High", "Normal", "Low", "Exhausted"] },
  { q: "How connected do you feel to others?", o: ["Very", "Somewhat", "A bit lonely", "Isolated"] },
  { q: "Can you focus on tasks today?", o: ["Easily", "Mostly", "Struggling", "Not at all"] },
];

export default function Quiz() {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const done = Object.keys(answers).length;

  const submit = async () => {
    if (done < QUESTIONS.length) return setErr("Please answer all questions.");
    setErr(null);
    setBusy(true);
    try {
      const r = await api<CheckIn>("/analyze/questionnaire", {
        method: "POST",
        body: { answers: QUESTIONS.map((x, i) => ({ question: x.q, answer: answers[i] })), note },
      });
      router.replace(`/result/${r.id}`);
    } catch (e: any) {
      setErr(e.message);
      setBusy(false);
    }
  };

  return (
    <View style={s.root}>
      <View style={[s.topRow, { paddingTop: insets.top + 8 }]}>
        <PressableScale testID="quiz-close-button" onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))} style={s.roundBtn}>
          <Feather name="x" size={22} color={colors.onSurface} />
        </PressableScale>
        <Text style={s.topTitle}>Mood Questionnaire</Text>
        <Text style={s.count} testID="quiz-progress">{done}/{QUESTIONS.length}</Text>
      </View>
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 24, gap: 16, paddingBottom: insets.bottom + 24 }}>
        {QUESTIONS.map((item, i) => (
          <View key={i} style={s.card}>
            <Text style={s.q}>{i + 1}. {item.q}</Text>
            <View style={s.opts}>
              {item.o.map((opt, j) => {
                const on = answers[i] === opt;
                return (
                  <PressableScale key={opt} testID={`quiz-q${i}-opt${j}`} onPress={() => setAnswers((a) => ({ ...a, [i]: opt }))} style={[s.opt, on && s.optOn]}>
                    <Text style={[s.optText, on && s.optTextOn]}>{opt}</Text>
                  </PressableScale>
                );
              })}
            </View>
          </View>
        ))}
        <View style={s.card}>
          <Text style={s.q}>Anything else on your mind? (optional)</Text>
          <TextInput
            testID="quiz-note-input"
            style={s.input}
            multiline
            placeholder="Write freely…"
            placeholderTextColor={colors.muted}
            value={note}
            onChangeText={setNote}
            maxLength={1000}
          />
        </View>
        <ErrorNote testID="quiz-error" message={err} />
        <Button testID="quiz-submit-button" title={busy ? "Gathering insights…" : "Get my solutions"} icon="feather" onPress={submit} loading={busy} />
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 8 },
  roundBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  topTitle: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface },
  count: { width: 44, textAlign: "center", fontFamily: fonts.text, fontWeight: "700", color: c.muted },
  card: { backgroundColor: c.surfaceSecondary, borderRadius: 20, padding: 16, gap: 12 },
  q: { fontFamily: fonts.text, fontSize: 16, fontWeight: "700", color: c.onSurfaceSecondary },
  opts: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  opt: { minHeight: 40, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: c.borderStrong, justifyContent: "center", backgroundColor: c.surface },
  optOn: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  optText: { fontFamily: fonts.text, fontSize: 14, color: c.onSurface },
  optTextOn: { color: c.onBrandPrimary },
  input: { minHeight: 100, textAlignVertical: "top", backgroundColor: c.surface, borderRadius: 12, borderWidth: 1, borderColor: c.border, padding: 12, fontFamily: fonts.text, fontSize: 14, color: c.onSurface },
}));
