import { useEffect, useState } from "react";

import { localApi } from "@/lib/local-api";

export function useSignedIn(): boolean {
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    setSignedIn(localApi.hasToken());
  }, []);

  return signedIn;
}
