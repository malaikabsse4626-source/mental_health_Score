import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { CATEGORY_LABELS, PageHeader, Panel } from "@/components/bits";
import { TextField, toNumber } from "@/components/fields";
import { Button } from "@/components/ui/button";
import { formatMinutes, todayKey } from "@/lib/insights";
import { activitiesQuery, deleteActivity, saveActivity } from "@/lib/tracker";
import {
  ACTIVITY_CATEGORIES,
  activitySchema,
  fieldErrors,
  type ActivityCategory,
} from "@/lib/validation";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/activities")({
  validateSearch: (s: Record<string, unknown>): { date?: string } => {
    const d = s["date"];
    return typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) ? { date: d } : {};
  },
  head: () => ({
    meta: [
      { title: "Activities — Student Mental Health Score" },
      { name: "description", content: "Log what you did today." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Activities — Student Mental Health Score" },
      { property: "og:description", content: "Log what you did today." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ActivitiesPage,
});

const QUICK = [15, 30, 60, 120];
const blank = { hours: "", minutes: "", label: "", notes: "" };
const FIELD_CLASS = "border-2 border-design-ink bg-design-soft focus-visible:ring-design-cyan";

function ActivitiesPage() {
  const { date } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const queryClient = useQueryClient();
  const { data: activities } = useSuspenseQuery(activitiesQuery());
  const day = date && date <= todayKey() ? date : todayKey();
  const entries = activities.filter((a) => a.entry_date === day);

  const [category, setCategory] = useState<ActivityCategory>("study");
  const [form, setForm] = useState(blank);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (key: keyof typeof form) => (value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));
  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["activities"] }),
      queryClient.invalidateQueries({ queryKey: ["support-plan"] }),
    ]);
  };

  const save = useMutation({
    mutationFn: saveActivity,
    onSuccess: async () => {
      await refresh();
      toast.success("Activity added.");
      setForm(blank);
    },
    onError: () => setErrors({ form: "We could not save that. Please try again." }),
  });
  const remove = useMutation({
    mutationFn: deleteActivity,
    onSuccess: async () => {
      await refresh();
      toast.success("Activity deleted.");
    },
    onError: () => toast.error("We could not delete that."),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const total = (toNumber(form.hours) ?? 0) * 60 + (toNumber(form.minutes) ?? 0);
    const parsed = activitySchema.safeParse({
      entry_date: day,
      category,
      minutes: total === 0 ? null : total,
      sessions: null,
      label: form.label,
      notes: form.notes,
    });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    save.mutate(parsed.data);
  }

  return (
    <div>
      <PageHeader
        title="Activities"
        lead={
          day === todayKey()
            ? "What did today look like?"
            : format(parseISO(day), "EEEE d MMM yyyy")
        }
        action={
          <input
            type="date"
            aria-label="Day"
            value={day}
            max={todayKey()}
            onChange={(e) =>
              void navigate({ search: e.target.value ? { date: e.target.value } : {} })
            }
            className="h-9 rounded-md border-2 border-design-ink bg-card px-3 text-sm shadow-[3px_3px_0_var(--design-ink)] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-design-cyan"
          />
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Add an activity" variant="neo">
          <form onSubmit={submit} noValidate className="space-y-4">
            <div role="radiogroup" aria-label="Category" className="flex flex-wrap gap-2">
              {ACTIVITY_CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={category === c}
                  onClick={() => setCategory(c)}
                  className={cn(
                    "rounded-full border-2 border-design-ink px-3 py-1.5 text-sm transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-design-cyan",
                    category === c
                      ? "bg-design-lime font-semibold text-design-active shadow-[2px_2px_0_var(--design-ink)]"
                      : "bg-card text-foreground hover:bg-design-cyan",
                  )}
                >
                  {CATEGORY_LABELS[c]}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <TextField
                id="hours"
                label="Hours"
                type="number"
                inputMode="numeric"
                min={0}
                max={24}
                value={form.hours}
                onChange={(e) => set("hours")(e.target.value)}
                className={FIELD_CLASS}
              />
              <TextField
                id="minutes"
                label="Minutes"
                type="number"
                inputMode="numeric"
                min={0}
                max={59}
                value={form.minutes}
                onChange={(e) => set("minutes")(e.target.value)}
                className={FIELD_CLASS}
                error={errors["minutes"]}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {QUICK.map((m) => (
                <Button
                  key={m}
                  type="button"
                  size="sm"
                  variant="neo-outline"
                  aria-pressed={
                    (toNumber(form.hours) ?? 0) * 60 + (toNumber(form.minutes) ?? 0) === m
                  }
                  className="h-7 rounded-full border-design-ink bg-design-cyan px-3 text-xs text-design-active shadow-[2px_2px_0_var(--design-ink)] hover:bg-design-lime"
                  onClick={() =>
                    setForm((p) => ({
                      ...p,
                      hours: m >= 60 ? String(m / 60) : "",
                      minutes: m < 60 ? String(m) : "",
                    }))
                  }
                >
                  {formatMinutes(m)}
                </Button>
              ))}
            </div>
            <TextField
              id="label"
              label="What was it? (optional)"
              value={form.label}
              maxLength={60}
              onChange={(e) => set("label")(e.target.value)}
              className={FIELD_CLASS}
              error={errors["label"]}
            />
            <TextField
              id="activity_notes"
              label="Notes (optional)"
              value={form.notes}
              maxLength={500}
              onChange={(e) => set("notes")(e.target.value)}
              className={FIELD_CLASS}
              error={errors["notes"]}
            />
            {errors["form"] ? (
              <p role="alert" className="text-sm text-destructive">
                {errors["form"]}
              </p>
            ) : null}
            <div className="flex gap-2">
              <Button type="submit" variant="neo" disabled={save.isPending}>
                {save.isPending ? "Saving…" : "Add activity"}
              </Button>
            </div>
          </form>
        </Panel>

        <Panel
          title={`Logged (${formatMinutes(entries.reduce((s, e) => s + e.minutes, 0) || 0)})`}
          variant="neo"
        >
          {entries.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing logged for this day yet.</p>
          ) : (
            <ul className="divide-y-2 divide-border">
              {entries.map((entry) => (
                <li
                  key={entry.id}
                  data-testid="activity-row"
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate font-display font-semibold">
                      {CATEGORY_LABELS[entry.category]} · {formatMinutes(entry.minutes)}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {[entry.label, entry.notes, entry.source === "import" ? "imported" : null]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(entry.id)}
                    >
                      Delete
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
