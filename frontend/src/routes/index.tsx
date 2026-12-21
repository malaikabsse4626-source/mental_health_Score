import { createFileRoute, Link } from "@tanstack/react-router";
import { ChartNoAxesCombined, Heart, HeartPulse, MessageCircle, Smartphone } from "lucide-react";

import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { useSignedIn } from "@/hooks/use-signed-in";

const DESCRIPTION =
  "A daily mental health tracker for students: a one-minute check-in, activity logging and private charts that show how sleep, study and screen time relate to how you feel.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Student Mental Health Score — your daily check-in and history" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Student Mental Health Score" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const STEPS = [
  {
    icon: HeartPulse,
    accent: "lime",
    title: "Check in each day",
    body: "Track your mood, stress, energy and sleep in about a minute.",
  },
  {
    icon: Smartphone,
    accent: "cyan",
    title: "Log what you did",
    body: "Keep track of screen time, sleep, study, exercise and breaks.",
  },
  {
    icon: ChartNoAxesCombined,
    accent: "pink",
    title: "See your patterns",
    body: "See how your habits and mood change over time.",
  },
] as const;

const ACCENTS = {
  lime: "bg-design-lime text-design-ink",
  cyan: "bg-design-cyan text-design-ink",
  pink: "bg-design-pink text-design-ink",
} as const;

function Index() {
  const signedIn = useSignedIn();
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b-2 border-design-ink bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3">
          <Brand />
          {signedIn ? (
            <Button asChild size="sm" variant="neo">
              <Link to="/checkin">Start today’s check-in</Link>
            </Button>
          ) : (
            <div className="flex items-center gap-2">
              <Button asChild size="sm" variant="neo-outline">
                <Link to="/auth">Log in</Link>
              </Button>
              <Button asChild size="sm" variant="neo">
                <Link to="/auth" search={{ mode: "signup" }}>
                  Sign up
                </Link>
              </Button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 pb-20">
        <section className="grid items-center gap-10 py-10 md:py-16 lg:grid-cols-[minmax(0,1.05fr)_minmax(20rem,0.95fr)] lg:gap-16">
          <div className="space-y-5">
            <p className="inline-flex items-center gap-2 rounded-full border-2 border-design-ink bg-design-lime px-3 py-1 text-xs font-bold text-design-ink">
              <span className="size-2 rounded-full bg-design-active" aria-hidden />A simple way to
              track your wellbeing
            </p>
            <h1 className="max-w-3xl font-display text-4xl font-extrabold leading-tight text-balance md:text-5xl">
              How are you{" "}
              <span className="box-decoration-clone rounded-sm bg-design-lime px-1.5 text-design-ink">
                feeling today?
              </span>
            </h1>
            <p className="max-w-xl text-lg text-muted-foreground">
              Check your mood, stress and sleep. Track screen time and daily activities. See what
              changes over time.
            </p>
            <p className="flex max-w-lg items-start gap-2.5 rounded-lg border-2 border-design-ink bg-card p-3.5 text-sm text-muted-foreground shadow-[3px_3px_0_var(--design-ink)]">
              <span className="mt-0.5 shrink-0 text-design-ink" aria-hidden="true">
                <HeartPulse className="size-4" />
              </span>
              <span>
                Your information stays private. We do not connect to your social accounts or read
                your messages.
              </span>
            </p>
          </div>

          <aside
            aria-label="Illustrative social media and wellbeing preview"
            className="relative mx-auto w-full max-w-[32rem]"
          >
            <div className="neo-card relative space-y-4 overflow-hidden p-4 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-display text-lg font-bold">Your digital wellbeing</p>
                  <p className="text-xs text-muted-foreground">
                    A healthier relationship with your feed
                  </p>
                </div>
                <span className="rounded-full border border-design-ink bg-design-cyan px-3 py-1 text-xs font-bold text-design-ink">
                  Preview
                </span>
              </div>

              <article className="space-y-4 rounded-xl border-2 border-design-ink bg-design-soft p-4 sm:p-5">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-lg border border-design-ink bg-design-lime text-design-ink">
                    <HeartPulse aria-hidden="true" className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold">Mindful moments</p>
                    <p className="text-xs text-muted-foreground">A reminder for today</p>
                  </div>
                  <span
                    className="animate-status-pulse size-2 rounded-full border border-design-ink bg-success"
                    aria-hidden="true"
                  />
                </div>
                <p className="font-display text-lg font-semibold leading-snug sm:text-xl">
                  “Take a short break from your phone. A few quiet minutes can help you reset.”
                </p>
                <div className="flex items-center gap-5 border-t border-border pt-3 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <Heart aria-hidden="true" className="size-4 text-design-pink" />
                    Take a breath
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <MessageCircle aria-hidden="true" className="size-4 text-design-ink" />
                    Check in with yourself
                  </span>
                </div>
              </article>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-3 rounded-xl border-2 border-design-ink bg-card p-4 shadow-[3px_3px_0_var(--design-ink)]">
                  <span className="grid size-9 place-items-center rounded-lg border border-design-ink bg-design-cyan text-design-ink">
                    <Smartphone aria-hidden="true" className="size-5" />
                  </span>
                  <div>
                    <p className="text-xs text-muted-foreground">Screen time</p>
                    <p className="font-display text-xl font-bold">Your pace</p>
                  </div>
                  <div className="flex h-2 gap-0.5 overflow-hidden rounded-full border border-design-ink bg-muted">
                    <span className="w-2/5 bg-design-pink" />
                    <span className="w-1/4 bg-design-cyan" />
                    <span className="w-1/5 bg-design-lime" />
                  </div>
                </div>
                <div className="space-y-3 rounded-xl border-2 border-design-ink bg-card p-4 shadow-[3px_3px_0_var(--design-ink)]">
                  <span className="grid size-9 place-items-center rounded-lg border border-design-ink bg-design-pink text-design-ink">
                    <Heart aria-hidden="true" className="size-5" />
                  </span>
                  <div>
                    <p className="text-xs text-muted-foreground">Daily check-in</p>
                    <p className="font-display text-xl font-bold">How are you?</p>
                  </div>
                  <p className="text-xs font-medium text-muted-foreground">
                    Your feelings, your private space.
                  </p>
                </div>
              </div>
              <p className="text-center text-xs text-muted-foreground">
                Example preview only. No social data is connected or collected.
              </p>
            </div>
          </aside>
        </section>

        <section aria-labelledby="how" className="border-t-2 border-design-ink pt-10">
          <h2 id="how" className="font-display text-2xl font-bold">
            How it works
          </h2>
          <ol className="mt-6 grid gap-5 md:grid-cols-3">
            {STEPS.map((step, index) => (
              <li
                key={step.title}
                className="neo-card group p-5 transition-transform hover:-translate-y-1"
              >
                <div className="flex items-center justify-between gap-3">
                  <span
                    className={`rounded-full border border-design-ink px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${ACCENTS[step.accent]}`}
                  >
                    Step {index + 1}
                  </span>
                  <span className="grid size-10 place-items-center rounded-lg border-2 border-design-ink bg-card transition-transform group-hover:scale-105">
                    <step.icon aria-hidden="true" className="size-5" />
                  </span>
                </div>
                <h3 className="mt-4 font-display text-base font-bold">{step.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{step.body}</p>
              </li>
            ))}
          </ol>
          <p className="mt-8 max-w-2xl border-t-2 border-design-ink pt-4 text-sm text-muted-foreground">
            This app shows possible patterns in your own entries. It is not a diagnosis or medical
            advice. If you are struggling, please talk to someone you trust or a qualified
            professional. Read the{" "}
            <Link
              to="/privacy"
              className="font-semibold text-foreground underline underline-offset-2"
            >
              privacy policy
            </Link>
            .
          </p>
        </section>
      </main>
    </div>
  );
}
