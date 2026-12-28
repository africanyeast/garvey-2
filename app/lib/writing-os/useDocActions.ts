"use client";

import { useRouter } from "next/navigation";
import { useWritingOS } from "./context";
import { useDraftEditor } from "./editor-context";
import { useAgent } from "./agent";
import { useSectionPage } from "./sectionPage";
import { documentToMarkdown } from "./exportDocument";
import { downloadMarkdown, fileSlug } from "./exportNotes";
import { projectDisplayTitle, type Project } from "./types";
import { isListedIn } from "@/lib/store/links";
import { AGENT_PLUGINS } from "@/lib/plugins/writing-assist/agents";

/** What can be done to the open writing as a whole — shared by the draft
 * header (its ⌃C/⌃D shortcuts) and the document panel (`DocumentPanel`). */
export function useDocActions({ title, subtitle, brief }: { title: string; subtitle: string; brief: string }) {
  const { activeProjectSlug, addProjectToList, removeProjectFromList, activeProjectId, projectsList, notes, enrichNote, commentsData } =
    useWritingOS();
  const { editor, document: draftDoc } = useDraftEditor();
  const { sectionId } = useSectionPage();
  const { agent } = useAgent();
  const router = useRouter();
  const section = sectionId ? draftDoc.find((b) => b.id === sectionId) : undefined;

  /** The page's text as markdown — on a section's page, that section. */
  const copyText = () => {
    navigator.clipboard.writeText(editor.blocksToMarkdownLossy(section ? [section] : draftDoc));
  };

  const duplicate = () => {
    if (!activeProjectSlug) return;
    fetch(`/api/projects/${activeProjectSlug}/duplicate`, { method: "POST" })
      .then((res) => (res.ok ? res.json() : undefined))
      .then((project: Project | undefined) => {
        if (!project) return;
        addProjectToList(project);
        router.push(`/${project.slug}`);
      });
  };

  const trash = () => {
    if (!activeProjectSlug) return;
    fetch(`/api/projects/${activeProjectSlug}`, { method: "DELETE" }).then((res) => {
      if (!res.ok) return;
      removeProjectFromList(activeProjectSlug);
      router.push("/inbox");
    });
  };

  // The whole writing (even on a section's page) as one markdown file for
  // an LLM: brief, draft, then its notes and open comments
  // (`exportDocument.ts`). Its own "@" tag is left off each note.
  const llmMarkdown = (): { name: string; text: string } | null => {
    const project = projectsList.find((p) => p.id === activeProjectId);
    if (!project || !activeProjectId) return null;
    const docTitle = title.trim() || projectDisplayTitle(project);
    const text = documentToMarkdown({
      id: activeProjectId,
      title: docTitle,
      subtitle,
      agentLabel: agent ? AGENT_PLUGINS[agent].agent.label : undefined,
      brief,
      attachments: project.attachments,
      document: draftDoc,
      notes: notes
        .filter((n) => isListedIn(n.links, activeProjectId))
        .map(enrichNote)
        .map((n) => ({ ...n, tags: n.tags.filter((t) => !(t.kind === "project" && t.tagId === activeProjectId)) })),
      comments: commentsData,
    });
    return { name: `${fileSlug(docTitle)}-${new Date().toISOString().slice(0, 10)}.md`, text };
  };

  const copyForLLM = () => {
    const out = llmMarkdown();
    if (out) navigator.clipboard.writeText(out.text);
    return !!out;
  };

  const downloadForLLM = () => {
    const out = llmMarkdown();
    if (out) downloadMarkdown(out.name, out.text);
  };

  return { section, copyText, duplicate, trash, copyForLLM, downloadForLLM };
}
