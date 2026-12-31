import { useCallback, useState } from "react";
import { Platform, ScrollView, Switch, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCameraPermissions } from "expo-camera";
import { router, useFocusEffect } from "expo-router";

import { api, Settings } from "@/src/api";
import { useAuth } from "@/src/auth";
import { usesNativeTabs } from "@/src/navigation";
import { cancelReminders, ensureNotificationPermission, openSettings, scheduleDailyReminder } from "@/src/reminders";
import { makeStyles, useTheme } from "@/src/theme";
import { Button, ErrorNote, fonts, PressableScale } from "@/src/ui";

const HOURS = [8, 12, 18, 20, 22];

export default function SettingsScreen() {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { user, logout, bioAvailable, bioEnabled, setBioEnabled } = useAuth();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [needsSettings, setNeedsSettings] = useState(false);
  const [camPerm, requestCam] = useCameraPermissions();

  useFocusEffect(useCallback(() => { api<Settings>("/settings").then(setSettings).catch((e) => setErr(e.message)); }, []));

  const save = async (patch: Partial<Settings>) => {
    setErr(null);
    try {
      setSettings(await api<Settings>("/settings", { method: "PUT", body: patch }));
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const toggleReminders = async (on: boolean) => {
    setNeedsSettings(false);
    if (on) {
      const p = await ensureNotificationPermission();
      if (p === "blocked" || p === "denied") {
        setNeedsSettings(p === "blocked");
        return setErr("Notifications are off for MindMend. Allow them to receive reminders.");
      }
      await scheduleDailyReminder(settings?.reminder_hour ?? 20);
    } else await cancelReminders();
    save({ reminders_enabled: on });
  };

  const pickHour = async (h: number) => {
    if (settings?.reminders_enabled) await scheduleDailyReminder(h);
    save({ reminder_hour: h });
  };

  const toggleBackground = async (on: boolean) => {
    setNeedsSettings(false);
    if (on && !camPerm?.granted) {
      if (camPerm && !camPerm.canAskAgain) {
        setNeedsSettings(true);
        return setErr("Camera access is blocked. Open Settings to allow it.");
      }
      const r = await requestCam();
      if (!r.granted) {
        setNeedsSettings(!r.canAskAgain);
        return setErr("Camera permission denied, so continuous analysis stays off.");
      }
    }
    save({ background_analysis: on });
  };

  const toggleBio = async (on: boolean) => {
    setErr(null);
    try { await setBioEnabled(on); } catch (e: any) { setErr(e.message); }
  };

  return (
    <ScrollView style={s.root} contentContainerStyle={{ paddingTop: insets.top + 16, padding: 24, gap: 16, paddingBottom: (usesNativeTabs ? insets.bottom : 0) + 24 }}>
      <Text style={s.title}>Settings</Text>
      <Text style={s.sub} testID="settings-user-email">{user?.name} · {user?.email}</Text>
      <ErrorNote testID="settings-error" message={err} />
      {needsSettings && <Button testID="open-system-settings-button" title="Open Settings" variant="secondary" icon="external-link" onPress={openSettings} />}

      <Text style={s.section}>Security</Text>
      <View style={s.card}>
        <View style={s.row}>
          <View style={s.flex}>
            <Text style={s.label}>Fingerprint login</Text>
            <Text style={s.help}>{bioAvailable ? "Unlock MindMend with your fingerprint or Face ID." : "Not available on this device (requires a phone with enrolled biometrics)."}</Text>
          </View>
          <Switch testID="biometric-toggle" disabled={!bioAvailable} value={bioEnabled} onValueChange={toggleBio} trackColor={{ true: colors.brandPrimary, false: colors.surfaceTertiary }} />
        </View>
      </View>

      <Text style={s.section}>Privacy</Text>
      <View style={s.card}>
        <View style={s.row}>
          <View style={s.flex}>
            <Text style={s.label}>Continuous face analysis</Text>
            <Text style={s.help}>
              With camera permission, MindMend keeps analysing your expression automatically while the scan screen is open. When you leave the app,
              analysis stops — iOS and Android never allow camera use in the background.
            </Text>
          </View>
          <Switch testID="background-analysis-toggle" value={!!settings?.background_analysis} onValueChange={toggleBackground} trackColor={{ true: colors.brandPrimary, false: colors.surfaceTertiary }} />
        </View>
        <Text style={s.status} testID="camera-permission-status">Camera permission: {camPerm?.granted ? "granted" : camPerm?.canAskAgain === false ? "blocked" : "not granted"}</Text>
      </View>

      <Text style={s.section}>Reminders</Text>
      <View style={s.card}>
        <View style={s.row}>
          <View style={s.flex}>
            <Text style={s.label}>Daily check-in reminder</Text>
            <Text style={s.help}>{Platform.OS === "web" ? "Reminders work on your phone app." : "A gentle nudge to check in with yourself."}</Text>
          </View>
          <Switch testID="reminders-toggle" value={!!settings?.reminders_enabled} onValueChange={toggleReminders} trackColor={{ true: colors.brandPrimary, false: colors.surfaceTertiary }} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
          {HOURS.map((h) => {
            const on = settings?.reminder_hour === h;
            return (
              <PressableScale key={h} testID={`reminder-hour-${h}`} onPress={() => pickHour(h)} style={[s.chip, on && s.chipOn]}>
                <Text style={[s.chipText, on && s.chipTextOn]}>{h > 12 ? `${h - 12} PM` : h === 12 ? "12 PM" : `${h} AM`}</Text>
              </PressableScale>
            );
          })}
        </ScrollView>
      </View>

      <Button testID="logout-button" title="Sign out" variant="ghost" icon="log-out" onPress={async () => { await logout(); router.replace("/login"); }} />
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  title: { fontFamily: fonts.display, fontSize: 32, color: c.onSurface },
  sub: { fontFamily: fonts.text, fontSize: 14, color: c.muted, marginTop: -8 },
  section: { fontFamily: fonts.display, fontSize: 20, color: c.onSurface, marginTop: 8 },
  card: { backgroundColor: c.surfaceSecondary, borderRadius: 20, padding: 16, gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  flex: { flex: 1, gap: 4 },
  label: { fontFamily: fonts.text, fontSize: 16, fontWeight: "700", color: c.onSurfaceSecondary },
  help: { fontFamily: fonts.text, fontSize: 12, color: c.muted, lineHeight: 18 },
  status: { fontFamily: fonts.text, fontSize: 12, color: c.onSurfaceTertiary },
  chips: { gap: 8 },
  chip: { height: 36, flexShrink: 0, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: c.borderStrong, justifyContent: "center", backgroundColor: c.surface },
  chipOn: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  chipText: { fontFamily: fonts.text, fontSize: 14, color: c.onSurface },
  chipTextOn: { color: c.onBrandPrimary },
}));
