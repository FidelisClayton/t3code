import {
  CHAT_MARKDOWN_REHYPE_PLUGINS,
  CHAT_MARKDOWN_REMARK_PLUGINS,
} from "@t3tools/shared/markdownPipeline";
import { toJsxRuntime } from "hast-util-to-jsx-runtime";
import { isValidElement, memo, useDeferredValue, useMemo, type ReactNode } from "react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";

import { CodeBlock } from "./CodeBlock";

// Web's chat pipeline (GFM, sanitize) without its WASM parser.
const processor = unified()
  .use(remarkParse)
  .use(CHAT_MARKDOWN_REMARK_PLUGINS)
  .use(remarkRehype, { allowDangerousHtml: true })
  .use(CHAT_MARKDOWN_REHYPE_PLUGINS);

// The pipeline sanitizes (no scripts, no unsafe URLs); links open apart from the app.
const components = {
  a: (props: React.ComponentProps<"a">) => (
    <a {...props} target="_blank" rel="noopener noreferrer" />
  ),
  // A fenced block is <pre><code>text</code></pre>; anything else keeps the plain <pre>.
  pre: (props: React.ComponentProps<"pre">) => {
    const child: ReactNode = props.children;
    const code = isValidElement<{ children?: ReactNode }>(child) ? child.props.children : null;
    return typeof code === "string" ? <CodeBlock code={code} /> : <pre {...props} />;
  },
};

/** Assistant text. Re-parses each deferred delta, so long streaming replies lag behind input instead of blocking it. */
export const Markdown = memo(function Markdown({ text: liveText }: { text: string }) {
  const text = useDeferredValue(liveText);
  const content = useMemo(
    () =>
      toJsxRuntime(processor.runSync(processor.parse(text)), {
        Fragment,
        jsx,
        jsxs,
        components,
        ignoreInvalidStyle: true,
      }),
    [text],
  );
  return (
    <div className="min-w-0 text-[14px] leading-relaxed break-words [&_a]:text-accent-ink [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-line-strong [&_blockquote]:pl-3 [&_code]:rounded [&_code]:bg-hover [&_code]:px-1 [&_code]:font-mono [&_code]:text-[0.9em] [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:text-base [&_h2]:font-semibold [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-2 [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-hover [&_pre]:p-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_table]:block [&_table]:overflow-x-auto [&_td]:border [&_td]:border-line [&_td]:px-2 [&_th]:border [&_th]:border-line [&_th]:px-2 [&_ul]:list-disc [&_ul]:pl-5">
      {content}
    </div>
  );
});
