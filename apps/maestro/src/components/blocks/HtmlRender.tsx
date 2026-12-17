import {
  clampHtmlRenderHeight,
  HTML_RENDER_MIN_HEIGHT,
  injectHtmlRenderBootstrap,
  readHtmlRenderContentHeight,
} from "@t3tools/shared/htmlRender";
import { useEffect, useRef, useState } from "react";

/** A sandboxed `html render` fence: the page runs in an opaque-origin iframe sized by its own height messages. */
export function HtmlRender({ source, streaming = false }: { source: string; streaming?: boolean }) {
  return streaming ? null : <HtmlRenderFrame key={source} source={source} />;
}

function HtmlRenderFrame({ source }: { source: string }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [height, setHeight] = useState<number | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(
      new Blob([injectHtmlRenderBootstrap(source)], { type: "text/html" }),
    );
    // oxlint-disable-next-line react/set-state-in-effect -- publish a Blob URL only within the effect that owns its cleanup
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [source]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frameRef.current?.contentWindow) return;
      const next = readHtmlRenderContentHeight(event.data);
      if (next !== undefined) setHeight(clampHtmlRenderHeight(next));
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  return (
    <div
      className="relative my-2 max-w-xl overflow-clip rounded-xl border border-line bg-surface"
      style={{ blockSize: height ?? HTML_RENDER_MIN_HEIGHT }}
    >
      {height === null ? (
        <p
          role="status"
          className="absolute inset-0 m-0 grid place-items-center text-[13px] text-fg-3"
        >
          Carregando…
        </p>
      ) : null}
      {src !== null ? (
        <iframe
          ref={frameRef}
          src={src}
          aria-label="Conteúdo HTML"
          // Never allow-same-origin: the opaque origin keeps the page out of the app's session.
          sandbox="allow-scripts allow-forms"
          className="block size-full border-0"
        />
      ) : null}
    </div>
  );
}
