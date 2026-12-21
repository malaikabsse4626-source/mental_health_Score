import { queryOptions } from "@tanstack/react-query";

import { localApi } from "./local-api";

export const profileQuery = queryOptions({
  queryKey: ["profile"],
  queryFn: () => localApi.account(),
  staleTime: 5 * 60_000,
});

export const historyQuery = queryOptions({
  queryKey: ["history"],
  queryFn: () => localApi.history(20),
});
