import { useAuthActions } from "@convex-dev/auth/react";
import * as Linking from "expo-linking";
import { openAuthSessionAsync } from "expo-web-browser";
import { useCallback, useState } from "react";
import { Platform } from "react-native";

export type SignInError = "not_stanford" | "cancelled" | "failed";

/**
 * Google sign-in restricted to stanford.edu. Google sends Stanford accounts through
 * Stanford Login (SUNet ID + Duo), then back here with a one-time code. The server
 * (convex/auth.ts) rejects anything that isn't a stanford.edu Workspace account; when
 * that happens Google's redirect arrives without a code.
 */
export function useStanfordSignIn() {
  const { signIn } = useAuthActions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<SignInError | null>(null);

  const start = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const redirectTo = Linking.createURL("/");
      const { redirect } = await signIn("google", { redirectTo });
      if (Platform.OS === "web" || !redirect) return;
      const result = await openAuthSessionAsync(redirect.toString(), redirectTo);
      if (result.type !== "success") {
        setError("cancelled");
        return;
      }
      const code = new URL(result.url).searchParams.get("code");
      if (!code) {
        setError("not_stanford");
        return;
      }
      await signIn("google", { code });
    } catch {
      setError("failed");
    } finally {
      setBusy(false);
    }
  }, [signIn]);

  return { start, busy, error };
}

export const SIGN_IN_MESSAGES: Record<SignInError, string> = {
  not_stanford: "TreeCalendar is only for Stanford students. Sign in with your @stanford.edu account.",
  cancelled: "Sign-in was cancelled.",
  failed: "Couldn't sign in. Check your connection and try again.",
};
