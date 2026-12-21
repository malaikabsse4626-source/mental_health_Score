import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";

import { ScoreGauge } from "@/components/score-gauge";
import { TierLabel } from "@/components/tier";
import { Button } from "@/components/ui/button";
import { historyQuery } from "@/lib/queries";
import { TIER_RULES, tierFromEstimate } from "@/lib/tiers";

export const Route = createFileRoute("/_authenticated/predicting")({
  validateSearch: (search: Record<string, unknown>): { submissionId?: number } => {
    const submissionId = Number(search["submissionId"]);
    return Number.isSafeInteger(submissionId) && submissionId > 0 ? { submissionId } : {};
  },
  head: () => ({
    meta: [
      { title: "Your mental health estimate — Student Mental Health Score" },
      { name: "description", content: "View your saved mental health score estimate." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PredictingPage,
});

function PredictingPage() {
  const { submissionId } = Route.useSearch();
  const { data: history } = useSuspenseQuery(historyQuery);
  const result = history.find((item) => item.id === submissionId);

  if (!result) {
    return (
      <section className="neo-card mx-auto max-w-xl space-y-4 p-6 text-center">
        <h1 className="font-display text-2xl font-bold">Estimate unavailable</h1>
        <p className="text-sm text-muted-foreground">
          This estimate could not be found in your recent history. Return to your dashboard or
          review your saved history.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button asChild variant="neo">
            <Link to="/dashboard">Back to dashboard</Link>
          </Button>
          <Button asChild variant="neo-outline">
            <Link to="/history">View history</Link>
          </Button>
        </div>
      </section>
    );
  }

  const tier = tierFromEstimate(result.prediction, result.model_version);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header className="space-y-2">
        <p className="inline-flex rounded-full border border-design-ink bg-design-cyan px-2 py-1 text-xs font-semibold text-design-active">
          Step 2 of 2 · Saved estimate
        </p>
        <h1 className="font-display text-2xl font-bold sm:text-3xl">Your mental health estimate</h1>
        <p className="text-muted-foreground">
          Your score information has been processed and this estimate has been saved.
        </p>
      </header>
      <section className="neo-card space-y-5 p-6 text-center sm:p-8" aria-live="polite">
        {tier ? (
          <div className="space-y-2">
            <p>
              <span
                className={`inline-flex rounded-full border-2 px-4 py-1 ${tier === "moderate" ? "border-design-ink bg-design-lime" : "border-design-ink bg-design-soft"}`}
              >
                <TierLabel
                  tier={tier}
                  className={tier === "moderate" ? "text-design-active" : undefined}
                />
              </span>
            </p>
            <p className="text-sm text-muted-foreground">{TIER_RULES[tier].summary}</p>
          </div>
        ) : null}
        <ScoreGauge score={result.prediction} />
        <p className="text-sm text-muted-foreground">
          This is a statistical estimate based on the model's training data, not a diagnosis or
          medical advice.
        </p>
        <p className="text-xs text-muted-foreground">
          Daily check-in ratings are tracked separately and are not inputs to this model.
        </p>
        <p className="text-xs text-muted-foreground">
          The model was trained using{" "}
          <a
            href="https://www.kaggle.com/datasets/shivasingh4945/student-social-media-and-mental-health-impact"
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-foreground underline underline-offset-2 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-design-cyan"
          >
            Student Social Media &amp; Mental Health Impact
          </a>{" "}
          by Shiva Singh on Kaggle.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          {tier ? (
            <Button asChild variant="neo">
              <Link to="/support">See what may help</Link>
            </Button>
          ) : null}
          <Button asChild variant="neo">
            <Link to="/dashboard">View dashboard</Link>
          </Button>
          <Button asChild variant="neo-outline">
            <Link to="/history">View history</Link>
          </Button>
        </div>
      </section>
    </div>
  );
}
