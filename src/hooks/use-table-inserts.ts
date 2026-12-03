import { useEffect, useRef } from "react";

import { supabase } from "@/integrations/supabase/client";

/** Calls onChange whenever a matching row change the signed-in player may read lands in the table. */
export function useTableInserts(
  table: "messages" | "matches" | "streams",
  filter: string | null,
  onInsert: () => void,
  event: "INSERT" | "UPDATE" = "INSERT",
) {
  const callback = useRef(onInsert);
  useEffect(() => {
    callback.current = onInsert;
  });

  useEffect(() => {
    const channel = supabase
      .channel(`${table}-${event}-${filter ?? "all"}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        filter
          ? { event, schema: "public", table, filter }
          : { event, schema: "public", table },
        () => callback.current(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [table, filter, event]);
}