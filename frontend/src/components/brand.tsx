import { Link } from "@tanstack/react-router";

export function Brand() {
  return (
    <Link to="/" className="flex min-w-0 items-center gap-2.5">
      <span
        aria-hidden
        className="grid size-8 shrink-0 place-items-center rounded-full border-2 border-design-ink bg-design-active font-display text-sm font-bold text-design-on-active"
      >
        S
      </span>
      <span className="min-w-0 font-display text-sm font-semibold leading-tight">
        Student Mental Health Score
      </span>
    </Link>
  );
}
