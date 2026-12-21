import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";

import { SelectField, TextField, toNumber } from "@/components/fields";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { localApi } from "@/lib/local-api";
import { ACADEMIC_LEVELS, GENDERS } from "@/lib/options";
import { profileQuery } from "@/lib/queries";
import { consentsQuery, recordConsent, saveReminderSettings } from "@/lib/tracker";
import {
  fieldErrors,
  FOCUS_AREAS,
  profileUpdateSchema,
  type ProfileUpdate,
} from "@/lib/validation";

export const Route = createFileRoute("/_authenticated/onboarding")({
  head: () => ({
    meta: [
      { title: "Set up — Student Mental Health Score" },
      {
        name: "description",
        content: "A one-time setup before your first mental health estimate.",
      },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Set up — Student Mental Health Score" },
      {
        property: "og:description",
        content: "A one-time setup before your first mental health estimate.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Onboarding,
});

function Onboarding() {
  const { data: state } = useSuspenseQuery(profileQuery);
  const { data: consents } = useSuspenseQuery(consentsQuery);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const profile = state.status === "ready" ? state.profile : null;
  const [form, setForm] = useState({
    full_name: profile?.full_name ?? "",
    gender: profile?.gender ?? "",
    academic_level: profile?.academic_level ?? "",
    sleep_goal_hours: "8",
    focus_area: "",
    reminder_time: "20:00",
  });
  const [research, setResearch] = useState(false);
  const [training, setTraining] = useState(false);
  const [reminders, setReminders] = useState(true);
  const [privacy, setPrivacy] = useState(consents.privacy_policy);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (key: keyof typeof form) => (value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const mutation = useMutation({
    mutationFn: async (data: ProfileUpdate) => {
      if (!consents.privacy_policy) await recordConsent("privacy_policy", true);
      await recordConsent("research", research);
      await recordConsent("model_training", training);
      await saveReminderSettings({
        daily_checkin: reminders,
        missing_entries: reminders,
        weekly_summary: reminders,
        authorization_expiry: reminders,
        reminder_time: form.reminder_time || "20:00",
      });
      return localApi.updateProfile(data);
    },
    onSuccess: async (next) => {
      queryClient.setQueryData(profileQuery.queryKey, next);
      await queryClient.invalidateQueries({ queryKey: ["consents"] });
      await queryClient.invalidateQueries({ queryKey: ["reminders"] });
      await navigate({ to: "/checkin", replace: true });
    },
    onError: () => setErrors({ form: "We could not save your setup. Please try again." }),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!privacy) return setErrors({ privacy: "Please accept the privacy policy to continue." });
    const parsed = profileUpdateSchema.safeParse({
      full_name: form.full_name.trim() === "" ? null : form.full_name,
      gender: form.gender || null,
      academic_level: form.academic_level || null,
      sleep_goal_hours: toNumber(form.sleep_goal_hours),
      focus_area: form.focus_area || null,
      finish_onboarding: true,
    });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    mutation.mutate(parsed.data);
  }

  if (!profile) {
    return (
      <div className="panel mx-auto max-w-md p-8">
        <h1 className="text-2xl font-bold">Profile unavailable</h1>
        <p className="mt-3 text-muted-foreground">Please sign in again and retry setup.</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="panel mx-auto max-w-xl space-y-5 p-6 sm:p-8">
      <div>
        <h1 className="text-2xl font-bold">Welcome, {profile.full_name.split(" ")[0]}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          We ask this once. You can change any of it later in Settings.
        </p>
      </div>
      <TextField
        id="full_name"
        label="What should we call you?"
        value={form.full_name}
        onChange={(e) => set("full_name")(e.target.value)}
        error={errors["full_name"]}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          id="academic_level"
          label="Study level (optional)"
          value={form.academic_level}
          onChange={set("academic_level")}
          options={ACADEMIC_LEVELS}
          placeholder="Prefer not to say"
          error={errors["academic_level"]}
        />
        <SelectField
          id="gender"
          label="Gender (optional)"
          value={form.gender}
          onChange={set("gender")}
          options={GENDERS}
          placeholder="Prefer not to say"
          error={errors["gender"]}
        />
        <SelectField
          id="focus_area"
          label="What do you most want from this? (optional)"
          value={form.focus_area}
          onChange={set("focus_area")}
          options={FOCUS_AREAS}
          placeholder="Not sure yet"
          error={errors["focus_area"]}
        />
        <TextField
          id="sleep_goal_hours"
          label="Sleep goal (hours a night)"
          type="number"
          inputMode="decimal"
          min={3}
          max={14}
          step={0.5}
          value={form.sleep_goal_hours}
          onChange={(e) => set("sleep_goal_hours")(e.target.value)}
          error={errors["sleep_goal_hours"]}
        />
      </div>

      <div className="space-y-3 border-t pt-4">
        <h2 className="text-lg font-bold text-highlight">Reminders</h2>
        <label className="flex items-center justify-between gap-4 text-sm">
          <span>Remind me to check in each day</span>
          <Switch checked={reminders} onCheckedChange={setReminders} aria-label="Daily reminders" />
        </label>
        <TextField
          id="reminder_time"
          label="Reminder time"
          type="time"
          value={form.reminder_time}
          onChange={(e) => set("reminder_time")(e.target.value)}
        />
      </div>

      <div className="space-y-3 border-t pt-4">
        <h2 className="text-lg font-bold text-highlight">Your choices</h2>
        <label className="flex items-start justify-between gap-4 text-sm">
          <span>
            <span className="font-medium">Use my entries for research</span>
            <span className="block text-muted-foreground">
              Under a random research ID, never with your name, email or notes.
            </span>
          </span>
          <Switch checked={research} onCheckedChange={setResearch} aria-label="Research use" />
        </label>
        <label className="flex items-start justify-between gap-4 text-sm">
          <span>
            <span className="font-medium">Allow my entries to help train models</span>
            <span className="block text-muted-foreground">
              Optional and separate. You can withdraw either choice any time.
            </span>
          </span>
          <Switch checked={training} onCheckedChange={setTraining} aria-label="Model training" />
        </label>
        {consents.privacy_policy ? null : (
          <div>
            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                checked={privacy}
                onChange={(e) => setPrivacy(e.target.checked)}
                className="mt-1 size-4 accent-(--highlight)"
              />
              <span>
                I am 18 or older and I accept the{" "}
                <Link to="/privacy" className="text-highlight underline">
                  privacy policy
                </Link>
                .
              </span>
            </label>
            {errors["privacy"] ? (
              <p role="alert" className="mt-1 text-sm text-destructive">
                {errors["privacy"]}
              </p>
            ) : null}
          </div>
        )}
      </div>

      {errors["form"] ? (
        <p role="alert" className="text-sm text-destructive">
          {errors["form"]}
        </p>
      ) : null}
      <Button type="submit" size="lg" className="w-full" disabled={mutation.isPending}>
        {mutation.isPending ? "Saving…" : "Continue to score information"}
      </Button>
    </form>
  );
}
