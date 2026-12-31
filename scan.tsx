import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CameraView, useCameraPermissions } from "expo-camera";
import { router } from "expo-router";
import Feather from "@react-native-vector-icons/feather";

import { api, CheckIn, Settings } from "@/src/api";
import { openSettings } from "@/src/reminders";
import { makeStyles, useTheme } from "@/src/theme";
import { Button, ErrorNote, fonts, PressableScale } from "@/src/ui";

export default function Scan() {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [perm, requestPerm] = useCameraPermissions();
  const cam = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [auto, setAuto] = useState(false);
  const [autoResult, setAutoResult] = useState<CheckIn | null>(null);
  const [appActive, setAppActive] = useState(true);
  const busyRef = useRef(false);

  useEffect(() => {
    api<Settings>("/settings").then(setSettings).catch(() => {});
    const sub = AppState.addEventListener("change", (st) => setAppActive(st === "active"));
    return () => sub.remove();
  }, []);

  const capture = useCallback(async (): Promise<CheckIn | null> => {
    if (!cam.current || busyRef.current) return null;
    busyRef.current = true;
    setBusy(true);
    setErr(null);
    try {
      const pic = await cam.current.takePictureAsync({ base64: true, quality: 0.4, imageType: "jpg", shutterSound: false });
      if (!pic?.base64) throw new Error("Could not capture photo. Please try again.");
      return await api<CheckIn>("/analyze/face", { method: "POST", body: { image_base64: pic.base64 } });
    } catch (e: any) {
      setErr(e.message);
      return null;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  // Continuous analysis: only while permitted, enabled and the app is in the foreground.
  useEffect(() => {
    if (!auto || !ready || !appActive || !settings?.background_analysis) return;
    const tick = async () => {
      const r = await capture();
      if (r) setAutoResult(r);
    };
    tick();
    const t = setInterval(tick, (settings.auto_scan_interval ?? 60) * 1000);
    return () => clearInterval(t);
  }, [auto, ready, appActive, settings, capture]);

  const close = () => (router.canGoBack() ? router.back() : router.replace("/(tabs)"));

  if (!perm) return <View style={s.center}><ActivityIndicator color={colors.brandPrimary} /></View>;

  if (!perm.granted) {
    return (
      <View style={[s.center, { paddingTop: insets.top, paddingBottom: insets.bottom + 24 }]}>
        <View style={s.permIcon}><Feather name="camera" size={32} color={colors.onBrandTertiary} /></View>
        <Text style={s.permTitle}>Let MindMend see your expression</Text>
        <Text style={s.permText}>
          Your camera is used only to read your mood. Photos are analysed and never stored.
        </Text>
        {perm.canAskAgain ? (
          <Button testID="grant-camera-button" title="Allow Camera" icon="check" onPress={requestPerm} />
        ) : (
          <>
            <Text style={s.permText}>Camera access is blocked. Enable it in your device settings.</Text>
            <Button testID="open-settings-camera-button" title="Open Settings" icon="external-link" onPress={openSettings} />
          </>
        )}
        <Button testID="scan-cancel-button" title="Not now" variant="ghost" onPress={close} />
      </View>
    );
  }

  return (
    <View style={s.root}>
      <CameraView ref={cam} style={s.camera} facing="front" onCameraReady={() => setReady(true)} testID="face-camera" />
      <View style={[s.overlay, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }]} pointerEvents="box-none">
        <View style={s.topRow}>
          <PressableScale testID="scan-close-button" onPress={close} style={s.roundBtn}>
            <Feather name="x" size={22} color={colors.onSurface} />
          </PressableScale>
          <Text style={s.topTitle}>Face Mood Scan</Text>
          <View style={s.roundSpacer} />
        </View>

        <View style={s.frame} />

        <View style={s.panel}>
          <ErrorNote testID="scan-error" message={err} />
          {busy ? (
            <View style={s.analyzing} testID="scan-analyzing"><ActivityIndicator color={colors.brandPrimary} /><Text style={s.panelText}>Analysing your expression…</Text></View>
          ) : autoResult && auto ? (
            <PressableScale testID="auto-result-card" onPress={() => router.push(`/result/${autoResult.id}`)} style={s.autoCard}>
              <Text style={s.panelText}>Latest: <Text style={s.bold}>{autoResult.mood}</Text> · {autoResult.intensity}/10 — tap for solutions</Text>
            </PressableScale>
          ) : (
            <Text style={s.panelText}>Relax your face, look at the camera, and tap analyse.</Text>
          )}

          {settings?.background_analysis ? (
            <PressableScale testID="auto-watch-toggle" onPress={() => setAuto((a) => !a)} style={[s.autoToggle, auto && s.autoOn]}>
              <Feather name={auto ? "pause-circle" : "play-circle"} size={18} color={auto ? colors.onBrandPrimary : colors.onBrandTertiary} />
              <Text style={[s.autoText, auto && { color: colors.onBrandPrimary }]}>
                {auto ? `Continuous analysis on (every ${settings.auto_scan_interval}s)` : "Start continuous analysis"}
              </Text>
            </PressableScale>
          ) : (
            <PressableScale testID="enable-background-link" onPress={() => router.push("/(tabs)/settings")} style={s.linkRow}>
              <Text style={s.link}>Enable continuous analysis in Settings</Text>
            </PressableScale>
          )}
          {auto && !appActive && <Text style={s.panelText}>Paused — app is in background.</Text>}

          <Button
            testID="scan-analyze-button"
            title="Analyse my mood"
            icon="aperture"
            disabled={!ready || busy}
            onPress={async () => {
              const r = await capture();
              if (r) router.replace(`/result/${r.id}`);
            }}
          />
        </View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surfaceInverse },
  camera: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  overlay: { flex: 1, justifyContent: "space-between", paddingHorizontal: 16 },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  roundBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.surface, alignItems: "center", justifyContent: "center" },
  roundSpacer: { width: 44 },
  topTitle: { fontFamily: fonts.display, fontSize: 20, color: c.onSurfaceInverse },
  frame: { alignSelf: "center", width: 240, height: 310, borderRadius: 140, borderWidth: 3, borderColor: c.brandSecondary, borderStyle: "dashed" },
  panel: { backgroundColor: c.surface, borderRadius: 28, padding: 16, gap: 12 },
  panelText: { fontFamily: fonts.text, fontSize: 14, color: c.onSurface, textAlign: "center" },
  bold: { fontWeight: "700" },
  analyzing: { flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" },
  autoCard: { backgroundColor: c.brandTertiary, borderRadius: 16, padding: 12 },
  autoToggle: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 44, borderRadius: 999, backgroundColor: c.brandTertiary },
  autoOn: { backgroundColor: c.surfaceInverse },
  autoText: { fontFamily: fonts.text, fontSize: 14, fontWeight: "700", color: c.onBrandTertiary },
  linkRow: { minHeight: 36, alignItems: "center", justifyContent: "center" },
  link: { fontFamily: fonts.text, fontSize: 14, color: c.onBrandTertiary, textDecorationLine: "underline" },
  center: { flex: 1, backgroundColor: c.surface, alignItems: "stretch", justifyContent: "center", padding: 24, gap: 16 },
  permIcon: { alignSelf: "center", width: 72, height: 72, borderRadius: 36, backgroundColor: c.brandTertiary, alignItems: "center", justifyContent: "center" },
  permTitle: { fontFamily: fonts.display, fontSize: 26, color: c.onSurface, textAlign: "center" },
  permText: { fontFamily: fonts.text, fontSize: 14, color: c.muted, textAlign: "center", lineHeight: 20 },
}));
