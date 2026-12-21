import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import { ChartNoAxesCombined } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { PageHeader, Panel, Stat } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { average, daysAgoKey, describeAssociation, periodAverages, round1 } from "@/lib/insights";
import { activitiesQuery, checkinsQuery } from "@/lib/tracker";

export const Route = createFileRoute("/_authenticated/reports")({
  validateSearch: (s: Record<string, unknown>): { days?: number } => {
    const d = Number(s["days"]);
    return d === 30 || d === 365 ? { days: d } : {};
  },
  head: () => ({
    meta: [
      { title: "Reports — Student Mental Health Score" },
      { name: "description", content: "Trends, averages and possible patterns in your entries." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Reports — Student Mental Health Score" },
      {
        property: "og:description",
        content: "Trends, averages and possible patterns in your entries.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Reports,
});

const axis = { fill: "var(--muted-foreground)", fontSize: 12 };
const tip = { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8 };

function Reports() {
  const { days = 90 } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: allCheckins } = useSuspenseQuery(checkinsQuery());
  const { data: allActivities } = useSuspenseQuery(activitiesQuery());
  const from = daysAgoKey(days);
  const checkins = allCheckins.filter((c) => c.entry_date > from).reverse();
  const activities = allActivities.filter((a) => a.entry_date > from);

  const minutesOn = (category: string) => {
    const byDay = new Map<string, number>();
    for (const a of activities) {
      if (a.category === category)
        byDay.set(a.entry_date, (byDay.get(a.entry_date) ?? 0) + a.minutes);
    }
    return byDay;
  };
  const pairsWith = (byDay: Map<string, number>): [number, number][] =>
    checkins.flatMap((c): [number, number][] => {
      const m = byDay.get(c.entry_date);
      return m === undefined ? [] : [[Math.round((m / 60) * 10) / 10, c.overall_score]];
    });
  const relations: { title: string; factor: string; unit: string; pairs: [number, number][] }[] = [
    {
      title: "Sleep and your score",
      factor: "sleep",
      unit: "h",
      pairs: pairsWith(minutesOn("sleep")),
    },
    {
      title: "Screen time and your score",
      factor: "screen time",
      unit: "h",
      pairs: pairsWith(minutesOn("screen_time")),
    },
    {
      title: "Exercise and your score",
      factor: "exercise",
      unit: "h",
      pairs: pairsWith(minutesOn("exercise")),
    },
    {
      title: "Pressure and your score",
      factor: "study or work pressure",
      unit: "/5",
      pairs: checkins.map((c) => [c.pressure, c.overall_score]),
    },
  ];

  const daily = checkins.map((c) => ({
    date: format(parseISO(c.entry_date), "d MMM"),
    score: c.overall_score,
    mood: c.mood,
    stress: c.stress,
  }));
  const weekly = periodAverages(checkins, "week", (c) => c.overall_score).map((w) => ({
    ...w,
    period: format(parseISO(w.period), "d MMM"),
  }));
  const monthly = periodAverages(checkins, "month", (c) => c.overall_score).map((m) => ({
    ...m,
    period: format(parseISO(`${m.period}-01`), "MMM yyyy"),
  }));
  const baseline = average(checkins.map((c) => c.overall_score));
  const recent = average(
    checkins.filter((c) => c.entry_date > daysAgoKey(14)).map((c) => c.overall_score),
  );
  const show = (v: number | null) => (v === null ? "—" : String(round1(v)));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports and insights"
        lead="Possible patterns in your own entries — not a diagnosis, and not proof of a cause."
        action={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button asChild variant="neo-outline">
              <Link to="/history">View history</Link>
            </Button>
            <select
              aria-label="Period"
              className="h-9 rounded-md border-2 border-design-ink bg-card px-3 text-sm shadow-[3px_3px_0_var(--design-ink)] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-design-cyan"
              value={days}
              onChange={(e) =>
                void navigate({
                  to: ".",
                  search: Number(e.target.value) === 90 ? {} : { days: Number(e.target.value) },
                })
              }
            >
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
              <option value={365}>Last year</option>
            </select>
          </div>
        }
      />

      {checkins.length < 2 ? (
        <div className="neo-card flex min-h-48 flex-col items-center justify-center gap-4 p-8 text-center">
          <span className="grid size-12 place-items-center rounded-lg border-2 border-design-ink bg-design-cyan text-design-ink shadow-[3px_3px_0_var(--design-ink)]">
            <ChartNoAxesCombined aria-hidden="true" className="size-6" />
          </span>
          <p className="max-w-prose text-muted-foreground">
            Reports appear once you have at least two check-ins in this period.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat
              variant="neo"
              label="Check-ins"
              value={String(checkins.length)}
              note={`of ${days} days`}
            />
            <Stat
              variant="neo"
              label="Your baseline"
              value={show(baseline)}
              note="Average score in this period"
            />
            <Stat
              variant="neo"
              label="Last 14 days"
              value={show(recent)}
              note={
                recent !== null && baseline !== null
                  ? `${recent >= baseline ? "At or above" : "Below"} your baseline`
                  : undefined
              }
            />
            <Stat
              variant="neo"
              label="Average stress"
              value={show(average(checkins.map((c) => c.stress)))}
              note="Out of 5"
            />
          </div>

          <Panel title="Daily score" variant="neo">
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={daily} margin={{ left: -24, right: 8, top: 8 }}>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="date" tick={axis} minTickGap={24} />
                  <YAxis domain={[1, 10]} tick={axis} />
                  <Tooltip contentStyle={tip} />
                  <Line
                    type="monotone"
                    dataKey="score"
                    name="Score"
                    stroke="var(--highlight)"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Weekly averages" variant="neo">
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={weekly} margin={{ left: -24, right: 8, top: 8 }}>
                    <CartesianGrid stroke="var(--border)" vertical={false} />
                    <XAxis dataKey="period" tick={axis} minTickGap={16} />
                    <YAxis domain={[0, 10]} tick={axis} />
                    <Tooltip contentStyle={tip} cursor={{ fill: "var(--accent)" }} />
                    <Bar
                      dataKey="average"
                      name="Average score"
                      fill="var(--primary)"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
            <Panel title="Monthly averages" variant="neo">
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthly} margin={{ left: -24, right: 8, top: 8 }}>
                    <CartesianGrid stroke="var(--border)" vertical={false} />
                    <XAxis dataKey="period" tick={axis} />
                    <YAxis domain={[0, 10]} tick={axis} />
                    <Tooltip contentStyle={tip} cursor={{ fill: "var(--accent)" }} />
                    <Bar
                      dataKey="average"
                      name="Average score"
                      fill="var(--chart-2)"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>

          <Panel title="Mood and stress" variant="neo">
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={daily} margin={{ left: -24, right: 8, top: 8 }}>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="date" tick={axis} minTickGap={24} />
                  <YAxis domain={[1, 5]} tick={axis} />
                  <Tooltip contentStyle={tip} />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="mood"
                    name="Mood"
                    stroke="var(--chart-5)"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="stress"
                    name="Stress"
                    stroke="var(--chart-4)"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <div className="grid gap-6 lg:grid-cols-2">
            {relations.map((relation) => (
              <Panel key={relation.title} title={relation.title} variant="neo">
                <p className="text-sm text-muted-foreground" data-testid="association">
                  {describeAssociation(relation.factor, relation.pairs)}
                </p>
                {relation.pairs.length >= 2 ? (
                  <div className="mt-3 h-44">
                    <ResponsiveContainer width="100%" height="100%">
                      <ScatterChart margin={{ left: -24, right: 8, top: 8 }}>
                        <CartesianGrid stroke="var(--border)" />
                        <XAxis
                          type="number"
                          dataKey="x"
                          name={relation.factor}
                          unit={relation.unit}
                          tick={axis}
                        />
                        <YAxis
                          type="number"
                          dataKey="y"
                          name="Score"
                          domain={[1, 10]}
                          tick={axis}
                        />
                        <Tooltip contentStyle={tip} cursor={{ stroke: "var(--border)" }} />
                        <Scatter
                          data={relation.pairs.map(([x, y]) => ({ x, y }))}
                          fill="var(--highlight)"
                        />
                      </ScatterChart>
                    </ResponsiveContainer>
                  </div>
                ) : null}
              </Panel>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
