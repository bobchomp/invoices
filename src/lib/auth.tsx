"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { openDb } from "./db";
import { setCurrentUser } from "./data";
import { startSyncLoop } from "./sync";

interface AuthState {
  session: Session | null;
  loading: boolean;
}

const AuthContext = createContext<AuthState>({ session: null, loading: true });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ session: null, loading: true });

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (mounted) setState({ session: data.session, loading: false });
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setState({ session, loading: false });
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const userId = state.session?.user.id;
  if (userId) {
    // Open synchronously so children can query the local DB on first render (idempotent).
    openDb(userId);
    setCurrentUser(userId);
  }
  useEffect(() => {
    if (!userId) return;
    return startSyncLoop();
  }, [userId]);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

export async function signOut() {
  await supabase.auth.signOut();
  // Full reload so all in-memory state from the previous user is dropped.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.href = "/login/";
}
