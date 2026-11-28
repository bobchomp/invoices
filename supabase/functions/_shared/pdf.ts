// Invoice / quote PDF renderer. Runs in the browser, the Tauri app and Deno (edge functions).
import { PDFDocument, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import type { BusinessProfile, Client, InvoiceDocument, Payment } from "./types.ts";
import { documentTotals, hasDiscounts, hasTax, lineTotals } from "./totals.ts";
import { formatDate, formatMoney } from "./format.ts";

export interface PdfFonts {
  regular: Uint8Array | ArrayBuffer;
  medium: Uint8Array | ArrayBuffer;
  semibold: Uint8Array | ArrayBuffer;
}

export interface PdfInput {
  doc: InvoiceDocument;
  profile: BusinessProfile;
  client: Client | null;
  payments?: Payment[];
  fonts: PdfFonts;
}

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const M = 48; // margin
const INK = rgb(0.12, 0.14, 0.17);
const MUTED = rgb(0.42, 0.45, 0.5);
const RULE = rgb(0.88, 0.89, 0.91);

function hexToRgb(hex: string): RGB {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex?.trim() ?? "");
  if (!m) return rgb(0.31, 0.27, 0.9);
  const n = parseInt(m[1], 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

function mix(c: RGB, amount: number): RGB {
  // mix colour with white
  return rgb(c.red + (1 - c.red) * amount, c.green + (1 - c.green) * amount, c.blue + (1 - c.blue) * amount);
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const out: string[] = [];
  for (const para of (text ?? "").replace(/\r/g, "").split("\n")) {
    if (!para.trim()) {
      out.push("");
      continue;
    }
    let line = "";
    for (const word of para.split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) out.push(line);
      // break very long words
      let w = word;
      while (font.widthOfTextAtSize(w, size) > maxWidth && w.length > 1) {
        let i = w.length - 1;
        while (i > 1 && font.widthOfTextAtSize(w.slice(0, i), size) > maxWidth) i--;
        out.push(w.slice(0, i));
        w = w.slice(i);
      }
      line = w;
    }
    out.push(line);
  }
  return out;
}

function dataUrlToBytes(dataUrl: string): { bytes: Uint8Array; type: "png" | "jpg" } | null {
  const m = /^data:image\/(png|jpe?g);base64,(.+)$/i.exec(dataUrl ?? "");
  if (!m) return null;
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, type: m[1].toLowerCase() === "png" ? "png" : "jpg" };
}

export async function renderDocumentPdf(input: PdfInput): Promise<Uint8Array> {
  const { doc, profile, client } = input;
  const payments = (input.payments ?? []).filter((p) => !p.deleted);
  const isQuote = doc.kind === "quote";
  const accent = hexToRgb(profile.accent_color);

  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const regular = await pdf.embedFont(input.fonts.regular, { subset: false });
  const medium = await pdf.embedFont(input.fonts.medium, { subset: false });
  const bold = await pdf.embedFont(input.fonts.semibold, { subset: false });

  const title = `${isQuote ? "Quote" : "Invoice"} ${doc.number ?? "(draft)"}`;
  pdf.setTitle(title);
  pdf.setAuthor(profile.name || "");
  pdf.setCreator("Invoices");

  const pages: PDFPage[] = [];
  let page = pdf.addPage([PAGE_W, PAGE_H]);
  pages.push(page);
  let y = PAGE_H - M;

  const text = (s: string, x: number, yy: number, opts: { font?: PDFFont; size?: number; color?: RGB } = {}) =>
    page.drawText(s, { x, y: yy, font: opts.font ?? regular, size: opts.size ?? 9.5, color: opts.color ?? INK });
  const textRight = (s: string, right: number, yy: number, opts: { font?: PDFFont; size?: number; color?: RGB } = {}) => {
    const f = opts.font ?? regular;
    const size = opts.size ?? 9.5;
    text(s, right - f.widthOfTextAtSize(s, size), yy, opts);
  };

  // Accent bar
  page.drawRectangle({ x: 0, y: PAGE_H - 6, width: PAGE_W, height: 6, color: accent });

  // ---------- Header ----------
  const headerTop = y;
  let leftBottom = headerTop;
  const logo = profile.logo ? dataUrlToBytes(profile.logo) : null;
  if (logo) {
    try {
      const img = logo.type === "png" ? await pdf.embedPng(logo.bytes) : await pdf.embedJpg(logo.bytes);
      const scale = Math.min(170 / img.width, 64 / img.height, 1);
      const w = img.width * scale;
      const h = img.height * scale;
      page.drawImage(img, { x: M, y: headerTop - h, width: w, height: h });
      leftBottom = headerTop - h - 14;
    } catch {
      // ignore broken logos
    }
  }
  if (leftBottom === headerTop) {
    text(profile.name || "", M, headerTop - 18, { font: bold, size: 18 });
    leftBottom = headerTop - 34;
  }

  textRight(isQuote ? "QUOTE" : "INVOICE", PAGE_W - M, headerTop - 20, { font: bold, size: 24, color: accent });
  textRight(doc.number ?? "Draft", PAGE_W - M, headerTop - 38, { font: medium, size: 11, color: MUTED });

  // Status stamp
  const stamp =
    doc.status === "paid" ? "PAID" : doc.status === "void" ? "VOID" : doc.status === "accepted" ? "ACCEPTED" : null;
  if (stamp) {
    const sw = bold.widthOfTextAtSize(stamp, 10) + 16;
    page.drawRectangle({
      x: PAGE_W - M - sw,
      y: headerTop - 62,
      width: sw,
      height: 18,
      color: mix(accent, 0.85),
      borderColor: accent,
      borderWidth: 0.8,
    });
    text(stamp, PAGE_W - M - sw + 8, headerTop - 56.5, { font: bold, size: 10, color: accent });
  }

  y = Math.min(leftBottom, headerTop - 70);

  // ---------- From / Bill to / Meta ----------
  const colW = (PAGE_W - 2 * M) / 3;
  const block = (label: string, lines: string[], x: number, startY: number, width: number) => {
    let yy = startY;
    text(label.toUpperCase(), x, yy, { font: bold, size: 7.5, color: MUTED });
    yy -= 14;
    lines.forEach((l, i) => {
      for (const w of wrap(l, i === 0 ? medium : regular, 9.5, width - 10)) {
        text(w, x, yy, { font: i === 0 ? medium : regular });
        yy -= 13;
      }
    });
    return yy;
  };

  const fromLines = [
    profile.name,
    ...(profile.address ? profile.address.split("\n") : []),
    profile.email,
    profile.phone,
    profile.website,
    profile.company_number ? `Company no. ${profile.company_number}` : null,
    profile.tax_number ? `VAT no. ${profile.tax_number}` : null,
  ].filter((s): s is string => !!s && !!s.trim());

  const toLines = client
    ? [
        client.name,
        client.contact_name && client.contact_name !== client.name ? client.contact_name : null,
        ...(client.address ? client.address.split("\n") : []),
        client.email,
        client.tax_number ? `VAT no. ${client.tax_number}` : null,
      ].filter((s): s is string => !!s && !!s.trim())
    : ["—"];

  const yFrom = block("From", fromLines, M, y, colW);
  const yTo = block(isQuote ? "Prepared for" : "Bill to", toLines, M + colW, y, colW);

  // meta
  const meta: [string, string][] = [
    [isQuote ? "Quote no." : "Invoice no.", doc.number ?? "Draft"],
    ["Issue date", formatDate(doc.issue_date)],
  ];
  if (doc.due_date) meta.push([isQuote ? "Valid until" : "Due date", formatDate(doc.due_date)]);
  const balance = Math.max(0, (Number(doc.total) || 0) - (Number(doc.amount_paid) || 0));
  if (!isQuote) meta.push(["Amount due", formatMoney(doc.status === "void" ? 0 : balance, doc.currency)]);
  let yMeta = y;
  for (const [k, v] of meta) {
    text(k, M + 2 * colW, yMeta, { size: 8.5, color: MUTED });
    textRight(v, PAGE_W - M, yMeta, { font: medium, size: 9.5 });
    yMeta -= 15;
  }

  y = Math.min(yFrom, yTo, yMeta) - 18;

  // ---------- Line items ----------
  const showDisc = hasDiscounts(doc.lines);
  const showTax = hasTax(doc.lines);
  const right = PAGE_W - M;
  const cols = {
    amount: right,
    tax: right - 80,
    disc: right - 80 - (showTax ? 50 : 0),
    price: right - 80 - (showTax ? 50 : 0) - (showDisc ? 50 : 0),
    qty: right - 80 - (showTax ? 50 : 0) - (showDisc ? 50 : 0) - 80,
  };
  const descWidth = cols.qty - 60 - M;

  const drawTableHeader = () => {
    page.drawRectangle({ x: M, y: y - 8, width: PAGE_W - 2 * M, height: 24, color: mix(accent, 0.9) });
    const hy = y;
    const o = { font: bold, size: 8, color: INK };
    text("DESCRIPTION", M + 8, hy, o);
    textRight("QTY", cols.qty, hy, o);
    textRight("PRICE", cols.price, hy, o);
    if (showDisc) textRight("DISC.", cols.disc, hy, o);
    if (showTax) textRight("TAX", cols.tax, hy, o);
    textRight("AMOUNT", cols.amount - 8, hy, o);
    y -= 28;
  };

  const newPage = () => {
    page = pdf.addPage([PAGE_W, PAGE_H]);
    pages.push(page);
    page.drawRectangle({ x: 0, y: PAGE_H - 6, width: PAGE_W, height: 6, color: accent });
    y = PAGE_H - M;
  };

  const BOTTOM = M + 40;
  drawTableHeader();

  for (const line of doc.lines) {
    const t = lineTotals(line);
    const descLines = wrap(line.description || "", regular, 9.5, descWidth);
    const rowH = Math.max(1, descLines.length) * 13 + 8;
    if (y - rowH < BOTTOM) {
      newPage();
      drawTableHeader();
    }
    const rowTop = y;
    descLines.forEach((dl, i) => text(dl, M + 8, rowTop - i * 13));
    const qty = `${Number(line.quantity) || 0}${line.unit ? ` ${line.unit}` : ""}`;
    textRight(qty, cols.qty, rowTop);
    textRight(formatMoney(line.unit_price, doc.currency), cols.price, rowTop);
    if (showDisc) textRight(line.discount_pct ? `${Number(line.discount_pct)}%` : "–", cols.disc, rowTop);
    if (showTax) textRight(line.tax_rate ? `${Number(line.tax_rate)}%` : "–", cols.tax, rowTop);
    textRight(formatMoney(t.net, doc.currency), cols.amount - 8, rowTop, { font: medium });
    y -= rowH;
    page.drawLine({ start: { x: M, y: y + 8 }, end: { x: right, y: y + 8 }, thickness: 0.5, color: RULE });
    y -= 6;
  }

  // ---------- Totals ----------
  const totals = documentTotals(doc.lines);
  const totalRows: [string, string, boolean?][] = [["Subtotal", formatMoney(totals.subtotal, doc.currency)]];
  if (totals.discount_total > 0) totalRows.push(["Discount", `−${formatMoney(totals.discount_total, doc.currency)}`]);
  for (const tb of totals.taxBreakdown) totalRows.push([`Tax (${tb.rate}%)`, formatMoney(tb.tax, doc.currency)]);
  totalRows.push(["Total", formatMoney(totals.total, doc.currency), true]);
  const paidTotal = Number(doc.amount_paid) || 0;
  if (!isQuote && paidTotal > 0) {
    totalRows.push(["Paid", `−${formatMoney(paidTotal, doc.currency)}`]);
    totalRows.push(["Balance due", formatMoney(balance, doc.currency), true]);
  }

  const needed = totalRows.length * 18 + 20;
  if (y - needed < BOTTOM) newPage();
  y -= 6;
  const labelX = right - 200;
  for (const [label, value, strong] of totalRows) {
    if (strong) {
      page.drawRectangle({ x: labelX - 10, y: y - 6, width: right - labelX + 10, height: 22, color: mix(accent, 0.9) });
      text(label, labelX, y, { font: bold, size: 10.5 });
      textRight(value, right - 8, y, { font: bold, size: 10.5 });
      y -= 26;
    } else {
      text(label, labelX, y, { color: MUTED });
      textRight(value, right - 8, y, { font: medium });
      y -= 18;
    }
  }

  // Payments received
  if (!isQuote && payments.length) {
    y -= 6;
    if (y - (payments.length * 13 + 20) < BOTTOM) newPage();
    text("PAYMENTS RECEIVED", M, y, { font: bold, size: 7.5, color: MUTED });
    y -= 14;
    for (const p of payments.sort((a, b) => a.paid_on.localeCompare(b.paid_on))) {
      text(`${formatDate(p.paid_on)}  ·  ${p.method || "Payment"}${p.reference ? `  ·  ${p.reference}` : ""}`, M, y, {
        size: 9,
      });
      textRight(formatMoney(p.amount, doc.currency), M + 300, y, { size: 9 });
      y -= 13;
    }
  }

  // ---------- Notes & payment details ----------
  const sections: [string, string][] = [];
  if (doc.notes?.trim()) sections.push(["Notes", doc.notes]);
  if (!isQuote && profile.bank_details?.trim()) sections.push(["Payment details", profile.bank_details]);
  for (const [label, body] of sections) {
    const lines = wrap(body, regular, 9.5, PAGE_W - 2 * M);
    y -= 12;
    if (y - (lines.length * 13 + 16) < BOTTOM) newPage();
    text(label.toUpperCase(), M, y, { font: bold, size: 7.5, color: MUTED });
    y -= 14;
    for (const l of lines) {
      if (y < BOTTOM) newPage();
      text(l, M, y);
      y -= 13;
    }
  }

  // ---------- Footer on every page ----------
  const footer = (doc.footer ?? profile.default_footer ?? "").trim();
  pages.forEach((p, i) => {
    p.drawLine({ start: { x: M, y: M + 18 }, end: { x: PAGE_W - M, y: M + 18 }, thickness: 0.5, color: RULE });
    if (footer) {
      const fl = wrap(footer, regular, 7.5, PAGE_W - 2 * M - 60)[0] ?? "";
      p.drawText(fl, { x: M, y: M + 4, font: regular, size: 7.5, color: MUTED });
    }
    const pn = `Page ${i + 1} of ${pages.length}`;
    p.drawText(pn, {
      x: PAGE_W - M - regular.widthOfTextAtSize(pn, 7.5),
      y: M + 4,
      font: regular,
      size: 7.5,
      color: MUTED,
    });
  });

  return await pdf.save();
}

export function pdfFileName(doc: InvoiceDocument) {
  return `${doc.kind === "quote" ? "Quote" : "Invoice"}-${doc.number ?? "draft"}.pdf`;
}
