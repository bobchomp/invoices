"use client";

import { useEffect, useState } from "react";
import type { BusinessProfile, Client, InvoiceDocument, Payment } from "@shared/types.ts";
import { renderTemplate, templateFor, type EmailType } from "@shared/email.ts";
import { daysBetween, formatMoney, todayISO } from "@shared/format.ts";
import { addPayment, newClient, newPayment, saveRow, sendDocument } from "@/lib/data";
import { pdfObjectUrl } from "@/lib/pdf";
import { balanceOf } from "@/lib/status";
import { Button, Field, Input, Modal, NumberInput, Textarea, Toggle, toast } from "./ui";

export function SendDialog({
  open,
  onClose,
  doc,
  client,
  profile,
  type,
}: {
  open: boolean;
  onClose: () => void;
  doc: InvoiceDocument;
  client: Client | null;
  profile: BusinessProfile | null;
  type: EmailType;
}) {
  const [to, setTo] = useState("");
  const [cc, setCc] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [attach, setAttach] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !client || !profile) return;
    const tpl = templateFor(type, profile);
    const numbered = { ...doc, number: doc.number ?? "(number assigned on sync)" };
    const ctx = { doc: numbered, client, profile, daysUntilDue: doc.due_date ? daysBetween(todayISO(), doc.due_date) : 0 };
    /* eslint-disable react-hooks/set-state-in-effect -- reset form each time the dialog opens */
    setTo(client.email ?? "");
    setCc(client.cc_emails ?? "");
    setSubject(renderTemplate(tpl.subject, ctx));
    setMessage(renderTemplate(tpl.body, ctx));
    setAttach(type === "reminder" ? profile.reminder_attach_pdf : true);
    /* eslint-enable react-hooks/set-state-in-effect */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const split = (s: string) => s.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);

  async function send() {
    setBusy(true);
    try {
      const result = await sendDocument({
        document_id: doc.id,
        type,
        to: split(to),
        cc: split(cc),
        // keep the server-rendered subject/body if the number wasn't known yet
        subject: doc.number ? subject : undefined,
        message: doc.number ? message : undefined,
        attach_pdf: attach,
      });
      toast(result === "sent" ? "Email sent" : "You're offline, so this email will go out automatically when you reconnect", result === "sent" ? "success" : "info");
      onClose();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  const title = type === "reminder" ? "Send reminder" : `Email ${doc.kind}`;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={send} disabled={busy || !to.trim()}>
            {busy ? "Sending…" : "Send"}
          </Button>
        </>
      }
    >
      {!client ? (
        <p className="text-sm text-slate-500">Choose a client first.</p>
      ) : (
        <div className="space-y-4">
          <Field label="To">
            <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="client@example.com" />
          </Field>
          <Field label="CC" hint="Separate multiple addresses with commas">
            <Input value={cc} onChange={(e) => setCc(e.target.value)} />
          </Field>
          <Field label="Subject">
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
          </Field>
          <Field label="Message">
            <Textarea rows={9} value={message} onChange={(e) => setMessage(e.target.value)} />
          </Field>
          <Toggle checked={attach} onChange={setAttach} label="Attach PDF" />
          <p className="text-xs text-slate-400">
            From {profile?.email_from_name || profile?.name} &lt;{profile?.email_from_address || "invoices@rossmackenzie.co.uk"}&gt; · replies go to{" "}
            {profile?.email_reply_to || profile?.email || "—"}
          </p>
        </div>
      )}
    </Modal>
  );
}

export function PaymentDialog({ open, onClose, doc }: { open: boolean; onClose: () => void; doc: InvoiceDocument }) {
  const [p, setP] = useState<Payment>(() => newPayment(doc.id, balanceOf(doc)));
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset form each time the dialog opens
    if (open) setP(newPayment(doc.id, balanceOf(doc)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function save() {
    if (!(p.amount > 0)) return toast("Enter an amount", "error");
    await addPayment(p);
    toast(`Payment of ${formatMoney(p.amount, doc.currency)} recorded`);
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record payment"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save}>
            Save payment
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label={`Amount (${doc.currency})`}>
          <NumberInput value={p.amount} onChange={(amount) => setP({ ...p, amount })} />
        </Field>
        <Field label="Date">
          <Input type="date" value={p.paid_on} onChange={(e) => setP({ ...p, paid_on: e.target.value })} />
        </Field>
        <Field label="Method">
          <Input value={p.method ?? ""} onChange={(e) => setP({ ...p, method: e.target.value })} list="payment-methods" />
          <datalist id="payment-methods">
            <option value="Bank transfer" />
            <option value="Card" />
            <option value="Cash" />
            <option value="Cheque" />
            <option value="PayPal" />
          </datalist>
        </Field>
        <Field label="Reference">
          <Input value={p.reference ?? ""} onChange={(e) => setP({ ...p, reference: e.target.value })} />
        </Field>
        <Field label="Note" className="col-span-2">
          <Input value={p.note ?? ""} onChange={(e) => setP({ ...p, note: e.target.value })} />
        </Field>
      </div>
      <p className="mt-4 text-xs text-slate-500">Outstanding balance: {formatMoney(balanceOf(doc), doc.currency)}</p>
    </Modal>
  );
}

export function PdfPreview({
  open,
  onClose,
  parts,
}: {
  open: boolean;
  onClose: () => void;
  parts: Parameters<typeof pdfObjectUrl>[0] | null;
}) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!open || !parts) return;
    let u: string | null = null;
    let cancelled = false;
    pdfObjectUrl(parts)
      .then((x) => {
        u = x;
        if (!cancelled) setUrl(x);
      })
      .catch((e) => toast((e as Error).message, "error"));
    return () => {
      cancelled = true;
      if (u) URL.revokeObjectURL(u);
      setUrl(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  return (
    <Modal open={open} onClose={onClose} title="Preview" wide>
      {url ? (
        <iframe src={url} className="h-[75vh] w-full rounded-lg border border-slate-200" title="PDF preview" />
      ) : (
        <div className="flex h-[75vh] items-center justify-center text-sm text-slate-400">Rendering…</div>
      )}
    </Modal>
  );
}

export function QuickClientDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (c: Client) => void;
}) {
  const [c, setC] = useState<Client>(newClient);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset form each time the dialog opens
    if (open) setC(newClient());
  }, [open]);
  async function save() {
    if (!c.name.trim()) return toast("Enter a name", "error");
    const saved = await saveRow("clients", c);
    onCreated(saved);
    onClose();
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New client"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save}>
            Add client
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Name / company">
          <Input autoFocus value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} />
        </Field>
        <Field label="Contact name">
          <Input value={c.contact_name ?? ""} onChange={(e) => setC({ ...c, contact_name: e.target.value })} />
        </Field>
        <Field label="Email">
          <Input type="email" value={c.email ?? ""} onChange={(e) => setC({ ...c, email: e.target.value })} />
        </Field>
        <Field label="Address">
          <Textarea value={c.address ?? ""} onChange={(e) => setC({ ...c, address: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}
