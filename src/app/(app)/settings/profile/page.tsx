"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ImagePlus, Plus, Trash2, X } from "lucide-react";
import type { BusinessProfile } from "@shared/types.ts";
import { CURRENCIES } from "@shared/types.ts";
import { DEFAULT_TEMPLATES, PLACEHOLDERS, duePhrase } from "@shared/email.ts";
import { newProfile, saveRow, softDelete } from "@/lib/data";
import { useLocal, useProfiles } from "@/lib/hooks";
import { EditRoute } from "@/components/EditRoute";
import { Button, Card, CardHeader, Field, Input, Select, Textarea, Toggle, confirmDialog, toast } from "@/components/ui";

/** Resize an uploaded logo to keep it small enough to sync and embed in PDFs. */
async function readLogo(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const scale = Math.min(1, 600 / img.width, 240 / img.height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function describeOffset(o: number) {
  if (o === 0) return "On the due date";
  return o < 0 ? `${-o} day${o === -1 ? "" : "s"} before due` : `${o} day${o === 1 ? "" : "s"} overdue`;
}

function ProfileEditor({ id }: { id: string | null }) {
  const router = useRouter();
  const profiles = useProfiles();
  const stored = useLocal(async (db) => (id ? ((await db.business_profiles.get(id)) ?? null) : null), [id]);
  const [p, setP] = useState<BusinessProfile | null>(null);
  const [newOffset, setNewOffset] = useState("");

  useEffect(() => {
    if (p) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time initialisation
    if (id && stored) setP(stored);
    else if (!id && profiles !== undefined) setP(newProfile(profiles.length === 0));
  }, [id, stored, profiles, p]);

  if (id && stored === null) return <p className="py-20 text-center text-sm text-slate-500">Profile not found.</p>;
  if (!p) return <p className="py-20 text-center text-sm text-slate-400">Loading…</p>;
  const set = (patch: Partial<BusinessProfile>) => setP({ ...p, ...patch });

  async function save() {
    if (!p) return;
    if (!p.name.trim()) return toast("Enter your business name", "error");
    const saved = await saveRow("business_profiles", p);
    toast("Saved");
    if (!id) router.replace(`/settings/profile/?id=${saved.id}`);
  }

  async function remove() {
    if (!p || !(await confirmDialog(`Delete ${p.name}?`, { confirmLabel: "Delete", danger: true }))) return;
    await softDelete("business_profiles", p.id);
    router.push("/settings/");
  }

  const templateField = (type: "invoice" | "quote" | "reminder", title: string) => {
    const subjectKey = `${type}_email_subject` as const;
    const bodyKey = `${type}_email_body` as const;
    return (
      <div className="space-y-3">
        <h3 className="text-sm font-medium text-slate-800">{title}</h3>
        <Field label="Subject">
          <Input
            placeholder={DEFAULT_TEMPLATES[type].subject}
            value={p[subjectKey] ?? ""}
            onChange={(e) => set({ [subjectKey]: e.target.value } as Partial<BusinessProfile>)}
          />
        </Field>
        <Field label="Message" hint="Leave blank to use the default shown">
          <Textarea
            rows={7}
            placeholder={DEFAULT_TEMPLATES[type].body}
            value={p[bodyKey] ?? ""}
            onChange={(e) => set({ [bodyKey]: e.target.value } as Partial<BusinessProfile>)}
          />
        </Field>
      </div>
    );
  };

  const offsets = [...(p.reminder_offsets ?? [])].sort((a, b) => a - b);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/settings/" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
            <ArrowLeft size={18} />
          </Link>
          <h1 className="text-xl font-semibold">{id ? p.name || "Business profile" : "New business profile"}</h1>
        </div>
        <div className="flex gap-2">
          {id && profiles && profiles.length > 1 && (
            <Button variant="danger" icon={<Trash2 size={16} />} onClick={remove}>
              Delete
            </Button>
          )}
          <Button variant="primary" onClick={save}>
            Save
          </Button>
        </div>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader title="Business details" description="Shown in the 'From' section of your invoices." />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Business name" className="sm:col-span-2">
              <Input value={p.name} onChange={(e) => set({ name: e.target.value })} />
            </Field>
            <Field label="Email">
              <Input type="email" value={p.email ?? ""} onChange={(e) => set({ email: e.target.value })} />
            </Field>
            <Field label="Phone">
              <Input value={p.phone ?? ""} onChange={(e) => set({ phone: e.target.value })} />
            </Field>
            <Field label="Address" className="sm:col-span-2">
              <Textarea rows={3} value={p.address ?? ""} onChange={(e) => set({ address: e.target.value })} />
            </Field>
            <Field label="Website">
              <Input value={p.website ?? ""} onChange={(e) => set({ website: e.target.value })} />
            </Field>
            <Field label="Company number">
              <Input value={p.company_number ?? ""} onChange={(e) => set({ company_number: e.target.value })} />
            </Field>
            <Field label="VAT number" hint="Optional">
              <Input value={p.tax_number ?? ""} onChange={(e) => set({ tax_number: e.target.value })} />
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader title="Branding" />
          <div className="flex flex-wrap items-center gap-6 p-5">
            <div className="flex items-center gap-3">
              {p.logo ? (
                <div className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.logo} alt="Logo" className="h-16 max-w-[200px] rounded-lg object-contain ring-1 ring-slate-200" />
                  <button className="absolute -right-2 -top-2 rounded-full bg-white p-0.5 text-slate-500 shadow ring-1 ring-slate-200" onClick={() => set({ logo: null })}>
                    <X size={12} />
                  </button>
                </div>
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-slate-50 text-slate-300 ring-1 ring-slate-200">
                  <ImagePlus size={22} />
                </div>
              )}
              <label className="cursor-pointer text-sm font-medium text-indigo-600">
                {p.logo ? "Change logo" : "Upload logo"}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/svg+xml,image/webp"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) set({ logo: await readLogo(f) });
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
            <Field label="Accent colour">
              <div className="flex items-center gap-2">
                <input type="color" value={p.accent_color} onChange={(e) => set({ accent_color: e.target.value })} className="h-10 w-12 cursor-pointer rounded border border-slate-200" />
                <Input className="w-28" value={p.accent_color} onChange={(e) => set({ accent_color: e.target.value })} />
              </div>
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader title="Invoice defaults" />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Default currency">
              <Select value={p.default_currency} onChange={(e) => set({ default_currency: e.target.value })}>
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </Field>
            <Field label="Payment terms (days)">
              <Input type="number" min={0} value={p.default_payment_terms_days} onChange={(e) => set({ default_payment_terms_days: Number(e.target.value) || 0 })} />
            </Field>
            <Field label="Bank / payment details" hint="Shown on invoices and in emails" className="sm:col-span-2">
              <Textarea
                rows={4}
                placeholder={"Account name: …\nSort code: 00-00-00\nAccount number: 00000000"}
                value={p.bank_details ?? ""}
                onChange={(e) => set({ bank_details: e.target.value })}
              />
            </Field>
            <Field label="Default notes">
              <Textarea rows={3} value={p.default_notes ?? ""} onChange={(e) => set({ default_notes: e.target.value })} />
            </Field>
            <Field label="Default footer">
              <Textarea rows={3} value={p.default_footer ?? ""} onChange={(e) => set({ default_footer: e.target.value })} />
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader title="Payment reminders" description="Sent automatically each morning for unpaid invoices." />
          <div className="space-y-5 p-5">
            <Toggle
              checked={p.reminders_enabled}
              onChange={(v) => set({ reminders_enabled: v })}
              label="Send automatic reminders"
              description="You can also switch reminders off for individual invoices."
            />
            {p.reminders_enabled && (
              <>
                <div>
                  <div className="mb-2 text-xs font-medium text-slate-600">Schedule</div>
                  <div className="flex flex-wrap gap-2">
                    {offsets.map((o) => (
                      <span key={o} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-700">
                        {describeOffset(o)}
                        <button onClick={() => set({ reminder_offsets: offsets.filter((x) => x !== o) })} className="text-slate-400 hover:text-red-600">
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="mt-3 flex items-end gap-2">
                    <Field label="Add reminder (days relative to due date)" hint="Negative = before due, 0 = on the day, positive = overdue">
                      <Input type="number" className="w-28" value={newOffset} onChange={(e) => setNewOffset(e.target.value)} placeholder="e.g. 21" />
                    </Field>
                    <Button
                      icon={<Plus size={14} />}
                      onClick={() => {
                        const n = parseInt(newOffset, 10);
                        if (!Number.isFinite(n)) return;
                        set({ reminder_offsets: [...new Set([...offsets, n])] });
                        setNewOffset("");
                      }}
                    >
                      Add
                    </Button>
                  </div>
                </div>
                <Toggle checked={p.reminder_attach_pdf} onChange={(v) => set({ reminder_attach_pdf: v })} label="Attach the invoice PDF to reminders" />
              </>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Email" description="Sent through Resend from your verified domain." />
          <div className="grid gap-4 p-5 sm:grid-cols-3">
            <Field label="From name" hint="Defaults to your business name">
              <Input value={p.email_from_name ?? ""} placeholder={p.name} onChange={(e) => set({ email_from_name: e.target.value })} />
            </Field>
            <Field label="From address" hint="Must be on your Resend-verified domain">
              <Input value={p.email_from_address ?? ""} onChange={(e) => set({ email_from_address: e.target.value })} />
            </Field>
            <Field label="Reply-to">
              <Input value={p.email_reply_to ?? ""} onChange={(e) => set({ email_reply_to: e.target.value })} />
            </Field>
          </div>
          <div className="border-t border-slate-100 px-5 py-4 text-xs text-slate-500">
            You can use these placeholders: {PLACEHOLDERS.join(" ")}. For example, {"{due_phrase}"} becomes &quot;{duePhrase(3)}&quot; or &quot;{duePhrase(-5)}&quot;.
          </div>
          <div className="grid gap-6 border-t border-slate-100 p-5 lg:grid-cols-3">
            {templateField("invoice", "Invoice email")}
            {templateField("quote", "Quote email")}
            {templateField("reminder", "Reminder email")}
          </div>
        </Card>
      </div>
    </div>
  );
}

export default function Page() {
  return <EditRoute render={(id) => <ProfileEditor key={id ?? "new"} id={id} />} />;
}
