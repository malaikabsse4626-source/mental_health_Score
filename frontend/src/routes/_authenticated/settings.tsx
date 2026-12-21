import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { format } from "date-fns";
import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { SelectField, TextField, toNumber } from "@/components/fields";
import { PageHeader } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { localApi } from "@/lib/local-api";
import { ACADEMIC_LEVELS, GENDERS } from "@/lib/options";
import { profileQuery } from "@/lib/queries";
import {
  collectMyData,
  consentsQuery,
  downloadFile,
  recordConsent,
  reminderSettingsQuery,
  saveReminderSettings,
} from "@/lib/tracker";
import type { Profile } from "@/lib/types";
import {
  emailSchema,
  fieldErrors,
  FOCUS_AREAS,
  passwordProblem,
  profileUpdateSchema,
} from "@/lib/validation";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Student Mental Health Score" },
      { name: "description", content: "Your details, reminders, privacy choices and account." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Settings — Student Mental Health Score" },
      {
        property: "og:description",
        content: "Your details, reminders, privacy choices and account.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProfilePage,
});

type Errors = Record<string, string>;
const SETTINGS_FIELD_CLASS =
  "border-2 border-design-ink bg-design-soft focus-visible:ring-design-cyan";
const text = (value: string | number | null) => (value === null ? "" : String(value));
const orNull = (value: string) => (value.trim() === "" ? null : value);

function ProfilePage() {
  const { data: state } = useSuspenseQuery(profileQuery);
  if (state.status !== "ready") return null;
  const { profile } = state;
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title="Settings and privacy"
        lead={`${profile.email} · member since ${format(new Date(profile.member_since), "d MMM yyyy")}`}
      />
      <DetailsForm profile={profile} />
      <div className="grid gap-6 md:grid-cols-2">
        <RemindersForm />
        <PrivacyChoices />
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <EmailForm />
        <PasswordForm />
      </div>
      <DeleteForm />
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="neo-card p-5">
      <h2 className="font-display text-lg font-bold text-foreground">{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function FormError({ message }: { message: string | undefined }) {
  return message ? (
    <p role="alert" className="text-sm text-destructive">
      {message}
    </p>
  ) : null;
}

function DetailsForm({ profile }: { profile: Profile }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    full_name: profile.full_name,
    gender: text(profile.gender),
    academic_level: text(profile.academic_level),
    sleep_goal_hours: text(profile.sleep_goal_hours),
    focus_area: text(profile.focus_area),
  });
  const [errors, setErrors] = useState<Errors>({});
  const set = (key: keyof typeof form) => (value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const mutation = useMutation({
    mutationFn: localApi.updateProfile,
    onSuccess: (next) => {
      queryClient.setQueryData(profileQuery.queryKey, next);
      toast.success("Details saved.");
    },
    onError: () => setErrors({ form: "We could not save your details. Please try again." }),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = profileUpdateSchema.safeParse({
      full_name: orNull(form.full_name),
      gender: orNull(form.gender),
      academic_level: orNull(form.academic_level),
      sleep_goal_hours: toNumber(form.sleep_goal_hours),
      focus_area: orNull(form.focus_area),
    });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    mutation.mutate(parsed.data);
  }

  return (
    <Section title="Your details">
      <form onSubmit={submit} noValidate className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <TextField
            id="full_name"
            label="Name"
            value={form.full_name}
            onChange={(e) => set("full_name")(e.target.value)}
            className={SETTINGS_FIELD_CLASS}
            error={errors["full_name"]}
          />
          <SelectField
            id="academic_level"
            label="Study level"
            value={form.academic_level}
            onChange={set("academic_level")}
            options={ACADEMIC_LEVELS}
            placeholder="Not set"
            className={SETTINGS_FIELD_CLASS}
            error={errors["academic_level"]}
          />
          <SelectField
            id="gender"
            label="Gender"
            value={form.gender}
            onChange={set("gender")}
            options={GENDERS}
            placeholder="Not set"
            className={SETTINGS_FIELD_CLASS}
            error={errors["gender"]}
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
            className={SETTINGS_FIELD_CLASS}
            error={errors["sleep_goal_hours"]}
          />
          <SelectField
            id="focus_area"
            label="What you want from this"
            value={form.focus_area}
            onChange={set("focus_area")}
            options={FOCUS_AREAS}
            placeholder="Not set"
            className={SETTINGS_FIELD_CLASS}
            error={errors["focus_area"]}
          />
        </div>
        <FormError message={errors["form"]} />
        <Button type="submit" variant="neo" disabled={mutation.isPending}>
          {mutation.isPending ? "Saving…" : "Save details"}
        </Button>
      </form>
    </Section>
  );
}

const REMINDERS = [
  ["daily_checkin", "Daily check-in"],
  ["missing_entries", "Missing days"],
  ["weekly_summary", "Weekly summary"],
] as const;

function RemindersForm() {
  const queryClient = useQueryClient();
  const { data: saved } = useSuspenseQuery(reminderSettingsQuery);
  const [values, setValues] = useState({
    daily_checkin: saved?.daily_checkin ?? true,
    missing_entries: saved?.missing_entries ?? true,
    weekly_summary: saved?.weekly_summary ?? true,
    authorization_expiry: saved?.authorization_expiry ?? true,
    reminder_time: (saved?.reminder_time ?? "20:00").slice(0, 5),
  });
  const mutation = useMutation({
    mutationFn: saveReminderSettings,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["reminders"] });
      toast.success("Reminders saved.");
    },
    onError: () => toast.error("We could not save your reminders."),
  });

  return (
    <Section title="Reminders">
      <form
        noValidate
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          mutation.mutate({ ...values, reminder_time: values.reminder_time || "20:00" });
        }}
      >
        {REMINDERS.map(([key, label]) => (
          <label key={key} className="flex items-center justify-between gap-4 text-sm">
            <span>{label}</span>
            <Switch
              aria-label={label}
              checked={values[key]}
              className="h-6 w-11 border-2 border-design-ink bg-design-soft p-0.5 data-[state=checked]:bg-design-lime data-[state=unchecked]:bg-design-soft"
              thumbClassName="bg-design-ink"
              onCheckedChange={(on) => setValues((v) => ({ ...v, [key]: on }))}
            />
          </label>
        ))}
        <TextField
          id="reminder_time"
          label="Daily reminder time"
          type="time"
          value={values.reminder_time}
          onChange={(e) => setValues((v) => ({ ...v, reminder_time: e.target.value }))}
          className={SETTINGS_FIELD_CLASS}
        />
        <Button type="submit" variant="neo-outline" disabled={mutation.isPending}>
          Save reminders
        </Button>
      </form>
    </Section>
  );
}

function PrivacyChoices() {
  const queryClient = useQueryClient();
  const { data: consents } = useSuspenseQuery(consentsQuery);
  const [exporting, setExporting] = useState(false);
  const choose = useMutation({
    mutationFn: ({ kind, granted }: { kind: "research" | "model_training"; granted: boolean }) =>
      recordConsent(kind, granted),
    onSuccess: async (_, { granted }) => {
      await queryClient.invalidateQueries({ queryKey: ["consents"] });
      toast.success(granted ? "Thank you — choice saved." : "Withdrawn for future use.");
    },
    onError: () => toast.error("We could not save your choice."),
  });

  async function exportData() {
    setExporting(true);
    try {
      const data = await collectMyData();
      downloadFile(JSON.stringify(data, null, 2), "my-mental-health-data.json", "application/json");
    } catch {
      toast.error("We could not prepare your data. Please try again.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <Section title="Privacy and your data">
      <div className="space-y-3">
        <label className="flex items-start justify-between gap-4 text-sm">
          <span>
            <span className="font-medium">Use my entries for research</span>
            <span className="block text-muted-foreground">
              Under a random ID, without name, email or notes.
            </span>
          </span>
          <Switch
            aria-label="Research use"
            checked={consents.research}
            disabled={choose.isPending}
            className="h-6 w-11 border-2 border-design-ink bg-design-soft p-0.5 data-[state=checked]:bg-design-lime data-[state=unchecked]:bg-design-soft"
            thumbClassName="bg-design-ink"
            onCheckedChange={(granted) => choose.mutate({ kind: "research", granted })}
          />
        </label>
        <label className="flex items-start justify-between gap-4 text-sm">
          <span>
            <span className="font-medium">Allow my entries to help train models</span>
            <span className="block text-muted-foreground">Withdrawing applies to future use.</span>
          </span>
          <Switch
            aria-label="Model training"
            checked={consents.model_training}
            disabled={choose.isPending}
            className="h-6 w-11 border-2 border-design-ink bg-design-soft p-0.5 data-[state=checked]:bg-design-lime data-[state=unchecked]:bg-design-soft"
            thumbClassName="bg-design-ink"
            onCheckedChange={(granted) => choose.mutate({ kind: "model_training", granted })}
          />
        </label>
        <div className="flex flex-wrap items-center gap-3 border-t pt-3">
          <Button variant="neo-outline" onClick={exportData} disabled={exporting}>
            {exporting ? "Preparing…" : "Download my data"}
          </Button>
          <Link
            to="/privacy"
            className="text-sm font-semibold text-foreground underline underline-offset-2 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-design-cyan"
          >
            Privacy policy
          </Link>
        </div>
      </div>
    </Section>
  );
}

function EmailForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setNotice("");
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) return setErrors({ email: "Enter a valid email address." });
    if (!password) return setErrors({ password: "Enter your current password." });
    setErrors({});
    setBusy(true);
    try {
      await localApi.changeEmail(parsed.data, password);
      setBusy(false);
      setPassword("");
      setNotice(`Email changed to ${parsed.data}.`);
    } catch (error) {
      setBusy(false);
      const message = error instanceof Error ? error.message : "We could not change your email.";
      setErrors({
        ...(message.toLowerCase().includes("password")
          ? { password: "Your current password is wrong." }
          : { email: message }),
      });
    }
  }

  return (
    <Section title="Change email">
      <form onSubmit={submit} noValidate className="space-y-4">
        <TextField
          id="new_email"
          label="New email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={SETTINGS_FIELD_CLASS}
          error={errors["email"]}
        />
        <TextField
          id="email_password"
          label="Current password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={SETTINGS_FIELD_CLASS}
          error={errors["password"]}
        />
        {notice ? (
          <p role="status" className="text-sm text-muted-foreground">
            {notice}
          </p>
        ) : null}
        <Button type="submit" variant="neo-outline" disabled={busy}>
          {busy ? "Saving…" : "Change email"}
        </Button>
      </form>
    </Section>
  );
}

function PasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!current) return setErrors({ current: "Enter your current password." });
    const problem = passwordProblem(next);
    if (problem) return setErrors({ next: problem });
    setErrors({});
    setBusy(true);
    try {
      await localApi.changePassword(current, next);
      setBusy(false);
      setCurrent("");
      setNext("");
      toast.success("Your password was changed.");
    } catch (error) {
      setBusy(false);
      const message = error instanceof Error ? error.message : "We could not change your password.";
      setErrors({
        ...(message.toLowerCase().includes("current password")
          ? { current: "Your current password is wrong." }
          : { next: message }),
      });
    }
  }

  return (
    <Section title="Change password">
      <form onSubmit={submit} noValidate className="space-y-4">
        <TextField
          id="current_password"
          label="Current password"
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          className={SETTINGS_FIELD_CLASS}
          error={errors["current"]}
        />
        <TextField
          id="new_password"
          label="New password"
          type="password"
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          error={errors["next"]}
          hint="At least 8 characters."
          className={SETTINGS_FIELD_CLASS}
        />
        <Button type="submit" variant="neo-outline" disabled={busy}>
          {busy ? "Saving…" : "Change password"}
        </Button>
      </form>
    </Section>
  );
}

function DeleteForm() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | undefined>();

  const mutation = useMutation({
    mutationFn: localApi.deleteAccount,
    onSuccess: async (outcome) => {
      if (!outcome.ok) return setError(outcome.error);
      await queryClient.cancelQueries();
      queryClient.clear();
      toast.success("Your account was deleted.");
      await navigate({ to: "/", replace: true });
    },
    onError: () => setError("We could not delete the account. Please try again."),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!password) return setError("Enter your password to confirm.");
    setError(undefined);
    mutation.mutate(password);
  }

  return (
    <Section title="Delete account">
      <form onSubmit={submit} noValidate className="max-w-sm space-y-4">
        <p className="text-sm text-muted-foreground">
          This removes your account, your profile and every check-in, activity and connected-app
          record. It cannot be undone.
        </p>
        <TextField
          id="delete_password"
          label="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={error}
          className={SETTINGS_FIELD_CLASS}
        />
        <Button
          type="submit"
          variant="destructive"
          className="border-2 border-design-ink shadow-[3px_3px_0_var(--design-ink)]"
          disabled={mutation.isPending}
        >
          {mutation.isPending ? "Deleting…" : "Delete my account"}
        </Button>
      </form>
    </Section>
  );
}
