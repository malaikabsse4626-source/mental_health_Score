import type { PredictInput } from "./validation";

export type Profile = {
  email: string;
  member_since: string;
  /** True when this profile was carried over from the previous app. */
  imported: boolean;
  full_name: string;
  age: number | null;
  date_of_birth: string | null;
  gender: string | null;
  country: string | null;
  academic_level: string | null;
  stress_level: string | null;
  most_used_platform: string | null;
  purpose_of_use: string | null;
  avg_daily_usage_hours: number | null;
  daily_unlocks: number | null;
  study_hours: number | null;
  physical_activity_hours: number | null;
  sleep_hours_per_night: number | null;
  onboarded: boolean;
  sleep_goal_hours: number | null;
  focus_area: string | null;
  is_admin: boolean;
};

export type ProfileState =
  { status: "ready"; profile: Profile } | { status: "unverified" };

export type ActionResult = { ok: true } | { ok: false; error: string };

export type PredictionResult =
  | { ok: true; submission_id: number; score: number; model_version: string; created_at: string }
  | { ok: false; error: string };

export type HistoryItem = {
  id: number;
  created_at: string;
  prediction: number;
  model_version: string;
  features: Partial<Record<keyof PredictInput, string | number>>;
};
