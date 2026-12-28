"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import {
  variantBlock,
  type Attachment,
  type AttachmentTranscription,
  type BlockVariant,
  type Comment,
  type DocMode,
  type ExpandedItem,
  type Folder,
  type Note,
  type Project,
  type Ref,
  type Research,
  type ResearchFollowup,
  type ResearchProgress,
} from "./types";
import type { DraftPartialBlock } from "./schema";
import { type MentionTarget, type ProjectLookup, type ResolvedTag, resolveTags } from "./mentions";
import { parseMarkdownToBlocks } from "./parseMarkdown";
import { EMPTY_DRAFTS, loadComposerDrafts, saveComposerDrafts, type ComposerDraft, type ComposerDrafts } from "./composerDrafts";
import { commentOn, isListedIn, linksForNewNote, withTag, withoutTag } from "@/lib/store/links";

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Presentation of a right-hand panel: a thin rail, docked beside the main
 * document, or fullscreen (covering the whole app, sidebar included). Every
 * right panel — the notes panel and every expanded block/note/inbox item —
 * shares this. Only the persistent notes panel ever goes "collapsed". */
export type PanelPresentation = "collapsed" | "docked" | "fullscreen";

/** Where a note composer sits. It decides which tag a fresh draft starts
 * with (see `defaultNoteDraft`); where the note is filed follows the tags
 * it carries when sent (see `addNote`). A place scope is a section or a
 * block, and carries its own tag. */
export type NoteScope = { kind: "inbox" } | { kind: "project" } | { kind: "place"; place: MentionTarget };

export type NoteDraft = ComposerDraft;

const EMPTY_NOTE_DRAFT: NoteDraft = { text: "", links: [], attachments: [] };

export function noteScopeKey(scope: NoteScope, activeProjectId: string | null): string {
  if (scope.kind === "inbox") return "inbox";
  if (scope.kind === "place") return `place:${scope.place.id}`;
  return `project:${activeProjectId ?? ""}`;
}

/** A PDF attachment opens fullscreen, same as a note/inbox detail view —
 * no docked state, so just the attachment; closing it clears this entirely. */
export interface PdfViewerState {
  attachment: Attachment;
}

export type EnrichedNote = Note & {
  tags: ResolvedTag[];
};

export type EnrichedResearch = Research & {
  tags: ResolvedTag[];
};

/** What a research item's PATCH can change. */
export type ResearchPatch = Partial<Pick<Research, "brief" | "body" | "resolved" | "pinned" | "links">> & {
  /** Clears one follow-up's insertion marks, by its id (Keep, or after
   * Undo). */
  settle?: string;
};

interface WritingOSState {
  // data
  /** Every live note — in a project or in the Inbox. Which screens show a
   * note is read from its links (`isListedIn`). */
  notes: Note[];
  /** Every live research item (artifacts/RESEARCH_SPEC.md), listed beside
   * notes and read the same way (`isListedIn`). */
  research: Research[];
  /** Comments on the active project's draft blocks, by block id. Comments
   * exist on blocks only. */
  commentsData: Record<string, Comment[]>;
  /** A block's alt versions, keyed by the *live* block id they're an
   * alternate of (`variantBlock`) — same grouping shape as `commentsData`.
   * Never entered into the shared draft document; see `BlockExpanded`. */
  variantsData: Record<string, BlockVariant[]>;
  addVariant: (blockId: string, content: DraftPartialBlock) => void;
  updateVariantContent: (variant: BlockVariant, content: DraftPartialBlock) => void;
  /** New `order`s for some of a block's versions, by variant id. */
  reorderVariants: (blockId: string, orders: Record<string, number>) => void;
  deleteVariant: (variant: BlockVariant) => void;
  activeProject: string;
  setActiveProject: (title: string) => void;
  activeProjectSlug: string | null;
  setActiveProjectSlug: (slug: string | null) => void;
  /** The active project's stable id — what a "@"/"#" tag created while
   * viewing this project actually links to (see `lib/store/links.ts`),
   * never `activeProjectSlug`, so the tag survives a later rename. */
  activeProjectId: string | null;
  setActiveProjectId: (id: string | null) => void;
  /** Every writing, in sidebar order, for the composer's "@" mention
   * picker and the sidebar's Writing list —
   * independent of `activeProject`, which is just whichever one is
   * currently open. Single source of truth so creating/renaming/deleting/
   * restoring a project shows up everywhere immediately, not just wherever
   * it happened. */
  projectsList: Project[];
  refreshProjects: () => void;
  addProjectToList: (p: Project) => void;
  removeProjectFromList: (slug: string) => void;
  patchProjectInList: (slug: string, patch: Partial<Project>) => void;
  /** `slugs`: a whole sidebar list, top to bottom. `folder`, when given,
   * files them all in that project (null: loose), for a drag between lists. */
  reorderProjectsInList: (slugs: string[], folder?: string | null) => void;
  /** The sidebar's projects (folders of writings), in sidebar order. */
  folders: Folder[];
  createFolder: (title?: string) => Promise<Folder | null>;
  renameFolder: (id: string, title: string) => void;
  /** Its writings go back to the Writing list. */
  deleteFolder: (id: string) => void;
  reorderFolders: (ids: string[]) => void;

  // ui
  panelMode: PanelPresentation;
  openMenu: string | number | null;
  expandedItem: ExpandedItem | null;
  /** A note composer's unsent text/tags/files, kept here per scope so a
   * draft survives the panel closing or the view changing. A scope with no
   * draft yet starts auto-tagged with where it sits. */
  noteDraft: (scope: NoteScope) => NoteDraft;
  setNoteDraft: (scope: NoteScope, patch: Partial<NoteDraft>) => void;
  /** The research composer's unsent brief, kept the same way. Both kinds
   * are saved in the browser, so they also survive a reload; only sending
   * or the writer clearing them removes them. */
  researchDraft: (scope: NoteScope) => NoteDraft;
  setResearchDraft: (scope: NoteScope, patch: Partial<NoteDraft>) => void;
  clearResearchDraft: (scope: NoteScope) => void;
  docMode: DocMode;
  /** Keyed by block id — several comment boxes (a commented block's box is
   * always shown; see `resolveComment`'s doc comment) can be on screen at
   * once, so a single shared draft string would leak one box's typing into
   * every other box's input. */
  replyDrafts: Record<string, string>;
  pdfViewer: PdfViewerState | null;
  openPdf: (attachment: Attachment) => void;
  closePdf: () => void;

  // actions
  stop: (e?: MouseEvent) => void;
  toggleMenu: (id: string | number) => void;
  closeMenu: () => void;
  openExpanded: (kind: ExpandedItem["kind"], key: string | number) => void;
  closeExpanded: () => void;
  toggleNoteResolved: (id: string) => void;
  toggleNotePinned: (id: string) => void;
  deleteNote: (id: string) => void;
  updateNoteBody: (id: string, body: DraftPartialBlock[]) => void;
  /** Persists (or clears, passing `null`) an OCR result onto one attachment
   * of a note — durable, unlike the old review-dialog flow, so reopening
   * the note later still shows the transcript. */
  setNoteAttachmentTranscription: (id: string, attachmentUrl: string, transcription: AttachmentTranscription | null) => void;
  removeNoteTag: (id: string, kind: ResolvedTag["kind"], tagId: string) => void;
  addNoteTag: (id: string, target: MentionTarget) => void;
  /** Merges notes, in the order given, into a new note; the notes go to
   * Trash (MERGE_SPEC.md). Resolves to the new note. */
  mergeNotes: (ids: string[]) => Promise<Note>;
  /** Undoes a merge: the notes come back, the merged note goes. */
  unmergeNote: (id: string) => Promise<void>;
  setPanelMode: (m: PanelPresentation) => void;
  resolveComment: (key: string, id: string) => void;
  setReplyDraft: (key: string, v: string) => void;
  addReply: (key: string) => void;
  /** Submits the composer draft for `scope` as a new note. */
  addNote: (scope: NoteScope) => void;
  /** Adds a note created or restored *outside* the composers (a restore
   * from Trash) to the list, so every screen showing it updates. */
  addNoteToList: (note: Note) => void;
  setDocMode: (m: DocMode) => void;

  // research — the same actions as a note's, on its own list
  /** Creates a research item tagged for `scope` (as a note sent from there
   * would be), with what's been written so far. */
  createResearch: (scope: NoteScope, brief: DraftPartialBlock[], extra?: MentionTarget[]) => Promise<Research | null>;
  /** The links an item made for `scope` would get — to show a new,
   * not-yet-saved research item's tags. */
  linksForScope: (scope: NoteScope, extra?: MentionTarget[]) => Note["links"];
  patchResearch: (id: string, patch: ResearchPatch) => void;
  deleteResearch: (id: string) => void;
  addResearchTag: (id: string, target: MentionTarget) => void;
  removeResearchTag: (id: string, kind: ResolvedTag["kind"], tagId: string) => void;
  addResearchToList: (r: Research) => void;
  /** Runs an item's brief (artifacts/RESEARCH_SPEC.md, Phase 2), in the
   * background. Resolves to the reason it couldn't start, or null. */
  runResearch: (id: string, brief?: DraftPartialBlock[]) => Promise<string | null>;
  /** Looks into one follow-up question (Phase 3) and inserts what it finds
   * into the findings. Resolves to the reason it couldn't start, or null. */
  followUpResearch: (id: string, ask: string, suggestion?: string) => Promise<string | null>;
  /** A note made from a research item (a passage of its findings, with
   * the writer's own words): tagged as the item is, and linked
   * `derived-from` it. Resolves to the note, or null if it couldn't save. */
  noteFromResearch: (researchId: string, body: DraftPartialBlock[]) => Promise<Note | null>;
  /** Removes a suggestion to explore further (decision 23). */
  dismissResearchSuggestion: (id: string, suggestion: string) => void;
  /** Stops an item's run at once; what it recorded is kept. */
  /** Stops one follow-up (by its id), or with none given, every run on
   * the item. */
  stopResearch: (id: string, followup?: string) => void;
  /** A later run's write-up: put it in place of the findings, or drop it. */
  settleResearchProposal: (id: string, accept: boolean) => void;
  /** Each running item's live progress, by id. */
  /** Per item, every run going on it, oldest first: a run of the whole
   * brief, or its side-by-side follow-ups (`key` set). */
  researchProgress: Record<string, ResearchProgress[]>;
  enrichResearch: (r: Research) => EnrichedResearch;
  /** The active project's research, newest first. */
  researchDesc: EnrichedResearch[];
  /** Every research item, newest first (the Inbox's Research list). */
  researchFeedDesc: EnrichedResearch[];

  // derived
  enrichNote: (n: Note) => EnrichedNote;
  /** The active project's Notes tab, newest first. */
  notesDesc: EnrichedNote[];
  /** The Inbox feed — every note, newest first. */
  feedDesc: EnrichedNote[];
}

const WritingOSContext = createContext<WritingOSState | null>(null);

export function WritingOSProvider({ children }: { children: ReactNode }) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [research, setResearch] = useState<Research[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [variantsData, setVariantsData] = useState<Record<string, BlockVariant[]>>({});
  const [activeProject, setActiveProject] = useState("");
  const [activeProjectSlug, setActiveProjectSlug] = useState<string | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [projectsList, setProjectsList] = useState<Project[]>([]);
  // One debounce timer per variant id — a fast typist firing an unbounced
  // PATCH per keystroke against the same JSON file is exactly what produced
  // the interleaved-write corruption that silently dropped alt versions on
  // reload (see [[block-variant-data-loss]] memory); same trailing-edit-only
  // pattern `DraftEditorProvider.syncDocument` already uses for the shared
  // draft doc.
  const variantSaveTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const refreshProjects = () => {
    fetch("/api/projects")
      .then((res) => res.json())
      .then(setProjectsList)
      .catch(() => {});
  };
  // Prepended, not appended — matches `/api/projects`' newest-first sort so a
  // just-created/duplicated/restored project shows up at the top without
  // waiting on a full `refreshProjects()` refetch.
  const addProjectToList = (p: Project) => setProjectsList((prev) => [p, ...prev]);
  const removeProjectFromList = (slug: string) =>
    setProjectsList((prev) => prev.filter((p) => p.slug !== slug));
  const patchProjectInList = (slug: string, patch: Partial<Project>) =>
    setProjectsList((prev) => prev.map((p) => (p.slug === slug ? { ...p, ...patch } : p)));
  // Reorders local state immediately (drag-and-drop feedback), then persists
  // the new order to the vault in the background.
  const reorderProjectsInList = (slugs: string[], folder?: string | null) => {
    const file = (p: Project): Project => {
      if (folder === undefined) return p;
      const { folder: _old, ...rest } = p;
      return folder ? { ...rest, folder } : rest;
    };
    setProjectsList((prev) => {
      const bySlug = new Map(prev.map((p) => [p.slug, p]));
      const moved = new Set(slugs);
      return [
        ...slugs.map((s) => bySlug.get(s)).filter((p): p is Project => !!p).map(file),
        ...prev.filter((p) => !moved.has(p.slug)),
      ];
    });
    fetch("/api/projects/reorder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(folder === undefined ? { slugs } : { slugs, folder }),
    }).catch(() => {});
  };

  const [folders, setFolders] = useState<Folder[]>([]);
  useEffect(() => {
    fetch("/api/folders")
      .then((res) => res.json())
      .then(setFolders)
      .catch(() => {});
  }, []);
  const createFolder = async (title = "") => {
    const res = await fetch("/api/folders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    }).catch(() => null);
    if (!res?.ok) return null;
    const folder: Folder = await res.json();
    setFolders((prev) => [folder, ...prev]);
    return folder;
  };
  const renameFolder = (id: string, title: string) => {
    if (!title.trim()) return;
    setFolders((prev) => prev.map((f) => (f.id === id ? { ...f, title: title.trim() } : f)));
    fetch(`/api/folders/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    }).catch(() => {});
  };
  const deleteFolder = (id: string) => {
    setFolders((prev) => prev.filter((f) => f.id !== id));
    setProjectsList((prev) =>
      prev.map((p) => {
        if (p.folder !== id) return p;
        const { folder: _old, ...rest } = p;
        return rest;
      })
    );
    fetch(`/api/folders/${id}`, { method: "DELETE" }).catch(() => {});
  };
  const reorderFolders = (ids: string[]) => {
    setFolders((prev) => {
      const byId = new Map(prev.map((f) => [f.id, f]));
      const set = new Set(ids);
      return [...ids.map((id) => byId.get(id)).filter((f): f is Folder => !!f), ...prev.filter((f) => !set.has(f.id))];
    });
    fetch("/api/folders/reorder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    }).catch(() => {});
  };

  useEffect(() => {
    refreshProjects();
  }, []);

  // Notes and comments are one list each, for the whole vault. Refetched
  // on every project switch, so what a project shows is fresh when opened.
  useEffect(() => {
    fetch("/api/notes")
      .then((res) => res.json())
      .then(setNotes)
      .catch(() => {});
    fetch("/api/research")
      .then((res) => res.json())
      .then(setResearch)
      .catch(() => {});
    fetch("/api/comments")
      .then((res) => res.json())
      .then(setComments)
      .catch(() => {});
  }, [activeProjectSlug]);

  // Memoised so its identity only changes with the comments themselves —
  // `useBlockCommentHighlight` re-runs whenever it does.
  const commentsData = useMemo(() => {
    const grouped: Record<string, Comment[]> = {};
    for (const c of comments) {
      const on = commentOn(c.links);
      // A block comment shows only in its own project: a duplicated
      // project's draft reuses its source's block ids.
      if (!on?.block || on.id !== activeProjectId) continue;
      (grouped[on.block] ??= []).push(c);
    }
    return grouped;
  }, [comments, activeProjectId]);

  useEffect(() => {
    if (!activeProjectSlug) {
      setVariantsData({});
      return;
    }
    fetch(`/api/projects/${activeProjectSlug}/variants`)
      .then((res) => res.json())
      .then((variants: BlockVariant[]) => {
        const grouped: Record<string, BlockVariant[]> = {};
        for (const v of variants) (grouped[variantBlock(v)] ??= []).push(v);
        for (const list of Object.values(grouped)) list.sort((a, b) => a.order - b.order);
        setVariantsData(grouped);
      })
      .catch(() => {});
  }, [activeProjectSlug]);

  const [panelMode, setPanelMode] = useState<PanelPresentation>("collapsed");
  const [openMenu, setOpenMenu] = useState<string | number | null>(null);
  const [expandedItem, setExpandedItem] = useState<ExpandedItem | null>(null);
  const [drafts, setDrafts] = useState<ComposerDrafts>(EMPTY_DRAFTS);
  const noteDrafts = drafts.note;
  const setNoteDrafts = (update: (prev: Record<string, NoteDraft>) => Record<string, NoteDraft>) =>
    setDrafts((prev) => ({ ...prev, note: update(prev.note) }));
  // Drafts saved in the browser load after mount (the server has none, so
  // the first render must match it), merged under anything already typed.
  useEffect(() => {
    const saved = loadComposerDrafts();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time load from browser storage after hydration
    setDrafts((prev) => ({ note: { ...saved.note, ...prev.note }, research: { ...saved.research, ...prev.research } }));
  }, []);
  // Skips the first run, which would save the still-empty initial state
  // over what's stored before the load above lands.
  const draftsSaveReady = useRef(false);
  useEffect(() => {
    if (!draftsSaveReady.current) {
      draftsSaveReady.current = true;
      return;
    }
    saveComposerDrafts(drafts);
  }, [drafts]);
  const [docMode, setDocMode] = useState<DocMode>("edit");
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const setReplyDraft = (blockId: string, v: string) => setReplyDrafts((prev) => ({ ...prev, [blockId]: v }));
  const [pdfViewer, setPdfViewer] = useState<PdfViewerState | null>(null);

  const openPdf = (attachment: Attachment) => setPdfViewer({ attachment });
  const closePdf = () => setPdfViewer(null);

  const stop = (e?: MouseEvent) => e?.stopPropagation();
  const toggleMenu = (id: string | number) => setOpenMenu((m) => (m === id ? null : id));
  const closeMenu = () => setOpenMenu(null);

  // Every expanded item renders through `ExpandedView`. Opening one from
  // inside another stacks it, so closing always goes back to the screen it
  // was opened from: the previous expanded view, or the page.
  const openExpanded = (kind: ExpandedItem["kind"], key: string | number) => {
    setExpandedItem((cur) => (cur?.kind === kind && cur.key === key ? cur : { kind, key, backTo: cur }));
    setOpenMenu(null);
  };
  const closeExpanded = () => setExpandedItem((cur) => cur?.backTo ?? null);

  // One set of note actions, whatever screen the note is on: optimistic
  // local update, then a PATCH to the note itself. Links the server
  // relabels (a project's current title) are taken back from its reply.
  const patchNote = (id: string, patch: Partial<Pick<Note, "body" | "resolved" | "pinned" | "attachments" | "links">>) => {
    setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch } : n)));
    fetch(`/api/notes/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    })
      .then((res) => (res.ok && patch.links ? res.json() : null))
      .then((saved: Note | null) => {
        if (saved) setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, links: saved.links } : n)));
      })
      .catch(() => {});
  };
  const noteById = (id: string) => notes.find((n) => n.id === id);

  const toggleNoteResolved = (id: string) => {
    const note = noteById(id);
    if (note) patchNote(id, { resolved: !note.resolved });
  };
  const toggleNotePinned = (id: string) => {
    const note = noteById(id);
    if (note) patchNote(id, { pinned: !note.pinned });
  };
  const deleteNote = (id: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== id));
    if (expandedItem?.kind === "note" && expandedItem.key === id) closeExpanded();
    fetch(`/api/notes/${id}`, { method: "DELETE" }).catch(() => {});
  };
  const updateNoteBody = (id: string, body: DraftPartialBlock[]) => {
    if (noteById(id)) patchNote(id, { body });
  };
  const setNoteAttachmentTranscription = (id: string, attachmentUrl: string, transcription: AttachmentTranscription | null) => {
    const note = noteById(id);
    if (!note) return;
    const attachments = (note.attachments ?? []).map((a) =>
      a.url === attachmentUrl ? { ...a, transcription: transcription ?? undefined } : a
    );
    patchNote(id, { attachments });
  };
  // A note's displayed tags are derived entirely from its links (see
  // `enrichNote`/`resolveTags`) — any number of "@" projects and "#"
  // section/block tags can coexist, so adding/removing one tag only ever
  // adds or removes that tag's links (`withTag`/`withoutTag`).
  const removeNoteTag = (id: string, kind: ResolvedTag["kind"], tagId: string) => {
    const note = noteById(id);
    if (note) patchNote(id, { links: withoutTag(note.links, kind, tagId) });
  };
  // The expanded note view's `TagPicker` — the same "@"/"#" tagging the
  // composer offers, just for a note that's already been captured.
  const addNoteTag = (id: string, target: MentionTarget) => {
    const note = noteById(id);
    if (note) patchNote(id, { links: withTag(note.links, target) });
  };

  // A comment is always on a block in the active project's draft.
  const placeFor = (blockId: string): Ref | null => (activeProjectId ? { id: activeProjectId, block: blockId } : null);

  // Resolving a comment removes it outright — there's no unresolve/restore
  // path, so this deletes rather than toggling a `resolved` flag. This is
  // also the *only* way a comment box ever goes away once it has a comment
  // in it: a target with any entry in `commentsData` always renders its box
  // (see `DraftDocument`/`BlockVersionEditor`/`NoteDetail`), with no close
  // affordance, so resolving down to zero comments is what makes it
  // disappear. Works the same whether `key` is a block, a section (= a
  // heading block's id), a note or an alt version.
  const resolveComment = (_key: string, id: string) => {
    setComments((prev) => prev.filter((c) => c.id !== id));
    fetch(`/api/comments/${id}`, { method: "DELETE" }).catch(() => {});
  };

  const addReply = (key: string) => {
    const raw = (replyDrafts[key] || "").trim();
    const on = placeFor(key);
    if (!raw || !on) return;
    setReplyDraft(key, "");
    fetch("/api/comments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ on, text: raw }),
    })
      .then((res) => res.json())
      .then((comment: Comment) => {
        if (comment?.id) setComments((prev) => [...prev, comment]);
      })
      .catch(() => {});
  };

  // A block's alt versions — side data, never entered into the shared draft
  // document (see `BlockVariant` in `types.ts` for why). Mirrors the
  // comments actions above: optimistic local update, fire-and-forget
  // persistence.
  const addVariant = (blockId: string, content: DraftPartialBlock) => {
    if (!activeProjectSlug) return;
    // Always last: orders can be negative (see `BlockExpanded`), so the
    // count alone could land in the middle or collide.
    const order = Math.max(-1, ...(variantsData[blockId] || []).map((v) => v.order)) + 1;
    fetch(`/api/projects/${activeProjectSlug}/variants`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ block: blockId, content, order }),
    })
      .then((res) => res.json())
      .then((variant: BlockVariant) => {
        setVariantsData((prev) => ({ ...prev, [blockId]: [...(prev[blockId] || []), variant] }));
      })
      .catch(() => {});
  };

  const updateVariantContent = (variant: BlockVariant, content: DraftPartialBlock) => {
    if (!activeProjectSlug) return;
    const blockId = variantBlock(variant);
    setVariantsData((prev) => ({
      ...prev,
      [blockId]: (prev[blockId] || []).map((v) => (v.id === variant.id ? { ...v, content } : v)),
    }));
    const timers = variantSaveTimers.current;
    const existing = timers.get(variant.id);
    if (existing) clearTimeout(existing);
    timers.set(
      variant.id,
      setTimeout(() => {
        timers.delete(variant.id);
        fetch(`/api/projects/${activeProjectSlug}/variants/${variant.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content }),
        }).catch(() => {});
      }, 800),
    );
  };

  const reorderVariants = (blockId: string, orders: Record<string, number>) => {
    if (!activeProjectSlug) return;
    setVariantsData((prev) => ({
      ...prev,
      [blockId]: (prev[blockId] || []).map((v) => (v.id in orders ? { ...v, order: orders[v.id] } : v)),
    }));
    for (const [id, order] of Object.entries(orders)) {
      fetch(`/api/projects/${activeProjectSlug}/variants/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order }),
      }).catch(() => {});
    }
  };

  const deleteVariant = (variant: BlockVariant) => {
    if (!activeProjectSlug) return;
    const blockId = variantBlock(variant);
    setVariantsData((prev) => ({
      ...prev,
      [blockId]: (prev[blockId] || []).filter((v) => v.id !== variant.id),
    }));
    fetch(`/api/projects/${activeProjectSlug}/variants/${variant.id}`, { method: "DELETE" }).catch(() => {});
  };

  const addNoteToList = (note: Note) => setNotes((prev) => [...prev, note]);

  const mergeNotes = async (ids: string[]) => {
    const res = await fetch("/api/notes/merge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notes: ids }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((data as { error?: string }).error || "Couldn't merge the notes");
    const { note, merged } = data as { note: Note; merged: string[] };
    setNotes((prev) => [...prev.filter((n) => !merged.includes(n.id)), note]);
    if (expandedItem?.kind === "note" && merged.includes(String(expandedItem.key))) closeExpanded();
    return note;
  };
  const unmergeNote = async (id: string) => {
    const res = await fetch(`/api/notes/${encodeURIComponent(id)}/unmerge`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((data as { error?: string }).error || "Couldn't unmerge the note");
    const { restored } = data as { restored: Note[] };
    // The list is oldest first (ids are time-ordered): the notes go back in their places.
    setNotes((prev) => [...prev.filter((n) => n.id !== id && !restored.some((r) => r.id === n.id)), ...restored].sort((a, b) => a.id.localeCompare(b.id)));
    if (expandedItem?.kind === "note" && expandedItem.key === id) closeExpanded();
  };

  const postNote = (body: DraftPartialBlock[], links: Note["links"], attachments: Attachment[]) => {
    fetch("/api/notes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body, links, attachments }),
    })
      .then((res) => res.json())
      .then((note: Note) => {
        if (note?.id) addNoteToList(note);
      })
      .catch(() => {});
  };

  // A fresh draft starts untagged everywhere a place is already implied —
  // the panel (its project) and a section's or block's own view (that
  // place). `addNote` tags the note with that place regardless, so a chip
  // for it would only repeat what the view already says.
  const defaultNoteDraft = (scope: NoteScope): NoteDraft => {
    return EMPTY_NOTE_DRAFT;
  };
  const noteDraft = (scope: NoteScope) => noteDrafts[noteScopeKey(scope, activeProjectId)] ?? defaultNoteDraft(scope);
  const setNoteDraft = (scope: NoteScope, patch: Partial<NoteDraft>) => {
    const key = noteScopeKey(scope, activeProjectId);
    setNoteDrafts((prev) => ({ ...prev, [key]: { ...(prev[key] ?? defaultNoteDraft(scope)), ...patch } }));
  };

  const researchDraft = (scope: NoteScope) => drafts.research[noteScopeKey(scope, activeProjectId)] ?? EMPTY_NOTE_DRAFT;
  const setResearchDraft = (scope: NoteScope, patch: Partial<NoteDraft>) => {
    const key = noteScopeKey(scope, activeProjectId);
    setDrafts((prev) => ({ ...prev, research: { ...prev.research, [key]: { ...(prev.research[key] ?? EMPTY_NOTE_DRAFT), ...patch } } }));
  };
  const clearResearchDraft = (scope: NoteScope) => {
    const key = noteScopeKey(scope, activeProjectId);
    setDrafts((prev) => {
      const research = { ...prev.research };
      delete research[key];
      return { ...prev, research };
    });
  };

  // Every note composer submits through here. Inbox captures are filed
  // nowhere; every tag is an `about` link. Elsewhere, a note is filed under
  // the project in view if it's still tagged with that project or anything
  // in it, and under the first of its sections that's tagged; with those
  // tags removed it's filed nowhere, like an Inbox capture. The panel's
  // notes are always filed under the project.
  const linksFor = (scope: NoteScope, picked: MentionTarget[]): Note["links"] => {
    // A place view's note is always about that place, whatever else is picked.
    const targets =
      scope.kind === "place" && !picked.some((t) => t.kind === scope.place.kind && t.id === scope.place.id)
        ? [scope.place, ...picked]
        : picked;
    const inProject = (t: MentionTarget) => (t.kind === "project" ? t.id : t.projectId) === activeProjectId;
    const home =
      scope.kind !== "inbox" && activeProjectId && (scope.kind === "project" || targets.some(inProject))
        ? {
            id: activeProjectId,
            label: activeProject,
            section: targets.find((t) => t.kind === "section" && inProject(t))?.id ?? null,
          }
        : null;
    return linksForNewNote(targets, home);
  };
  const addNote = (scope: NoteScope) => {
    const key = noteScopeKey(scope, activeProjectId);
    const { text, links: picked, attachments } = noteDraft(scope);
    const raw = text.trim();
    // A file on its own is a note: the text is optional once something's attached.
    if (!raw && attachments.length === 0) return;
    setNoteDrafts((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    postNote(parseMarkdownToBlocks(raw), linksFor(scope, picked), attachments);
  };

  // Research: the same shape of actions as a note's — optimistic local
  // update, then a PATCH; links the server relabels come back from it.
  const createResearch = async (scope: NoteScope, brief: DraftPartialBlock[], extra: MentionTarget[] = []) => {
    try {
      const res = await fetch("/api/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brief, links: linksFor(scope, extra) }),
      });
      if (!res.ok) return null;
      const created = (await res.json()) as Research;
      setResearch((prev) => [...prev, created]);
      return created;
    } catch {
      return null;
    }
  };
  const patchResearch = (id: string, patch: ResearchPatch) => {
    const { settle, ...fields } = patch;
    setResearch((prev) =>
      prev.map((r) =>
        r.id === id ? { ...r, ...fields, ...(settle !== undefined ? { inserted: r.inserted?.filter((i) => i.id !== settle) } : {}) } : r
      )
    );
    fetch(`/api/research/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    })
      .then((res) => (res.ok && patch.links ? res.json() : null))
      .then((saved: Research | null) => {
        if (saved) setResearch((prev) => prev.map((r) => (r.id === id ? { ...r, links: saved.links } : r)));
      })
      .catch(() => {});
  };
  const researchById = (id: string) => research.find((r) => r.id === id);
  const noteFromResearch = async (researchId: string, body: DraftPartialBlock[]) => {
    const r = researchById(researchId);
    try {
      const res = await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          body,
          // Its tags only; the item's `cites` stay with the research.
          links: (r?.links ?? []).filter((l) => l.rel === "filed-under" || l.rel === "about"),
          from: researchId,
        }),
      });
      if (!res.ok) return null;
      const note = (await res.json()) as Note;
      addNoteToList(note);
      return note;
    } catch {
      return null;
    }
  };
  const deleteResearch = (id: string) => {
    setResearch((prev) => prev.filter((r) => r.id !== id));
    if (expandedItem?.kind === "research" && expandedItem.key === id) closeExpanded();
    fetch(`/api/research/${id}`, { method: "DELETE" }).catch(() => {});
  };
  const addResearchTag = (id: string, target: MentionTarget) => {
    const r = researchById(id);
    if (r) patchResearch(id, { links: withTag(r.links, target) });
  };
  const removeResearchTag = (id: string, kind: ResolvedTag["kind"], tagId: string) => {
    const r = researchById(id);
    if (r) patchResearch(id, { links: withoutTag(r.links, kind, tagId) });
  };
  const addResearchToList = (r: Research) => setResearch((prev) => [...prev.filter((x) => x.id !== r.id), r]);
  /** In place, so the list keeps its order. */
  const replaceResearch = (r: Research) => setResearch((prev) => prev.map((x) => (x.id === r.id ? r : x)));

  // Runs: started and stopped here, then polled while any item is running,
  // so its row and its opened view both follow it, wherever it was started.
  const [researchProgress, setResearchProgress] = useState<Record<string, ResearchProgress[]>>({});
  const startRun = async (id: string, payload: { brief?: DraftPartialBlock[]; followup?: string; suggestion?: string }): Promise<string | null> => {
    try {
      const res = await fetch(`/api/research/${id}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) return (body as { error?: string }).error ?? "Couldn't start the run.";
      const started = body as { progress?: ResearchProgress[]; followup?: ResearchFollowup };
      if (started.progress) setResearchProgress((prev) => ({ ...prev, [id]: started.progress! }));
      const followup = started.followup;
      setResearch((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                status: "running",
                error: undefined,
                // A run of the whole brief settles every follow-up's marks
                // as kept; a follow-up leaves the others' marked.
                ...(followup ? { followups: [...(r.followups ?? []), followup] } : { inserted: undefined }),
                ...(payload.suggestion ? { suggestions: r.suggestions?.filter((x) => x.id !== payload.suggestion) } : {}),
              }
            : r
        )
      );
      return null;
    } catch {
      return "Couldn't start the run.";
    }
  };
  const runResearch = (id: string, brief?: DraftPartialBlock[]) => startRun(id, brief ? { brief } : {});
  const followUpResearch = (id: string, ask: string, suggestion?: string) => startRun(id, { followup: ask, ...(suggestion ? { suggestion } : {}) });
  const dismissResearchSuggestion = (id: string, suggestion: string) => {
    setResearch((prev) => prev.map((r) => (r.id === id ? { ...r, suggestions: r.suggestions?.filter((x) => x.id !== suggestion) } : r)));
    fetch(`/api/research/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dismiss: suggestion }),
    }).catch(() => {});
  };
  const stopResearch = (id: string, followup?: string) => {
    setResearchProgress((prev) =>
      prev[id] ? { ...prev, [id]: prev[id].map((p) => (!followup || p.key === followup ? { ...p, activity: "Stopping" } : p)) } : prev
    );
    fetch(`/api/research/${id}/run${followup ? `?run=${encodeURIComponent(followup)}` : ""}`, { method: "DELETE" }).catch(() => {});
  };
  const settleResearchProposal = (id: string, accept: boolean) => {
    setResearch((prev) =>
      prev.map((r) => (r.id === id ? { ...r, ...(accept && r.proposal ? { body: r.proposal } : {}), proposal: undefined } : r))
    );
    fetch(`/api/research/${id}/proposal`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accept }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((saved: Research | null) => saved && replaceResearch(saved))
      .catch(() => {});
  };
  // Per item, which runs the last poll saw going, to notice one ending.
  const lastRunKeys = useRef<Record<string, string>>({});
  const runningIds = research
    .filter((r) => r.status === "running")
    .map((r) => r.id)
    .join(",");
  useEffect(() => {
    if (!runningIds) return;
    const ids = runningIds.split(",");
    let cancelled = false;
    const poll = async () => {
      for (const id of ids) {
        try {
          const res = await fetch(`/api/research/${id}/run`);
          if (!res.ok || cancelled) continue;
          const body = (await res.json()) as { progress?: ResearchProgress[]; research?: Research };
          if (cancelled) return;
          const progress = body.progress ?? [];
          // The item is taken as the server has it each time a run ends
          // (follow-ups end one by one, each adding to the findings), not
          // on every tick, which would race the writer's own saves.
          const keys = progress.map((p) => p.key ?? "").join(",");
          const ended = lastRunKeys.current[id] !== undefined && lastRunKeys.current[id] !== keys;
          lastRunKeys.current[id] = keys;
          if (body.research && (ended || !progress.length)) replaceResearch(body.research);
          if (progress.length) setResearchProgress((prev) => ({ ...prev, [id]: progress }));
          else {
            delete lastRunKeys.current[id];
            setResearchProgress((prev) => {
              const next = { ...prev };
              delete next[id];
              return next;
            });
          }
        } catch {
          // Try again on the next tick.
        }
      }
    };
    void poll();
    const timer = setInterval(poll, 1500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [runningIds]);

  const projectFor = (id: string): ProjectLookup | undefined => {
    const p = projectsList.find((p) => p.id === id);
    return p ? { slug: p.slug, title: p.title } : undefined;
  };
  const enrichNote = (n: Note): EnrichedNote => ({ ...n, tags: resolveTags(n.links, projectFor) });

  // Newest-first: notes are kept oldest-first (new ones are appended), so
  // reverse for display.
  const notesDesc = activeProjectId
    ? notes.filter((n) => isListedIn(n.links, activeProjectId)).reverse().map(enrichNote)
    : [];
  const feedDesc = [...notes].reverse().map(enrichNote);
  const enrichResearch = (r: Research): EnrichedResearch => ({ ...r, tags: resolveTags(r.links, projectFor) });
  const researchDesc = activeProjectId
    ? research.filter((r) => isListedIn(r.links, activeProjectId)).reverse().map(enrichResearch)
    : [];
  const researchFeedDesc = [...research].reverse().map(enrichResearch);

  const value: WritingOSState = {
    notes,
    research,
    commentsData,
    variantsData,
    addVariant,
    updateVariantContent,
    reorderVariants,
    deleteVariant,
    activeProject,
    setActiveProject,
    activeProjectSlug,
    setActiveProjectSlug,
    activeProjectId,
    setActiveProjectId,
    projectsList,
    refreshProjects,
    addProjectToList,
    removeProjectFromList,
    patchProjectInList,
    reorderProjectsInList,
    folders,
    createFolder,
    renameFolder,
    deleteFolder,
    reorderFolders,
    panelMode,
    openMenu,
    expandedItem,
    noteDraft,
    setNoteDraft,
    researchDraft,
    setResearchDraft,
    clearResearchDraft,
    docMode,
    replyDrafts,
    pdfViewer,
    openPdf,
    closePdf,
    stop,
    toggleMenu,
    closeMenu,
    openExpanded,
    closeExpanded,
    toggleNoteResolved,
    toggleNotePinned,
    deleteNote,
    updateNoteBody,
    setNoteAttachmentTranscription,
    removeNoteTag,
    addNoteTag,
    setPanelMode,
    resolveComment,
    setReplyDraft,
    addReply,
    addNote,
    addNoteToList,
    mergeNotes,
    unmergeNote,
    setDocMode,
    createResearch,
    linksForScope: (scope: NoteScope, extra: MentionTarget[] = []) => linksFor(scope, extra),
    patchResearch,
    deleteResearch,
    addResearchTag,
    removeResearchTag,
    addResearchToList,
    runResearch,
    followUpResearch,
    noteFromResearch,
    dismissResearchSuggestion,
    stopResearch,
    settleResearchProposal,
    researchProgress,
    enrichResearch,
    researchDesc,
    researchFeedDesc,
    enrichNote,
    notesDesc,
    feedDesc,
  };

  return <WritingOSContext.Provider value={value}>{children}</WritingOSContext.Provider>;
}

export function useWritingOS() {
  const ctx = useContext(WritingOSContext);
  if (!ctx) throw new Error("useWritingOS must be used within a WritingOSProvider");
  return ctx;
}
