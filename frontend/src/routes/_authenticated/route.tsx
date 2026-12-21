import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import { Activity, ChartNoAxesCombined, HeartPulse, House, LogOut, Settings } from "lucide-react";
import { useState } from "react";

import { Brand } from "@/components/brand";
import { PageMotion } from "@/components/page-motion";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { LocalApiError, localApi, type LocalProfileState } from "@/lib/local-api";
import { historyQuery, profileQuery } from "@/lib/queries";
import { todayKey } from "@/lib/insights";
import { checkinsQuery } from "@/lib/tracker";

// Signed-in area. ssr: false because the session lives in the browser.
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ context, location }) => {
    if (!localApi.hasToken()) throw redirect({ to: "/auth" });
    let state: LocalProfileState;
    try {
      state = await context.queryClient.fetchQuery(profileQuery);
    } catch (error) {
      if (error instanceof LocalApiError && error.status === 401) {
        localApi.logout();
        throw redirect({ to: "/auth" });
      }
      throw error;
    }
    const onboarded = state.status === "ready" && state.profile.onboarded;
    const onOnboarding = location.pathname === "/onboarding";
    const onDashboard = location.pathname === "/dashboard";
    if (!onboarded && !onOnboarding) throw redirect({ to: "/onboarding" });
    if (onboarded && onOnboarding) throw redirect({ to: "/checkin" });
    if (onboarded && onDashboard) {
      const checkins = await context.queryClient.fetchQuery(checkinsQuery());
      const todayCheckin = checkins.find((checkin) => checkin.entry_date === todayKey());
      if (!todayCheckin) throw redirect({ to: "/checkin" });

      const history = await context.queryClient.fetchQuery(historyQuery);
      const latestPrediction = history[0];
      const checkinUpdatedAt = Date.parse(todayCheckin.updated_at);
      const predictionCreatedAt = latestPrediction
        ? Date.parse(latestPrediction.created_at)
        : Number.NaN;
      if (
        !Number.isFinite(checkinUpdatedAt) ||
        !Number.isFinite(predictionCreatedAt) ||
        predictionCreatedAt < checkinUpdatedAt
      ) {
        throw redirect({ to: "/checkin", search: { estimate: true } });
      }
    }
  },
  component: SignedInLayout,
});

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: House, paths: ["/dashboard"] },
  {
    to: "/checkin",
    label: "Daily check-in",
    icon: HeartPulse,
    paths: ["/checkin", "/activities"],
  },
  {
    to: "/reports",
    label: "Insights",
    icon: ChartNoAxesCombined,
    paths: ["/reports", "/history"],
  },
  { to: "/support", label: "Support", icon: Activity, paths: ["/support"] },
] as const;

const linkClass =
  "flex shrink-0 items-center gap-3 rounded-lg border-2 border-transparent px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-design-soft hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-design-cyan md:w-full";
const activeClass =
  "border-design-ink bg-design-active text-design-on-active shadow-[3px_3px_0_var(--design-ink)] hover:bg-design-active hover:text-design-on-active";

function SignedInLayout() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { data: state } = useSuspenseQuery(profileQuery);
  const profile = state.status === "ready" ? state.profile : null;

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    localApi.logout();
    await navigate({ to: "/auth", replace: true });
  }

  return (
    <AlertDialog open={confirmSignOut} onOpenChange={setConfirmSignOut}>
      <div className="min-h-screen bg-background md:flex">
        <aside className="border-b-2 border-design-ink bg-card p-4 md:sticky md:top-0 md:flex md:h-screen md:w-48 md:shrink-0 md:flex-col md:border-b-0 md:border-r-2">
          <div className="flex items-center justify-between gap-3">
            <Brand />
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="icon" className="md:hidden" aria-label="Sign out">
                <LogOut aria-hidden="true" />
              </Button>
            </AlertDialogTrigger>
          </div>
          {profile?.onboarded ? (
            <nav
              aria-label="Main"
              className="mt-5 flex gap-1 overflow-x-auto pb-1 md:flex-col md:overflow-visible"
            >
              {NAV.map((item) => {
                const Icon = item.icon;
                const active = item.paths.some((path) => path === pathname);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`${linkClass} ${active ? activeClass : ""}`}
                    aria-current={active ? "page" : undefined}
                  >
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          ) : null}
          <div className="mt-4 flex items-center gap-2 border-t border-sidebar-border pt-4 md:mt-auto md:flex-col md:items-stretch">
            {profile?.onboarded ? (
              <Button
                asChild
                variant={pathname === "/settings" ? "neo" : "ghost"}
                className={
                  pathname === "/settings"
                    ? "justify-start md:w-full"
                    : "justify-start text-muted-foreground md:w-full"
                }
              >
                <Link to="/settings">
                  <Settings aria-hidden="true" />
                  Settings
                </Link>
              </Button>
            ) : null}
            {profile?.is_admin ? (
              <Button asChild variant="ghost" className="justify-start text-muted-foreground">
                <Link to="/research">Research</Link>
              </Button>
            ) : null}
            <AlertDialogTrigger asChild>
              <Button
                variant="ghost"
                className="hidden justify-start text-muted-foreground md:inline-flex"
              >
                <LogOut aria-hidden="true" />
                Sign out
              </Button>
            </AlertDialogTrigger>
          </div>
        </aside>
        <div className="min-w-0 flex-1">
          {pathname !== "/checkin" ? (
            <header className="flex h-14 items-center justify-end border-b-2 border-design-ink bg-card px-5 md:px-8">
              {profile ? (
                <span className="text-sm text-muted-foreground">{profile.full_name}</span>
              ) : null}
            </header>
          ) : null}
          <main className="mx-auto max-w-6xl px-5 py-8 md:px-8">
            <PageMotion key={pathname}>
              <Outlet />
            </PageMotion>
          </main>
        </div>
      </div>
      <AlertDialogContent className="neo-card w-[calc(100%-2rem)] max-w-md p-6">
        <AlertDialogHeader>
          <AlertDialogTitle className="font-display">Do you want to sign out?</AlertDialogTitle>
          <AlertDialogDescription>
            You will need to log in again to access your account.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="mt-2 border-2 border-design-ink bg-card text-foreground shadow-[3px_3px_0_var(--design-ink)] hover:bg-design-cyan hover:text-design-ink focus-visible:ring-design-cyan sm:mt-0">
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            className="border-2 border-design-active bg-design-active text-design-on-active shadow-[3px_3px_0_var(--design-active)] hover:bg-design-active focus-visible:ring-design-cyan"
            onClick={() => void signOut()}
          >
            Yes
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
