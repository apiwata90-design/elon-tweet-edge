// Edge Function "trades" — personal trade log for the web section #history.
// Called from the browser: POST { secret, action: "list" | "add" | "delete", trade?, id?, from?, to? }
// secret is checked against Vault 'trades_secret' (public.trades_auth) — the table my_trades has no anon access.
import { json, sb } from "../_shared/common.ts";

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
const DAY = 86_400_000;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return reply({ ok: false, error: "POST only" }, 405);
  // deno-lint-ignore no-explicit-any
  const body: any = await req.json().catch(() => ({}));
  const { data: ok, error: ae } = await sb.rpc("trades_auth", { p: String(body?.secret ?? "") });
  if (ae || ok !== true) return reply({ ok: false, error: "unauthorized" }, 401);
  try {
    if (body.action === "list") {
      const from = Date.parse(body.from) || Date.now() - 30 * DAY, to = Date.parse(body.to) || Date.now() + DAY;
      const { data, error } = await sb.from("my_trades").select("id,ts,market_slug,bucket,side,action,price,shares,note")
        .gte("ts", new Date(from).toISOString()).lt("ts", new Date(to).toISOString()).order("ts").limit(1000);
      if (error) throw error;
      return reply({ ok: true, trades: data });
    }
    if (body.action === "add") {
      const t = body.trade ?? {}, ts = Date.parse(t.ts), price = Number(t.price), shares = Number(t.shares);
      const str = (v: unknown, n: number) => typeof v === "string" && v.trim().length > 0 && v.length <= n;
      if (!(Math.abs(ts - Date.now()) < 400 * DAY)) return reply({ ok: false, error: "bad ts" }, 400);
      if (!str(t.market_slug, 200) || !str(t.bucket, 40)) return reply({ ok: false, error: "bad market/bucket" }, 400);
      if (!["yes", "no"].includes(t.side) || !["buy", "sell"].includes(t.action)) return reply({ ok: false, error: "bad side/action" }, 400);
      if (!(price > 0 && price < 1) || !(shares > 0 && shares <= 1e6)) return reply({ ok: false, error: "bad price/shares" }, 400);
      const row = {
        ts: new Date(ts).toISOString(), market_slug: t.market_slug.trim(), bucket: t.bucket.trim(), side: t.side, action: t.action,
        price, shares, note: typeof t.note === "string" ? t.note.slice(0, 300) : null,
      };
      const { data, error } = await sb.from("my_trades").insert(row).select("id").single();
      if (error) throw error;
      return reply({ ok: true, id: data.id });
    }
    if (body.action === "delete") {
      const id = Number(body.id);
      if (!Number.isInteger(id)) return reply({ ok: false, error: "bad id" }, 400);
      const { error } = await sb.from("my_trades").delete().eq("id", id);
      if (error) throw error;
      return reply({ ok: true });
    }
    return reply({ ok: false, error: "unknown action" }, 400);
  } catch (e) {
    console.error(e);
    return reply({ ok: false, error: String(e) }, 500);
  }
});
