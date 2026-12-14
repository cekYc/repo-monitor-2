"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check, ChevronDown, Folder, FolderOpen, FolderPlus, Folders, Lock, Pencil, Plus, Search, Trash2, X,
} from "lucide-react";
import { useLocale } from "@/components/LocaleProvider";
import { folderColors, hasName, normalizeName, repoKey, type ProjectCollection } from "@/lib/collections";
import type { RepoInfo } from "@/lib/github";
import type { Collections, EditorTarget } from "./useCollections";

export function CollectionButton({ repo, groups, open }: {
  repo: RepoInfo;
  groups: ProjectCollection[];
  open: () => void;
}) {
  const { t } = useLocale();
  const title = [t("collections.assign"), repo.name, ...groups.map((g) => g.name)].join(" · ");
  const Icon = groups.length > 1 ? Folders : groups.length ? Folder : FolderPlus;
  return (
    <button
      className="repo-folder" data-tone={groups[0]?.color} onClick={open}
      title={title} aria-label={title} aria-haspopup="dialog" data-no-export
    >
      <Icon size={17} />
    </button>
  );
}

export function CollectionBar({ model, repos }: { model: Collections; repos: RepoInfo[] }) {
  const { t } = useLocale();
  const { issue, items, active, unfiled, choose, open, counts } = model;
  const strip = useRef<HTMLDivElement>(null);
  const remaining = [...model.byRepo.values()].filter((groups) => !groups.length).length;
  const edit = active && (
    <button className="tool edit-folder" onClick={() => open({ folder: active })} aria-haspopup="dialog"
      aria-label={t("collections.edit") + " · " + active.name} title={t("collections.edit")}>
      <Pencil size={15} />
    </button>
  );
  useEffect(() => {
    const rail = strip.current;
    const choice = rail?.querySelector<HTMLElement>('.current-folder, button[aria-pressed="true"]');
    if (!rail || !choice) return;
    const box = choice.getBoundingClientRect();
    const area = rail.getBoundingClientRect();
    if (box.left < area.left || box.right > area.right) {
      rail.scrollLeft += box.left - area.left - (area.width - box.width) / 2;
    }
  }, [active, unfiled]);

  return (
    <div className="collections" data-no-export>
      {issue && (
        <div className="collection-notice" role="alert">
          {t(issue === "storage" ? "collections.unavailable" : "collections.conflict")}
          {issue === "storage" ? (
            <button className="btn btn-ghost btn-sm" onClick={model.reload}>{t("action.retry")}</button>
          ) : (
            <button className="tool" onClick={model.dismiss} aria-label={t("collections.close")}><X size={15} /></button>
          )}
        </div>
      )}
      {model.ready && (
        <div className="collection-bar" role="group" aria-label={t("collections.title")}>
          {items.length > 0 && (
            <div className="folder-strip" ref={strip}>
              <button aria-pressed={!active && !unfiled} onClick={() => choose("all")}>
                {t("collections.all")} <span>{repos.length}</span>
              </button>
              {items.map((item) => (
                <div key={item.id} data-tone={item.color} className={item === active ? "current-folder" : ""}>
                  <button title={item.name} aria-pressed={item === active} onClick={() => choose(item.id)}>
                    <Folder size={15} />
                    <b className="truncate">{item.name}</b>
                    <span>{counts.get(item.id)}</span>
                  </button>
                  {item === active && edit}
                </div>
              ))}
              <button aria-pressed={unfiled} onClick={() => choose("unfiled")}>
                <FolderOpen size={15} /> {t("collections.unfiled")}
                <span>{remaining}</span>
              </button>
            </div>
          )}
          {!!items.length && (
            <div className="compact-folders">
              <label data-tone={active?.color}>
                {active ? <Folder size={16} /> : <Folders size={16} />}
                <select aria-label={t("collections.title")} value={active?.id ?? (unfiled ? "unfiled" : "all")}
                  onChange={(event) => {
                    const value = event.target.value;
                    choose(value === "all" || value === "unfiled" ? value : Number(value));
                  }}>
                  <option value="all">{t("collections.all")} · {repos.length}</option>
                  {items.map((item) => (
                    <option key={item.id} value={item.id}>{item.name} · {counts.get(item.id)}</option>
                  ))}
                  <option value="unfiled">{t("collections.unfiled")} · {remaining}</option>
                </select>
                <ChevronDown size={15} />
              </label>
              {edit}
            </div>
          )}
          <button className="add-folder" onClick={() => open({})} aria-haspopup="dialog"
            title={t("collections.create")} aria-label={t("collections.create")}>
            <FolderPlus size={16} /><span>{t("collections.create")}</span>
          </button>
          {!items.length && <p>{t("collections.hint")}</p>}
        </div>
      )}
      {model.editor && <CollectionEditor target={model.editor} model={model} repos={repos} />}
    </div>
  );
}

function CollectionEditor({ model, target, repos }: {
  model: Collections;
  target: EditorTarget;
  repos: RepoInfo[];
}) {
  const { t } = useLocale();
  const { folder, repo } = target;
  const { items, saving, failed, close, commit, nextId } = model;
  const assign = !!repo && items.length > 0;
  const dialog = useRef<HTMLDialogElement>(null);
  const [deleting, setDeleting] = useState(false);
  const [name, setName] = useState(folder?.name ?? "");
  const [color, setColor] = useState(folder?.color ?? folderColors[items.length % folderColors.length]);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(() => {
    if (assign) return new Set(model.byRepo.get(repoKey(repo))?.map((group) => String(group.id)));
    return new Set(folder?.members ?? (repo ? [repoKey(repo)] : []));
  });
  const choices = useMemo(() => assign
    ? items.map((item) => ({ id: String(item.id), name: item.name, color: item.color, private: false }))
    : repos.map((r) => ({ id: repoKey(r), name: r.name, private: r.private, color: undefined })),
    [assign, items, repos]);
  const search = query.trim().toLowerCase();
  const matches = choices.filter((choice) => choice.name.toLowerCase().includes(search));
  const allChecked = matches.length > 0 && matches.every(({ id }) => selected.has(id));
  const count = choices.filter(({ id }) => selected.has(id)).length;
  const cleaned = normalizeName(name);
  const duplicate = hasName(items, cleaned, folder?.id);
  const title = deleting ? t("collections.delete") : assign ? t("collections.assign")
    : folder ? t("collections.edit") : t("collections.create");

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    if (!assign) node.querySelector<HTMLInputElement>('input[type="text"]')?.focus();
    return () => node.close();
  }, [assign]);

  function toggle(ids: string[], include: boolean) {
    const next = new Set(selected);
    for (const id of ids) {
      if (include) next.add(id);
      else next.delete(id);
    }
    setSelected(next);
  }

  function submit() {
    if (duplicate || (!assign && !cleaned)) return;
    if (assign) {
      const key = repoKey(repo);
      const next = items.map((item) => {
        const members = new Set(item.members);
        if (selected.has(String(item.id))) members.add(key);
        else members.delete(key);
        return { ...item, members: [...members] };
      });
      if (cleaned) next.push({ id: nextId, name: cleaned, members: [key], color });
      void commit(next);
    } else {
      const item = { id: folder?.id ?? nextId, name: cleaned, color, members: [...selected] };
      const next = folder ? items.map((f) => f.id === folder.id ? item : f) : [...items, item];
      void commit(next, repo ? undefined : item.id);
    }
  }

  return (
    <dialog ref={dialog} className="sheet collection-editor" aria-labelledby="folder-title"
      onCancel={(event) => { event.preventDefault(); if (!saving) close(); }}>
      <form onSubmit={(e) => { e.preventDefault(); if (!deleting) submit(); }}>
        <header>
          <span className="folder-emblem" data-tone={color}>
            {deleting ? <Trash2 size={20} /> : <Folder size={21} />}
          </span>
          <div className="min-w-0">
            <h3 id="folder-title">{title}</h3>
            <p className="truncate">{repo?.name ?? (deleting ? folder?.name : t("collections.local"))}</p>
          </div>
          <button className="tool" type="button" disabled={saving} onClick={close} aria-label={t("collections.close")}>
            <X size={18} />
          </button>
        </header>
        {deleting && folder ? (
          <>
            <p>{t("collections.confirm")}</p>
            <footer>
              <button className="btn btn-ghost" type="button" disabled={saving} onClick={() => setDeleting(false)}>
                {t("action.cancel")}
              </button>
              <button className="btn btn-primary remove-folder" type="button" disabled={saving}
                onClick={() => void commit(items.filter((f) => f.id !== folder.id), "all")}>
                {t("collections.delete")}
              </button>
            </footer>
          </>
        ) : (
          <>
            <div className="folder-name">
              <label>
                {assign ? t("collections.optional") : t("collections.name")}
                <input className="field" type="text" value={name} maxLength={48} required={!assign}
                  placeholder={t("collections.placeholder")} autoComplete="off" aria-invalid={duplicate}
                  onChange={(event) => setName(event.target.value)} />
              </label>
              {(!assign || cleaned) && (
                <div className="folder-tones" role="group" aria-label={t("collections.color")}>
                  {folderColors.map((tone) => (
                    <button type="button" key={tone} data-tone={tone} aria-pressed={color === tone}
                      title={t(`collections.${tone}`)} aria-label={t(`collections.${tone}`)} onClick={() => setColor(tone)}>
                      {color === tone && <Check size={13} strokeWidth={3} />}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {duplicate && <p className="text-danger" role="alert">{t("collections.duplicate")}</p>}
            <div className="folder-selection">
              <strong>{assign ? t("collections.title") : t("repos.title")} · {count} / {choices.length}</strong>
              {matches.length > 0 && (
                <button type="button" onClick={() => toggle(matches.map((m) => m.id), !allChecked)}>
                  {allChecked ? t("collections.deselect") : t("collections.select")}
                </button>
              )}
            </div>
            {choices.length > 5 && (
              <label className="folder-search">
                <Search size={15} />
                <input type="search" className="field" value={query} onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
                  aria-label={t("collections.search")} placeholder={t("collections.search")} />
              </label>
            )}
            <div className="folder-options">
              {matches.map((choice) => (
                <label key={choice.id} data-tone={choice.color}>
                  <input type="checkbox" checked={selected.has(choice.id)}
                    onChange={(e) => toggle([choice.id], e.target.checked)} />
                  {assign && <Folder size={15} />}
                  <span className="truncate" title={choice.name}>{choice.name}</span>
                  {choice.private && <Lock size={14} aria-label={t("repo.private")} />}
                </label>
              ))}
              {!matches.length && <p>{t("collections.emptySearch")}</p>}
            </div>
            <footer>
              {folder && (
                <button type="button" className="tool text-danger" aria-label={t("collections.delete")}
                  title={t("collections.delete")} disabled={saving} onClick={() => setDeleting(true)}>
                  <Trash2 size={16} />
                </button>
              )}
              <button type="button" className="btn btn-ghost" disabled={saving} onClick={close}>
                {t("action.cancel")}
              </button>
              <button className="btn btn-primary" type="submit" disabled={saving || duplicate || (!assign && !cleaned)}>
                {!assign && !folder && <Plus size={15} />}
                {t(!assign && !folder ? "collections.add" : "collections.save")}
              </button>
            </footer>
          </>
        )}
        {failed && <p className="text-danger" role="alert">{t("collections.failed")}</p>}
      </form>
    </dialog>
  );
}
