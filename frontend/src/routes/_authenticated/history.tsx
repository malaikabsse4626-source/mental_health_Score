import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import { toast } from "sonner";

import { CATEGORY_LABELS, PageHeader } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { daysAgoKey, formatMinutes, todayKey } from "@/lib/insights";
import { historyQuery } from "@/lib/queries";
import { TIER_RULES, tierFromEstimate } from "@/lib/tiers";
import { activitiesQuery, checkinsQuery, deleteActivity, deleteCheckin } from "@/lib/tracker";
import { ACTIVITY_CATEGORIES } from "@/lib/validation";

type Search = { from?: string; to?: string; category?: string };
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const estimateLabel = (score: number, version: string) => {
  const tier = tierFromEstimate(score, version);
  return tier ? ` · ${TIER_RULES[tier].label}` : "";
};

export const Route = createFileRoute("/_authenticated/history")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const text = (key: string, test: (v: string) => boolean) => {
      const v = s[key];
      return typeof v === "string" && v !== "" && test(v) ? { [key]: v } : {};
    };
    return {
      ...text("from", (v) => DATE.test(v)),
      ...text("to", (v) => DATE.test(v)),
      ...text("category", (v) => v.length <= 20),
    };
  },
  head: () => ({
    meta: [
      { title: "History — Student Mental Health Score" },
      { name: "description", content: "Every check-in and activity you have recorded." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "History — Student Mental Health Score" },
      { property: "og:description", content: "Every check-in and activity you have recorded." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: HistoryPage,
});

type Row = {
  key: string;
  id: string;
  kind: "checkin" | "activity" | "estimate";
  date: string;
  category: string;
  value: string;
  source: string;
  notes: string;
};

const selectClass =
  "h-9 rounded-md border-2 border-design-ink bg-design-soft px-3 text-sm text-foreground shadow-sm outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-design-cyan";
const ENTRY_BADGE_CLASS: Record<Row["kind"], string> = {
  activity: "bg-design-cyan text-design-active",
  checkin: "bg-design-lime text-design-active",
  estimate: "bg-design-pink text-design-active",
};

function HistoryPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const from = search.from ?? daysAgoKey(90);
  const to = search.to ?? todayKey();
  // Older than the default window? Ask the database for that range.
  const loadFrom = from < daysAgoKey(365) ? from : undefined;
  const { data: checkins } = useSuspenseQuery(checkinsQuery(loadFrom));
  const { data: activities } = useSuspenseQuery(activitiesQuery(loadFrom));
  const { data: estimates } = useSuspenseQuery(historyQuery);

  const all: Row[] = [
    ...checkins.map((c): Row => ({
      key: `c-${c.id}`,
      id: c.id,
      kind: "checkin",
      date: c.entry_date,
      category: "check-in",
      value: `Score ${c.overall_score}/10 · mood ${c.mood} · stress ${c.stress} · anxiety ${c.anxiety} · energy ${c.energy} · sleep ${c.sleep_quality} · pressure ${c.pressure}`,
      source: c.source,
      notes: c.notes ?? "",
    })),
    ...activities.map((a): Row => ({
      key: `a-${a.id}`,
      id: a.id,
      kind: "activity",
      date: a.entry_date,
      category: a.category,
      value: `${formatMinutes(a.minutes)}${a.label ? ` · ${a.label}` : ""}${a.sessions !== null ? ` · ${a.sessions} sessions` : ""}`,
      source: a.source,
      notes: a.notes ?? "",
    })),
    ...estimates.map((e): Row => ({
      key: `e-${e.id}`,
      id: String(e.id),
      kind: "estimate",
      date: e.created_at.slice(0, 10),
      category: "model estimate",
      value: `Estimate ${e.prediction.toFixed(2)}/10${estimateLabel(e.prediction, e.model_version)}`,
      source: "model",
      notes: "",
    })),
  ];
  const rows = all
    .filter((r) => r.date >= from && r.date <= to)
    .filter((r) => !search.category || r.category === search.category)
    .sort((a, b) => b.date.localeCompare(a.date) || a.key.localeCompare(b.key));

  const set = (patch: Search) =>
    void navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });

  const remove = useMutation({
    mutationFn: (row: Row) =>
      row.kind === "checkin" ? deleteCheckin(row.id) : deleteActivity(row.id),
    onSuccess: async (_, row) => {
      await queryClient.invalidateQueries({
        queryKey: [row.kind === "checkin" ? "checkins" : "activities"],
      });
      toast.success("Record deleted.");
    },
    onError: () => toast.error("We could not delete that."),
  });

  return (
    <div className="space-y-5">
      <PageHeader title="History" lead="Everything you have recorded. Only you can see it." />

      <div className="neo-card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-xs font-medium text-muted-foreground">
          From
          <input
            type="date"
            className={`${selectClass} mt-1 block w-full`}
            value={from}
            max={to}
            onChange={(e) => set({ from: e.target.value })}
          />
        </label>
        <label className="text-xs font-medium text-muted-foreground">
          To
          <input
            type="date"
            className={`${selectClass} mt-1 block w-full`}
            value={to}
            max={todayKey()}
            onChange={(e) => set({ to: e.target.value })}
          />
        </label>
        <label className="text-xs font-medium text-muted-foreground">
          Category
          <select
            className={`${selectClass} mt-1 block w-full`}
            value={search.category ?? ""}
            onChange={(e) => set({ category: e.target.value })}
          >
            <option value="">Everything</option>
            <option value="check-in">Check-ins</option>
            {ACTIVITY_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
            <option value="model estimate">Model estimates</option>
          </select>
        </label>
      </div>

      <p className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
        <span className="font-display font-semibold text-foreground">
          {rows.length} record{rows.length === 1 ? "" : "s"}
        </span>
        <span aria-hidden="true">·</span>
        <Link
          to="/reports"
          className="font-semibold text-foreground underline underline-offset-2 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-design-cyan"
        >
          Compare your score with sleep, activity, screen time and pressure
        </Link>
      </p>

      {rows.length === 0 ? (
        <div className="neo-card p-8 text-center text-muted-foreground">
          Nothing matches these filters.
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((row) => (
            <li
              key={row.key}
              data-testid="history-row"
              className="neo-card grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4"
            >
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground">
                  <span
                    className={`rounded-full border border-design-ink px-2 py-0.5 font-semibold ${ENTRY_BADGE_CLASS[row.kind]}`}
                  >
                    {CATEGORY_LABELS[row.category] ?? row.category}
                  </span>
                  <span className="font-medium tabular-nums">
                    {format(parseISO(row.date), "EEE d MMM yyyy")}
                  </span>
                  {row.source === "import" ? <span>Imported</span> : null}
                </p>
                <p className="mt-1 break-words font-display font-semibold text-foreground">
                  {row.value}
                </p>
                {row.notes ? (
                  <p className="mt-0.5 truncate text-sm text-muted-foreground">{row.notes}</p>
                ) : null}
              </div>
              {row.kind === "estimate" ? null : (
                <div className="flex shrink-0 gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(row)}
                  >
                    Delete
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
