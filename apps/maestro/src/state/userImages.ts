import { createAssetEnvironmentAtoms } from "@t3tools/client-runtime/state/assets";
import type { OrchestrationMessageContext } from "@t3tools/contracts/composerContext";
import { replaceComposerContextReferences } from "@t3tools/shared/composerContextReferences";

import { connectionAtomRuntime } from "../connection/runtime";

export const userImageUrlsAtom = createAssetEnvironmentAtoms(connectionAtomRuntime).createUrls;

export interface UserImage {
  /** Null when the message no longer carries the attachment: only the placeholder can show. */
  readonly attachmentId: string | null;
  readonly name: string;
}

/**
 * Image references (`![name](t3-context://v1/image/<id>)`) leave the text. Each one's context
 * record names the attachment that holds the file.
 */
export function splitUserImages(message: {
  readonly text: string;
  readonly context?: OrchestrationMessageContext | undefined;
  readonly attachments: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly type: string;
  }>;
}) {
  const images: UserImage[] = [];
  const text = replaceComposerContextReferences(message.text, (reference) => {
    if (reference.kind !== "image") return reference.source;
    const record = message.context?.records.find(
      ({ contextId }) => contextId === reference.contextId,
    );
    const attachment = message.attachments.find(
      ({ id }) => record !== undefined && "attachmentId" in record && id === record.attachmentId,
    );
    images.push({
      attachmentId: attachment?.id ?? null,
      name: attachment?.name ?? reference.label,
    });
    return "";
  }).trim();
  // Clients that attach without an inline reference (the web composer) still sent the image.
  for (const attachment of message.attachments) {
    if (attachment.type !== "image") continue;
    if (images.some(({ attachmentId }) => attachmentId === attachment.id)) continue;
    images.push({ attachmentId: attachment.id, name: attachment.name });
  }
  return { text, images };
}
