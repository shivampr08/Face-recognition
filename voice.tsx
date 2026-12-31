import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import {
  getRecordingPermissionsAsync,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import { router, useFocusEffect } from "expo-router";
import Feather from "@react-native-vector-icons/feather";

import { uploadVoice } from "@/src/api";
import { openSettings } from "@/src/reminders";
import { makeStyles, useTheme } from "@/src/theme";
import { Button, ErrorNote, fonts, PressableScale } from "@/src/ui";

type Phase = "idle" | "listening" | "thinking";

export default function Voice() {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 250);
  const [phase, setPhase] = useState<Phase>("idle");
  const [err, setErr] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const preparing = useRef(false);
  const pulse = useSharedValue(1);
  const pulseStyle = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true }).catch(() => {});
  }, []);

  useEffect(() => {
    if (phase === "listening") pulse.value = withRepeat(withTiming(1.15, { duration: 900 }), -1, true);
    else {
      cancelAnimation(pulse);
      pulse.value = withTiming(1);
    }
  }, [phase, pulse]);

  useFocusEffect(
    useCallback(
      () => () => {
        try {
          if (recorder.isRecording) recorder.stop().catch(() => {});
        } catch {
          // recorder already released
        }
      },
      [recorder],
    ),
  );

  const start = async () => {
    if (preparing.current) return;
    preparing.current = true;
    setErr(null);
    setBlocked(false);
    try {
      let p = await getRecordingPermissionsAsync();
      if (!p.granted) {
        if (!p.canAskAgain) {
          setBlocked(true);
          throw new Error("Microphone access is blocked. Enable it in Settings to use voice check-ins.");
        }
        p = await requestRecordingPermissionsAsync();
        if (!p.granted) {
          setBlocked(!p.canAskAgain);
          throw new Error("Microphone permission is needed to record your voice check-in.");
        }
      }
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setPhase("listening");
    } catch (e: any) {
      setErr(e.message ?? "Could not start recording");
      setPhase("idle");
    } finally {
      preparing.current = false;
    }
  };

  const stopAndAnalyze = async () => {
    setPhase("thinking");
    try {
      await recorder.stop();
      const uri = recorder.uri;
      if (!uri) throw new Error("Recording failed. Please try again.");
      const web = Platform.OS === "web";
      const r = await uploadVoice(uri, web ? "audio/webm" : "audio/m4a", web ? "voice.webm" : "voice.m4a");
      router.replace(`/result/${r.id}`);
    } catch (e: any) {
      setErr(e.message ?? "Analysis failed");
      setPhase("idle");
    }
  };

  const secs = Math.floor((state.durationMillis ?? 0) / 1000);
  const close = () => (router.canGoBack() ? router.back() : router.replace("/(tabs)"));

  return (
    <View style={[s.root, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }]}>
      <View style={s.topRow}>
        <PressableScale testID="voice-close-button" onPress={close} style={s.roundBtn}>
          <Feather name="x" size={22} color={colors.onSurface} />
        </PressableScale>
        <Text style={s.topTitle}>Voice Check-in</Text>
        <View style={s.roundBtn} />
      </View>

      <View style={s.center}>
        <Animated.View style={[s.halo, pulseStyle, phase === "listening" && s.haloOn]}>
          <View style={s.core}>
            {phase === "thinking" ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Feather name="mic" size={40} color={colors.onBrandPrimary} />}
          </View>
        </Animated.View>
        <Text style={s.status} testID="voice-status">
          {phase === "listening" ? `Listening… ${secs}s` : phase === "thinking" ? "Gathering insights…" : "Ready when you are"}
        </Text>
        <Text style={s.prompt}>
          {phase === "idle" ? "Tell me how your day is going, what's on your mind, or how you feel right now." : phase === "listening" ? "Take your time. Tap stop when you're done." : ""}
        </Text>
      </View>

      <View style={s.bottom}>
        <ErrorNote testID="voice-error" message={err} />
        {blocked && <Button testID="voice-open-settings-button" title="Open Settings" variant="secondary" icon="external-link" onPress={openSettings} />}
        {phase === "listening" ? (
          <Button testID="voice-stop-button" title="Stop & Analyse" icon="square" onPress={stopAndAnalyze} disabled={secs < 1} />
        ) : (
          <Button testID="voice-record-button" title="Start Recording" icon="mic" onPress={start} loading={phase === "thinking"} />
        )}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surfaceSecondary, paddingHorizontal: 24 },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  roundBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  topTitle: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16 },
  halo: { width: 180, height: 180, borderRadius: 90, backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center" },
  haloOn: { backgroundColor: c.brandSecondary },
  core: { width: 110, height: 110, borderRadius: 55, backgroundColor: c.brandPrimary, alignItems: "center", justifyContent: "center" },
  status: { fontFamily: fonts.display, fontSize: 24, color: c.onSurface, marginTop: 16 },
  prompt: { fontFamily: fonts.text, fontSize: 14, color: c.muted, textAlign: "center", lineHeight: 20, maxWidth: 300 },
  bottom: { gap: 12 },
}));
