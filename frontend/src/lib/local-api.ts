import { z } from "zod";

import type { ActivityInput, CheckinInput, ProfileUpdate } from "./validation";

const ACCESS_TOKEN_KEY = "mental-health-access-token";
const API_URL = (import.meta.env["VITE_API_URL"] || "http://127.0.0.1:8000").replace(/\/+$/, "");

const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  token_type: z.literal("bearer"),
});

const healthResponseSchema = z.object({
  status: z.literal("ok"),
});

const profileSchema = z.object({
  email: z.email(),
  member_since: z.string(),
  imported: z.boolean(),
  full_name: z.string(),
  age: z.number().nullable(),
  date_of_birth: z.string().nullable(),
  gender: z.string().nullable(),
  country: z.string().nullable(),
  academic_level: z.string().nullable(),
  stress_level: z.string().nullable(),
  most_used_platform: z.string().nullable(),
  purpose_of_use: z.string().nullable(),
  avg_daily_usage_hours: z.number().nullable(),
  daily_unlocks: z.number().nullable(),
  study_hours: z.number().nullable(),
  physical_activity_hours: z.number().nullable(),
  sleep_hours_per_night: z.number().nullable(),
  onboarded: z.boolean(),
  sleep_goal_hours: z.number().nullable(),
  focus_area: z.string().nullable(),
  is_admin: z.boolean(),
});

const profileStateSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("ready"), profile: profileSchema }),
  z.object({ status: z.literal("unverified") }),
]);

const profileUpdateResponseSchema = profileStateSchema;
const okResponseSchema = z.object({ ok: z.literal(true) });
const checkinSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  entry_date: z.string(),
  overall_score: z.number(),
  mood: z.number(),
  stress: z.number(),
  anxiety: z.number(),
  energy: z.number(),
  sleep_quality: z.number(),
  pressure: z.number(),
  social: z.number(),
  physical_activity: z.number(),
  notes: z.string().nullable(),
  source: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
});
const activitySchema = z.object({
  id: z.string(),
  user_id: z.string(),
  entry_date: z.string(),
  category: z.string(),
  minutes: z.number(),
  sessions: z.number().nullable(),
  label: z.string().nullable(),
  notes: z.string().nullable(),
  source: z.string(),
  connection_id: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
const connectionSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  app_name: z.string(),
  method: z.enum(["manual", "file_import"]),
  status: z.enum(["connected", "disconnected"]),
  consented_at: z.string(),
  disconnected_at: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
const referralServiceSchema = z.object({
  id: z.string(),
  name: z.string(),
  service_type: z.string(),
  city_or_campus: z.string().nullable(),
  phone: z.string().nullable(),
  whatsapp: z.string().nullable(),
  email: z.string().nullable(),
  booking_url: z.string().nullable(),
  opening_hours: z.string().nullable(),
  cost: z.string().nullable(),
  languages: z.array(z.string()),
  eligibility: z.string(),
  crisis_flag: z.boolean(),
  last_verified: z.string().nullable(),
  notes: z.string().nullable(),
  sort_order: z.number(),
  is_active: z.boolean(),
});
const reminderSettingsSchema = z.object({
  user_id: z.string(),
  daily_checkin: z.boolean(),
  missing_entries: z.boolean(),
  weekly_summary: z.boolean(),
  authorization_expiry: z.boolean(),
  reminder_time: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
});
const consentsSchema = z.object({
  privacy_policy: z.boolean(),
  research: z.boolean(),
  model_training: z.boolean(),
});
const historyItemSchema = z.object({
  id: z.number(),
  created_at: z.string(),
  prediction: z.number(),
  model_version: z.string(),
  features: z.record(z.string(), z.union([z.string(), z.number()])),
});
const supportActivitySchema = z.object({
  id: z.number(),
  action_id: z.string(),
  title: z.string(),
  suggestion: z.string(),
  cadence: z.string(),
  duration_minutes: z.number(),
  relevance_score: z.number(),
  personalization_basis: z.string(),
  drivers: z.array(z.string()),
  adaptation_note: z.string().nullable(),
  status: z.enum(["pending", "completed", "skipped"]),
  completed_at: z.string().nullable(),
  feedback_rating: z.number().nullable(),
});
const supportPlanSchema = z.object({
  id: z.number(),
  status: z.enum(["active", "superseded"]),
  current_score: z.number(),
  score_model_version: z.string(),
  recommendation_version: z.string(),
  created_at: z.string(),
  prediction_created_at: z.string(),
  recommendations: z.array(supportActivitySchema),
  daily_plan: z.array(z.string()),
  weekly_plan: z.array(z.string()),
  next_step: z.string().nullable(),
  context: z.object({
    academic_level: z.string(),
    purpose_of_use: z.string(),
    platform: z.string(),
    reference_note: z.string().nullable(),
    score_context_note: z.string(),
    demographic_note: z.string(),
  }),
  safety: z.object({
    disclaimer: z.string(),
    urgent_support: z.string(),
  }),
  score_history: z.array(
    z.object({
      score: z.number(),
      model_version: z.string(),
      predicted_at: z.string(),
    }),
  ),
});
const researchDailySchema = z.object({
  date: z.string(),
  avg_score: z.number(),
  entries: z.number(),
});
const researchOverviewSchema = z.object({
  participants: z.number(),
  research_consented: z.number(),
  training_eligible: z.number(),
  checkins_30d: z.number(),
  expected_30d: z.number(),
  checkins_total: z.number(),
  checkins_without_notes: z.number(),
  checkins_without_activity: z.number(),
  people_under_7_checkins: z.number(),
  daily: z.array(researchDailySchema),
});
const researchDatasetRowSchema = z.object({
  research_id: z.string(),
  entry_date: z.string(),
  overall_score: z.number(),
  mood: z.number(),
  stress: z.number(),
  anxiety: z.number(),
  energy: z.number(),
  sleep_quality: z.number(),
  pressure: z.number(),
  social: z.number(),
  physical_activity: z.number(),
  study_minutes: z.number(),
  work_minutes: z.number(),
  exercise_minutes: z.number(),
  sleep_minutes: z.number(),
  screen_time_minutes: z.number(),
  social_minutes: z.number(),
  entertainment_minutes: z.number(),
  breaks_minutes: z.number(),
  other_minutes: z.number(),
  model_training_allowed: z.boolean(),
});

export class LocalApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "LocalApiError";
  }
}

async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  options: { method?: string; body?: unknown; authenticated?: boolean } = {},
): Promise<T> {
  const headers = new Headers({ Accept: "application/json" });
  if (options.body !== undefined) headers.set("Content-Type", "application/json");

  if (options.authenticated) {
    const token = sessionStorage.getItem(ACCESS_TOKEN_KEY);
    if (!token) throw new LocalApiError("Please log in to continue.", 401);
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_URL}${path}`, {
    method: options.method ?? "GET",
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  let payload: unknown;
  if (response.status !== 204) {
    try {
      payload = await response.json();
    } catch {
      throw new LocalApiError(
        response.ok
          ? "The API returned an invalid response."
          : `Request failed (${response.status}).`,
        response.status,
      );
    }
  }

  if (!response.ok) {
    const detail =
      typeof payload === "object" && payload !== null && "detail" in payload
        ? payload.detail
        : undefined;
    const message =
      typeof detail === "string"
        ? detail
        : Array.isArray(detail)
          ? detail
              .map((issue) =>
                typeof issue === "object" &&
                issue !== null &&
                "msg" in issue &&
                typeof issue.msg === "string"
                  ? issue.msg
                  : "",
              )
              .filter(Boolean)
              .join(" ")
          : "";
    throw new LocalApiError(message || `Request failed (${response.status}).`, response.status);
  }

  return schema.parse(payload);
}

export type Credentials = { email: string; password: string };
export type Registration = Credentials & { full_name: string };
export type AccessToken = z.infer<typeof tokenResponseSchema>;
export type LocalProfile = z.infer<typeof profileSchema>;
export type LocalProfileState = z.infer<typeof profileStateSchema>;
export type ApiCheckin = z.infer<typeof checkinSchema>;
export type ApiActivity = z.infer<typeof activitySchema>;
export type ApiConnection = z.infer<typeof connectionSchema>;
export type ApiReferralService = z.infer<typeof referralServiceSchema>;
export type ApiReminderSettings = z.infer<typeof reminderSettingsSchema>;
export type ApiHistoryItem = z.infer<typeof historyItemSchema>;
export type ApiSupportPlan = z.infer<typeof supportPlanSchema>;
export type ApiResearchOverview = z.infer<typeof researchOverviewSchema>;
export type ApiResearchDatasetRow = z.infer<typeof researchDatasetRowSchema>;

export const localApi = {
  async register(input: Registration): Promise<AccessToken> {
    const result = await request("/auth/register", tokenResponseSchema, {
      method: "POST",
      body: { ...input, accepted_privacy: true },
    });
    sessionStorage.setItem(ACCESS_TOKEN_KEY, result.access_token);
    return result;
  },

  async login(input: Credentials): Promise<AccessToken> {
    const result = await request("/auth/login", tokenResponseSchema, {
      method: "POST",
      body: input,
    });
    sessionStorage.setItem(ACCESS_TOKEN_KEY, result.access_token);
    return result;
  },

  async health(): Promise<z.infer<typeof healthResponseSchema>> {
    return request("/health", healthResponseSchema);
  },

  async account(): Promise<LocalProfileState> {
    return request("/auth/me", profileStateSchema, { authenticated: true });
  },

  async updateProfile(input: ProfileUpdate): Promise<LocalProfileState> {
    return request("/profile", profileUpdateResponseSchema, {
      method: "PATCH",
      body: input,
      authenticated: true,
    });
  },

  async deleteAccount(password: string): Promise<{ ok: boolean; error?: string }> {
    const result = await request("/auth/me", okResponseSchema, {
      method: "DELETE",
      body: { password },
      authenticated: true,
    });
    sessionStorage.removeItem(ACCESS_TOKEN_KEY);
    return result;
  },

  async changeEmail(email: string, currentPassword: string): Promise<void> {
    await request("/auth/change-email", okResponseSchema, {
      method: "POST",
      body: { email, current_password: currentPassword },
      authenticated: true,
    });
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    const result = await request("/auth/change-password", tokenResponseSchema, {
      method: "POST",
      body: { current_password: currentPassword, new_password: newPassword },
      authenticated: true,
    });
    sessionStorage.setItem(ACCESS_TOKEN_KEY, result.access_token);
  },

  async checkins(from: string): Promise<ApiCheckin[]> {
    return request(`/checkins?from=${encodeURIComponent(from)}`, z.array(checkinSchema), {
      authenticated: true,
    });
  },

  async saveCheckin(input: CheckinInput): Promise<ApiCheckin> {
    return request("/checkins", checkinSchema, {
      method: "PUT",
      body: input,
      authenticated: true,
    });
  },

  async deleteCheckin(id: string): Promise<void> {
    await request(`/checkins/${encodeURIComponent(id)}`, okResponseSchema, {
      method: "DELETE",
      authenticated: true,
    });
  },

  async activities(from: string): Promise<ApiActivity[]> {
    return request(`/activities?from=${encodeURIComponent(from)}`, z.array(activitySchema), {
      authenticated: true,
    });
  },

  async saveActivity(input: ActivityInput, id?: string): Promise<ApiActivity> {
    return request(id ? `/activities/${encodeURIComponent(id)}` : "/activities", activitySchema, {
      method: id ? "PUT" : "POST",
      body: input,
      authenticated: true,
    });
  },

  async deleteActivity(id: string): Promise<void> {
    await request(`/activities/${encodeURIComponent(id)}`, okResponseSchema, {
      method: "DELETE",
      authenticated: true,
    });
  },

  async connections(): Promise<ApiConnection[]> {
    return request("/connections", z.array(connectionSchema), { authenticated: true });
  },

  async addConnection(appName: string, method: "manual" | "file_import"): Promise<ApiConnection> {
    return request("/connections", connectionSchema, {
      method: "POST",
      body: { app_name: appName, method },
      authenticated: true,
    });
  },

  async setConnectionStatus(id: string, connected: boolean): Promise<void> {
    await request(`/connections/${encodeURIComponent(id)}`, okResponseSchema, {
      method: "PATCH",
      body: { connected },
      authenticated: true,
    });
  },

  async deleteConnectionData(id: string): Promise<void> {
    await request(`/connections/${encodeURIComponent(id)}/activities`, okResponseSchema, {
      method: "DELETE",
      authenticated: true,
    });
  },

  async removeConnection(id: string): Promise<void> {
    await request(`/connections/${encodeURIComponent(id)}`, okResponseSchema, {
      method: "DELETE",
      authenticated: true,
    });
  },

  async addUsage(
    id: string,
    rows: { entry_date: string; minutes: number; sessions: number | null }[],
    source: "manual" | "import",
  ): Promise<void> {
    await request(`/connections/${encodeURIComponent(id)}/usage`, okResponseSchema, {
      method: "POST",
      body: { rows, source },
      authenticated: true,
    });
  },

  async consents(): Promise<z.infer<typeof consentsSchema>> {
    return request("/consents", consentsSchema, { authenticated: true });
  },

  async recordConsent(kind: "privacy_policy" | "research" | "model_training", granted: boolean) {
    await request("/consents", okResponseSchema, {
      method: "POST",
      body: { kind, granted },
      authenticated: true,
    });
  },

  async reminderSettings(): Promise<ApiReminderSettings> {
    return request("/reminders", reminderSettingsSchema, { authenticated: true });
  },

  async saveReminderSettings(
    values: Pick<
      ApiReminderSettings,
      | "daily_checkin"
      | "missing_entries"
      | "weekly_summary"
      | "authorization_expiry"
      | "reminder_time"
    >,
  ): Promise<ApiReminderSettings> {
    return request("/reminders", reminderSettingsSchema, {
      method: "PUT",
      body: values,
      authenticated: true,
    });
  },

  async referralServices(): Promise<ApiReferralService[]> {
    return request("/referral-services", z.array(referralServiceSchema), {
      authenticated: true,
    });
  },

  async exportData(): Promise<Record<string, unknown>> {
    return request("/export", z.record(z.string(), z.unknown()), { authenticated: true });
  },

  async history(limit = 20): Promise<ApiHistoryItem[]> {
    return request(`/history?limit=${limit}`, z.array(historyItemSchema), {
      authenticated: true,
    });
  },

  async supportPlan(): Promise<ApiSupportPlan | null> {
    return request("/support/plan", supportPlanSchema.nullable(), { authenticated: true });
  },

  async generateSupportPlan(): Promise<ApiSupportPlan | null> {
    return request("/support/generate-plan", supportPlanSchema.nullable(), {
      method: "POST",
      authenticated: true,
    });
  },

  async setSupportActivityStatus(
    activityId: number,
    status: "pending" | "completed" | "skipped",
  ): Promise<ApiSupportPlan> {
    return request(`/support/activities/${activityId}`, supportPlanSchema, {
      method: "PATCH",
      body: { status },
      authenticated: true,
    });
  },

  async submitSupportFeedback(activityId: number, rating: 1 | 5): Promise<ApiSupportPlan> {
    return request("/support/feedback", supportPlanSchema, {
      method: "POST",
      body: { activity_id: activityId, rating },
      authenticated: true,
    });
  },

  async researchOverview(): Promise<ApiResearchOverview> {
    return request("/research/overview", researchOverviewSchema, { authenticated: true });
  },

  async researchDataset(): Promise<ApiResearchDatasetRow[]> {
    return request("/research/dataset", z.array(researchDatasetRowSchema), {
      authenticated: true,
    });
  },

  accessToken(): string | null {
    return sessionStorage.getItem(ACCESS_TOKEN_KEY);
  },

  logout(): void {
    sessionStorage.removeItem(ACCESS_TOKEN_KEY);
  },

  hasToken(): boolean {
    return sessionStorage.getItem(ACCESS_TOKEN_KEY) !== null;
  },
};
