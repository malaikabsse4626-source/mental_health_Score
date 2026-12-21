CREATE TABLE public.profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  legacy_user_id integer UNIQUE,
  full_name text NOT NULL,
  age integer,
  date_of_birth date,
  gender text,
  country text,
  academic_level text,
  stress_level text,
  most_used_platform text,
  purpose_of_use text,
  avg_daily_usage_hours double precision,
  daily_unlocks integer,
  study_hours double precision,
  physical_activity_hours double precision,
  sleep_hours_per_night double precision,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (full_name, age, date_of_birth, gender, country, academic_level, stress_level,
  most_used_platform, purpose_of_use, avg_daily_usage_hours, daily_unlocks, study_hours,
  physical_activity_hours, sleep_hours_per_night) ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own profile" ON public.profiles
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Users update own profile" ON public.profiles
  FOR UPDATE TO authenticated USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER profiles_set_updated_at BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.submissions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  legacy_id integer UNIQUE,
  user_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  features jsonb NOT NULL,
  prediction double precision NOT NULL,
  model_version text NOT NULL
);
CREATE INDEX submissions_user_created_idx ON public.submissions (user_id, created_at DESC, id DESC);

GRANT SELECT ON public.submissions TO authenticated;
GRANT ALL ON public.submissions TO service_role;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own submissions" ON public.submissions
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));

-- Imported accounts from the previous app. Server-only: no policies on purpose.
CREATE TABLE public.legacy_users (
  id integer PRIMARY KEY,
  email text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz,
  profile jsonb NOT NULL DEFAULT '{}'::jsonb,
  claimed_by uuid UNIQUE,
  claimed_at timestamptz
);
CREATE UNIQUE INDEX legacy_users_email_idx ON public.legacy_users (lower(email));
GRANT ALL ON public.legacy_users TO service_role;
ALTER TABLE public.legacy_users ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.legacy_submissions (
  id integer PRIMARY KEY,
  legacy_user_id integer NOT NULL REFERENCES public.legacy_users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL,
  features jsonb NOT NULL,
  prediction double precision NOT NULL,
  model_version text NOT NULL
);
CREATE INDEX legacy_submissions_user_idx ON public.legacy_submissions (legacy_user_id);
GRANT ALL ON public.legacy_submissions TO service_role;
ALTER TABLE public.legacy_submissions ENABLE ROW LEVEL SECURITY;

-- Attaches an imported account to a new, email-verified sign-in. Called by the server only.
CREATE OR REPLACE FUNCTION public.claim_legacy_account(_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _email text;
  _legacy public.legacy_users%ROWTYPE;
BEGIN
  SELECT u.email INTO _email FROM auth.users u
    WHERE u.id = _user_id AND u.email_confirmed_at IS NOT NULL;
  IF _email IS NULL THEN
    RETURN false;
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = _user_id) THEN
    RETURN false;
  END IF;

  SELECT * INTO _legacy FROM public.legacy_users l
    WHERE lower(l.email) = lower(_email) AND l.claimed_by IS NULL AND l.is_active
    FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  INSERT INTO public.profiles (user_id, legacy_user_id, full_name, age, date_of_birth, gender,
    country, academic_level, stress_level, most_used_platform, purpose_of_use,
    avg_daily_usage_hours, daily_unlocks, study_hours, physical_activity_hours,
    sleep_hours_per_night, created_at)
  VALUES (_user_id, _legacy.id,
    coalesce(nullif(_legacy.profile->>'full_name', ''), 'Student'),
    nullif(_legacy.profile->>'age', '')::integer,
    nullif(_legacy.profile->>'date_of_birth', '')::date,
    nullif(_legacy.profile->>'gender', ''),
    nullif(_legacy.profile->>'country', ''),
    nullif(_legacy.profile->>'academic_level', ''),
    nullif(_legacy.profile->>'stress_level', ''),
    nullif(_legacy.profile->>'most_used_platform', ''),
    nullif(_legacy.profile->>'purpose_of_use', ''),
    nullif(_legacy.profile->>'avg_daily_usage_hours', '')::double precision,
    nullif(_legacy.profile->>'daily_unlocks', '')::integer,
    nullif(_legacy.profile->>'study_hours', '')::double precision,
    nullif(_legacy.profile->>'physical_activity_hours', '')::double precision,
    nullif(_legacy.profile->>'sleep_hours_per_night', '')::double precision,
    coalesce(_legacy.created_at, now()));

  INSERT INTO public.submissions (legacy_id, user_id, created_at, features, prediction, model_version)
  SELECT s.id, _user_id, s.created_at, s.features, s.prediction, s.model_version
    FROM public.legacy_submissions s WHERE s.legacy_user_id = _legacy.id
    ORDER BY s.id;

  UPDATE public.legacy_users SET claimed_by = _user_id, claimed_at = now() WHERE id = _legacy.id;
  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_legacy_account(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_legacy_account(uuid) TO service_role;