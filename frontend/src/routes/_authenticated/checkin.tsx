import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { PageHeader, RatingScale } from "@/components/bits";
import { PredictForm } from "@/components/predict-form";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import { usePredictionSubmission } from "@/hooks/use-prediction-submission";
import { todayKey } from "@/lib/insights";
import { historyQuery, profileQuery } from "@/lib/queries";
import { checkinsQuery, saveCheckin, type Checkin } from "@/lib/tracker";
import type { Profile } from "@/lib/types";
import { checkinSchema, fieldErrors, predictSchema, RATINGS } from "@/lib/validation";

export const Route = createFileRoute("/_authenticated/checkin")({
  validateSearch: (s: Record<string, unknown>): { date?: string; estimate?: boolean } => {
    const d = s["date"];
    return {
      ...(typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) ? { date: d } : {}),
      ...(s["estimate"] === true || s["estimate"] === "true" ? { estimate: true } : {}),
    };
  },
  head: () => ({
    meta: [
      { title: "Daily check-in — Student Mental Health Score" },
      { name: "description", content: "A one-minute check-in on how today went." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Daily check-in — Student Mental Health Score" },
      { property: "og:description", content: "A one-minute check-in on how today went." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CheckinPage,
});

const SCALES: Record<(typeof RATINGS)[number], [string, string, string]> = {
  mood: ["Mood", "Very low", "Very good"],
  stress: ["Stress", "Calm", "Very stressed"],
  anxiety: ["Anxiety", "None", "A lot"],
  energy: ["Energy", "Drained", "Energised"],
  sleep_quality: ["Sleep quality last night", "Poor", "Great"],
  pressure: ["Study or work pressure", "Light", "Heavy"],
  social: ["Social interaction", "None", "Plenty"],
  physical_activity: ["Physical activity", "None", "Very active"],
};

function CheckinPage() {
  const { date, estimate } = Route.useSearch();
  const { data: checkins } = useSuspenseQuery(checkinsQuery());
  const { data: history } = useSuspenseQuery(historyQuery);
  const { data: state } = useSuspenseQuery(profileQuery);
  const day = date && date <= todayKey() ? date : todayKey();
  const existing = checkins.find((c) => c.entry_date === day);
  if (state.status !== "ready") {
    return <p role="alert">Your profile is unavailable. Please sign in again.</p>;
  }
  const latestPrediction = history[0];
  const checkinTime = existing ? Date.parse(existing.updated_at) : Number.NaN;
  const predictionTime = latestPrediction ? Date.parse(latestPrediction.created_at) : Number.NaN;
  const needsEstimate =
    day === todayKey() &&
    existing !== undefined &&
    (estimate === true ||
      !Number.isFinite(checkinTime) ||
      !Number.isFinite(predictionTime) ||
      predictionTime < checkinTime);
  // Remount when the day changes so the form starts from that day's saved answers.
  return (
    <CheckinForm
      key={day}
      day={day}
      existing={existing}
      profile={state.profile}
      needsEstimate={needsEstimate}
    />
  );
}

function savedModelInput(profile: Profile) {
  const parsed = predictSchema.safeParse({
    age: profile.age,
    gender: profile.gender,
    country: profile.country,
    academic_level: profile.academic_level,
    most_used_platform: profile.most_used_platform,
    purpose_of_use: profile.purpose_of_use,
    avg_daily_usage_hours: profile.avg_daily_usage_hours,
    daily_unlocks: profile.daily_unlocks,
    study_hours: profile.study_hours,
    physical_activity_hours: profile.physical_activity_hours,
    sleep_hours_per_night: profile.sleep_hours_per_night,
    stress_level: profile.stress_level,
  });
  return parsed.success ? parsed.data : null;
}

function CheckinForm({
  day,
  existing,
  profile,
  needsEstimate,
}: {
  day: string;
  existing: Checkin | undefined;
  profile: Profile;
  needsEstimate: boolean;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const prediction = usePredictionSubmission();
  const mutatePrediction = prediction.mutateAsync;
  const modelInput = useMemo(() => savedModelInput(profile), [profile]);
  const [estimateRequired, setEstimateRequired] = useState(needsEstimate);
  const [showModelInfo, setShowModelInfo] = useState(needsEstimate && !modelInput);
  const [predictionError, setPredictionError] = useState("");
  const predictionStarted = useRef(false);
  const [overall, setOverall] = useState(existing?.overall_score ?? 6);
  const [ratings, setRatings] = useState<Record<string, number | null>>(() =>
    Object.fromEntries(RATINGS.map((key) => [key, existing?.[key] ?? null])),
  );
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const estimate = useCallback(
    async (input: NonNullable<typeof modelInput>) => {
      setPredictionError("");
      try {
        const outcome = await mutatePrediction(input);
        if (!outcome.ok) setPredictionError(outcome.error);
      } catch (error) {
        setPredictionError(
          error instanceof Error ? error.message : "The score could not be estimated. Try again.",
        );
      }
    },
    [mutatePrediction],
  );

  useEffect(() => {
    if (!estimateRequired) return;
    if (!modelInput) {
      setShowModelInfo(true);
      return;
    }
    if (predictionStarted.current) return;
    predictionStarted.current = true;
    void estimate(modelInput);
  }, [estimate, estimateRequired, modelInput]);

  const mutation = useMutation({
    mutationFn: saveCheckin,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["checkins"] });
      await queryClient.invalidateQueries({ queryKey: ["support-plan"] });
      toast.success("Check-in saved.");
      if (day === todayKey()) return setEstimateRequired(true);
      await navigate({ to: "/dashboard" });
    },
    onError: () => setErrors({ form: "We could not save your check-in. Please try again." }),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = checkinSchema.safeParse({
      entry_date: day,
      overall_score: overall,
      ...ratings,
      notes,
    });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    mutation.mutate(parsed.data);
  }

  if (showModelInfo) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Check-in saved"
          lead="Add the model details that are missing to see today's estimate."
        />
        <PredictForm profile={profile} afterCheckin />
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="mx-auto max-w-xl">
      <PageHeader
        title={
          day === todayKey()
            ? "How was today?"
            : `Check-in for ${format(parseISO(day), "d MMM yyyy")}`
        }
        lead={
          existing
            ? "You already checked in — change anything and save."
            : "A few taps. About a minute."
        }
        action={
          <Button asChild variant="neo-outline">
            <Link to="/activities" search={{ date: day }}>
              Log activities
            </Link>
          </Button>
        }
      />
      <div className="neo-card space-y-5 p-4 sm:p-6">
        <div className="space-y-2 border-b-2 border-border pb-5">
          <div className="flex items-baseline justify-between">
            <Label htmlFor="overall" className="font-display font-bold">
              Overall, how are you doing?
            </Label>
            <span
              className="rounded-md border-2 border-design-ink bg-design-lime px-2 py-1 font-display text-sm font-bold tabular-nums text-design-ink"
              data-testid="overall-value"
            >
              {overall}
              <span className="text-sm text-muted-foreground"> / 10</span>
            </span>
          </div>
          <Slider
            id="overall"
            aria-label="Overall score"
            className="mt-4"
            min={1}
            max={10}
            step={1}
            value={[overall]}
            onValueChange={(v) => setOverall(v[0] ?? overall)}
          />
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Really struggling</span>
            <span>Doing great</span>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {RATINGS.map((key) => (
            <RatingScale
              key={key}
              id={key}
              label={SCALES[key][0]}
              low={SCALES[key][1]}
              high={SCALES[key][2]}
              value={ratings[key] ?? null}
              onChange={(value) => setRatings((prev) => ({ ...prev, [key]: value }))}
              error={errors[key]}
            />
          ))}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="notes" className="font-display font-bold">
            Notes (optional)
          </Label>
          <Textarea
            id="notes"
            value={notes}
            maxLength={1000}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Anything worth remembering about today"
            className="min-h-24 border-2 border-design-ink bg-design-soft focus-visible:ring-design-cyan"
          />
          {errors["notes"] ? (
            <p role="alert" className="text-sm text-destructive">
              {errors["notes"]}
            </p>
          ) : null}
        </div>

        {errors["form"] ? (
          <p role="alert" className="text-sm text-destructive">
            {errors["form"]}
          </p>
        ) : null}
        {prediction.isPending ? (
          <p role="status" className="text-sm text-muted-foreground">
            Check-in saved. Estimating today's score…
          </p>
        ) : null}
        {predictionError ? (
          <div className="space-y-2">
            <p role="alert" className="text-sm text-destructive">
              {predictionError}
            </p>
            {modelInput ? (
              <Button
                type="button"
                variant="neo-outline"
                disabled={prediction.isPending}
                onClick={() => void estimate(modelInput)}
              >
                Retry score estimate
              </Button>
            ) : null}
          </div>
        ) : null}
        <Button
          type="submit"
          size="lg"
          variant="neo"
          className="w-full font-display font-bold shadow-[4px_4px_0_var(--design-active)]"
          disabled={mutation.isPending || prediction.isPending}
        >
          {mutation.isPending
            ? "Saving…"
            : prediction.isPending
              ? "Estimating score…"
              : existing
                ? "Update check-in"
                : "Save check-in"}
        </Button>
      </div>
    </form>
  );
}
