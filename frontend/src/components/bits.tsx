import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  lead,
  action,
}: {
  title: string;
  lead?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
        {lead ? <p className="mt-1 text-muted-foreground">{lead}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Panel({
  title,
  children,
  className,
  variant = "default",
}: {
  title?: string;
  children: ReactNode;
  className?: string;
  variant?: "default" | "neo";
}) {
  return (
    <section className={cn(variant === "neo" ? "neo-card p-5" : "panel p-5", className)}>
      {title ? (
        <h2
          className={cn(
            "mb-3 text-lg font-bold",
            variant === "neo" ? "font-display text-foreground" : "text-highlight",
          )}
        >
          {title}
        </h2>
      ) : null}
      {children}
    </section>
  );
}

export function Stat({
  label,
  value,
  note,
  variant = "default",
}: {
  label: string;
  value: string;
  note?: string | undefined;
  variant?: "default" | "neo";
}) {
  return (
    <div className={variant === "neo" ? "neo-card p-4" : "panel p-4"}>
      <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-3xl font-bold">{value}</p>
      {note ? <p className="mt-1 text-xs text-muted-foreground">{note}</p> : null}
    </div>
  );
}

/** Five tappable steps, for fast daily entry on a phone. */
export function RatingScale({
  id,
  label,
  low,
  high,
  value,
  onChange,
  error,
}: {
  id: string;
  label: string;
  low: string;
  high: string;
  value: number | null;
  onChange: (value: number) => void;
  error?: string | undefined;
}) {
  return (
    <fieldset className="neo-card-soft min-w-0 p-3">
      <legend className="px-1 text-sm font-bold">{label}</legend>
      <div role="radiogroup" aria-label={label} className="mt-2 grid grid-cols-5 gap-2">
        {[1, 2, 3, 4, 5].map((step) => (
          <button
            key={step}
            type="button"
            role="radio"
            aria-checked={value === step}
            aria-label={`${label}: ${step} of 5`}
            data-testid={`${id}-${step}`}
            onClick={() => onChange(step)}
            className={cn(
              "h-10 min-w-0 rounded-md border border-input bg-card text-sm font-bold transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-design-cyan focus-visible:ring-offset-2",
              value === step
                ? "border-2 border-design-ink bg-design-lime text-design-ink shadow-[2px_2px_0_var(--design-ink)]"
                : "hover:border-design-ink",
            )}
          >
            {step}
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between gap-2 text-xs text-muted-foreground">
        <span>{low}</span>
        <span>{high}</span>
      </div>
      {error ? (
        <p role="alert" className="mt-1 text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

export const CATEGORY_LABELS: Record<string, string> = {
  study: "Study",
  work: "Work",
  exercise: "Exercise",
  sleep: "Sleep",
  screen_time: "Screen time",
  social: "Social",
  entertainment: "Entertainment",
  breaks: "Breaks",
  other: "Other",
};
