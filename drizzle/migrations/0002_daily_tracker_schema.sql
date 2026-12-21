ALTER TABLE public.profiles
  ADD COLUMN onboarded_at timestamptz,
  ADD COLUMN sleep_goal_hours numeric(3,1) CHECK (sleep_goal_hours IS NULL OR (sleep_goal_hours >= 3 AND sleep_goal_hours <= 14)),
  ADD COLUMN focus_area text;
COMMENT ON COLUMN public.profiles.country IS 'DEPRECATED: no longer collected (imported accounts only)';
COMMENT ON COLUMN public.profiles.age IS 'DEPRECATED: no longer collected (imported accounts only)';
COMMENT ON COLUMN public.profiles.date_of_birth IS 'DEPRECATED: no longer collected (imported accounts only)';
COMMENT ON COLUMN public.profiles.most_used_platform IS 'DEPRECATED: no longer collected (imported accounts only)';
COMMENT ON COLUMN public.profiles.purpose_of_use IS 'DEPRECATED: no longer collected (imported accounts only)';
GRANT UPDATE (onboarded_at, sleep_goal_hours, focus_area) ON public.profiles TO authenticated;

-- Roles
CREATE TYPE public.app_role AS ENUM ('admin', 'user');
CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own roles" ON public.user_roles
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

-- Daily check-ins
CREATE TABLE public.daily_checkins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  entry_date date NOT NULL,
  overall_score smallint NOT NULL CHECK (overall_score BETWEEN 1 AND 10),
  mood smallint NOT NULL CHECK (mood BETWEEN 1 AND 5),
  stress smallint NOT NULL CHECK (stress BETWEEN 1 AND 5),
  anxiety smallint NOT NULL CHECK (anxiety BETWEEN 1 AND 5),
  energy smallint NOT NULL CHECK (energy BETWEEN 1 AND 5),
  sleep_quality smallint NOT NULL CHECK (sleep_quality BETWEEN 1 AND 5),
  pressure smallint NOT NULL CHECK (pressure BETWEEN 1 AND 5),
  social smallint NOT NULL CHECK (social BETWEEN 1 AND 5),
  physical_activity smallint NOT NULL CHECK (physical_activity BETWEEN 1 AND 5),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 1000),
  source text NOT NULL DEFAULT 'manual',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, entry_date)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.daily_checkins TO authenticated;
GRANT ALL ON public.daily_checkins TO service_role;
ALTER TABLE public.daily_checkins ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own check-ins" ON public.daily_checkins
  FOR ALL TO authenticated USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));
CREATE TRIGGER daily_checkins_set_updated_at BEFORE UPDATE ON public.daily_checkins
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- App connections
CREATE TABLE public.app_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  app_name text NOT NULL CHECK (char_length(app_name) BETWEEN 1 AND 40),
  method text NOT NULL DEFAULT 'manual' CHECK (method IN ('manual', 'file_import')),
  status text NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'disconnected')),
  consented_at timestamptz NOT NULL DEFAULT now(),
  disconnected_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX app_connections_user_idx ON public.app_connections (user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.app_connections TO authenticated;
GRANT ALL ON public.app_connections TO service_role;
ALTER TABLE public.app_connections ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own connections" ON public.app_connections
  FOR ALL TO authenticated USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));
CREATE TRIGGER app_connections_set_updated_at BEFORE UPDATE ON public.app_connections
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Activity entries (manual and imported)
CREATE TABLE public.activity_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  entry_date date NOT NULL,
  category text NOT NULL CHECK (category IN ('study', 'work', 'exercise', 'sleep', 'screen_time', 'social', 'entertainment', 'breaks', 'other')),
  minutes integer NOT NULL CHECK (minutes BETWEEN 1 AND 1440),
  sessions integer CHECK (sessions IS NULL OR sessions BETWEEN 0 AND 5000),
  label text CHECK (label IS NULL OR char_length(label) <= 60),
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'import')),
  connection_id uuid REFERENCES public.app_connections(id) ON DELETE CASCADE,
  notes text CHECK (notes IS NULL OR char_length(notes) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activity_entries_user_date_idx ON public.activity_entries (user_id, entry_date DESC);
CREATE INDEX activity_entries_connection_idx ON public.activity_entries (connection_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.activity_entries TO authenticated;
GRANT ALL ON public.activity_entries TO service_role;
ALTER TABLE public.activity_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own activities" ON public.activity_entries
  FOR ALL TO authenticated USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));
CREATE TRIGGER activity_entries_set_updated_at BEFORE UPDATE ON public.activity_entries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Consent records: append-only
CREATE TABLE public.consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('privacy_policy', 'research', 'model_training')),
  granted boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX consents_user_kind_idx ON public.consents (user_id, kind, created_at DESC);
GRANT SELECT, INSERT ON public.consents TO authenticated;
GRANT ALL ON public.consents TO service_role;
ALTER TABLE public.consents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own consents" ON public.consents
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Users record own consents" ON public.consents
  FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));

CREATE VIEW public.current_consents WITH (security_invoker = true) AS
  SELECT DISTINCT ON (user_id, kind) user_id, kind, granted, created_at
  FROM public.consents ORDER BY user_id, kind, created_at DESC;
GRANT SELECT ON public.current_consents TO authenticated, service_role;

-- Reminder settings
CREATE TABLE public.notification_settings (
  user_id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  daily_checkin boolean NOT NULL DEFAULT true,
  missing_entries boolean NOT NULL DEFAULT true,
  weekly_summary boolean NOT NULL DEFAULT true,
  authorization_expiry boolean NOT NULL DEFAULT true,
  reminder_time time NOT NULL DEFAULT '20:00',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.notification_settings TO authenticated;
GRANT ALL ON public.notification_settings TO service_role;
ALTER TABLE public.notification_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own reminder settings" ON public.notification_settings
  FOR ALL TO authenticated USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));
CREATE TRIGGER notification_settings_set_updated_at BEFORE UPDATE ON public.notification_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Audit log, written by triggers only
CREATE TABLE public.audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_user_idx ON public.audit_log (user_id, created_at DESC);
GRANT SELECT ON public.audit_log TO authenticated;
GRANT ALL ON public.audit_log TO service_role;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own audit log" ON public.audit_log
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));

CREATE OR REPLACE FUNCTION public.audit_row()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _row jsonb := to_jsonb(COALESCE(NEW, OLD));
  _uid uuid := (_row->>'user_id')::uuid;
BEGIN
  -- Skip while an account is being deleted: its profile is already gone.
  IF EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = _uid) THEN
    INSERT INTO public.audit_log (user_id, action, entity, entity_id)
    VALUES (_uid, lower(TG_OP), TG_TABLE_NAME, COALESCE(_row->>'id', _row->>'kind'));
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.audit_row() FROM public, anon, authenticated;

CREATE TRIGGER daily_checkins_audit AFTER INSERT OR UPDATE OR DELETE ON public.daily_checkins
  FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE TRIGGER activity_entries_audit AFTER INSERT OR UPDATE OR DELETE ON public.activity_entries
  FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE TRIGGER app_connections_audit AFTER INSERT OR UPDATE OR DELETE ON public.app_connections
  FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE TRIGGER consents_audit AFTER INSERT ON public.consents
  FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE TRIGGER notification_settings_audit AFTER INSERT OR UPDATE ON public.notification_settings
  FOR EACH ROW EXECUTE FUNCTION public.audit_row();
CREATE TRIGGER profiles_audit AFTER UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.audit_row();

-- Research: random IDs keep personal details apart from research data. Server-only table.
CREATE TABLE public.research_ids (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  research_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE
);
GRANT ALL ON public.research_ids TO service_role;
ALTER TABLE public.research_ids ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.research_overview()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'participants', (SELECT count(*) FROM public.profiles WHERE onboarded_at IS NOT NULL),
    'research_consented', (SELECT count(*) FROM public.current_consents WHERE kind = 'research' AND granted),
    'training_eligible', (SELECT count(*) FROM public.current_consents WHERE kind = 'model_training' AND granted),
    'checkins_30d', (SELECT count(*) FROM public.daily_checkins WHERE entry_date > current_date - 30),
    'expected_30d', (SELECT COALESCE(sum(LEAST(30, GREATEST(0, current_date - onboarded_at::date + 1))), 0)
                     FROM public.profiles WHERE onboarded_at IS NOT NULL),
    'checkins_without_notes', (SELECT count(*) FROM public.daily_checkins WHERE notes IS NULL),
    'checkins_without_activity', (SELECT count(*) FROM public.daily_checkins c WHERE NOT EXISTS (
        SELECT 1 FROM public.activity_entries a WHERE a.user_id = c.user_id AND a.entry_date = c.entry_date)),
    'checkins_total', (SELECT count(*) FROM public.daily_checkins),
    'people_under_7_checkins', (SELECT count(*) FROM public.profiles p WHERE p.onboarded_at IS NOT NULL
        AND (SELECT count(*) FROM public.daily_checkins c WHERE c.user_id = p.user_id) < 7),
    'daily', (SELECT COALESCE(jsonb_agg(jsonb_build_object('date', d, 'avg_score', a, 'entries', n) ORDER BY d), '[]'::jsonb)
              FROM (SELECT c.entry_date AS d, round(avg(c.overall_score), 2) AS a, count(*) AS n
                    FROM public.daily_checkins c
                    JOIN public.current_consents rc ON rc.user_id = c.user_id AND rc.kind = 'research' AND rc.granted
                    WHERE c.entry_date > current_date - 30 GROUP BY c.entry_date) x)
  );
END;
$$;
REVOKE EXECUTE ON FUNCTION public.research_overview() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.research_overview() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.research_dataset()
RETURNS TABLE (
  research_id uuid, entry_date date, overall_score smallint, mood smallint, stress smallint,
  anxiety smallint, energy smallint, sleep_quality smallint, pressure smallint, social smallint,
  physical_activity smallint, study_minutes bigint, work_minutes bigint, exercise_minutes bigint,
  sleep_minutes bigint, screen_minutes bigint, social_minutes bigint, entertainment_minutes bigint,
  break_minutes bigint, other_minutes bigint, training_eligible boolean
) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.research_ids (user_id)
    SELECT cc.user_id FROM public.current_consents cc WHERE cc.kind = 'research' AND cc.granted
    ON CONFLICT DO NOTHING;
  IF EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = auth.uid()) THEN
    INSERT INTO public.audit_log (user_id, action, entity) VALUES (auth.uid(), 'export', 'research_dataset');
  END IF;
  RETURN QUERY
    SELECT r.research_id, c.entry_date, c.overall_score, c.mood, c.stress, c.anxiety, c.energy,
      c.sleep_quality, c.pressure, c.social, c.physical_activity,
      a.study, a.work, a.exercise, a.sleep, a.screen, a.social_m, a.entertainment, a.breaks, a.other,
      COALESCE(mt.granted, false)
    FROM public.daily_checkins c
    JOIN public.current_consents rc ON rc.user_id = c.user_id AND rc.kind = 'research' AND rc.granted
    JOIN public.research_ids r ON r.user_id = c.user_id
    LEFT JOIN public.current_consents mt ON mt.user_id = c.user_id AND mt.kind = 'model_training'
    LEFT JOIN LATERAL (
      SELECT sum(e.minutes) FILTER (WHERE e.category = 'study') AS study,
        sum(e.minutes) FILTER (WHERE e.category = 'work') AS work,
        sum(e.minutes) FILTER (WHERE e.category = 'exercise') AS exercise,
        sum(e.minutes) FILTER (WHERE e.category = 'sleep') AS sleep,
        sum(e.minutes) FILTER (WHERE e.category = 'screen_time') AS screen,
        sum(e.minutes) FILTER (WHERE e.category = 'social') AS social_m,
        sum(e.minutes) FILTER (WHERE e.category = 'entertainment') AS entertainment,
        sum(e.minutes) FILTER (WHERE e.category = 'breaks') AS breaks,
        sum(e.minutes) FILTER (WHERE e.category = 'other') AS other
      FROM public.activity_entries e WHERE e.user_id = c.user_id AND e.entry_date = c.entry_date
    ) a ON true
    ORDER BY r.research_id, c.entry_date;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.research_dataset() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.research_dataset() TO authenticated, service_role;