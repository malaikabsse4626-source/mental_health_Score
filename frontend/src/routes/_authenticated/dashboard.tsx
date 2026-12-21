import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { CATEGORY_LABELS, PageHeader, Panel, Stat } from "@/components/bits";
import { LevelCard, useCurrentLevel } from "@/components/tier";
import { Button } from "@/components/ui/button";
import { average, daysAgoKey, formatMinutes, missingDates, round1, todayKey } from "@/lib/insights";
import { profileQuery } from "@/lib/queries";
import { activitiesQuery, checkinsQuery, reminderSettingsQuery, type Checkin } from "@/lib/tracker";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Student Mental Health Score" },
      { name: "description", content: "Today's check-in, your summaries and trends." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Dashboard — Student Mental Health Score" },
      { property: "og:description", content: "Today's check-in, your summaries and trends." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Dashboard,
});

const between = (rows: Checkin[], from: number, to: number) =>
  rows.filter((c) => c.entry_date > daysAgoKey(from) && c.entry_date <= daysAgoKey(to));

function change(now: number | null, before: number | null): string | undefined {
  if (now === null) return "No entries this week";
  if (before === null) return "No earlier week to compare";
  const diff = Math.round((now - before) * 10) / 10;
  if (diff === 0) return "Same as the week before";
  return `${diff > 0 ? "Up" : "Down"} ${Math.abs(diff)} from the week before`;
}

function Dashboard() {
  const { data: state } = useSuspenseQuery(profileQuery);
  const { data: checkins } = useSuspenseQuery(checkinsQuery());
  const { data: activities } = useSuspenseQuery(activitiesQuery());
  const { data: reminders } = useSuspenseQuery(reminderSettingsQuery);
  const level = useCurrentLevel();
  if (state.status !== "ready") return null;
  const { profile } = state;

  const today = todayKey();
  const todays = checkins.find((c) => c.entry_date === today);
  const latest = checkins[0];
  const week = between(checkins, 7, 0);
  const lastWeek = between(checkins, 14, 7);
  const month = between(checkins, 30, 0);
  const avg = (rows: Checkin[], key: "overall_score" | "mood" | "stress" | "sleep_quality") =>
    average(rows.map((r) => r[key]));

  const weekActivities = activities.filter((a) => a.entry_date > daysAgoKey(7));
  const sleepNights = new Map<string, number>();
  for (const a of weekActivities) {
    if (a.category === "sleep")
      sleepNights.set(a.entry_date, (sleepNights.get(a.entry_date) ?? 0) + a.minutes);
  }
  const avgSleep = average([...sleepNights.values()]);
  const todayByCategory = new Map<string, number>();
  for (const a of activities) {
    if (a.entry_date === today)
      todayByCategory.set(a.category, (todayByCategory.get(a.category) ?? 0) + a.minutes);
  }
  const missing =
    reminders?.missing_entries === false
      ? []
      : missingDates(
          checkins.map((c) => c.entry_date),
          7,
          profile.member_since.slice(0, 10),
        );
  const trend = [...between(checkins, 30, 0)]
    .reverse()
    .map((c) => ({ date: format(parseISO(c.entry_date), "d MMM"), score: c.overall_score }));
  const fmt = (v: number | null) => (v === null ? "—" : String(round1(v)));

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back, ${profile.full_name.split(" ")[0]}`}
        lead={`${format(new Date(), "EEEE d MMMM")} · Here's your wellbeing at a glance.`}
      />

      {!profile.onboarded ? (
        <section className="neo-card flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <h2 className="font-bold">Finish setting up your account</h2>
            <p className="text-sm text-muted-foreground">
              Add a few details to personalize your mental health score estimate.
            </p>
          </div>
          <Button asChild variant="neo">
            <Link to="/onboarding">Complete setup</Link>
          </Button>
        </section>
      ) : null}

      <section
        className="neo-card grid items-center gap-4 p-5 sm:grid-cols-[minmax(0,1fr)_auto]"
        aria-label="Today's check-in"
      >
        {todays ? (
          <>
            <div>
              <p className="text-sm text-muted-foreground">Today's check-in</p>
              <p
                className="font-display text-4xl font-bold text-foreground"
                data-testid="today-score"
              >
                {todays.overall_score}
                <span className="text-base text-muted-foreground"> / 10</span>
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Mood {todays.mood}/5 · Stress {todays.stress}/5 · Energy {todays.energy}/5
              </p>
            </div>
          </>
        ) : (
          <>
            <div>
              <p className="font-display text-xl font-bold">You haven't checked in today</p>
              <p className="text-sm text-muted-foreground">
                {reminders?.daily_checkin === false
                  ? "It takes about a minute."
                  : `Your reminder is set for ${(reminders?.reminder_time ?? "20:00").slice(0, 5)}. It takes about a minute.`}
              </p>
            </div>
            <Button asChild size="lg" variant="neo">
              <Link to="/checkin">Check in now</Link>
            </Button>
          </>
        )}
      </section>

      {level ? <LevelCard tier={level.tier} source={level.source} design /> : null}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat
          variant="neo"
          label="Current score"
          value={latest ? `${latest.overall_score}/10` : "—"}
          note={latest ? format(parseISO(latest.entry_date), "d MMM") : "No check-ins yet"}
        />
        <Stat
          variant="neo"
          label="Mood, 7 days"
          value={fmt(avg(week, "mood"))}
          note={change(avg(week, "mood"), avg(lastWeek, "mood"))}
        />
        <Stat
          variant="neo"
          label="Stress, 7 days"
          value={fmt(avg(week, "stress"))}
          note={change(avg(week, "stress"), avg(lastWeek, "stress"))}
        />
        <Stat
          variant="neo"
          label="Sleep, 7 days"
          value={
            avgSleep === null
              ? fmt(avg(week, "sleep_quality"))
              : formatMinutes(Math.round(avgSleep))
          }
          note={
            avgSleep === null
              ? "Quality out of 5 — log sleep to see hours"
              : profile.sleep_goal_hours
                ? `Goal ${profile.sleep_goal_hours} h · quality ${fmt(avg(week, "sleep_quality"))}/5`
                : `Quality ${fmt(avg(week, "sleep_quality"))}/5`
          }
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Last 30 days" variant="neo">
          {trend.length < 2 ? (
            <p className="text-sm text-muted-foreground">Your trend appears after two check-ins.</p>
          ) : (
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trend} margin={{ left: -24, right: 8, top: 8 }}>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                    minTickGap={24}
                  />
                  <YAxis
                    domain={[1, 10]}
                    tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "var(--popover)",
                      border: "1px solid var(--border)",
                      borderRadius: 8,
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="score"
                    stroke="var(--highlight)"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
          <p className="mt-3 text-sm text-muted-foreground">
            Week average {fmt(avg(week, "overall_score"))} · month average{" "}
            {fmt(avg(month, "overall_score"))} ·{" "}
            {change(avg(week, "overall_score"), avg(lastWeek, "overall_score"))?.toLowerCase()}
          </p>
          <Link
            to="/reports"
            className="mt-2 inline-block text-sm font-semibold text-foreground underline underline-offset-2"
          >
            Open reports
          </Link>
        </Panel>

        <Panel title="Today's activities" variant="neo">
          {todayByCategory.size === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing logged today.</p>
          ) : (
            <ul className="grid grid-cols-2 gap-2 text-sm">
              {[...todayByCategory.entries()].map(([category, minutes]) => (
                <li
                  key={category}
                  className="rounded-lg border border-design-ink bg-design-cyan px-3 py-2 text-design-ink"
                >
                  <span className="font-medium">{CATEGORY_LABELS[category]}</span>
                  <span className="block font-medium">{formatMinutes(minutes)}</span>
                </li>
              ))}
            </ul>
          )}
          <Button asChild variant="neo-outline" size="sm" className="mt-4">
            <Link to="/activities">Log an activity</Link>
          </Button>
        </Panel>

        <Panel title="Missing days" variant="neo">
          {missing.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {reminders?.missing_entries === false
                ? "Missing-day reminders are off."
                : "No gaps in the last 7 days."}
            </p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {missing.map((date) => (
                <li key={date}>
                  <Button asChild size="sm" variant="neo-outline">
                    <Link to="/checkin" search={{ date }}>
                      {format(parseISO(date), "EEE d MMM")}
                    </Link>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
