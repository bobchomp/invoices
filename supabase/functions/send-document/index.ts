// POST /functions/v1/send-document
// Body: { document_id, type?: "invoice" | "quote" | "reminder", to?, cc?, subject?, message?, attach_pdf? }
// Auth: the signed-in user's access token in the Authorization header.
import { adminClient, corsHeaders, json, sendDocumentEmail } from "../_shared/server.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const admin = adminClient();
    const { data: userData, error: userErr } = await admin.auth.getUser(token);
    if (userErr || !userData?.user) return json({ error: "Not signed in" }, 401);

    const body = await req.json();
    if (!body?.document_id) return json({ error: "document_id is required" }, 400);

    const { data: doc } = await admin
      .from("documents")
      .select("kind")
      .eq("id", body.document_id)
      .eq("user_id", userData.user.id)
      .maybeSingle();
    const type = body.type ?? (doc?.kind === "quote" ? "quote" : "invoice");

    const result = await sendDocumentEmail(admin, {
      documentId: body.document_id,
      userId: userData.user.id,
      type,
      to: Array.isArray(body.to) ? body.to : undefined,
      cc: Array.isArray(body.cc) ? body.cc : undefined,
      subject: body.subject,
      message: body.message,
      attachPdf: typeof body.attach_pdf === "boolean" ? body.attach_pdf : undefined,
    });
    return json({ ok: true, ...result });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
