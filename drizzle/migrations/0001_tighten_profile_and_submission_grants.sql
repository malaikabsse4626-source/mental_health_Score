REVOKE ALL ON public.profiles FROM anon, authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (full_name, age, date_of_birth, gender, country, academic_level, stress_level,
  most_used_platform, purpose_of_use, avg_daily_usage_hours, daily_unlocks, study_hours,
  physical_activity_hours, sleep_hours_per_night) ON public.profiles TO authenticated;

REVOKE ALL ON public.submissions FROM anon, authenticated;
GRANT SELECT ON public.submissions TO authenticated;

REVOKE ALL ON public.legacy_users FROM anon, authenticated;
REVOKE ALL ON public.legacy_submissions FROM anon, authenticated;