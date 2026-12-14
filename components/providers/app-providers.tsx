"use client";

import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { Toaster } from "@/components/ui/sonner";

export function AppProviders({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({
    defaultOptions: { queries: { staleTime: 30_000 } },
  }));
  return (
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={client}>
        {children}
        <Toaster theme="light" position="bottom-right" richColors closeButton />
      </QueryClientProvider>
    </MotionConfig>
  );
}
