import { useQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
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

import { PageHeader, Panel, Stat } from "@/components/bits";
import { localApi } from "@/lib/local-api";
import { profileQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/research")({
  // Hides the page from non-researchers; the database functions enforce the role themselves.
  beforeLoad: async ({ context }) => {
    const state = await context.queryClient.ensureQueryData(profileQuery);
    if (state.status !== "ready" || !state.profile.is_admin) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "Research — Student Mental Health Score" },
      { name: "description", content: "Anonymized, aggregated research view." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Research — Student Mental Health Score" },
      { property: "og:description", content: "Anonymized, aggregated research view." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Research,
});

function Research() {
  const { data, isPending, isError } = useQuery({
    queryKey: ["research-overview"],
    queryFn: () => localApi.researchOverview(),
  });

  if (isPending) return <p className="text-muted-foreground">Loading…</p>;
  if (isError) return <p className="text-destructive">The research view could not be loaded.</p>;
  const rate =
    data.expected_30d > 0 ? Math.round((data.checkins_30d / data.expected_30d) * 100) : null;
  const trend = data.daily.map((d) => ({ ...d, date: format(parseISO(d.date), "d MMM") }));
  const pct = (part: number) =>
    data.checkins_total ? `${Math.round((part / data.checkins_total) * 100)}%` : "—";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Research"
        lead="Only people who agreed to research are included. No names, emails or notes."
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Consenting participants" value={String(data.participants)} />
        <Stat
          label="Agreed to research"
          value={String(data.research_consented)}
          note="Included in the dataset"
        />
        <Stat
          label="Eligible for model training"
          value={String(data.training_eligible)}
          note="Marked in the dataset"
        />
        <Stat
          label="Check-in completion, 30 days"
          value={rate === null ? "—" : `${rate}%`}
          note={`${data.checkins_30d} of ${data.expected_30d} possible days`}
        />
      </div>
      <Panel title="Average score per day (people who agreed to research)">
        {trend.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No entries from consenting people in the last 30 days.
          </p>
        ) : (
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trend} margin={{ left: -24, right: 8, top: 8 }}>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis dataKey="date" tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} />
                <YAxis domain={[1, 10]} tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} />
                <Tooltip
                  contentStyle={{
                    background: "var(--popover)",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="avg_score"
                  name="Average score"
                  stroke="var(--highlight)"
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </Panel>
      <Panel title="Data quality and missing values">
        <ul className="grid gap-2 text-sm sm:grid-cols-2">
          <li>
            Check-ins in total: <strong>{data.checkins_total}</strong>
          </li>
          <li>
            Check-ins without notes: <strong>{pct(data.checkins_without_notes)}</strong>
          </li>
          <li>
            Check-ins with no activity logged that day:{" "}
            <strong>{pct(data.checkins_without_activity)}</strong>
          </li>
          <li>
            People with fewer than 7 check-ins: <strong>{data.people_under_7_checkins}</strong>
          </li>
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">
          The dataset has one row per person per day under a random research ID, with the ratings,
          minutes per activity type (empty when nothing was logged) and whether the person allows
          model training.
        </p>
      </Panel>
    </div>
  );
}
