import { isPendingMarkdownComponent } from "@t3tools/shared/markdownCustomFence";
import { parseMarkdownCompare } from "@t3tools/shared/markdownBlocks/markdownCompare";
import { parseMarkdownFacts } from "@t3tools/shared/markdownBlocks/markdownFacts";
import { parseMarkdownForm } from "@t3tools/shared/markdownBlocks/markdownForm";
import { parseMarkdownMetrics } from "@t3tools/shared/markdownBlocks/markdownMetrics";
import { parseMarkdownNext } from "@t3tools/shared/markdownBlocks/markdownNext";
import { parseMarkdownRecap } from "@t3tools/shared/markdownBlocks/markdownRecap";
import { parseMarkdownResources } from "@t3tools/shared/markdownBlocks/markdownResources";
import { parseMarkdownRisks } from "@t3tools/shared/markdownBlocks/markdownRisks";
import { parseMarkdownScope } from "@t3tools/shared/markdownBlocks/markdownScope";
import { parseMarkdownStatus } from "@t3tools/shared/markdownBlocks/markdownStatus";
import { parseMarkdownSteps } from "@t3tools/shared/markdownBlocks/markdownSteps";
import { parseMarkdownSwatches } from "@t3tools/shared/markdownBlocks/markdownSwatches";
import { parseMarkdownReferenceDefinition } from "@t3tools/shared/markdownReferences";
import type { ReactNode } from "react";

import { FinalReport } from "../orquestracao/FinalReport";
import { parseMaestroRelatorio } from "~/lib/maestroRelatorio";
import { Compare } from "./Compare";
import { Facts } from "./Facts";
import { HtmlRender } from "./HtmlRender";
import { ThreadForm } from "./Form";
import { Invalid, Pending } from "./Invalid";
import { Metrics } from "./Metrics";
import { Next } from "./Next";
import { Recap } from "./Recap";
import { Resources } from "./Resources";
import { Risks } from "./Risks";
import { Scope } from "./Scope";
import { Status } from "./Status";
import { Steps } from "./Steps";
import { Swatches } from "./Swatches";

/** Parses a fence's source and returns its block, or null when the source is not valid. */
const BLOCKS: Record<string, (source: string) => ReactNode | null> = {
  status: (s) => {
    const v = parseMarkdownStatus(s);
    return v && <Status status={v} />;
  },
  facts: (s) => {
    const v = parseMarkdownFacts(s);
    return v && <Facts facts={v} />;
  },
  metrics: (s) => {
    const v = parseMarkdownMetrics(s);
    return v && <Metrics metrics={v} />;
  },
  steps: (s) => {
    const v = parseMarkdownSteps(s);
    return v && <Steps steps={v} />;
  },
  risks: (s) => {
    const v = parseMarkdownRisks(s);
    return v && <Risks risks={v} />;
  },
  scope: (s) => {
    const v = parseMarkdownScope(s);
    return v && <Scope scope={v} />;
  },
  swatches: (s) => {
    const v = parseMarkdownSwatches(s);
    return v && <Swatches swatches={v} />;
  },
  resources: (s) => {
    const v = parseMarkdownResources(s);
    return v && <Resources resources={v} />;
  },
  recap: (s) => {
    const v = parseMarkdownRecap(s);
    return v && <Recap recap={v} />;
  },
  // Definitions are collected from the message text (see references.tsx); the fence itself shows nothing.
  reference: (s) => (parseMarkdownReferenceDefinition(s) ? <></> : null),
  next: (s) => {
    const v = parseMarkdownNext(s);
    return v && <Next next={v} />;
  },
  compare: (s) => {
    const v = parseMarkdownCompare(s);
    return v && <Compare compare={v} />;
  },
  form: (s) => {
    const v = parseMarkdownForm(s);
    return v && <ThreadForm form={v} />;
  },
  // Only `html render` reaches here: a plain `html` fence is not a component.
  html: (s) => <HtmlRender source={s} />,
};

/**
 * The block for a fenced code node, or undefined when it is an ordinary code block.
 * `closed` is whether the fence has its closing line; `streaming` whether the message is still arriving.
 */
export function renderBlock({
  language,
  meta,
  code,
  closed,
  streaming,
}: {
  language: string;
  meta: string | undefined;
  code: string;
  closed: boolean;
  streaming: boolean;
}): ReactNode | undefined {
  const relatorio = language === "maestro-relatorio" && meta === undefined;
  if (!relatorio && !isPendingMarkdownComponent(language, meta)) return undefined;
  if (!closed) return streaming ? <Pending /> : undefined;
  if (relatorio) {
    const report = parseMaestroRelatorio(code);
    return report ? <FinalReport report={report} /> : undefined;
  }
  const render = BLOCKS[language];
  if (!render) return undefined;
  return render(code) ?? <Invalid language={language} source={code} />;
}
