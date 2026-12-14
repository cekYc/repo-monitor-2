"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CollectionConflict, readCollections, repoKey, resolveMembers, saveCollections,
  type CollectionLibrary, type ProjectCollection,
} from "@/lib/collections";
import type { RepoInfo } from "@/lib/github";

type Selection = number | "all" | "unfiled";
export type EditorTarget = { folder?: ProjectCollection; repo?: RepoInfo };

// RepoGrid is keyed by workspace so a different profile or access level never
// inherits a pending editor, local filter, or private collection title.
export function useCollections(scope: string, repos: RepoInfo[], resetPage: () => void) {
  const [library, setLibrary] = useState<CollectionLibrary | null>(null);
  const [issue, setIssue] = useState<"storage" | "conflict" | null>(null);
  const [selection, setSelection] = useState<Selection>("all");
  const [editor, setEditor] = useState<(EditorTarget & { revision: number }) | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    try {
      const result = await readCollections(scope);
      setLibrary((current) => current && current.revision >= result.revision ? current : result);
      setIssue((previous) => previous === "storage" ? null : previous);
    } catch {
      setIssue("storage");
    }
  }, [scope]);

  useEffect(() => {
    if (editor) return;
    const refresh = () => { void reload(); };
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [editor, reload]);

  const { items, byRepo, counts } = useMemo(() => {
    const items = resolveMembers(library?.items ?? [], repos);
    const byRepo = new Map<string, ProjectCollection[]>();
    for (const repo of repos) byRepo.set(repoKey(repo), []);
    const counts = new Map<number, number>();
    for (const folder of items) {
      let count = 0;
      for (const key of folder.members) {
        const groups = byRepo.get(key);
        if (groups) {
          groups.push(folder);
          count++;
        }
      }
      counts.set(folder.id, count);
    }
    return { items, byRepo, counts };
  }, [library, repos]);

  const active = items.find((item) => item.id === selection);
  const unfiled = items.length > 0 && selection === "unfiled";
  const filtered = useMemo(() => {
    if (!active && !unfiled) return repos;
    return repos.filter((repo) => {
      const groups = byRepo.get(repoKey(repo))!;
      return unfiled ? !groups.length : groups.includes(active!);
    });
  }, [active, unfiled, repos, byRepo]);

  function choose(value: Selection) {
    setSelection(value);
    resetPage();
  }

  function open(target: EditorTarget) {
    if (!library) return;
    setIssue(null);
    setFailed(false);
    setEditor({ ...target, revision: library.revision });
  }

  async function commit(next: ProjectCollection[], select?: Selection) {
    if (!editor || saving) return;
    setFailed(false);
    setSaving(true);
    try {
      const result = await saveCollections(scope, { revision: editor.revision, items: next });
      setLibrary(result);
      if (select !== undefined) choose(select);
      setEditor(null);
    } catch (error) {
      if (error instanceof CollectionConflict) {
        setIssue("conflict");
        setEditor(null);
      } else {
        setFailed(true);
      }
    } finally {
      setSaving(false);
    }
  }

  return {
    ready: !!library, items, byRepo, counts, nextId: (library?.revision ?? 0) + 1,
    active, unfiled, filtered, choose, issue, reload, dismiss: () => setIssue(null),
    editor, open, close: () => setEditor(null), commit, saving, failed,
  };
}

export type Collections = ReturnType<typeof useCollections>;
