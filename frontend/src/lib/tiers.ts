import { average, daysAgoKey, toDateKey } from "./insights";

/**
 * Levels and routing. A score is never the final answer: it is turned into a level, and the
 * level decides what the person is shown. Every cut point and every routing rule lives here.
 */
export type Tier = "low" | "moderate" | "high" | "urgent";
export type SupportSection = "self_help" | "guided_plan" | "counsellor" | "crisis";

/** Least to most serious. */
export const TIERS: readonly Tier[] = ["low", "moderate", "high", "urgent"];

/**
 * Model-estimate bands, per model version. They are percentiles of the scores that model was
 * trained on (5th, 20th and 50th), not clinical thresholds: a lower score is a more serious level.
 * A retrained model needs its own entry (percentiles of its training scores).
 */
export const ESTIMATE_BANDS: Record<
  string,
  { urgentBelow: number; highBelow: number; moderateBelow: number }
> = {
  "rf-e8b046afe2": { urgentBelow: 4.2, highBelow: 5.0, moderateBelow: 6.1 },
};

/** Check-in bands: the average self-rated score (1-10) over the last week. */
export const CHECKIN_BANDS = { urgentUpTo: 3, highUpTo: 5, moderateUpTo: 7 };
export const CHECKIN_WINDOW_DAYS = 7;
export const MIN_CHECKINS = 3;

/**
 * The rule table: what each level is called, which parts of Support it leads to, in order, and
 * how many outside helplines its "counsellor" part offers. The level picks the tier of help;
 * the person picks the service.
 */
export const TIER_RULES: Record<
  Tier,
  { label: string; summary: string; sections: readonly SupportSection[]; helplines: number }
> = {
  low: {
    label: "On track",
    summary: "Things look steady. A few small habits can help keep them that way.",
    sections: ["self_help"],
    helplines: 0,
  },
  moderate: {
    label: "Worth watching",
    summary: "Some signs are worth keeping an eye on. A short plan for the week can help.",
    sections: ["guided_plan", "counsellor", "self_help"],
    helplines: 1,
  },
  high: {
    label: "Needs attention",
    summary:
      "Your recent answers sit lower than most. Talking to a counsellor is a good next step.",
    sections: ["counsellor", "guided_plan", "self_help"],
    helplines: 2,
  },
  urgent: {
    label: "Needs support now",
    summary:
      "Your recent answers are among the lowest. Please don't wait to reach out to someone today.",
    sections: ["crisis", "counsellor", "guided_plan"],
    helplines: 2,
  },
};

/** Level for a model estimate, or null when that model version has no bands. */
export function tierFromEstimate(score: number, modelVersion: string): Tier | null {
  const bands = ESTIMATE_BANDS[modelVersion];
  if (!bands) return null;
  if (score < bands.urgentBelow) return "urgent";
  if (score < bands.highBelow) return "high";
  if (score < bands.moderateBelow) return "moderate";
  return "low";
}

/** Level from the last week's check-ins, or null when there are fewer than three. */
export function tierFromCheckins(
  checkins: { entry_date: string; overall_score: number }[],
  now: Date = new Date(),
): Tier | null {
  const from = daysAgoKey(CHECKIN_WINDOW_DAYS, now);
  const today = toDateKey(now);
  const recent = checkins.filter((c) => c.entry_date > from && c.entry_date <= today);
  const mean = average(recent.map((c) => c.overall_score));
  if (recent.length < MIN_CHECKINS || mean === null) return null;
  if (mean <= CHECKIN_BANDS.urgentUpTo) return "urgent";
  if (mean <= CHECKIN_BANDS.highUpTo) return "high";
  if (mean <= CHECKIN_BANDS.moderateUpTo) return "moderate";
  return "low";
}

export type Level = { tier: Tier; source: "checkins" | "estimate" };

/**
 * The model estimate is the baseline; once a week holds enough check-ins, they take over,
 * so the level follows how the person is doing now.
 */
export function currentLevel(
  estimate: { prediction: number; model_version: string } | null,
  checkins: { entry_date: string; overall_score: number }[],
  now: Date = new Date(),
): Level | null {
  const fromCheckins = tierFromCheckins(checkins, now);
  if (fromCheckins) return { tier: fromCheckins, source: "checkins" };
  const fromEstimate = estimate
    ? tierFromEstimate(estimate.prediction, estimate.model_version)
    : null;
  return fromEstimate ? { tier: fromEstimate, source: "estimate" } : null;
}

/** What routing needs to know about a service in the referral directory. */
type Routable = { service_type: string; crisis_flag: boolean; sort_order: number };

const inOrder = <T extends Routable>(services: T[]) =>
  [...services].sort((a, b) => a.sort_order - b.sort_order);

/**
 * The helplines the "counsellor" part offers: as many as the level's rule says, in directory
 * order. Someone whose level doesn't lead there (or who has no level yet) sees them all.
 */
export function helplinesFor<T extends Routable>(tier: Tier | null, services: T[]): T[] {
  const helplines = inOrder(services.filter((s) => s.service_type !== "emergency"));
  const routed = tier !== null && TIER_RULES[tier].sections.includes("counsellor");
  return routed ? helplines.slice(0, TIER_RULES[tier].helplines) : helplines;
}

/** The "crisis" part: emergency services first, then helplines that handle a crisis. */
export function crisisServices<T extends Routable>(services: T[]): T[] {
  const emergency = inOrder(services.filter((s) => s.service_type === "emergency"));
  const crisisLines = inOrder(
    services.filter((s) => s.service_type !== "emergency" && s.crisis_flag),
  );
  return [...emergency, ...crisisLines];
}
