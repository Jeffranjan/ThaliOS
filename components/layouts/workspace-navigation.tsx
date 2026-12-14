"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  type ReactNode,
} from "react";

type NavigationGuard = (destination: string, proceed?: () => void) => boolean;
const WorkspaceNavigation = createContext<{
  current: NavigationGuard | null;
} | null>(null);

export function WorkspaceNavigationProvider({
  children,
}: {
  children: ReactNode;
}) {
  const guard = useRef<NavigationGuard | null>(null);
  return (
    <WorkspaceNavigation.Provider value={guard}>
      {children}
    </WorkspaceNavigation.Provider>
  );
}

export function useWorkspaceGuard(guard: NavigationGuard) {
  const guardRef = useContext(WorkspaceNavigation);
  useEffect(() => {
    if (!guardRef) return;
    guardRef.current = guard;
    return () => {
      if (guardRef.current === guard) guardRef.current = null;
    };
  }, [guardRef, guard]);
}

export function useWorkspaceNavigation() {
  const context = useContext(WorkspaceNavigation);
  return (destination: string, proceed?: () => void) =>
    context?.current?.(destination, proceed) ?? true;
}
