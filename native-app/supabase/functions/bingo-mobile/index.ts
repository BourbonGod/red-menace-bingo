import { createClient } from "npm:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL")!;
const SECRET_NAMES = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
const secret = Deno.env.get(SECRET_NAMES.default) || SECRET_NAMES.default;
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return reply({ error: "POST required." }, 405);
  try {
    if (!secret) throw new Error("Server key is not configured.");
    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) return reply({ error: "Sign in required." }, 401);
    const token = authorization.slice(7);
    const admin = createClient(URL, secret, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return reply({ error: "Your session expired. Sign in again." }, 401);
    const userId = authData.user.id;
    const body = await req.json();
    const action = String(body.action || "");
    const roomCode = String(body.room_code || "").trim().toUpperCase();

    if (["rooms_list", "player_stats", "leaderboard_stats"].includes(action)) {
      if (action === "rooms_list") {
        const { data: rooms, error } = await admin.from("bingo_rooms")
          .select("id,room_code,created_at").eq("is_open", true).order("created_at", { ascending: false }).limit(20);
        if (error) throw error;
        const ids = (rooms || []).map((r) => r.id);
        const { data: players, error: playersError } = ids.length
          ? await admin.from("bingo_room_players").select("room_id").in("room_id", ids)
              .gte("last_seen", new Date(Date.now() - 300000).toISOString())
          : { data: [], error: null };
        if (playersError) throw playersError;
        return reply({ rooms: (rooms || []).map((r) => ({ ...r, player_count: (players || []).filter((p) => p.room_id === r.id).length })) });
      }
      if (action === "player_stats") {
        const [{ data: profile, error: profileError }, { data: score, error: scoreError }, { data: achievements, error: achievementError }] = await Promise.all([
          admin.from("bingo_profiles").select("username,avatar_id,username_changed_at").eq("user_id", userId).maybeSingle(),
          admin.from("bingo_player_scores").select("wins,points,completed_games").eq("user_id", userId).maybeSingle(),
          admin.from("bingo_player_achievements").select("achievement_key,unlocked_at").eq("user_id", userId),
        ]);
        if (profileError || scoreError || achievementError) throw profileError || scoreError || achievementError;
        return reply({ ...(score || { wins: 0, points: 0, completed_games: 0 }), profile, achievements: achievements || [] });
      }
      const category = String(body.category || "wins");
      if (!["wins", "points", "monthly", "all_time"].includes(category)) return reply({ error: "Unknown leaderboard." }, 400);
      const { data: profiles, error: profilesError } = await admin.from("bingo_profiles").select("user_id,username").limit(2000);
      if (profilesError) throw profilesError;
      const currentMonth = new Date(); currentMonth.setDate(1); currentMonth.setHours(0, 0, 0, 0);
      const { data: scores, error: scoreError } = await admin.from("bingo_player_scores").select("user_id,wins,points,completed_games");
      if (scoreError) throw scoreError;
      const { data: events, error: eventError } = await admin.from("bingo_score_events")
        .select("user_id,event_type,points,created_at").gte("created_at", currentMonth.toISOString());
      if (eventError) throw eventError;
      const profileById = new Map((profiles || []).map((p) => [p.user_id, p.username]));
      const scoreById = new Map((scores || []).map((s) => [s.user_id, s]));
      const monthly = new Map<string, { wins: number; points: number; completed_games: number }>();
      for (const e of events || []) {
        const row = monthly.get(e.user_id) || { wins: 0, points: 0, completed_games: 0 };
        row.points += Number(e.points);
        if (e.event_type === "verified_win") row.wins++;
        if (e.event_type === "completed_game") row.completed_games++;
        monthly.set(e.user_id, row);
      }
      const rows = (profiles || []).map((profile) => {
        const score = scoreById.get(profile.user_id) || { wins: 0, points: 0, completed_games: 0 };
        const month = monthly.get(profile.user_id) || { wins: 0, points: 0, completed_games: 0 };
        return { username: profile.username, wins: category === "monthly" ? month.wins : score.wins,
          points: category === "monthly" ? month.points : score.points,
          completed_games: category === "monthly" ? month.completed_games : score.completed_games };
      }).sort((a, b) => (category === "wins" ? b.wins - a.wins : b.points - a.points) || a.username.localeCompare(b.username)).slice(0, 50);
      return reply({ rows, period: category === "monthly" ? "Current calendar month" : "Lifetime totals" });
    }

    if (action === "avatar_update") {
      const avatarId = String(body.avatar_id || "");
      const basicAvatars = new Set(["mascot-basic", "mascot-shadow", "mascot-scarlet"]);
      if (!basicAvatars.has(avatarId) && avatarId !== "mascot-victory") return reply({ error: "That avatar isn’t available." }, 400);
      if (avatarId === "mascot-victory") {
        const { data: earned, error } = await admin.from("bingo_player_achievements").select("achievement_key")
          .eq("user_id", userId).eq("achievement_key", "first_verified_win").maybeSingle();
        if (error) throw error;
        if (!earned) return reply({ error: "Unlock this avatar by earning its achievement." }, 403);
      }
      const { data, error } = await admin.from("bingo_profiles").update({ avatar_id: avatarId }).eq("user_id", userId)
        .select("avatar_id").single();
      if (error) throw error;
      return reply(data);
    }

    if (action === "profile_update") {
      const username = String(body.username || "").trim().replace(/\s+/g, " ");
      if (username.length < 1 || username.length > 24) return reply({ error: "Username must be 1–24 characters." }, 400);
      const { data, error } = await admin.from("bingo_profiles").upsert({ user_id: userId, username }, { onConflict: "user_id" })
        .select("username,avatar_id,username_changed_at").single();
      if (error) return reply({ error: error.message }, 400);
      return reply(data);
    }

    if (action === "report_player") {
      const targetName = String(body.target || "").trim().replace(/\s+/g, " ");
      if (!targetName || targetName.length > 24) return reply({ error: "Enter the player’s username." }, 400);
      const { data: target, error: targetError } = await admin.from("bingo_profiles").select("user_id")
        .ilike("username", targetName).limit(2);
      if (targetError) throw targetError;
      if (!target?.length) return reply({ error: "We couldn’t find that player." }, 404);
      if (target.length > 1) return reply({ error: "That name matches more than one player. Please use a more specific name." }, 409);
      let roomId: string | null = null;
      if (roomCode) {
        const { data: room, error } = await admin.from("bingo_rooms").select("id").eq("room_code", roomCode).maybeSingle();
        if (error) throw error;
        roomId = room?.id || null;
      }
      if (target[0].user_id === userId) return reply({ error: "You can’t report your own account." }, 400);
      const reason = ["harassment", "cheating", "other"].includes(body.reason) ? body.reason : "other";
      const { error } = await admin.from("bingo_player_reports").insert({ reporter_id: userId, target_user_id: target[0].user_id,
        room_id: roomId, reason, details: String(body.details || "").slice(0, 600) });
      if (error) throw error;
      return reply({ ok: true });
    }

    if (["block_player", "unblock_player", "block_list"].includes(action)) {
      if (action === "block_list") {
        const { data, error } = await admin.from("bingo_player_blocks").select("blocked_user_id").eq("user_id", userId);
        if (error) throw error;
        return reply({ blocks: (data || []).map((x) => ({ user_id: x.blocked_user_id })) });
      }
      const targetId = String(body.target_user_id || "");
      if (!targetId || targetId === userId) return reply({ error: "Choose another player." }, 400);
      const result = action === "block_player"
        ? await admin.from("bingo_player_blocks").upsert({ user_id: userId, blocked_user_id: targetId }, { onConflict: "user_id,blocked_user_id" })
        : await admin.from("bingo_player_blocks").delete().eq("user_id", userId).eq("blocked_user_id", targetId);
      if (result.error) throw result.error;
      return reply({ ok: true });
    }

    if (action === "submit_appeal") {
      if (!roomCode) return reply({ error: "Enter the room code." }, 400);
      const { data: room, error: roomError } = await admin.from("bingo_rooms").select("id").eq("room_code", roomCode).maybeSingle();
      if (roomError || !room) return reply({ error: "Room not found." }, 404);
      const { error } = await admin.from("bingo_moderation_appeals").upsert({ room_id: room.id, user_id: userId,
        appeal: String(body.appeal || "").trim().slice(0, 600) }, { onConflict: "room_id,user_id" });
      if (error) throw error;
      return reply({ ok: true });
    }

    if (["participation_join", "participation_mark", "round_status", "complete_game"].includes(action)) {
      const roomId = String(body.room_id || "");
      const { data: room, error: roomError } = await admin.from("bingo_rooms").select("id,round_id")
        .eq("id", roomId).maybeSingle();
      if (roomError || !room) return reply({ error: "Room not found." }, 404);
      const { data: round, error: roundError } = await admin.from("bingo_mobile_rounds").select("round_id,first_mark_at,ended_at")
        .eq("room_id", roomId).eq("round_id", room.round_id).maybeSingle();
      if (roundError) throw roundError;
      if (!round) return reply({ error: "Round is not ready." }, 409);
      if (action === "round_status") return reply({ round_id: round.round_id, ended_at: round.ended_at });
      if (action === "participation_join") {
        const { data: existing, error: existingError } = await admin.from("bingo_mobile_participants").select("user_id")
          .eq("room_id", roomId).eq("round_id", round.round_id).eq("user_id", userId).maybeSingle();
        if (existingError) throw existingError;
        if (existing) return reply({ ok: true, eligible: true });
        const { data: setting, error: settingError } = await admin.from("bingo_game_settings").select("minimum_players")
          .eq("singleton", true).single();
        if (settingError) throw settingError;
        const { count, error: countError } = await admin.from("bingo_room_players").select("user_id", { count: "exact", head: true })
          .eq("room_id", roomId).gte("last_seen", new Date(Date.now() - 300000).toISOString());
        if (countError) throw countError;
        const eligible = !round.first_mark_at;
        const { error } = await admin.from("bingo_mobile_participants").insert({ room_id: roomId, round_id: round.round_id,
          user_id: userId, eligible_at_start: eligible });
        if (error) throw error;
        return reply({ ok: true, eligible });
      }
      if (action === "participation_mark") {
        const { data: member, error: memberError } = await admin.from("bingo_room_players").select("user_id")
          .eq("room_id", roomId).eq("user_id", userId).maybeSingle();
        if (memberError || !member) return reply({ error: "You are no longer in that room." }, 403);
        const now = new Date().toISOString();
        const { error: roundUpdateError } = await admin.from("bingo_mobile_rounds").update({ first_mark_at: round.first_mark_at || now })
          .eq("room_id", roomId).eq("round_id", round.round_id).is("first_mark_at", round.first_mark_at);
        if (roundUpdateError) throw roundUpdateError;
        const { error } = await admin.from("bingo_mobile_participants").update({ marked_at: now })
          .eq("room_id", roomId).eq("round_id", round.round_id).eq("user_id", userId).is("forfeited_at", null);
        if (error) throw error;
        return reply({ ok: true });
      }
      if (action === "complete_game") {
        const { data, error } = await admin.rpc("finalize_bingo_mobile_round", { p_room_id: roomId,
          p_round_id: round.round_id, p_ended_by: userId });
        if (error) throw error;
        const { data: events, error: eventsError } = await admin.from("bingo_score_events").select("points")
          .eq("user_id", userId).eq("round_id", round.round_id);
        if (eventsError) throw eventsError;
        return reply({ ...data, points_awarded: (events || []).reduce((sum, e) => sum + Number(e.points), 0) });
      }
    }
    return reply({ error: "Unknown action." }, 400);
  } catch (error) {
    console.error("bingo-mobile", error);
    return reply({ error: error instanceof Error ? error.message : "Unexpected server error." }, 500);
  }
});

