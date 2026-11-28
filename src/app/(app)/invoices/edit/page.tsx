"use client";

import { DocumentEditor } from "@/components/DocumentEditor";
import { EditRoute } from "@/components/EditRoute";

export default function Page() {
  return <EditRoute render={(id) => <DocumentEditor key={id ?? "new"} kind="invoice" id={id} />} />;
}
