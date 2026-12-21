import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";
import { historyQuery } from "@/lib/queries";
import { currentLevel, TIER_RULES, type Level, type Tier } from "@/lib/tiers";
import { checkinsQuery } from "@/lib/tracker";
import { cn } from "@/lib/utils";

const TONE: Record<Tier, { text: string; border: string }> = {
  low: { text: "text-success", border: "border-success" },
  moderate: { text: "text-highlight", border: "border-highlight" },
  high: { text: "text-warning", border: "border-warning" },
  urgent: { text: "text-destructive", border: "border-destructive" },
};

const NEXT_STEP: Record<Tier, string> = {
  low: "See self-help ideas",
  moderate: "Open my plan",
  high: "See how to reach a counsellor",
  urgent: "Get help now",
};

/** The signed-in person's level, from their latest model estimate and recent check-ins. */
export function useCurrentLevel(): Level | null {
  const { data: checkins } = useSuspenseQuery(checkinsQuery());
  const { data: estimates } = useSuspenseQuery(historyQuery);
  return currentLevel(estimates[0] ?? null, checkins);
}

export function TierLabel({
  tier,
  className,
}: {
  tier: Tier;
  className?: string | undefined;
}) {
  return (
    <span
      data-testid="tier-label"
      data-tier={tier}
      className={cn("font-display font-bold", TONE[tier].text, className)}
    >
      {TIER_RULES[tier].label}
    </span>
  );
}

/** Level, what it means and where it leads. `source` says which score it came from. */
export function LevelCard({
  tier,
  source,
  showLink = true,
  design = false,
}: {
  tier: Tier;
  source: Level["source"];
  showLink?: boolean;
  design?: boolean;
}) {
  const moderate = design && tier === "moderate";
  return (
    <section
      className={cn(
        design
          ? "neo-card grid items-center gap-4 p-5 sm:grid-cols-[minmax(0,1fr)_auto]"
          : "panel grid items-center gap-4 p-5 sm:grid-cols-[minmax(0,1fr)_auto]",
        design && !moderate && TONE[tier].border,
        moderate && "border-design-ink bg-design-lime",
      )}
      aria-label="Your level"
    >
      <div className="min-w-0">
        <p className={cn("text-sm", moderate ? "text-design-ink/80" : "text-muted-foreground")}>
          {source === "checkins"
            ? "Your level, from this week's check-ins"
            : "Your level, from your model estimate"}
        </p>
        <p className="mt-1 text-2xl">
          <TierLabel tier={tier} className={moderate ? "text-design-ink" : undefined} />
        </p>
        <p className={cn("mt-1 text-sm", moderate ? "text-design-ink" : "text-muted-foreground")}>
          {TIER_RULES[tier].summary} This is a guide to what might help, not a diagnosis.
        </p>
      </div>
      {showLink ? (
        <Button
          asChild
          variant={
            design
              ? tier === "low"
                ? "neo-outline"
                : "neo"
              : tier === "low"
                ? "outline"
                : "default"
          }
        >
          <Link to="/support">{NEXT_STEP[tier]}</Link>
        </Button>
      ) : null}
    </section>
  );
}
