"use client";

import { useState } from "react";
import { Package, Plus, Trash2 } from "lucide-react";
import type { CatalogueItem } from "@shared/types.ts";
import { formatMoney } from "@shared/format.ts";
import { newCatalogueItem, saveRow, softDelete } from "@/lib/data";
import { alive, useDefaultProfile, useLocal } from "@/lib/hooks";
import { Button, Card, EmptyState, Field, Input, Modal, NumberInput, PageHeader, Textarea, confirmDialog, toast } from "@/components/ui";

export default function ItemsPage() {
  const items = useLocal(async (db) => alive(await db.catalogue_items.toArray()).sort((a, b) => a.name.localeCompare(b.name)));
  const profile = useDefaultProfile();
  const currency = profile?.default_currency ?? "GBP";
  const [editing, setEditing] = useState<CatalogueItem | null>(null);

  async function save() {
    if (!editing?.name.trim()) return toast("Enter a name", "error");
    await saveRow("catalogue_items", editing);
    setEditing(null);
    toast("Item saved");
  }

  return (
    <div>
      <PageHeader
        title="Items"
        description="Products and services you invoice for regularly."
        actions={
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => setEditing(newCatalogueItem())}>
            New item
          </Button>
        }
      />
      <Card className="overflow-hidden">
        {!items?.length ? (
          <EmptyState
            icon={<Package size={36} />}
            title="No saved items"
            description="Save services like 'Consulting (per hour)' to add them to invoices in one click."
          />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/60 text-left text-xs font-medium text-slate-500">
              <tr>
                <th className="px-5 py-3">Name</th>
                <th className="px-5 py-3">Unit</th>
                <th className="px-5 py-3 text-right">Price</th>
                <th className="px-5 py-3 text-right">Tax</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((i) => (
                <tr key={i.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setEditing(i)}>
                  <td className="px-5 py-3">
                    <div className="font-medium text-slate-900">{i.name}</div>
                    {i.description && <div className="line-clamp-1 text-xs text-slate-500">{i.description}</div>}
                  </td>
                  <td className="px-5 py-3 text-slate-600">{i.unit}</td>
                  <td className="px-5 py-3 text-right tabular-nums">{formatMoney(i.unit_price, currency)}</td>
                  <td className="px-5 py-3 text-right text-slate-500">{i.tax_rate ? `${i.tax_rate}%` : "—"}</td>
                  <td className="px-2">
                    <button
                      className="rounded p-1.5 text-slate-400 hover:text-red-600"
                      onClick={async (e) => {
                        e.stopPropagation();
                        if (await confirmDialog(`Delete ${i.name}?`, { confirmLabel: "Delete", danger: true })) await softDelete("catalogue_items", i.id);
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing?.created_at === editing?.updated_at && !items?.some((i) => i.id === editing?.id) ? "New item" : "Edit item"}
        footer={
          <>
            <Button onClick={() => setEditing(null)}>Cancel</Button>
            <Button variant="primary" onClick={save}>
              Save
            </Button>
          </>
        }
      >
        {editing && (
          <div className="grid grid-cols-2 gap-4">
            <Field label="Name" className="col-span-2">
              <Input autoFocus value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
            </Field>
            <Field label="Description" className="col-span-2" hint="Added under the name on invoices">
              <Textarea value={editing.description ?? ""} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
            </Field>
            <Field label="Unit" hint="e.g. hours, days, item">
              <Input value={editing.unit ?? ""} onChange={(e) => setEditing({ ...editing, unit: e.target.value })} />
            </Field>
            <Field label="Price">
              <NumberInput value={editing.unit_price} onChange={(v) => setEditing({ ...editing, unit_price: v })} />
            </Field>
            <Field label="Tax rate %">
              <NumberInput value={editing.tax_rate} onChange={(v) => setEditing({ ...editing, tax_rate: v })} />
            </Field>
          </div>
        )}
      </Modal>
    </div>
  );
}
