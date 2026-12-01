import { createClient } from "npm:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL")!;
const PUBS = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}");
const SECRETS = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
const publishable = Deno.env.get(PUBS.default) || PUBS.default;
const secret = Deno.env.get(SECRETS.default) || SECRETS.default;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};
const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: cors });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "POST required." }, 405);

  try {
    if (!URL || !publishable || !secret) throw new Error("Server configuration is incomplete.");
    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) return reply({ error: "Sign in required." }, 401);

    const userClient = createClient(URL, publishable, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const token = authorization.slice(7);
    const { data: authData, error: authError } = await userClient.auth.getUser(token);
    if (authError || !authData.user) return reply({ error: "Your session is not valid." }, 401);

    const role = authData.user.app_metadata?.dashboard_role;
    if (!["owner", "admin"].includes(role)) {
      return reply({ error: "Dashboard access is not assigned to this account." }, 403);
    }

    const body = await req.json();
    if (body.action !== "overview") return reply({ error: "Unsupported dashboard action." }, 400);
    const admin = createClient(URL, secret, { auth: { persistSession: false, autoRefreshToken: false } });
    const activeSince = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    const results = await Promise.all([
      admin.from("bingo_profiles").select("user_id", { count: "exact", head: true }),
      admin.from("bingo_rooms").select("id", { count: "exact", head: true }).eq("is_open", true),
      admin.from("bingo_room_players").select("user_id", { count: "exact", head: true }).gte("last_seen", activeSince),
      admin.from("bingo_wins").select("id", { count: "exact", head: true }),
      admin.from("bingo_room_messages").select("id", { count: "exact", head: true }),
      admin.from("bingo_anti_cheat_logs").select("id", { count: "exact", head: true }),
      admin.from("bingo_daily_progress").select("user_id", { count: "exact", head: true }),
      admin.from("bingo_anti_cheat_logs").select("id,event_type,created_at").order("created_at", { ascending: false }).limit(8)
    ]);
    const failed = results.find(result => result.error);
    if (failed?.error) {
      console.error("Admin overview query failed:", failed.error.message);
      return reply({ error: "Dashboard data could not be loaded." }, 503);
    }

    return reply({
      asOf: new Date().toISOString(),
      metrics: {
        profiles: results[0].count ?? 0,
        openRooms: results[1].count ?? 0,
        activePlayers: results[2].count ?? 0,
        wins: results[3].count ?? 0,
        messages: results[4].count ?? 0,
        antiCheat: results[5].count ?? 0,
        dailyCards: results[6].count ?? 0
      },
      recentEvents: results[7].data ?? []
    });
  } catch (error) {
    console.error("Admin dashboard request failed:", error);
    return reply({ error: "Dashboard request could not be completed." }, 500);
  }
});

