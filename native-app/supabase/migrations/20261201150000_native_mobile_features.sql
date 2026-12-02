-- Additive mobile features. This migration is committed with the app and is not
-- applied to the live Supabase project by the mobile build.

ALTER TABLE public.bingo_profiles
  ADD COLUMN IF NOT EXISTS username_changed_at timestamptz,
  ADD COLUMN IF NOT EXISTS avatar_id text NOT NULL DEFAULT 'mascot-classic',
  ADD COLUMN IF NOT EXISTS avatar_theme text NOT NULL DEFAULT 'red',
  ADD COLUMN IF NOT EXISTS avatar_changed_at timestamptz;

UPDATE public.bingo_profiles
SET username_changed_at = created_at
WHERE username_changed_at IS NULL;

CREATE OR REPLACE FUNCTION public.enforce_bingo_username_cooldown()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.username_changed_at IS NULL THEN
      NEW.username_changed_at := now();
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.username IS DISTINCT FROM OLD.username THEN
    IF OLD.username_changed_at IS NOT NULL
       AND now() < OLD.username_changed_at + interval '30 days' THEN
      RAISE EXCEPTION 'Username can only be changed every 30 days.'
        USING ERRCODE = 'P0001';
    END IF;
    NEW.username_changed_at := now();
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS bingo_profiles_username_cooldown ON public.bingo_profiles;
CREATE TRIGGER bingo_profiles_username_cooldown
BEFORE INSERT OR UPDATE OF username ON public.bingo_profiles
FOR EACH ROW EXECUTE FUNCTION public.enforce_bingo_username_cooldown();

CREATE OR REPLACE FUNCTION public.enforce_bingo_avatar_cooldown()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.avatar_changed_at IS NULL THEN NEW.avatar_changed_at := now(); END IF;
    RETURN NEW;
  END IF;
  IF NEW.avatar_id IS DISTINCT FROM OLD.avatar_id OR NEW.avatar_theme IS DISTINCT FROM OLD.avatar_theme THEN
    IF OLD.avatar_changed_at IS NOT NULL AND now() < OLD.avatar_changed_at + interval '30 days' THEN
      RAISE EXCEPTION 'Avatar can only be changed every 30 days.' USING ERRCODE = 'P0001';
    END IF;
    NEW.avatar_changed_at := now();
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS bingo_profiles_avatar_cooldown ON public.bingo_profiles;
CREATE TRIGGER bingo_profiles_avatar_cooldown
BEFORE INSERT OR UPDATE OF avatar_id, avatar_theme ON public.bingo_profiles
FOR EACH ROW EXECUTE FUNCTION public.enforce_bingo_avatar_cooldown();

CREATE TABLE IF NOT EXISTS public.bingo_phrases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phrase text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bingo_phrases_phrase_length CHECK (char_length(btrim(phrase)) BETWEEN 1 AND 120)
);
CREATE UNIQUE INDEX IF NOT EXISTS bingo_phrases_phrase_unique
  ON public.bingo_phrases (lower(btrim(phrase)));

INSERT INTO public.bingo_phrases (phrase) VALUES
  ('I''m not feeling it'), ('You whore'), ('Make it make sense'), ('Carriers'),
  ('I wanna go home'), ('*Flips someone off*'), ('I don''t care'),
  ('Put an empty carrier on the box line*'), ('Hurry up Tammy'),
  ('It won''t even run'), ('You know what I mean'), ('Flips the machine off*'),
  ('Seriously?'), ('I''m fine with that'), ('It''s all in the box'),
  ('*runs to bathroom*'), ('double me up')
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.get_or_create_bingo_daily_progress(p_user_id uuid)
RETURNS TABLE(card jsonb, marks integer[], reset_date date)
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  cycle_date date := ((now() AT TIME ZONE 'America/New_York') - interval '18 hours')::date;
  phrase_pool text[];
  shuffled text[] := ARRAY[]::text[];
  new_card jsonb;
  n integer;
BEGIN
  SELECT array_agg(p.phrase ORDER BY random())
    INTO phrase_pool
    FROM public.bingo_phrases p
    WHERE p.is_active;

  IF coalesce(cardinality(phrase_pool), 0) = 0 THEN
    RAISE EXCEPTION 'No active Bingo phrases are configured.';
  END IF;

  FOR n IN 1..24 LOOP
    shuffled := array_append(
      shuffled,
      phrase_pool[1 + floor(random() * cardinality(phrase_pool))::integer]
    );
  END LOOP;

  SELECT array_agg(v ORDER BY random()) INTO shuffled
  FROM unnest(shuffled) AS phrase_rows(v);

  SELECT jsonb_agg(
    to_jsonb(CASE WHEN g.n = 13 THEN 'FREE SPACE'
      ELSE shuffled[CASE WHEN g.n < 13 THEN g.n ELSE g.n - 1 END] END)
    ORDER BY g.n
  )
  INTO new_card
  FROM generate_series(1, 25) AS g(n);

  INSERT INTO public.bingo_daily_progress AS current_progress
    (user_id, reset_date, card, marks, updated_at)
  VALUES (p_user_id, cycle_date, new_card, ARRAY[12], now())
  ON CONFLICT (user_id) DO UPDATE
    SET reset_date = excluded.reset_date,
        card = excluded.card,
        marks = ARRAY[12],
        updated_at = now()
    WHERE current_progress.reset_date < excluded.reset_date;

  RETURN QUERY
    SELECT d.card, d.marks, d.reset_date
    FROM public.bingo_daily_progress d
    WHERE d.user_id = p_user_id;
END;
$function$;

CREATE TABLE IF NOT EXISTS public.bingo_game_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  minimum_players integer NOT NULL DEFAULT 3 CHECK (minimum_players BETWEEN 2 AND 20),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.bingo_game_settings (singleton, minimum_players)
VALUES (true, 3)
ON CONFLICT (singleton) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.bingo_player_scores (
  user_id uuid PRIMARY KEY REFERENCES public.bingo_profiles(user_id) ON DELETE CASCADE,
  points bigint NOT NULL DEFAULT 0 CHECK (points >= 0),
  wins integer NOT NULL DEFAULT 0 CHECK (wins >= 0),
  completed_games integer NOT NULL DEFAULT 0 CHECK (completed_games >= 0),
  current_win_streak integer NOT NULL DEFAULT 0 CHECK (current_win_streak >= 0),
  best_win_streak integer NOT NULL DEFAULT 0 CHECK (best_win_streak >= 0),
  first_win_reset_date date,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bingo_score_events (
  user_id uuid NOT NULL REFERENCES public.bingo_profiles(user_id) ON DELETE CASCADE,
  event_key text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('verified_win', 'daily_first_win_bonus', 'completed_game')),
  points integer NOT NULL CHECK (points > 0),
  room_id uuid REFERENCES public.bingo_rooms(id) ON DELETE SET NULL,
  round_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, event_key)
);
CREATE INDEX IF NOT EXISTS bingo_score_events_created_at_idx ON public.bingo_score_events (created_at DESC);
CREATE INDEX IF NOT EXISTS bingo_score_events_monthly_idx ON public.bingo_score_events (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.bingo_player_achievements (
  user_id uuid NOT NULL REFERENCES public.bingo_profiles(user_id) ON DELETE CASCADE,
  achievement_key text NOT NULL,
  unlocked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, achievement_key)
);

CREATE TABLE IF NOT EXISTS public.bingo_mobile_rounds (
  room_id uuid NOT NULL REFERENCES public.bingo_rooms(id) ON DELETE CASCADE,
  round_id uuid NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  first_mark_at timestamptz,
  ended_at timestamptz,
  ended_by uuid REFERENCES public.bingo_profiles(user_id) ON DELETE SET NULL,
  PRIMARY KEY (room_id, round_id)
);

CREATE TABLE IF NOT EXISTS public.bingo_mobile_participants (
  room_id uuid NOT NULL,
  round_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.bingo_profiles(user_id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  eligible_at_start boolean NOT NULL,
  marked_at timestamptz,
  forfeited_at timestamptz,
  PRIMARY KEY (room_id, round_id, user_id),
  FOREIGN KEY (room_id, round_id) REFERENCES public.bingo_mobile_rounds(room_id, round_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.bingo_player_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES public.bingo_profiles(user_id) ON DELETE CASCADE,
  target_user_id uuid NOT NULL REFERENCES public.bingo_profiles(user_id) ON DELETE CASCADE,
  room_id uuid REFERENCES public.bingo_rooms(id) ON DELETE SET NULL,
  reason text NOT NULL CHECK (reason IN ('harassment', 'inappropriate_language', 'spam', 'disruptive', 'cheating', 'other')),
  details text NOT NULL DEFAULT '' CHECK (char_length(details) <= 600),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewing', 'resolved', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bingo_player_reports_not_self CHECK (reporter_id <> target_user_id)
);
CREATE INDEX IF NOT EXISTS bingo_player_reports_open_idx ON public.bingo_player_reports (created_at DESC) WHERE status = 'open';

CREATE TABLE IF NOT EXISTS public.bingo_player_blocks (
  user_id uuid NOT NULL REFERENCES public.bingo_profiles(user_id) ON DELETE CASCADE,
  blocked_user_id uuid NOT NULL REFERENCES public.bingo_profiles(user_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, blocked_user_id),
  CONSTRAINT bingo_player_blocks_not_self CHECK (user_id <> blocked_user_id)
);

CREATE TABLE IF NOT EXISTS public.bingo_moderation_appeals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.bingo_profiles(user_id) ON DELETE CASCADE,
  appeal text NOT NULL CHECK (char_length(btrim(appeal)) BETWEEN 1 AND 600),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewing', 'accepted', 'denied')),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (room_id, user_id) REFERENCES public.bingo_room_bans(room_id, user_id) ON DELETE CASCADE,
  UNIQUE (room_id, user_id)
);

ALTER TABLE public.bingo_phrases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bingo_game_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bingo_player_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bingo_score_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bingo_player_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bingo_mobile_rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bingo_mobile_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bingo_player_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bingo_player_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bingo_moderation_appeals ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.bingo_phrases, public.bingo_game_settings, public.bingo_player_scores,
  public.bingo_score_events, public.bingo_player_achievements, public.bingo_mobile_rounds,
  public.bingo_mobile_participants, public.bingo_player_reports, public.bingo_player_blocks,
  public.bingo_moderation_appeals FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.bingo_phrases, public.bingo_game_settings, public.bingo_player_scores,
  public.bingo_score_events, public.bingo_player_achievements, public.bingo_mobile_rounds,
  public.bingo_mobile_participants, public.bingo_player_reports, public.bingo_player_blocks,
  public.bingo_moderation_appeals TO service_role;

CREATE OR REPLACE FUNCTION public.finalize_bingo_mobile_round(
  p_room_id uuid,
  p_round_id uuid,
  p_ended_by uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_ended_at timestamptz;
  v_active_players integer;
  v_minimum_players integer;
  v_cycle_date date := ((now() AT TIME ZONE 'America/New_York') - interval '18 hours')::date;
  v_first_win_date date;
  v_winner record;
  v_participant record;
  v_first_bonus boolean;
  v_awarded integer := 0;
  v_winner_count integer := 0;
BEGIN
  SELECT ended_at INTO v_ended_at
  FROM public.bingo_mobile_rounds
  WHERE room_id = p_room_id AND round_id = p_round_id
  FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('completed', false, 'reason', 'round_not_found'); END IF;
  IF v_ended_at IS NOT NULL THEN RETURN jsonb_build_object('completed', true, 'already_completed', true); END IF;

  SELECT minimum_players INTO v_minimum_players
  FROM public.bingo_game_settings WHERE singleton = true;
  SELECT count(*) INTO v_active_players
  FROM public.bingo_room_players
  WHERE room_id = p_room_id AND last_seen >= now() - interval '5 minutes';

  UPDATE public.bingo_mobile_rounds
  SET ended_at = now(), ended_by = p_ended_by
  WHERE room_id = p_room_id AND round_id = p_round_id;

  IF coalesce(v_active_players, 0) < coalesce(v_minimum_players, 3) THEN
    RETURN jsonb_build_object('completed', true, 'eligible', false, 'reason', 'minimum_players_not_met');
  END IF;

  FOR v_winner IN
    SELECT DISTINCT w.user_id
    FROM public.bingo_wins w
    WHERE w.room_id = p_room_id AND w.round_id = p_round_id
  LOOP
    INSERT INTO public.bingo_player_scores (user_id) VALUES (v_winner.user_id)
      ON CONFLICT (user_id) DO NOTHING;
    INSERT INTO public.bingo_score_events (user_id,event_key,event_type,points,room_id,round_id)
    VALUES (v_winner.user_id,'win:'||p_room_id::text||':'||p_round_id::text,'verified_win',100,p_room_id,p_round_id)
    ON CONFLICT (user_id,event_key) DO NOTHING;
    IF FOUND THEN
      UPDATE public.bingo_player_scores
        SET points = points + 100, wins = wins + 1,
            current_win_streak = current_win_streak + 1,
            best_win_streak = GREATEST(best_win_streak, current_win_streak + 1),
            updated_at = now()
        WHERE user_id = v_winner.user_id;
    END IF;

    SELECT first_win_reset_date INTO v_first_win_date
    FROM public.bingo_player_scores WHERE user_id = v_winner.user_id FOR UPDATE;
    v_first_bonus := v_first_win_date IS DISTINCT FROM v_cycle_date;
    IF v_first_bonus THEN
      INSERT INTO public.bingo_score_events (user_id,event_key,event_type,points,room_id,round_id)
      VALUES (v_winner.user_id,'first-win:'||v_cycle_date::text,'daily_first_win_bonus',25,p_room_id,p_round_id)
      ON CONFLICT (user_id,event_key) DO NOTHING;
      IF FOUND THEN
        UPDATE public.bingo_player_scores SET points = points + 25, first_win_reset_date = v_cycle_date, updated_at = now()
          WHERE user_id = v_winner.user_id;
      ELSE
        v_first_bonus := false;
      END IF;
    END IF;
    INSERT INTO public.bingo_player_achievements (user_id,achievement_key)
    VALUES (v_winner.user_id,'first_verified_win') ON CONFLICT DO NOTHING;
    INSERT INTO public.bingo_player_achievements (user_id,achievement_key)
    SELECT v_winner.user_id, achievement_key FROM public.bingo_player_scores s
      CROSS JOIN (VALUES ('bingo_legend',10),('bingo_champion',50),('on_a_roll',5),('bingo_royalty',1000)) AS rule(achievement_key,target)
    WHERE s.user_id = v_winner.user_id AND
      CASE rule.achievement_key
        WHEN 'bingo_legend' THEN s.wins >= rule.target
        WHEN 'bingo_champion' THEN s.wins >= rule.target
        WHEN 'on_a_roll' THEN s.current_win_streak >= rule.target
        WHEN 'bingo_royalty' THEN s.points >= rule.target
        ELSE false
      END
    ON CONFLICT DO NOTHING;
    v_winner_count := v_winner_count + 1;
    v_awarded := v_awarded + 100 + CASE WHEN v_first_bonus THEN 25 ELSE 0 END;
  END LOOP;

  FOR v_participant IN
    SELECT p.user_id
    FROM public.bingo_mobile_participants p
    JOIN public.bingo_room_players rp ON rp.room_id = p.room_id AND rp.user_id = p.user_id
    WHERE p.room_id = p_room_id AND p.round_id = p_round_id
      AND p.eligible_at_start AND p.marked_at IS NOT NULL AND p.forfeited_at IS NULL
      AND rp.last_seen >= now() - interval '5 minutes'
      AND NOT EXISTS (
        SELECT 1 FROM public.bingo_wins w
        WHERE w.room_id = p.room_id AND w.round_id = p.round_id AND w.user_id = p.user_id
      )
  LOOP
    INSERT INTO public.bingo_score_events (user_id,event_key,event_type,points,room_id,round_id)
    VALUES (v_participant.user_id,'complete:'||p_room_id::text||':'||p_round_id::text,'completed_game',10,p_room_id,p_round_id)
    ON CONFLICT (user_id,event_key) DO NOTHING;
    IF FOUND THEN
      INSERT INTO public.bingo_player_scores (user_id,points,completed_games,updated_at)
      VALUES (v_participant.user_id,10,1,now())
      ON CONFLICT (user_id) DO UPDATE
        SET points = public.bingo_player_scores.points + 10,
            completed_games = public.bingo_player_scores.completed_games + 1,
            current_win_streak = 0,
            updated_at = now();
      UPDATE public.bingo_player_scores SET current_win_streak = 0, updated_at = now()
      WHERE user_id = v_participant.user_id;
      v_awarded := v_awarded + CASE WHEN v_participant.user_id = p_ended_by THEN 10 ELSE 0 END;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('completed', true, 'eligible', true, 'winner_count', v_winner_count, 'points_awarded', v_awarded);
END;
$function$;

REVOKE ALL ON FUNCTION public.finalize_bingo_mobile_round(uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_bingo_mobile_round(uuid,uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.sync_bingo_mobile_round()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.bingo_mobile_rounds (room_id,round_id,started_at)
    VALUES (NEW.id,NEW.round_id,now()) ON CONFLICT DO NOTHING;
  ELSIF NEW.round_id IS DISTINCT FROM OLD.round_id THEN
    PERFORM public.finalize_bingo_mobile_round(OLD.id,OLD.round_id,NULL);
    INSERT INTO public.bingo_mobile_rounds (room_id,round_id,started_at)
    VALUES (NEW.id,NEW.round_id,now()) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.sync_bingo_mobile_round() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bingo_mobile_round_sync ON public.bingo_rooms;
CREATE TRIGGER bingo_mobile_round_sync
AFTER INSERT OR UPDATE OF round_id ON public.bingo_rooms
FOR EACH ROW EXECUTE FUNCTION public.sync_bingo_mobile_round();

INSERT INTO public.bingo_mobile_rounds (room_id,round_id,started_at)
SELECT r.id,r.round_id,COALESCE(r.last_reset_date::timestamptz, r.created_at)
FROM public.bingo_rooms r
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.forfeit_bingo_mobile_participation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  UPDATE public.bingo_mobile_participants p
  SET forfeited_at = COALESCE(p.forfeited_at,now())
  FROM public.bingo_rooms r
  WHERE r.id = OLD.room_id AND p.room_id = OLD.room_id AND p.user_id = OLD.user_id
    AND p.round_id = r.round_id AND p.forfeited_at IS NULL;
  RETURN OLD;
END;
$function$;

REVOKE ALL ON FUNCTION public.forfeit_bingo_mobile_participation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bingo_mobile_participation_forfeit ON public.bingo_room_players;
CREATE TRIGGER bingo_mobile_participation_forfeit
AFTER DELETE ON public.bingo_room_players
FOR EACH ROW EXECUTE FUNCTION public.forfeit_bingo_mobile_participation();

