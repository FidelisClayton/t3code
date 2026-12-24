import type { EnvironmentId, MessageId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { parseMarkdownChoiceHref } from "@t3tools/shared/markdownBlocks/markdownChoiceHref";
import {
  CHAT_MARKDOWN_REHYPE_PLUGINS,
  CHAT_MARKDOWN_REMARK_PLUGINS,
} from "@t3tools/shared/markdownPipeline";
import { parseMarkdownReferenceHref } from "@t3tools/shared/markdownReferences";
import { toJsxRuntime } from "hast-util-to-jsx-runtime";
import { isValidElement, memo, useDeferredValue, useMemo, type ReactNode } from "react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";

import { ChoiceLink } from "./blocks/Choice";
import { MessageSourceContext } from "./blocks/context";
import { renderBlock } from "./blocks/renderBlock";
import { collectReferences, ReferenceContext, ReferenceLabel } from "./blocks/references";
import { CodeBlock } from "./CodeBlock";

/** The assistant message this text belongs to; custom blocks need it, plain text does not. */
export interface MarkdownSource {
  environmentId: EnvironmentId;
  threadId: ThreadId;
  messageId: MessageId;
  streaming: boolean;
}

type CodeNode = {
  position?: { start: { offset?: number }; end: { offset?: number } };
  // The shared pipeline's remarkPreserveCodeMeta carries the fence meta here.
  properties?: { dataCodeMeta?: unknown };
};

// A closing line is a fence of the same character, at least as long as the opening one.
function isClosedFence(raw: string): boolean {
  const opening = /^\s{0,3}(`{3,}|~{3,})/.exec(raw);
  const last = raw.slice(raw.lastIndexOf("\n") + 1);
  const closing = /^\s{0,3}(`{3,}|~{3,})\s*$/.exec(last);
  return (
    raw.includes("\n") &&
    !!opening &&
    !!closing &&
    opening[1]![0] === closing[1]![0] &&
    closing[1]!.length >= opening[1]!.length
  );
}

function renderPre(
  props: React.ComponentProps<"pre"> & { node?: { children?: CodeNode[] } },
  text: string,
  source: MarkdownSource | undefined,
) {
  const { node, ...rest } = props;
  const child: ReactNode = props.children;
  const element = isValidElement<{ children?: ReactNode; className?: string }>(child)
    ? child
    : null;
  const code = element?.props.children;
  if (typeof code !== "string") return <pre {...rest} />;
  const language = /language-(\S+)/.exec(element?.props.className ?? "")?.[1];
  if (language && source) {
    const codeNode = node?.children?.[0];
    const { start, end } = codeNode?.position ?? {};
    const raw =
      start?.offset === undefined || end?.offset === undefined
        ? ""
        : text.slice(start.offset, end.offset);
    const block = renderBlock({
      language,
      meta:
        typeof codeNode?.properties?.dataCodeMeta === "string"
          ? codeNode.properties.dataCodeMeta
          : undefined,
      code: code.replace(/\n$/, ""),
      closed: isClosedFence(raw),
      streaming: source.streaming,
    });
    if (block !== undefined) return block;
  }
  return <CodeBlock code={code} />;
}

// Web's chat pipeline (GFM, sanitize) without its WASM parser.
const processor = unified()
  .use(remarkParse)
  .use(CHAT_MARKDOWN_REMARK_PLUGINS)
  .use(remarkRehype, { allowDangerousHtml: true })
  .use(CHAT_MARKDOWN_REHYPE_PLUGINS);

// The pipeline sanitizes (no scripts, no unsafe URLs); links open apart from the app.
const components = (text: string, source: MarkdownSource | undefined) => ({
  a: ({ node: _node, ...props }: React.ComponentProps<"a"> & { node?: unknown }) => {
    const refId = props.href?.startsWith("ref:") ? parseMarkdownReferenceHref(props.href) : null;
    const choice = source && props.href ? parseMarkdownChoiceHref(props.href) : null;
    if (choice)
      return (
        <ChoiceLink choice={choice} title={props.title}>
          {props.children}
        </ChoiceLink>
      );
    return refId ? (
      <ReferenceLabel id={refId}>{props.children}</ReferenceLabel>
    ) : (
      <a {...props} target="_blank" rel="noopener noreferrer" />
    );
  },
  // A fenced block is <pre><code>text</code></pre>; anything else keeps the plain <pre>.
  pre: (props: React.ComponentProps<"pre">) => renderPre(props, text, source),
});

/** Assistant text. Re-parses each deferred delta, so long streaming replies lag behind input instead of blocking it. */
export const Markdown = memo(function Markdown({
  text: liveText,
  source,
}: {
  text: string;
  source?: MarkdownSource;
}) {
  const text = useDeferredValue(liveText);
  const content = useMemo(
    () =>
      toJsxRuntime(processor.runSync(processor.parse(text)), {
        Fragment,
        jsx,
        jsxs,
        components: components(text, source),
        ignoreInvalidStyle: true,
        passNode: true,
      }),
    [text, source],
  );
  const references = useMemo(() => collectReferences(text), [text]);
  return (
    <div className="min-w-0 text-[14px] leading-relaxed break-words [&_a]:text-accent-ink [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-line-strong [&_blockquote]:pl-3 [&_code]:rounded [&_code]:bg-hover [&_code]:px-1 [&_code]:font-mono [&_code]:text-[0.9em] [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:text-base [&_h2]:font-semibold [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-2 [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-hover [&_pre]:p-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_table]:block [&_table]:overflow-x-auto [&_td]:border [&_td]:border-line [&_td]:px-2 [&_th]:border [&_th]:border-line [&_th]:px-2 [&_ul]:list-disc [&_ul]:pl-5">
      <MessageSourceContext value={source}>
        <ReferenceContext value={references}>{content}</ReferenceContext>
      </MessageSourceContext>
    </div>
  );
});
