import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";

import { Brand } from "@/components/brand";
import { TextField } from "@/components/fields";
import { Button } from "@/components/ui/button";
import { LocalApiError, localApi } from "@/lib/local-api";
import { cn } from "@/lib/utils";
import {
  emailSchema,
  fieldErrors,
  loginSchema,
  passwordProblem,
  registerSchema,
} from "@/lib/validation";

export const Route = createFileRoute("/auth")({
  validateSearch: (s: Record<string, unknown>): { mode?: "signup" } =>
    s["mode"] === "signup" ? { mode: "signup" } : {},
  head: () => ({
    meta: [
      { title: "Log in or sign up — Student Mental Health Score" },
      {
        name: "description",
        content: "Log in or sign up to check in daily and keep your private history.",
      },
      { property: "og:title", content: "Log in or sign up — Student Mental Health Score" },
      {
        property: "og:description",
        content: "Log in or sign up to check in daily and keep your private history.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

type Errors = Record<string, string>;

function AuthPage() {
  const { mode } = Route.useSearch();
  const navigate = useNavigate();
  const [hasSession, setHasSession] = useState(false);
  const signup = mode === "signup";

  useEffect(() => {
    let active = true;
    if (localApi.hasToken()) {
      void localApi
        .account()
        .then(() => {
          if (active) setHasSession(true);
        })
        .catch(() => localApi.logout());
    }
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (hasSession) void navigate({ to: "/checkin", replace: true });
  }, [hasSession, navigate]);

  return (
    <div className="min-h-screen">
      <header className="mx-auto max-w-5xl px-5 py-5">
        <Brand />
      </header>
      <main className="mx-auto flex min-h-[calc(100vh-5rem)] w-full max-w-5xl items-center justify-center px-5 py-8">
        <section className="neo-card w-full max-w-md p-6 sm:p-8">
          <nav
            aria-label="Account"
            className="grid grid-cols-2 gap-1 rounded-full border-2 border-design-ink bg-design-soft p-1 text-sm font-semibold"
          >
            <Link
              to="/auth"
              aria-current={!signup ? "page" : undefined}
              className={cn(
                "rounded-full px-3 py-2 text-center transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-design-cyan",
                signup
                  ? "text-muted-foreground hover:bg-card hover:text-foreground"
                  : "border border-design-ink bg-design-lime text-design-ink",
              )}
            >
              Log in
            </Link>
            <Link
              to="/auth"
              search={{ mode: "signup" }}
              aria-current={signup ? "page" : undefined}
              className={cn(
                "rounded-full px-3 py-2 text-center transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-design-cyan",
                signup
                  ? "border border-design-ink bg-design-lime text-design-ink"
                  : "text-muted-foreground hover:bg-card hover:text-foreground",
              )}
            >
              Sign up
            </Link>
          </nav>
          {signup ? <SignUpForm /> : <SignInForm />}
        </section>
      </main>
    </div>
  );
}

function SignInForm() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [notice, setNotice] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setNotice("");
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    setBusy(true);
    try {
      await localApi.login(parsed.data);
      setBusy(false);
      await navigate({ to: "/checkin", replace: true });
    } catch (error) {
      setBusy(false);
      const message =
        error instanceof LocalApiError && error.status === 429
          ? "Too many attempts. Try again later."
          : error instanceof LocalApiError && error.status === 401
            ? "Wrong email or password."
            : "We could not log in. Check that the local API is running.";
      setErrors({ form: message });
    }
  }

  async function sendReset(event: FormEvent) {
    event.preventDefault();
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) return setErrors({ email: "Enter a valid email address." });
    setErrors({});
    setNotice(
      "Email delivery is not configured for this local project. Log in and change your password in Settings.",
    );
  }

  if (forgot) {
    return (
      <form onSubmit={sendReset} className="mt-6 space-y-4" noValidate>
        <h1 className="font-display text-2xl font-bold">Choose a new password</h1>
        <p className="text-sm text-muted-foreground">We'll email you a link to set a new one.</p>
        <TextField
          id="reset-email"
          label="Email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors["email"]}
        />
        <FormMessage error={errors["form"]} notice={notice} />
        <Button type="submit" variant="neo" className="w-full" disabled={busy}>
          {busy ? "Sending…" : "Email me a link"}
        </Button>
        <Button
          type="button"
          variant="neo-outline"
          className="w-full"
          onClick={() => setForgot(false)}
        >
          Back to log in
        </Button>
      </form>
    );
  }

  return (
    <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
      <h1 className="text-2xl font-bold">Welcome back</h1>
      <TextField
        id="email"
        label="Email"
        type="email"
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={errors["email"]}
      />
      <TextField
        id="password"
        label="Password"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={errors["password"]}
      />
      <FormMessage error={errors["form"]} notice={notice} />
      <Button type="submit" variant="neo" className="w-full" disabled={busy}>
        {busy ? "Logging in…" : "Log in"}
      </Button>
      <Button
        type="button"
        variant="link"
        className="w-full text-foreground decoration-2"
        onClick={() => setForgot(true)}
      >
        Forgot your password?
      </Button>
    </form>
  );
}

function SignUpForm() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ full_name: "", email: "", password: "" });
  const [accepted, setAccepted] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form) => (value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = registerSchema.safeParse({ ...form, accepted });
    if (!parsed.success) {
      // The password rule only runs once the other fields pass, so report it alongside them.
      const problem = passwordProblem(form.password);
      return setErrors({
        ...fieldErrors(parsed.error),
        ...(problem ? { password: problem } : {}),
      });
    }
    setErrors({});
    setBusy(true);
    const { email, password, full_name } = parsed.data;
    try {
      await localApi.register({ email, password, full_name });
      setBusy(false);
      await navigate({ to: "/onboarding", replace: true });
    } catch (error) {
      setBusy(false);
      if (error instanceof LocalApiError && error.status === 409) {
        return setErrors({ email: "An account with this email already exists." });
      }
      if (error instanceof LocalApiError && error.status === 429) {
        return setErrors({ form: "Too many attempts. Try again later." });
      }
      setErrors({
        form: "We could not create the account. Check that the local API is running.",
      });
    }
  }

  return (
    <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
      <h1 className="font-display text-2xl font-bold">Create your account</h1>
      <TextField
        id="full_name"
        label="Name"
        autoComplete="name"
        value={form.full_name}
        onChange={(e) => set("full_name")(e.target.value)}
        error={errors["full_name"]}
      />
      <TextField
        id="email"
        label="Email"
        type="email"
        autoComplete="email"
        value={form.email}
        onChange={(e) => set("email")(e.target.value)}
        error={errors["email"]}
      />
      <TextField
        id="password"
        label="Password"
        type="password"
        autoComplete="new-password"
        value={form.password}
        onChange={(e) => set("password")(e.target.value)}
        error={errors["password"]}
        hint="At least 8 characters."
      />
      <div>
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            checked={accepted}
            onChange={(e) => setAccepted(e.target.checked)}
            className="mt-1 size-4 shrink-0 rounded border-2 border-design-ink accent-(--design-lime) focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-design-cyan"
          />
          <span>
            I am 18 or older and I accept the{" "}
            <Link
              to="/privacy"
              className="rounded-sm font-semibold text-foreground underline underline-offset-2 hover:bg-design-cyan focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-design-cyan"
            >
              privacy policy
            </Link>
            .
          </span>
        </label>
        {errors["accepted"] ? (
          <p role="alert" className="mt-1 text-sm text-destructive">
            {errors["accepted"]}
          </p>
        ) : null}
      </div>
      <FormMessage error={errors["form"]} notice="" />
      <Button type="submit" variant="neo" className="w-full" disabled={busy}>
        {busy ? "Creating…" : "Sign up"}
      </Button>
    </form>
  );
}

function FormMessage({ error, notice }: { error: string | undefined; notice: string }) {
  if (error) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {error}
      </p>
    );
  }
  if (notice) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {notice}
      </p>
    );
  }
  return null;
}
