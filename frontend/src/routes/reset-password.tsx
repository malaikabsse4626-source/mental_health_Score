import { createFileRoute, Link } from "@tanstack/react-router";

import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Password help — Student Mental Health Score" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PasswordHelp,
});

function PasswordHelp() {
  return (
    <div className="min-h-screen">
      <header className="mx-auto max-w-5xl px-5 py-5">
        <Brand />
      </header>
      <main className="mx-auto max-w-md px-5 pb-16">
        <div className="panel space-y-4 p-6 sm:p-8">
          <h1 className="text-2xl font-bold">Password help</h1>
          <p className="text-sm text-muted-foreground">
            This local project does not send password-reset emails. If you can sign in, change your
            password in Settings. Email delivery can be added later by configuring an SMTP service.
          </p>
          <Button asChild className="w-full">
            <Link to="/auth">Back to log in</Link>
          </Button>
        </div>
      </main>
    </div>
  );
}
