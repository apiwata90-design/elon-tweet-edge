// Edge Function "labels" — owner labels for topic accuracy (web: labeling mode in the topic panel).
// Called from the browser: POST { secret, action: "next" | "save", post_id?, label? }
// secret is checked against Vault 'trades_secret' (same passphrase as the trade log). Writes post_labels with service_role.
import { json, sb } from "../_shared/common.ts";
import { TOPICS } from "../_shared/topic.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
};
const reply = (o: unknown, status = 200) => {
  const r = json(o, status);
  for (const [k, v] of Object.entries(CORS)) r.headers.set(k, v);
  return r;
};

async function next() {
  const [{ data, error }, { count }] = await Promise.all([
    sb.rpc("label_next"),
    sb.from("post_labels").select("post_id", { count: "exact", head: true }),
  ]);
  if (error) throw error;
  return { post: data?.[0] ?? null, labeled: count ?? 0 };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return reply({ ok: false, error: "POST only" }, 405);
  // deno-lint-ignore no-explicit-any
  const body: any = await req.json().catch(() => ({}));
  const { data: ok, error: ae } = await sb.rpc("trades_auth", { p: String(body?.secret ?? "") });
  if (ae || ok !== true) return reply({ ok: false, error: "unauthorized" }, 401);
  try {
    if (body.action === "save") {
      const id = String(body.post_id ?? ""), label = String(body.label ?? "");
      if (!id || id.length > 64) return reply({ ok: false, error: "bad post_id" }, 400);
      if (!(TOPICS as readonly string[]).includes(label)) return reply({ ok: false, error: "bad label" }, 400);
      const { error } = await sb.from("post_labels").upsert({ post_id: id, label, labeled_at: new Date().toISOString() }, { onConflict: "post_id" });
      if (error) throw error;
      return reply({ ok: true, ...(await next()) });
    }
    if (body.action === "next") return reply({ ok: true, ...(await next()) });
    return reply({ ok: false, error: "unknown action" }, 400);
  } catch (e) {
    console.error(e);
    return reply({ ok: false, error: String(e) }, 500);
  }
});
