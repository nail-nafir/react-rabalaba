/**
 * Supabase Auth session, mirrored into the Redux `auth` slice.
 *
 * Free tier stays ANONYMOUS — nothing here runs for logged-out users beyond a
 * null session. Login is required only to redeem a code; the entitlement itself
 * lives server-side in `profiles` (see [[use-premium-access]]), so it can't be
 * forged from the client the way the old localStorage grant could.
 */
import type { QueryFilters } from "@tanstack/react-query";
import { supabase } from "@/services/supabase/client";
import { queryClient } from "@/app/config/query-client";
import { store } from "@/store";
import { uiActions } from "@/store/slices/ui-slice";
import { authActions } from "@/store/slices/auth-slice";
import { useAppSelector } from "@/store/hooks";

const privateKeys = new Set([
  "profile",
  "journal-trades",
  "screener-universe",
  "journal-assets",
  "console-users",
  "console-access-codes",
  "console-invitations",
  "console-testimonials",
  "journal-settings",
  "disclaimer-agree-count",
]);

const privateQueries: QueryFilters = {
  predicate: ({ queryKey }) =>
    typeof queryKey[0] === "string" && privateKeys.has(queryKey[0]),
};

// Hydrate once on first import, then stay in sync with every auth change
// (login, logout, token refresh, multi-tab). Module-level so it runs exactly
// once regardless of how many components mount useAuth. Dispatches straight to
// the singleton store (the same instance the <Provider> uses).
let initialized = false;
function initAuth() {
  if (initialized) return;
  initialized = true;
  supabase.auth.getSession().then(({ data }) => {
    store.dispatch(authActions.setSession(data.session));
    store.dispatch(authActions.setReady(true));
  });
  supabase.auth.onAuthStateChange((event, session) => {
    const previous = store.getState().auth.session;
    if (previous && previous.user.id !== session?.user.id) {
      store.dispatch(uiActions.clearResearchContext());
    }
    const signedIn = event === "SIGNED_IN" && previous?.access_token !== session?.access_token;
    if (event === "SIGNED_OUT" || event === "USER_UPDATED" || signedIn) {
      // Verifying the current admin's password also emits SIGNED_IN. Refresh
      // permissions in place so the successful confirmation survives.
      if (signedIn && previous && session?.user.id === previous.user.id) {
        void queryClient.invalidateQueries(privateQueries);
      } else {
        queryClient.removeQueries(privateQueries);
      }
    }
    store.dispatch(authActions.setSession(session));
  });
}
initAuth();

export function useAuth() {
  const session = useAppSelector((s) => s.auth.session);
  const user = useAppSelector((s) => s.auth.user);
  const ready = useAppSelector((s) => s.auth.ready);

  return {
    session,
    user,
    ready,
    isAuthenticated: !!session,
    signIn: (email: string, password: string) =>
      supabase.auth.signInWithPassword({ email, password }),
    signUp: (email: string, password: string) =>
      supabase.auth.signUp({ email, password }),
    // OAuth (Google). Redirects the browser to Google, then back to our
    // /auth/callback route where supabase-js auto-exchanges the code for a
    // session (PKCE + detectSessionInUrl are on by default). `redirectTo`
    // carries the post-login target through the round-trip.
    signInWithGoogle: (redirectTo?: string) =>
      supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback${
            redirectTo ? `?redirect=${encodeURIComponent(redirectTo)}` : ""
          }`,
        },
      }),
    signOut: () => supabase.auth.signOut(),
  };
}
