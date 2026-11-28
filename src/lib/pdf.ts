import { renderDocumentPdf, pdfFileName, type PdfFonts } from "@shared/pdf.ts";
import type { BusinessProfile, Client, InvoiceDocument, Payment } from "@shared/types.ts";
import { saveFile } from "./platform";

let fonts: Promise<PdfFonts> | null = null;
function loadFonts() {
  if (!fonts) {
    const get = (n: string) => fetch(`/fonts/${n}`).then((r) => r.arrayBuffer());
    fonts = Promise.all([get("Poppins-Regular.ttf"), get("Poppins-Medium.ttf"), get("Poppins-SemiBold.ttf")]).then(
      ([regular, medium, semibold]) => ({ regular, medium, semibold }),
    );
    fonts.catch(() => (fonts = null));
  }
  return fonts;
}

export interface PdfParts {
  doc: InvoiceDocument;
  profile: BusinessProfile;
  client: Client | null;
  payments?: Payment[];
}

export async function buildPdf(parts: PdfParts) {
  return renderDocumentPdf({ ...parts, fonts: await loadFonts() });
}

export async function downloadPdf(parts: PdfParts) {
  const bytes = await buildPdf(parts);
  return saveFile(pdfFileName(parts.doc), bytes, "application/pdf");
}

export async function pdfObjectUrl(parts: PdfParts) {
  const bytes = await buildPdf(parts);
  return URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
}
