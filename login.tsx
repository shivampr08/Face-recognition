import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { router } from "expo-router";

import { useAuth } from "@/src/auth";
import { makeStyles, useTheme } from "@/src/theme";
import { Button, ErrorNote, fonts, PressableScale } from "@/src/ui";

const HERO =
  "https://images.unsplash.com/photo-1727525895930-763407362a4e?crop=entropy&cs=srgb&fm=jpg&ixlib=rb-4.1.0&q=85&w=900";

export default function Login() {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { login, register, bioLogin, bioAvailable, bioEnabled } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setErr(null);
    setBusy(true);
    try {
      await fn();
      router.replace("/(tabs)");
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const submit = () => {
    if (!email.trim() || !password || (mode === "register" && !name.trim())) return setErr("Please fill in all fields.");
    if (mode === "register" && password.length < 6) return setErr("Password must be at least 6 characters.");
    run(() => (mode === "login" ? login(email.trim(), password) : register(name.trim(), email.trim(), password)));
  };

  return (
    <KeyboardAwareScrollView
      style={s.root}
      contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
      keyboardShouldPersistTaps="handled"
      bottomOffset={24}
    >
      <Image source={HERO} style={[s.hero, { paddingTop: insets.top }]} contentFit="cover" transition={300} />
      <View style={s.body}>
        <Text style={s.title}>MindMend</Text>
        <Text style={s.sub}>A gentle space to understand your mind, one check-in at a time.</Text>

        {mode === "register" && (
          <TextInput
            testID="register-name-input"
            style={s.input}
            placeholder="Your name"
            placeholderTextColor={colors.muted}
            value={name}
            onChangeText={setName}
            returnKeyType="next"
          />
        )}
        <TextInput
          testID="login-email-input"
          style={s.input}
          placeholder="Email"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
          returnKeyType="next"
        />
        <TextInput
          testID="login-password-input"
          style={s.input}
          placeholder="Password"
          placeholderTextColor={colors.muted}
          secureTextEntry
          value={password}
          onChangeText={setPassword}
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        <ErrorNote testID="login-error" message={err} />
        <Button
          testID="login-submit-button"
          title={mode === "login" ? "Sign In" : "Create Account"}
          onPress={submit}
          loading={busy}
        />
        {mode === "login" && bioAvailable && bioEnabled && (
          <Button testID="biometric-login-button" title="Quick Login with Fingerprint" icon="unlock" variant="secondary" onPress={() => run(bioLogin)} />
        )}
        {mode === "login" && bioAvailable && !bioEnabled && (
          <Text style={s.hint}>Tip: enable fingerprint login in Settings after signing in.</Text>
        )}
        <PressableScale testID="toggle-auth-mode" onPress={() => { setErr(null); setMode(mode === "login" ? "register" : "login"); }} style={s.switch}>
          <Text style={s.switchText}>
            {mode === "login" ? "New here? Create an account" : "Already have an account? Sign in"}
          </Text>
        </PressableScale>
      </View>
    </KeyboardAwareScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.surface },
  hero: { width: "100%", height: 300 },
  body: { padding: 24, gap: 16, marginTop: -32, backgroundColor: c.surface, borderTopLeftRadius: 32, borderTopRightRadius: 32 },
  title: { fontFamily: fonts.display, fontSize: 40, color: c.onSurface },
  sub: { fontFamily: fonts.text, fontSize: 16, color: c.muted, marginBottom: 8, lineHeight: 22 },
  input: {
    minHeight: 52,
    borderRadius: 20,
    backgroundColor: c.surfaceSecondary,
    borderWidth: 1,
    borderColor: c.border,
    paddingHorizontal: 16,
    fontFamily: fonts.text,
    fontSize: 16,
    color: c.onSurface,
  },
  hint: { fontFamily: fonts.text, fontSize: 12, color: c.muted, textAlign: "center" },
  switch: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  switchText: { fontFamily: fonts.text, fontSize: 14, color: c.onBrandTertiary, fontWeight: "700" },
}));
