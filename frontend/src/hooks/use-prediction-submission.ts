import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";

import { localApi } from "@/lib/local-api";
import { runPrediction } from "@/lib/predict.functions";
import { historyQuery, profileQuery } from "@/lib/queries";
import type { HistoryItem } from "@/lib/types";
import type { PredictInput } from "@/lib/validation";

export function usePredictionSubmission() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const predict = useServerFn(runPrediction);

  return useMutation({
    mutationFn: (input: PredictInput) => {
      const accessToken = localApi.accessToken();
      if (!accessToken) throw new Error("Please sign in again before predicting.");
      return predict({ data: { accessToken, input } });
    },
    onSuccess: async (outcome, input) => {
      if (!outcome.ok) return;
      queryClient.setQueryData<HistoryItem[]>(historyQuery.queryKey, (previous) =>
        [
          {
            id: outcome.submission_id,
            created_at: outcome.created_at,
            prediction: outcome.score,
            model_version: outcome.model_version,
            features: input,
          },
          ...(previous ?? []).filter((item) => item.id !== outcome.submission_id),
        ].slice(0, 20),
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: profileQuery.queryKey }),
        queryClient.invalidateQueries({ queryKey: historyQuery.queryKey }),
        queryClient.invalidateQueries({ queryKey: ["support-plan"] }),
      ]);
      await navigate({
        to: "/predicting",
        search: { submissionId: outcome.submission_id },
      });
    },
  });
}
