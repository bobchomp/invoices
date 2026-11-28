"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { Button, Card, Field, Input } from "@/components/ui";

export default function ResetPasswordPage() {
  const { session, loading } = useAuth();
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) setError(error.message);
    else router.replace("/dashboard/");
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <Card className="w-full max-w-sm p-6">
        <h1 className="mb-4 text-lg font-semibold">Choose a new password</h1>
        {!loading && !session ? (
          <p className="text-sm text-slate-500">This reset link is invalid or has expired. Request a new one from the sign-in page.</p>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <Field label="New password">
              <Input type="password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            {error && <p className="text-xs text-red-600">{error}</p>}
            <Button type="submit" variant="primary" className="w-full" disabled={busy}>
              Save password
            </Button>
          </form>
        )}
      </Card>
    </main>
  );
}
