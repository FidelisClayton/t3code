import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { highlight } from "sugar-high";

/** A fenced code block: sugar-high colors (the `--sh-*` tokens) and a copy button. */
export function CodeBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard blocked: the button stays as it was.
    }
  };
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={copied ? "Código copiado" : "Copiar código"}
        className="absolute top-1.5 right-1.5 flex h-6 min-h-0! cursor-default items-center gap-1 rounded px-1.5 text-xs text-fg-3 outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover [@media(hover:hover)_and_(pointer:fine)]:hover:text-fg"
      >
        {copied ? (
          <Check className="size-3.5 text-accent-ink" aria-hidden />
        ) : (
          <Copy className="size-3.5" aria-hidden />
        )}
        {copied && "Copiado"}
      </button>
      <pre className="m-0 overflow-x-auto rounded-md bg-hover p-3 pe-10 font-mono text-xs leading-5">
        {/* highlight() escapes the code it is given. */}
        <code dangerouslySetInnerHTML={{ __html: highlight(code) }} />
      </pre>
    </div>
  );
}
