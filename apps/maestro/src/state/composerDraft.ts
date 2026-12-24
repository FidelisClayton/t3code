import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { collectAssistantCitations } from "@t3tools/shared/assistantCitations";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import {
  updateMarkdownChoiceDraft,
  type MarkdownChoiceDraftUpdate,
} from "@t3tools/shared/markdownBlocks/markdownChoiceDraft";
import * as Atom from "effect/reactivity/Atom";

import type { ThreadRef } from "./commands";

/** `answers` is the block of `Selected …` rows the chat blocks manage; `text` is what the user types. */
export interface ComposerDraft {
  readonly text: string;
  readonly answers: string;
}

const EMPTY: ComposerDraft = { text: "", answers: "" };

// keepAlive: the draft outlives the composer, so it survives switching threads (in memory only).
const draftAtom = Atom.family((_key: string) => Atom.keepAlive(Atom.make<ComposerDraft>(EMPTY)));

export const useComposerDraft = (key: string) => useAtomValue(draftAtom(key));
export const useSetComposerDraft = (key: string) => useAtomSet(draftAtom(key));
export const draftKey = (ref: ThreadRef) => threadKey(ref);

/** What a send carries: the answer rows, then the typed text. */
export const draftPayload = ({ answers, text }: ComposerDraft) => `${answers}\n${text}`.trim();

export const applyChoiceUpdate =
  (update: MarkdownChoiceDraftUpdate) =>
  (draft: ComposerDraft): ComposerDraft => ({
    ...draft,
    answers: updateMarkdownChoiceDraft(draft.answers, update),
  });

/** The `Selected …` rows of the draft, for the chips above the textarea. */
export const answerRows = (answers: string) =>
  answers.split("\n").flatMap((line, index) => {
    const citation = collectAssistantCitations(line)[0]?.citation;
    return citation ? [{ index, selected: line.startsWith("Selected "), citation }] : [];
  });

export const removeAnswerRow = (answers: string, index: number) =>
  answers
    .split("\n")
    .filter((_, i) => i !== index)
    .join("\n");

/** A drafted reply goes below what the user already typed, never over it. */
export const withDraftedReply =
  (reply: string) =>
  (draft: ComposerDraft): ComposerDraft => ({
    ...draft,
    text: draft.text.trim() ? `${draft.text.trimEnd()}\n\n${reply}` : reply,
  });
