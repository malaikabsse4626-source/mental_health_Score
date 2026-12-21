import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import { useState } from "react";

import { PageHeader, Panel } from "@/components/bits";
import { LevelCard, useCurrentLevel } from "@/components/tier";
import { Button } from "@/components/ui/button";
import { daysAgoKey } from "@/lib/insights";
import { localApi, type ApiSupportPlan } from "@/lib/local-api";
import { shareSummary, telLink, whatsappLink } from "@/lib/referrals";
import {
  CHECKIN_WINDOW_DAYS,
  crisisServices,
  helplinesFor,
  TIER_RULES,
  type SupportSection,
  type Tier,
} from "@/lib/tiers";
import {
  checkinsQuery,
  referralServicesQuery,
  supportPlanQuery,
  type ReferralService,
  type SupportPlan,
} from "@/lib/tracker";
import { cn } from "@/lib/utils";

const DESCRIPTION = "Suggestions and support matched to how you have been doing.";

export const Route = createFileRoute("/_authenticated/support")({
  head: () => ({
    meta: [
      { title: "Support — Student Mental Health Score" },
      { name: "description", content: DESCRIPTION },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Support — Student Mental Health Score" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Support,
});

const ALL_SECTIONS: readonly SupportSection[] = ["crisis", "counsellor", "self_help"];

const SELF_HELP: [string, string][] = [
  [
    "Sleep",
    "Keep the same bedtime and wake-up time, including weekends, and put screens away half an hour before.",
  ],
  ["Movement", "Short, regular activity helps more than an occasional long session."],
  ["Breaks", "Work in blocks with short breaks; rest is part of studying, not time lost."],
  ["People", "Stay in touch with friends or family, even with a short message."],
  ["Checking in", "A daily check-in makes it easier to notice what helps you and what doesn't."],
];

const TITLES: Record<SupportSection, string> = {
  crisis: "If you need help right now",
  counsellor: "Talk to a counsellor",
  guided_plan: "Your personalized action plan",
  self_help: "Self-help ideas",
};

const COST: Record<string, string> = { free: "Free", subsidized: "Reduced cost", paid: "Paid" };

function ServiceCard({ service }: { service: ReferralService }) {
  const emergency = service.service_type === "emergency";
  const facts = [
    service.opening_hours,
    service.cost ? COST[service.cost] : null,
    service.languages.length > 0 ? service.languages.join(", ") : null,
  ].filter((fact): fact is string => Boolean(fact));

  return (
    <li
      data-testid="service"
      className={cn(
        "grid gap-3 rounded-lg border border-design-ink bg-design-soft p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center",
        emergency && "border-2 border-destructive",
      )}
    >
      <div className="min-w-0 space-y-1">
        <p className="font-display font-bold">
          {service.name}
          {service.phone ? (
            <span
              className={cn("ml-2", emergency ? "text-xl text-destructive" : "text-design-ink")}
            >
              {service.phone}
            </span>
          ) : null}
        </p>
        {service.city_or_campus ? (
          <p className="text-xs text-muted-foreground">{service.city_or_campus}</p>
        ) : null}
        {facts.length > 0 ? <p>{facts.join(" · ")}</p> : null}
        {service.notes ? <p className="text-muted-foreground">{service.notes}</p> : null}
        <p className="text-xs text-muted-foreground">
          {service.last_verified
            ? `Details checked on ${format(parseISO(service.last_verified), "d MMM yyyy")}`
            : "Details not yet checked"}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {service.phone ? (
          <Button asChild size="sm" variant={emergency ? "destructive" : "neo-outline"}>
            <a href={telLink(service.phone)}>Call {emergency ? service.phone : ""}</a>
          </Button>
        ) : null}
        {service.whatsapp ? (
          <Button asChild size="sm" variant="neo-outline">
            <a href={whatsappLink(service.whatsapp)} target="_blank" rel="noreferrer">
              WhatsApp
            </a>
          </Button>
        ) : null}
        {service.email ? (
          <Button asChild size="sm" variant="neo-outline">
            <a href={`mailto:${service.email}`}>Email</a>
          </Button>
        ) : null}
        {service.booking_url ? (
          <Button asChild size="sm" variant="neo-outline">
            <a href={service.booking_url} target="_blank" rel="noreferrer">
              Book
            </a>
          </Button>
        ) : null}
      </div>
    </li>
  );
}

/** Copies the last week's scores, only after the person has read what will be copied. */
function ShareSummary() {
  const { data: checkins } = useSuspenseQuery(checkinsQuery());
  const [step, setStep] = useState<"idle" | "confirm" | "copied" | "failed">("idle");
  const recent = checkins.filter((c) => c.entry_date > daysAgoKey(CHECKIN_WINDOW_DAYS));
  if (recent.length === 0) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareSummary(recent));
      setStep("copied");
    } catch {
      setStep("failed");
    }
  };

  return (
    <div className="space-y-3 rounded-lg border-2 border-design-ink bg-design-cyan p-4 text-design-ink shadow-[3px_3px_0_var(--design-ink)]">
      <p>
        It can help to tell a counsellor how your week went. Nothing leaves this app unless you copy
        it and send it yourself.
      </p>
      {step === "confirm" ? (
        <>
          <p>
            This copies the dates and your own 1–10 scores from your last {recent.length}{" "}
            {recent.length === 1 ? "check-in" : "check-ins"} — no name, no notes. You choose who to
            paste it to.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="neo" onClick={copy}>
              Yes, copy it
            </Button>
            <Button size="sm" variant="neo-outline" onClick={() => setStep("idle")}>
              Cancel
            </Button>
          </div>
        </>
      ) : (
        <Button size="sm" variant="neo-outline" onClick={() => setStep("confirm")}>
          Copy this week's scores to share
        </Button>
      )}
      <p role="status" className="text-xs text-design-ink">
        {step === "copied" ? "Copied. Paste it into your message." : null}
        {step === "failed"
          ? "Couldn't copy. You can download your data in Settings instead."
          : null}
      </p>
    </div>
  );
}

const PRIVACY_NOTE =
  "This app never sends your score or your details to any of these services. You decide whether to get in touch and what to tell them.";

function SectionBody({ section, tier }: { section: SupportSection; tier: Tier | null }) {
  const { data: services } = useSuspenseQuery(referralServicesQuery);

  if (section === "crisis") {
    return (
      <div className="space-y-3 text-sm">
        <p>
          If you are in immediate danger or thinking about harming yourself, call 1122 now, or go to
          the nearest hospital emergency department.
        </p>
        <ul className="space-y-2">
          {crisisServices(services).map((service) => (
            <ServiceCard key={service.id} service={service} />
          ))}
        </ul>
        <p>
          You don't have to handle this alone: tell someone nearby that you trust — a family member,
          a friend, a teacher — how you are feeling today, and ask them to stay with you.
        </p>
        <p className="text-muted-foreground">
          A helpline is support, not a replacement for emergency care.
        </p>
      </div>
    );
  }

  if (section === "counsellor") {
    const helplines = helplinesFor(tier, services);
    return (
      <div className="space-y-3 text-sm">
        <p>
          A counsellor can help you make sense of what is going on; this app can't. These services
          are confidential, and you choose which one to contact.
        </p>
        {tier === "high" ? (
          <p className="font-medium text-warning">
            Pick one and get in touch today or tomorrow. A short call or message is enough to start.
          </p>
        ) : null}
        <ul className="space-y-2">
          {helplines.map((service) => (
            <ServiceCard key={service.id} service={service} />
          ))}
        </ul>
        <ShareSummary />
        <p className="text-muted-foreground">{PRIVACY_NOTE}</p>
      </div>
    );
  }

  if (section === "guided_plan") {
    return <p className="text-sm">Your personalized recommendations are shown above.</p>;
  }

  return (
    <dl className="space-y-2 text-sm">
      {SELF_HELP.map(([topic, tip]) => (
        <div key={topic} className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2">
          <dt className="font-semibold text-foreground">{topic}</dt>
          <dd>{tip}</dd>
        </div>
      ))}
    </dl>
  );
}

function RecommendationCard({ activity }: { activity: SupportPlan["recommendations"][number] }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const statusMutation = useMutation({
    mutationFn: (status: "pending" | "completed" | "skipped") =>
      localApi.setSupportActivityStatus(activity.id, status),
    onSuccess: (plan) => {
      queryClient.setQueryData<ApiSupportPlan | null>(supportPlanQuery.queryKey, plan);
      setError("");
    },
    onError: (cause) =>
      setError(cause instanceof Error ? cause.message : "Could not update this activity."),
  });
  const feedbackMutation = useMutation({
    mutationFn: (rating: 1 | 5) => localApi.submitSupportFeedback(activity.id, rating),
    onSuccess: (plan) => {
      queryClient.setQueryData<ApiSupportPlan | null>(supportPlanQuery.queryKey, plan);
      setError("");
    },
    onError: (cause) =>
      setError(cause instanceof Error ? cause.message : "Could not save your feedback."),
  });
  const busy = statusMutation.isPending || feedbackMutation.isPending;

  return (
    <li className="space-y-3 rounded-lg border-2 border-design-ink bg-design-soft p-4 shadow-[3px_3px_0_var(--design-ink)]">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="font-display text-lg font-bold text-design-ink">{activity.title}</h3>
        <span className="rounded-full border border-design-ink bg-card px-2 py-1 text-xs font-semibold capitalize">
          {activity.status}
        </span>
      </div>
      <p className="text-sm">{activity.suggestion}</p>
      <p className="text-sm text-muted-foreground">
        {activity.duration_minutes} min · {activity.cadence}
      </p>
      <p className="text-sm">
        <span className="font-semibold">Why this was suggested: </span>
        {activity.personalization_basis}.
      </p>
      {activity.adaptation_note ? (
        <p className="text-sm text-muted-foreground">{activity.adaptation_note}</p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {activity.status === "pending" ? (
          <>
            <Button
              size="sm"
              variant="neo"
              disabled={busy}
              onClick={() => statusMutation.mutate("completed")}
            >
              Mark complete
            </Button>
            <Button
              size="sm"
              variant="neo-outline"
              disabled={busy}
              onClick={() => statusMutation.mutate("skipped")}
            >
              Skip for now
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            variant="neo-outline"
            disabled={busy}
            onClick={() => statusMutation.mutate("pending")}
          >
            Undo status
          </Button>
        )}
        <Button
          size="sm"
          variant={activity.feedback_rating === 5 ? "neo" : "neo-outline"}
          disabled={busy}
          onClick={() => feedbackMutation.mutate(5)}
        >
          Helpful
        </Button>
        <Button
          size="sm"
          variant={activity.feedback_rating === 1 ? "neo" : "neo-outline"}
          disabled={busy}
          onClick={() => feedbackMutation.mutate(1)}
        >
          Not for me
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </li>
  );
}

function PersonalizedPlan() {
  const { data: plan, isPending, error } = useQuery(supportPlanQuery);

  return (
    <Panel title="Your personalized action plan" variant="neo">
      {isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          Preparing suggestions from your latest saved information…
        </p>
      ) : error ? (
        <p role="alert" className="text-sm text-destructive">
          {error instanceof Error
            ? error.message
            : "Your plan could not be loaded. Please try again."}
        </p>
      ) : plan === null || plan === undefined ? (
        <div className="space-y-3 text-sm">
          <p>
            A saved model score is needed to prepare personalized suggestions. Complete your daily
            check-in and score estimate first.
          </p>
          <Button asChild variant="neo">
            <Link to="/checkin">Go to daily check-in</Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
            <div className="w-fit rounded-lg border-2 border-design-ink bg-design-lime px-4 py-3 text-design-ink shadow-[3px_3px_0_var(--design-ink)]">
              <p className="text-xs font-semibold uppercase">Latest model estimate</p>
              <p className="font-display text-3xl font-bold">
                {plan.current_score.toFixed(2)} / 10
              </p>
            </div>
            <div className="space-y-1 text-sm">
              <p>{plan.safety.disclaimer}</p>
              <p className="text-muted-foreground">
                Saved {format(parseISO(plan.prediction_created_at), "d MMM yyyy, HH:mm")} ·{" "}
                {plan.score_model_version}
              </p>
              <p className="text-muted-foreground">{plan.context.score_context_note}</p>
            </div>
          </div>

          {plan.score_history.length > 1 ? (
            <details className="rounded-lg border border-design-ink bg-card px-3 py-2">
              <summary className="cursor-pointer text-sm font-semibold">
                Recent model estimates
              </summary>
              <ol className="mt-2 space-y-1 text-sm">
                {plan.score_history.map((point) => (
                  <li
                    key={`${point.predicted_at}-${point.model_version}`}
                    className="flex justify-between gap-3"
                  >
                    <span>{format(parseISO(point.predicted_at), "d MMM yyyy, HH:mm")}</span>
                    <span className="font-semibold">{point.score.toFixed(2)} / 10</span>
                  </li>
                ))}
              </ol>
            </details>
          ) : null}

          {plan.recommendations.length > 0 ? (
            <ol className="space-y-3">
              {plan.recommendations.map((activity) => (
                <RecommendationCard key={activity.id} activity={activity} />
              ))}
            </ol>
          ) : (
            <p className="rounded-lg border border-design-ink bg-card p-4 text-sm">
              {plan.next_step}
            </p>
          )}
          <div className="space-y-2 rounded-lg border border-design-ink bg-design-cyan p-4 text-sm text-design-ink">
            <p>{plan.safety.urgent_support}</p>
            {plan.context.reference_note ? (
              <p className="text-xs">{plan.context.reference_note}</p>
            ) : null}
          </div>
        </div>
      )}
    </Panel>
  );
}

function Support() {
  const level = useCurrentLevel();
  const tier = level?.tier ?? null;
  const routed: readonly SupportSection[] = level
    ? TIER_RULES[level.tier].sections.filter((section) => section !== "guided_plan")
    : ["self_help"];
  const others = ALL_SECTIONS.filter((s) => !routed.includes(s));

  return (
    <div className="space-y-6">
      <PageHeader title="Support" lead="What might help, based on how you have been doing." />

      <PersonalizedPlan />

      {level ? (
        <LevelCard tier={level.tier} source={level.source} showLink={false} design />
      ) : (
        <section className="neo-card grid items-center gap-4 p-5 sm:grid-cols-[minmax(0,1fr)_auto]">
          <p className="text-sm text-muted-foreground">
            You don't have a level yet. It appears after three check-ins in a week, or after a model
            estimate.
          </p>
          <Button asChild variant="neo">
            <Link to="/checkin">Check in now</Link>
          </Button>
        </section>
      )}

      <div className="space-y-6" data-testid="routed-sections">
        {routed.map((section) => (
          <Panel key={section} title={TITLES[section]} variant="neo">
            <SectionBody section={section} tier={tier} />
          </Panel>
        ))}
      </div>

      <Panel title="More support" variant="neo">
        <div className="space-y-2">
          {others.map((section) => (
            <details
              key={section}
              className="rounded-lg border border-design-ink bg-design-soft px-3 py-2"
            >
              <summary className="cursor-pointer text-sm font-semibold focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-design-cyan">
                {TITLES[section]}
              </summary>
              <div className="mt-3">
                <SectionBody section={section} tier={tier} />
              </div>
            </details>
          ))}
        </div>
      </Panel>
    </div>
  );
}
