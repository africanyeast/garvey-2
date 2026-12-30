"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useWritingOS } from "@/app/lib/writing-os/context";
import { SearchModal } from "@/app/components/search/SearchModal";
import type { Project } from "@/app/lib/writing-os/types";

interface WorkspaceActions {
  openSearch: () => void;
  /** Starts a blank writing and opens it: in the folder being looked at on
   * the home page, else in none. */
  newWriting: () => void;
}

const WorkspaceContext = createContext<WorkspaceActions | null>(null);

export function useWorkspace(): WorkspaceActions {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used within a Workspace");
  return ctx;
}

/** What works from every screen: search (⌘K) and a new writing (⌃N; ⌘N
 * never reaches the page, the browser keeps it). */
export function Workspace({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { addProjectToList, folders } = useWritingOS();
  const [searchOpen, setSearchOpen] = useState(false);

  const creating = useRef(false);
  const newWriting = async () => {
    if (creating.current) return;
    creating.current = true;
    const { pathname, search } = window.location;
    const at = pathname === "/" ? new URLSearchParams(search).get("folder") : null;
    const folder = folders.some((f) => f.id === at) ? at : null;
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(folder ? { folder } : {}),
      });
      if (!res.ok) return;
      const project: Project = await res.json();
      addProjectToList(project);
      router.push(`/${project.slug}`);
    } catch {
      // Nothing was made; the button is still there to try again.
    } finally {
      creating.current = false;
    }
  };
  const latest = useRef(newWriting);
  useEffect(() => {
    latest.current = newWriting;
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && key === "k") {
        e.preventDefault();
        setSearchOpen(true);
      } else if (e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && key === "n") {
        e.preventDefault();
        e.stopPropagation();
        void latest.current();
      }
    };
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, []);

  return (
    <WorkspaceContext.Provider value={{ openSearch: () => setSearchOpen(true), newWriting: () => void newWriting() }}>
      {children}
      {searchOpen && <SearchModal onClose={() => setSearchOpen(false)} onNewWriting={() => void newWriting()} />}
    </WorkspaceContext.Provider>
  );
}
