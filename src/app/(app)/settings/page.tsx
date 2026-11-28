"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Building2, Plus, Star, Trash2 } from "lucide-react";
import type { TaxRate } from "@shared/types.ts";
import { newTaxRate, saveRow, softDelete } from "@/lib/data";
import { alive, useLocal, useProfiles } from "@/lib/hooks";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { appVersion, checkForUpdate, isTauri } from "@/lib/platform";
import { Button, Card, CardHeader, Field, Input, NumberInput, PageHeader, confirmDialog, toast } from "@/components/ui";

function TaxRates() {
  const rates = useLocal(async (db) => alive(await db.tax_rates.toArray()).sort((a, b) => a.rate - b.rate));
  const [draft, setDraft] = useState<TaxRate | null>(null);
  return (
    <Card>
      <CardHeader
        title="Tax rates"
        description="Optional. Pick these per line on an invoice."
        actions={
          <Button size="sm" icon={<Plus size={14} />} onClick={() => setDraft(newTaxRate())}>
            Add
          </Button>
        }
      />
      <ul className="divide-y divide-slate-100">
        {rates?.map((r) => (
          <li key={r.id} className="flex items-center justify-between px-5 py-3 text-sm">
            <span>
              {r.name || "Tax"} <span className="text-slate-500">· {r.rate}%</span>
            </span>
            <button className="rounded p-1 text-slate-400 hover:text-red-600" onClick={() => softDelete("tax_rates", r.id)}>
              <Trash2 size={14} />
            </button>
          </li>
        ))}
        {draft && (
          <li className="flex items-end gap-2 px-5 py-3">
            <Field label="Name" className="flex-1">
              <Input autoFocus placeholder="VAT" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </Field>
            <Field label="Rate %" className="w-24">
              <NumberInput value={draft.rate} onChange={(rate) => setDraft({ ...draft, rate })} />
            </Field>
            <Button
              variant="primary"
              onClick={async () => {
                await saveRow("tax_rates", draft);
                setDraft(null);
              }}
            >
              Save
            </Button>
          </li>
        )}
        {!rates?.length && !draft && <li className="px-5 py-4 text-sm text-slate-400">No tax rates yet, so invoices won&apos;t show tax.</li>}
      </ul>
    </Card>
  );
}

function Account() {
  const { session } = useAuth();
  const [password, setPassword] = useState("");
  return (
    <Card>
      <CardHeader title="Account" description={session?.user.email} />
      <form
        className="flex items-end gap-2 p-5"
        onSubmit={async (e) => {
          e.preventDefault();
          const { error } = await supabase.auth.updateUser({ password });
          if (error) toast(error.message, "error");
          else {
            setPassword("");
            toast("Password updated");
          }
        }}
      >
        <Field label="New password" className="flex-1">
          <Input type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Button type="submit" disabled={password.length < 8}>
          Change password
        </Button>
      </form>
    </Card>
  );
}

function AppInfo() {
  const [version, setVersion] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    appVersion().then(setVersion);
  }, []);
  if (!isTauri()) return null;
  return (
    <Card>
      <CardHeader title="Desktop app" description={version ? `Version ${version}` : undefined} />
      <div className="p-5">
        <Button
          disabled={checking}
          onClick={async () => {
            setChecking(true);
            try {
              const u = await checkForUpdate();
              if (!u) toast("You're on the latest version", "info");
              else if (await confirmDialog(`Version ${u.version} is available. Install and restart now?`, { confirmLabel: "Update" })) await u.install();
            } catch (e) {
              toast((e as Error).message, "error");
            } finally {
              setChecking(false);
            }
          }}
        >
          {checking ? "Checking…" : "Check for updates"}
        </Button>
      </div>
    </Card>
  );
}

export default function SettingsPage() {
  const profiles = useProfiles();
  return (
    <div>
      <PageHeader title="Settings" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Business profiles"
            description="Your details, branding, bank details, email templates and reminder settings."
            actions={
              <Link href="/settings/profile/">
                <Button size="sm" icon={<Plus size={14} />}>
                  Add business
                </Button>
              </Link>
            }
          />
          <ul className="divide-y divide-slate-100">
            {profiles?.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <Link href={`/settings/profile/?id=${p.id}`} className="flex min-w-0 items-center gap-3">
                  {p.logo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.logo} alt="" className="h-9 w-9 rounded-lg object-contain ring-1 ring-slate-200" />
                  ) : (
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg text-white" style={{ background: p.accent_color }}>
                      <Building2 size={16} />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-slate-900">{p.name || "Untitled business"}</div>
                    <div className="truncate text-xs text-slate-500">{p.email}</div>
                  </div>
                </Link>
                <div className="flex items-center gap-2">
                  {p.is_default ? (
                    <span className="flex items-center gap-1 text-xs font-medium text-amber-600">
                      <Star size={12} fill="currentColor" /> Default
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        for (const other of profiles) if (other.is_default) await saveRow("business_profiles", { ...other, is_default: false });
                        await saveRow("business_profiles", { ...p, is_default: true });
                      }}
                    >
                      Make default
                    </Button>
                  )}
                  <Link href={`/settings/profile/?id=${p.id}`}>
                    <Button size="sm">Edit</Button>
                  </Link>
                </div>
              </li>
            ))}
            {profiles?.length === 0 && (
              <li className="px-5 py-6 text-center text-sm text-slate-500">
                <Link href="/settings/profile/" className="font-medium text-indigo-600">
                  Set up your business profile
                </Link>
              </li>
            )}
          </ul>
        </Card>
        <TaxRates />
        <Account />
        <AppInfo />
      </div>
    </div>
  );
}
