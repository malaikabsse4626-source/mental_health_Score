import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { PredictForm } from "@/components/predict-form";
import { profileQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/predict")({
  head: () => ({
    meta: [
      { title: "Score information — Student Mental Health Score" },
      {
        name: "description",
        content: "Enter your information before getting a mental health score estimate.",
      },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Score information — Student Mental Health Score" },
      {
        property: "og:description",
        content: "Enter your information before getting a mental health score estimate.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PredictPage,
});

function PredictPage() {
  const { data: state } = useSuspenseQuery(profileQuery);
  if (state.status !== "ready") return null;
  return <PredictForm profile={state.profile} />;
}
