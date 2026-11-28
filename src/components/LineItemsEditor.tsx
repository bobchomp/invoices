"use client";

import { ArrowDown, ArrowUp, Plus, Trash2, Package } from "lucide-react";
import { useState } from "react";
import type { LineItem } from "@shared/types.ts";
import { documentTotals, lineTotals } from "@shared/totals.ts";
import { formatMoney } from "@shared/format.ts";
import { newLine } from "@/lib/data";
import { alive, useLocal } from "@/lib/hooks";
import { Button, Input, NumberInput, Select, Textarea, Toggle, cn } from "./ui";

export function LineItemsEditor({
  lines,
  onChange,
  currency,
}: {
  lines: LineItem[];
  onChange: (lines: LineItem[]) => void;
  currency: string;
}) {
  const catalogue = useLocal(async (db) => alive(await db.catalogue_items.toArray()).sort((a, b) => a.name.localeCompare(b.name)));
  const taxRates = useLocal(async (db) => alive(await db.tax_rates.toArray()).sort((a, b) => a.rate - b.rate));
  const [showDiscount, setShowDiscount] = useState(() => lines.some((l) => (l.discount_pct ?? 0) > 0));
  const [showTax, setShowTax] = useState(() => lines.some((l) => (l.tax_rate ?? 0) > 0));

  const update = (id: string, patch: Partial<LineItem>) => onChange(lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const remove = (id: string) => onChange(lines.filter((l) => l.id !== id));
  const move = (i: number, dir: -1 | 1) => {
    const next = [...lines];
    const j = i + dir;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  const addFromCatalogue = (id: string) => {
    const item = catalogue?.find((c) => c.id === id);
    if (!item) return;
    if (item.tax_rate) setShowTax(true);
    const line = newLine({
      description: item.description ? `${item.name}\n${item.description}` : item.name,
      unit: item.unit ?? "",
      unit_price: Number(item.unit_price) || 0,
      tax_rate: Number(item.tax_rate) || 0,
    });
    // replace a single empty line rather than appending after it
    const onlyEmpty = lines.length === 1 && !lines[0].description && !lines[0].unit_price;
    onChange(onlyEmpty ? [line] : [...lines, line]);
  };

  const rateOptions = [...new Set([0, ...(taxRates ?? []).map((t) => Number(t.rate)), ...lines.map((l) => Number(l.tax_rate) || 0)])].sort(
    (a, b) => a - b,
  );

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-2">
        <Toggle checked={showDiscount} onChange={setShowDiscount} label="Discounts" />
        <Toggle checked={showTax} onChange={setShowTax} label="Tax" />
      </div>

      <div className="hidden grid-cols-12 gap-2 px-1 pb-2 text-xs font-medium text-slate-500 md:grid">
        <div className={cn(showDiscount && showTax ? "col-span-4" : showDiscount || showTax ? "col-span-5" : "col-span-6")}>Description</div>
        <div className="col-span-1 text-right">Qty</div>
        <div className="col-span-1">Unit</div>
        <div className="col-span-2 text-right">Price</div>
        {showDiscount && <div className="col-span-1 text-right">Disc %</div>}
        {showTax && <div className="col-span-1 text-right">Tax %</div>}
        <div className="col-span-2 text-right">Amount</div>
      </div>

      <div className="space-y-3">
        {lines.map((line, i) => {
          const t = lineTotals(line);
          return (
            <div key={line.id} className="group grid grid-cols-12 items-start gap-2 rounded-lg border border-slate-100 p-2 md:border-0 md:p-0">
              <div className={cn("col-span-12", showDiscount && showTax ? "md:col-span-4" : showDiscount || showTax ? "md:col-span-5" : "md:col-span-6")}>
                <Textarea
                  rows={1}
                  placeholder="Description"
                  value={line.description}
                  onChange={(e) => update(line.id, { description: e.target.value })}
                  className="min-h-10 resize-y"
                />
              </div>
              <div className="col-span-3 md:col-span-1">
                <NumberInput value={line.quantity} onChange={(v) => update(line.id, { quantity: v })} />
              </div>
              <div className="col-span-3 md:col-span-1">
                <Input placeholder="hrs" value={line.unit ?? ""} onChange={(e) => update(line.id, { unit: e.target.value })} />
              </div>
              <div className="col-span-6 md:col-span-2">
                <NumberInput value={line.unit_price} onChange={(v) => update(line.id, { unit_price: v })} />
              </div>
              {showDiscount && (
                <div className="col-span-4 md:col-span-1">
                  <NumberInput value={line.discount_pct ?? 0} min={0} onChange={(v) => update(line.id, { discount_pct: v })} />
                </div>
              )}
              {showTax && (
                <div className="col-span-4 md:col-span-1">
                  <Select
                    value={String(Number(line.tax_rate) || 0)}
                    onChange={(e) => update(line.id, { tax_rate: Number(e.target.value) })}
                    className="px-2 text-right"
                  >
                    {rateOptions.map((r) => (
                      <option key={r} value={r}>
                        {r}%
                      </option>
                    ))}
                  </Select>
                </div>
              )}
              <div className="col-span-12 flex h-10 items-center justify-end gap-1 md:col-span-2 md:pl-3">
                <span className="mr-1 text-sm font-medium tabular-nums text-slate-800">{formatMoney(t.net, currency)}</span>
                <div className="flex opacity-60 transition-opacity group-hover:opacity-100">
                  <button className="rounded p-1 text-slate-400 hover:text-slate-700" onClick={() => move(i, -1)} title="Move up">
                    <ArrowUp size={14} />
                  </button>
                  <button className="rounded p-1 text-slate-400 hover:text-slate-700" onClick={() => move(i, 1)} title="Move down">
                    <ArrowDown size={14} />
                  </button>
                  <button className="rounded p-1 text-slate-400 hover:text-red-600" onClick={() => remove(line.id)} title="Remove">
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button size="sm" icon={<Plus size={14} />} onClick={() => onChange([...lines, newLine()])}>
          Add line
        </Button>
        {!!catalogue?.length && (
          <div className="flex items-center gap-2">
            <Package size={14} className="text-slate-400" />
            <Select
              className="h-8 w-56 text-xs"
              value=""
              onChange={(e) => {
                addFromCatalogue(e.target.value);
                e.target.value = "";
              }}
            >
              <option value="">Add saved item…</option>
              {catalogue.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({formatMoney(c.unit_price, currency)})
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>
    </div>
  );
}

export function TotalsPanel({ lines, currency, paid }: { lines: LineItem[]; currency: string; paid?: number }) {
  const t = documentTotals(lines);
  const row = (label: string, value: string, strong = false) => (
    <div className={cn("flex justify-between py-1.5 text-sm", strong ? "font-semibold text-slate-900" : "text-slate-600")}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
  return (
    <div className="ml-auto w-full max-w-xs">
      {row("Subtotal", formatMoney(t.subtotal, currency))}
      {t.discount_total > 0 && row("Discount", `−${formatMoney(t.discount_total, currency)}`)}
      {t.taxBreakdown.map((b) => row(`Tax (${b.rate}%)`, formatMoney(b.tax, currency)))}
      <div className="my-1 border-t border-slate-200" />
      {row("Total", formatMoney(t.total, currency), true)}
      {!!paid && paid > 0 && (
        <>
          {row("Paid", `−${formatMoney(paid, currency)}`)}
          {row("Balance due", formatMoney(Math.max(0, t.total - paid), currency), true)}
        </>
      )}
    </div>
  );
}
