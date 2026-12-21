import { createFileRoute, Link } from "@tanstack/react-router";

import { Brand } from "@/components/brand";

const DESCRIPTION = "What Student Mental Health Score collects, why, and the choices you have.";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy policy — Student Mental Health Score" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Privacy policy — Student Mental Health Score" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Privacy,
});

const SECTIONS: [string, string[]][] = [
  [
    "What we collect",
    [
      "Your name, email address and password (the password is stored only in protected form).",
      "Your onboarding answers, daily check-ins, activity entries, reminder choices and any notes you write.",
      "App-usage entries you previously added manually or imported, if applicable. We never ask for another app's password, watch your screen or read private messages.",
      "We do not ask for your country, your age, your most-used app or why you use it.",
    ],
  ],
  [
    "How we use it",
    [
      "To show you your own dashboard, history and reports.",
      "To send the reminders you switched on.",
      "For research and for training models only if you agree to each separately. You can withdraw either at any time in Settings; withdrawal applies to future use.",
    ],
  ],
  [
    "Who can see it",
    [
      "Only you can see your records.",
      "Researchers see totals and averages, and a dataset that uses random research IDs instead of names or emails, limited to people who agreed to research use. Notes are never included.",
    ],
  ],
  [
    "Your choices",
    [
      "Edit or delete any check-in or activity entry.",
      "Download everything we hold about you from Settings.",
      "Delete your account, which removes your profile and all your records.",
    ],
  ],
  [
    "Not medical advice",
    [
      "Scores, charts and patterns describe your own entries. They are not a diagnosis. If you are struggling, please contact a qualified professional or someone you trust.",
    ],
  ],
];

function Privacy() {
  return (
    <div className="min-h-screen">
      <header className="mx-auto max-w-3xl px-5 py-5">
        <Brand />
      </header>
      <main className="mx-auto max-w-3xl px-5 pb-20">
        <h1 className="text-3xl font-bold">Privacy policy</h1>
        <div className="mt-6 space-y-5">
          {SECTIONS.map(([title, items]) => (
            <section key={title} className="panel p-5">
              <h2 className="text-lg font-bold text-highlight">{title}</h2>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
                {items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <p className="mt-8 text-sm">
          <Link to="/" className="text-highlight underline">
            Back to the start
          </Link>
        </p>
      </main>
    </div>
  );
}
