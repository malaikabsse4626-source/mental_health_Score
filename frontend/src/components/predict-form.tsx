import { useState, type FormEvent } from "react";

import { SelectField, TextField, toNumber } from "@/components/fields";
import { Button } from "@/components/ui/button";
import { usePredictionSubmission } from "@/hooks/use-prediction-submission";
import {
  ACADEMIC_LEVELS,
  GENDERS,
  PLATFORMS,
  PURPOSES,
  STRESS_LEVELS,
  TOP_COUNTRIES,
} from "@/lib/options";
import type { Profile } from "@/lib/types";
import { fieldErrors, predictSchema } from "@/lib/validation";

type Props = { profile: Profile; afterCheckin?: boolean };
type FormValues = {
  age: string;
  gender: string;
  country: string;
  academic_level: string;
  most_used_platform: string;
  purpose_of_use: string;
  avg_daily_usage_hours: string;
  daily_unlocks: string;
  study_hours: string;
  physical_activity_hours: string;
  sleep_hours_per_night: string;
  stress_level: string;
};

const text = (value: string | number | null) => (value === null ? "" : String(value));
const FIELD_CLASS = "border-2 border-design-ink bg-design-soft focus-visible:ring-design-cyan";
const HOURS_PROPS = { type: "number", inputMode: "decimal", min: 0, max: 24, step: 0.1 } as const;

function startingAnswers(profile: Profile): FormValues {
  const age = profile.age !== null && profile.age >= 18 && profile.age <= 24 ? profile.age : null;
  return {
    age: text(age),
    gender: text(profile.gender),
    country: text(profile.country),
    academic_level: text(profile.academic_level),
    most_used_platform: text(profile.most_used_platform),
    purpose_of_use: text(profile.purpose_of_use),
    avg_daily_usage_hours: text(profile.avg_daily_usage_hours),
    daily_unlocks: text(profile.daily_unlocks),
    study_hours: text(profile.study_hours),
    physical_activity_hours: text(profile.physical_activity_hours),
    sleep_hours_per_night: text(profile.sleep_hours_per_night),
    stress_level: text(profile.stress_level),
  };
}

export function PredictForm({ profile, afterCheckin = false }: Props) {
  const mutation = usePredictionSubmission();
  const [form, setForm] = useState(() => startingAnswers(profile));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (key: keyof FormValues) => (value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = predictSchema.safeParse({
      ...form,
      age: toNumber(form.age),
      avg_daily_usage_hours: toNumber(form.avg_daily_usage_hours),
      daily_unlocks: toNumber(form.daily_unlocks),
      study_hours: toNumber(form.study_hours),
      physical_activity_hours: toNumber(form.physical_activity_hours),
      sleep_hours_per_night: toNumber(form.sleep_hours_per_night),
    });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    try {
      const result = await mutation.mutateAsync(parsed.data);
      if (!result.ok) setErrors({ form: result.error });
    } catch (error) {
      setErrors({
        form: error instanceof Error ? error.message : "Something went wrong. Please try again.",
      });
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <form onSubmit={submit} noValidate className="space-y-8">
        <div className="space-y-2">
          <p className="inline-flex rounded-full border border-design-ink bg-design-cyan px-2 py-1 text-xs font-semibold text-design-active">
            {afterCheckin ? "Step 2 of 2" : "Score information"}
          </p>
          <h1 className="font-display text-2xl font-bold sm:text-3xl">
            Mental health score information
          </h1>
          <p className="text-pretty text-muted-foreground">
            Share a few details about your habits and daily routine to get a mental health score
            estimate. This is separate from your daily check-in. The model was trained on students
            aged 18 to 24; its answer is a statistical estimate, not a diagnosis.
          </p>
          {afterCheckin ? (
            <p className="rounded-lg border-2 border-design-ink bg-design-cyan p-3 text-sm text-design-ink">
              Your check-in is saved. Add the missing model details here to see your score.
            </p>
          ) : null}
        </div>

        <fieldset className="neo-card space-y-4 p-5 sm:p-6">
          <legend className="px-2 font-display text-lg font-bold text-foreground">About you</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id="age"
              label="Age"
              type="number"
              inputMode="numeric"
              min={18}
              max={24}
              value={form.age}
              onChange={(e) => set("age")(e.target.value)}
              className={FIELD_CLASS}
              error={errors["age"]}
              hint="18 to 24 — the ages the model was trained on."
            />
            <SelectField
              id="gender"
              label="Gender"
              value={form.gender}
              onChange={set("gender")}
              options={GENDERS}
              className={FIELD_CLASS}
              error={errors["gender"]}
            />
            <TextField
              id="country"
              label="Country"
              list="countries"
              value={form.country}
              onChange={(e) => set("country")(e.target.value)}
              className={FIELD_CLASS}
              error={errors["country"]}
            />
            <datalist id="countries">
              {TOP_COUNTRIES.filter((country) => country !== "Other").map((country) => (
                <option key={country} value={country} />
              ))}
            </datalist>
            <SelectField
              id="academic_level"
              label="Academic level"
              value={form.academic_level}
              onChange={set("academic_level")}
              options={ACADEMIC_LEVELS}
              className={FIELD_CLASS}
              error={errors["academic_level"]}
            />
          </div>
        </fieldset>

        <fieldset className="neo-card space-y-4 p-5 sm:p-6">
          <legend className="px-2 font-display text-lg font-bold text-foreground">
            Social media
          </legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              id="most_used_platform"
              label="Most used platform"
              value={form.most_used_platform}
              onChange={set("most_used_platform")}
              options={PLATFORMS}
              className={FIELD_CLASS}
              error={errors["most_used_platform"]}
            />
            <SelectField
              id="purpose_of_use"
              label="Main purpose"
              value={form.purpose_of_use}
              onChange={set("purpose_of_use")}
              options={PURPOSES}
              className={FIELD_CLASS}
              error={errors["purpose_of_use"]}
            />
            <TextField
              id="avg_daily_usage_hours"
              label="Daily usage (hours)"
              {...HOURS_PROPS}
              value={form.avg_daily_usage_hours}
              onChange={(e) => set("avg_daily_usage_hours")(e.target.value)}
              className={FIELD_CLASS}
              error={errors["avg_daily_usage_hours"]}
            />
            <TextField
              id="daily_unlocks"
              label="Phone unlocks per day"
              type="number"
              inputMode="numeric"
              min={0}
              max={2000}
              value={form.daily_unlocks}
              onChange={(e) => set("daily_unlocks")(e.target.value)}
              className={FIELD_CLASS}
              error={errors["daily_unlocks"]}
            />
          </div>
        </fieldset>

        <fieldset className="neo-card space-y-4 p-5 sm:p-6">
          <legend className="px-2 font-display text-lg font-bold text-foreground">Your day</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id="study_hours"
              label="Study (hours)"
              {...HOURS_PROPS}
              value={form.study_hours}
              onChange={(e) => set("study_hours")(e.target.value)}
              className={FIELD_CLASS}
              error={errors["study_hours"]}
            />
            <TextField
              id="physical_activity_hours"
              label="Physical activity (hours)"
              {...HOURS_PROPS}
              value={form.physical_activity_hours}
              onChange={(e) => set("physical_activity_hours")(e.target.value)}
              className={FIELD_CLASS}
              error={errors["physical_activity_hours"]}
            />
            <TextField
              id="sleep_hours_per_night"
              label="Sleep per night (hours)"
              {...HOURS_PROPS}
              value={form.sleep_hours_per_night}
              onChange={(e) => set("sleep_hours_per_night")(e.target.value)}
              className={FIELD_CLASS}
              error={errors["sleep_hours_per_night"]}
            />
            <SelectField
              id="stress_level"
              label="Stress level"
              value={form.stress_level}
              onChange={set("stress_level")}
              options={STRESS_LEVELS}
              className={FIELD_CLASS}
              error={errors["stress_level"]}
            />
          </div>
        </fieldset>

        {errors["form"] ? (
          <p role="alert" className="text-sm text-destructive">
            {errors["form"]}
          </p>
        ) : null}
        <Button
          type="submit"
          size="lg"
          variant="neo"
          className="font-display shadow-[4px_4px_0_var(--design-active)]"
          disabled={mutation.isPending}
        >
          {mutation.isPending ? "Predicting…" : "Show my score"}
        </Button>
      </form>
    </div>
  );
}
