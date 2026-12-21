import { z } from "zod";

import { ACADEMIC_LEVELS, GENDERS, PLATFORMS, PURPOSES, STRESS_LEVELS } from "./options";

const NAME_OK = /^\p{L}+(?:[ .'-]\p{L}+)*\.?$/u;
const DATE_OK = /^\d{4}-\d{2}-\d{2}$/;

/** Whole years between a YYYY-MM-DD birthday and today. */
export function ageFrom(dob: string, today: Date = new Date()): number {
  const [y = 0, m = 1, d = 1] = dob.split("-").map(Number);
  const before = today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d);
  return today.getFullYear() - y - (before ? 1 : 0);
}

/** Returns the reason a password is not allowed, or null when it is fine. */
export function passwordProblem(password: string): string | null {
  if (password.length < 8) return "Use at least 8 characters.";
  if (password.length > 128) return "Use at most 128 characters.";
  return null;
}

const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "Enter a valid email address." }));

const nameField = z
  .string()
  .transform((v) => v.trim().split(/\s+/).join(" "))
  .pipe(
    z
      .string()
      .min(2, "Use at least 2 characters.")
      .max(60, "Use at most 60 characters.")
      .regex(NAME_OK, "Use letters, spaces, hyphens, apostrophes or dots only."),
  );

const dobField = z
  .string()
  .trim()
  .regex(DATE_OK, "Enter your date of birth.")
  .refine((v) => !Number.isNaN(Date.parse(v)), "Enter a real date.")
  .refine((v) => {
    const age = ageFrom(v);
    return age >= 18 && age <= 100;
  }, "You must be between 18 and 100 years old.");

const hours = (label: string) =>
  z
    .number({ error: `Enter ${label}.` })
    .min(0, "Must be 0 or more.")
    .max(24, "A day has only 24 hours.");

const unlocks = z
  .number({ error: "Enter how many times you unlock your phone." })
  .int("Use a whole number.")
  .min(0, "Must be 0 or more.")
  .max(2000, "Must be 2000 or less.");

const pick = <T extends readonly [string, ...string[]]>(values: T) =>
  z.enum(values, { error: "Choose an option." });

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`)
    .transform((v) => (v === "" ? null : v))
    .nullable();

export const FOCUS_AREAS = [
  "Understand my mood",
  "Sleep better",
  "Manage stress",
  "Balance study and rest",
  "Cut down screen time",
] as const;

/** Sign-up: no country, age, most-used app or purpose — the owner's brief forbids asking. */
export const registerSchema = z
  .object({
    full_name: nameField,
    email: emailField,
    password: z.string(),
    accepted: z.literal(true, {
      error: "Please confirm you are 18 or older and accept the privacy policy.",
    }),
  })
  .superRefine((value, ctx) => {
    const problem = passwordProblem(value.password);
    if (problem) ctx.addIssue({ code: "custom", path: ["password"], message: problem });
  });

export const signupNameSchema = nameField;

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, "Enter your password.").max(128),
});

export const emailSchema = emailField;

/** One-time onboarding answers, editable later in Settings. A blank name keeps the saved one. */
export const profileUpdateSchema = z.object({
  full_name: nameField.nullable(),
  gender: pick(GENDERS).nullable(),
  academic_level: pick(ACADEMIC_LEVELS).nullable(),
  sleep_goal_hours: z
    .number({ error: "Enter a number of hours." })
    .min(3, "Use 3 hours or more.")
    .max(14, "Use 14 hours or less.")
    .nullable(),
  focus_area: pick(FOCUS_AREAS).nullable(),
  finish_onboarding: z.boolean().default(false),
});
export type ProfileUpdate = z.infer<typeof profileUpdateSchema>;

const rating = (label: string) =>
  z
    .number({ error: `Rate your ${label}.` })
    .int()
    .min(1, `Rate your ${label}.`)
    .max(5);

export const RATINGS = [
  "mood",
  "stress",
  "anxiety",
  "energy",
  "sleep_quality",
  "pressure",
  "social",
  "physical_activity",
] as const;

/** The daily check-in: one per day, quick scales only. */
export const checkinSchema = z.object({
  entry_date: z.string().regex(DATE_OK, "Choose a date."),
  overall_score: z.number({ error: "Rate your day." }).int().min(1).max(10),
  mood: rating("mood"),
  stress: rating("stress"),
  anxiety: rating("anxiety"),
  energy: rating("energy"),
  sleep_quality: rating("sleep quality"),
  pressure: rating("study or work pressure"),
  social: rating("social interaction"),
  physical_activity: rating("physical activity"),
  notes: optionalText(1000),
});
export type CheckinInput = z.infer<typeof checkinSchema>;

export const ACTIVITY_CATEGORIES = [
  "study",
  "work",
  "exercise",
  "sleep",
  "screen_time",
  "social",
  "entertainment",
  "breaks",
  "other",
] as const;
export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];

export const activitySchema = z.object({
  entry_date: z.string().regex(DATE_OK, "Choose a date."),
  category: pick(ACTIVITY_CATEGORIES),
  minutes: z
    .number({ error: "Enter how long it took." })
    .int("Use whole minutes.")
    .min(1, "Enter at least 1 minute.")
    .max(1440, "A day has only 24 hours."),
  sessions: z.number().int().min(0).max(5000).nullable(),
  label: optionalText(60),
  notes: optionalText(500),
});
export type ActivityInput = z.infer<typeof activitySchema>;

/**
 * Prediction inputs. Age is limited to 18-24 because that is the range the model
 * was trained on, and study + activity + sleep cannot exceed one day.
 */
export const predictSchema = z
  .object({
    age: z
      .number({ error: "Enter your age." })
      .int("Use a whole number.")
      .min(18, "The model only covers ages 18 to 24.")
      .max(24, "The model only covers ages 18 to 24."),
    gender: pick(GENDERS),
    country: z.string().trim().min(1, "Enter your country.").max(56, "Use at most 56 characters."),
    academic_level: pick(ACADEMIC_LEVELS),
    most_used_platform: pick(PLATFORMS),
    purpose_of_use: pick(PURPOSES),
    avg_daily_usage_hours: hours("your daily usage"),
    daily_unlocks: unlocks,
    study_hours: hours("your study hours"),
    physical_activity_hours: hours("your activity hours"),
    sleep_hours_per_night: hours("your sleep hours"),
    stress_level: pick(STRESS_LEVELS),
  })
  .superRefine((value, ctx) => {
    const total = value.study_hours + value.physical_activity_hours + value.sleep_hours_per_night;
    if (total > 24) {
      ctx.addIssue({
        code: "custom",
        path: ["study_hours"],
        message: `Study, activity and sleep add up to ${total.toFixed(1)} hours, which is more than a day.`,
      });
    }
  });
export type PredictInput = z.infer<typeof predictSchema>;

/** First message per field, for showing under form inputs. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}
