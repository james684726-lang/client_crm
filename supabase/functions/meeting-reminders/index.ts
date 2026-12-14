// Sends a push notification about 30 minutes before each booked meeting.
// Called every minute by pg_cron (header x-cron-secret), or by a signed-in user
// with {"test":true,"endpoint":"..."} to send a test notification to one device.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import webpush from "npm:web-push@3.6.7";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, content-type, x-cron-secret, apikey, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

function tzOffset(t: number, tz: string) {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(t));
  const g = (k: string) => +(p.find((x) => x.type === k)?.value || 0);
  return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")) - t;
}
function zEpoch(date: string, time: string, tz: string) {
  const [y, m, d] = date.split("-").map(Number), [h, mi] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi);
  let t = guess - tzOffset(guess, tz);
  const o2 = tzOffset(t, tz);
  if (guess - o2 !== t) t = guess - o2;
  return t;
}
// deno-lint-ignore no-explicit-any
const meetAt = (c: any, tz: string): number | null => {
  if (c.meetStart) { const t = Date.parse(c.meetStart); if (!isNaN(t)) return t; }
  if (c.meetDate && c.meetTime) return zEpoch(c.meetDate, c.meetTime, tz);
  return null;
};
// deno-lint-ignore no-explicit-any
const isVer = (c: any) => c.gmb !== false && c.type === "verified";
// deno-lint-ignore no-explicit-any
const guessPurpose = (s: string) => { const x = String(s || "").toLowerCase(); return /web ?site|site|domain|landing/.test(x) ? "Website" : /verif|gmb|google (business )?profile|video/.test(x) ? "Google profile verification" : /upsell|offer|package|upgrade/.test(x) ? "Upsell" : /report/.test(x) ? "Report review" : ""; };
// deno-lint-ignore no-explicit-any
export const purposeOf = (c: any) => c.meetPurpose || guessPurpose(c.meetAgenda) || guessPurpose(c.meetNext) || (c.gmb === false ? "Website meeting" : isVer(c) ? (c.finalArrived ? "Final report review meeting" : "Report meeting") : "Profile verification meeting");
// deno-lint-ignore no-explicit-any
const agendaShort = (c: any) => { const s = String(c.meetAgenda || c.meetNext || "").replace(/\s+/g, " ").trim(); return s.length > 110 ? s.slice(0, 107) + "…" : s; };

async function secret(name: string) {
  const { data } = await sb.from("app_secrets").select("value").eq("name", name).maybeSingle();
  return data?.value as string | undefined;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const [pub, priv, cron] = await Promise.all([secret("vapid_public"), secret("vapid_private"), secret("cron_secret")]);
  if (!pub || !priv) return json({ error: "push keys missing" }, 500);
  webpush.setVapidDetails("mailto:discoverymeetingcall@gmail.com", pub, priv);
  // deno-lint-ignore no-explicit-any
  let body: any = {};
  try { body = await req.json(); } catch (_) { /* empty body */ }

  const { data: subRows } = await sb.from("docs").select("id,data").eq("col", "push");
  const subs = (subRows || []).filter((r) => r.data?.sub?.endpoint);
  // deno-lint-ignore no-explicit-any
  const send = async (rows: any[], payload: unknown) => {
    let ok = 0;
    for (const r of rows) {
      try { await webpush.sendNotification(r.data.sub, JSON.stringify(payload), { TTL: 1800, urgency: "high" }); ok++; }
      catch (e) {
        // deno-lint-ignore no-explicit-any
        const code = (e as any)?.statusCode;
        if (code === 404 || code === 410) await sb.from("docs").delete().eq("col", "push").eq("id", r.id);
      }
    }
    return ok;
  };

  // Test notification from a signed-in user
  if (body.test) {
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await sb.auth.getUser(token);
    if (!u?.user) return json({ error: "sign in first" }, 401);
    const rows = subs.filter((r) => r.data.sub.endpoint === body.endpoint);
    const n = await send(rows, { title: "Reminders are on", body: "You will get a notification 30 minutes before each meeting.", tag: "cd-test", url: "/" });
    return json({ sent: n });
  }

  if (!cron || req.headers.get("x-cron-secret") !== cron) return json({ error: "not allowed" }, 401);

  const { data: calRow } = await sb.from("docs").select("data").eq("col", "settings").eq("id", "calendar").maybeSingle();
  const tz = calRow?.data?.tz || "Asia/Karachi";
  const { data: rows } = await sb.from("docs").select("id,data").eq("col", "clients");
  const now = Date.now(), win = 31 * 60 * 1000;
  const due = (rows || []).map((r) => ({ id: r.id, c: r.data || {} }))
    .filter(({ c }) => c.meetStatus === "scheduled" && (!c.acct || c.acct === "active"))
    .map((x) => ({ ...x, at: meetAt(x.c, tz) }))
    .filter((x) => x.at && x.at > now && x.at - now <= win);

  let sent = 0;
  for (const x of due) {
    const key = `${x.id}_${x.at}`;
    const { data: done } = await sb.from("docs").select("id").eq("col", "pushsent").eq("id", key).maybeSingle();
    if (done) continue;
    const c = x.c, mins = Math.max(1, Math.round((x.at! - now) / 60000));
    const time = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date(x.at!));
    const biz = c.clientName && c.name ? `${c.clientNo ? "#" + c.clientNo + " " : ""}${c.name}` : "";
    const ag = agendaShort(c);
    const payload = {
      title: `Meeting in ${mins} min: ${c.clientName || c.name || "Client"}`,
      body: `Purpose: ${purposeOf(c)} · ${time}${c.meetDur ? " · " + c.meetDur + " min" : ""}${ag ? "\n" + ag : ""}${biz ? "\n" + biz : ""}`,
      tag: `meet-${key}`, url: `/#remind-${x.id}`, meet: c.meetLink || "",
    };
    sent += await send(subs, payload);
    await sb.from("docs").upsert({ col: "pushsent", id: key, data: { at: Date.now(), clientId: x.id }, updated_at: new Date().toISOString() });
  }
  // keep the sent log small
  await sb.from("docs").delete().eq("col", "pushsent").lt("updated_at", new Date(now - 3 * 864e5).toISOString());
  return json({ due: due.length, sent, subs: subs.length });
});
