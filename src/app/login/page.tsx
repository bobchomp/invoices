"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Mail, KeyRound } from "lucide-react";
import { supabase, ALLOW_SIGNUPS, isConfigured } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { isTauri } from "@/lib/platform";
import { Button, Card, Field, Input, cn } from "@/components/ui";

type Mode = "password" | "magic" | "signup";

export default function LoginPage() {
  const { session, loading } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && session) router.replace("/dashboard/");
  }, [loading, session, router]);

  const redirectTo = () => (isTauri() ? undefined : `${window.location.origin}/dashboard/`);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      await fn();
    } catch (e) {
      const msg = (e as Error).message;
      setError(
        /invalid api key/i.test(msg)
          ? "Invalid API key. The Supabase key this app was built with doesn't belong to its Supabase URL. Check that NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY (in Vercel or the GitHub variables) come from the same Supabase project, then rebuild."
          : msg,
      );
    } finally {
      setBusy(false);
    }
  }

  const onPassword = () =>
    run(async () => {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
    });

  const onSignup = () =>
    run(async () => {
      const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo() } });
      if (error) throw error;
      if (!data.session) setInfo("Check your email to confirm your account.");
    });

  const onSendLink = () =>
    run(async () => {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: ALLOW_SIGNUPS, emailRedirectTo: redirectTo() },
      });
      if (error) throw error;
      setCodeSent(true);
      setInfo(
        isTauri()
          ? "We've emailed you a sign-in code. Enter it below."
          : "Check your email. Click the link, or enter the code from the email below.",
      );
    });

  const onVerifyCode = () =>
    run(async () => {
      const { error } = await supabase.auth.verifyOtp({ email, token: code.trim(), type: "email" });
      if (error) throw error;
    });

  const onForgot = () =>
    run(async () => {
      if (!email) throw new Error("Enter your email address first.");
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: isTauri() ? undefined : `${window.location.origin}/reset-password/`,
      });
      if (error) throw error;
      setInfo("If that email has an account, we've sent a password reset link.");
    });

  const tabs: { id: Mode; label: string; icon: React.ReactNode }[] = [
    { id: "password", label: "Password", icon: <KeyRound size={14} /> },
    { id: "magic", label: "Email link", icon: <Mail size={14} /> },
  ];

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <FileText size={22} />
          </div>
          <h1 className="text-xl font-semibold text-slate-900">{mode === "signup" ? "Create your account" : "Sign in"}</h1>
          <p className="mt-1 text-sm text-slate-500">Invoices</p>
        </div>

        {!isConfigured && (
          <div className="mb-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
            Supabase isn&apos;t configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.
          </div>
        )}

        <Card className="p-6">
          {mode !== "signup" && (
            <div className="mb-5 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  onClick={() => {
                    setMode(t.id);
                    setError(null);
                    setInfo(null);
                  }}
                  className={cn(
                    "flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium",
                    mode === t.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500",
                  )}
                >
                  {t.icon}
                  {t.label}
                </button>
              ))}
            </div>
          )}

          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (mode === "password") onPassword();
              else if (mode === "signup") onSignup();
              else if (codeSent && code) onVerifyCode();
              else onSendLink();
            }}
          >
            <Field label="Email">
              <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>

            {(mode === "password" || mode === "signup") && (
              <Field label="Password">
                <Input
                  type="password"
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  required
                  minLength={mode === "signup" ? 8 : undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
            )}

            {mode === "magic" && codeSent && (
              <Field label="Code from the email">
                <Input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="123456"
                />
              </Field>
            )}

            {error && <p className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{error}</p>}
            {info && <p className="rounded-lg bg-indigo-50 p-3 text-xs text-indigo-700">{info}</p>}

            <Button type="submit" variant="primary" className="w-full" disabled={busy}>
              {busy
                ? "Please wait…"
                : mode === "password"
                  ? "Sign in"
                  : mode === "signup"
                    ? "Create account"
                    : codeSent && code
                      ? "Verify code"
                      : codeSent
                        ? "Resend email"
                        : "Email me a sign-in link"}
            </Button>
          </form>

          {mode === "password" && (
            <button onClick={onForgot} className="mt-4 w-full text-center text-xs text-slate-500 hover:text-slate-700">
              Forgot your password?
            </button>
          )}
        </Card>

        {ALLOW_SIGNUPS && (
          <p className="mt-6 text-center text-xs text-slate-500">
            {mode === "signup" ? (
              <button className="font-medium text-indigo-600" onClick={() => setMode("password")}>
                Already have an account? Sign in
              </button>
            ) : (
              <button className="font-medium text-indigo-600" onClick={() => setMode("signup")}>
                New here? Create an account
              </button>
            )}
          </p>
        )}
      </div>
    </main>
  );
}
