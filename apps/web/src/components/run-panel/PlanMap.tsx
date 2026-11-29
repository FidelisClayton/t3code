import {
  type OrchestrationV2PlanArtifact,
  type OrchestrationV2PlanStep,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { Link } from "@tanstack/react-router";
import { useGT } from "gt-react";
import {
  Bot,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleDotDashed,
  CircleX,
  FileText,
  Flag,
} from "lucide-react";
import { useState } from "react";
import { useQuietThreadProjection, useThreadStatus } from "../../state/entities";
import { useEnvironment, useEnvironmentProviders } from "../../state/environments";
import { cn } from "../../lib/utils";
import { buildThreadRouteParams } from "../../threadRoutes";
import ChatMarkdown from "../ChatMarkdown";
import { getTriggerDisplayModelName } from "../chat/providerIconUtils";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { ACTIVE_STATUSES, deriveRunPanelModel, type RunPanelRow } from "./runPanelModel";
import styles from "./PlanMap.module.css";
import { buildPlanHierarchy, type PlanNode } from "./planHierarchy";

type Gt = ReturnType<typeof useGT>;
type Tone = "done" | "now" | "stopped" | "failed" | "pending";

const FOCUS_RING =
  "focus-visible:rounded-xs focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";
const BAR_TONE: Record<Tone, string> = {
  done: "bg-success",
  now: "bg-info",
  stopped: "bg-warning",
  failed: "bg-error",
  pending: "bg-foreground/10",
};
const PLAN_ID =
  "w-(--plan-id-w) flex-none overflow-clip text-ellipsis whitespace-nowrap font-mono text-3xs leading-normal font-medium text-muted-foreground";
const PLAN_TEXT = "min-w-0 overflow-clip text-ellipsis whitespace-nowrap";
const PLAN_DUR =
  "min-w-[3ch] flex-none text-end text-2xs leading-normal tabular-nums whitespace-nowrap text-muted-foreground";
// The chevron glyph is about 6px wide inside its 12px box, so the slot tucks 4px into the row gap.
const PLAN_CHEV = "-ms-1 grid w-3 flex-none place-items-center text-muted-foreground";

const TONE_ICON = {
  done: [CircleCheck, "text-success"],
  now: [CircleDashed, "text-info"],
  stopped: [CircleAlert, "text-warning"],
  failed: [CircleX, "text-error"],
  pending: [CircleDotDashed, "text-muted-foreground"],
} as const;

function formatMinutes(ms: number, gt: Gt) {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return gt("<1m");
  const hours = Math.floor(minutes / 60);
  return hours > 0
    ? gt("{hours}h {minutes}m", { hours, minutes: minutes % 60 })
    : gt("{minutes}m", { minutes });
}

/** Completed steps use their recorded time; the running step counts from its anchor while the run is live. */
function stepDurationMs(step: OrchestrationV2PlanStep, activeRun: boolean) {
  if (step.status === "completed") return step.durationMs;
  if (step.status === "running" && activeRun) return elapsedSinceAnchor(step);
  return undefined;
}

function elapsedSinceAnchor(step: OrchestrationV2PlanStep, until = Date.now()) {
  if (!step.durationAnchorAt) return undefined;
  const elapsed = until - Date.parse(step.durationAnchorAt);
  return Number.isFinite(elapsed) ? Math.max(0, elapsed) : undefined;
}

function totalDurationMs(steps: ReadonlyArray<OrchestrationV2PlanStep>, activeRun: boolean) {
  const times = steps.map((step) => stepDurationMs(step, activeRun)).filter((ms) => ms != null);
  return times.length > 0 ? times.reduce((sum, ms) => sum + ms, 0) : undefined;
}

function childOf(step: OrchestrationV2PlanStep, rows: ReadonlyArray<RunPanelRow> | undefined) {
  if (step.assignee === undefined) return undefined;
  return rows?.find(
    (row) =>
      row.kind === "child" &&
      row.thread !== undefined &&
      (row.thread.threadId === step.assignee || row.agentId === step.assignee),
  );
}

function stepTone(
  step: OrchestrationV2PlanStep,
  activeRun: boolean,
  child: RunPanelRow | undefined,
): Tone {
  if (step.status === "completed") return "done";
  if (child?.status === "failed" || child?.status === "interrupted") return "failed";
  if (step.status === "running") return activeRun ? "now" : "stopped";
  return "pending";
}

export function PlanProgress({ plan }: { plan: OrchestrationV2PlanArtifact }) {
  const gt = useGT();
  if (plan.kind !== "todo_list") return null;
  return (
    <span className="font-normal tabular-nums text-foreground">
      {" "}
      {gt("{done} of {total} done", {
        done: plan.steps.filter((step) => step.status === "completed").length,
        total: plan.steps.length,
      })}
    </span>
  );
}

const SOURCE_LINK = /^\[([^\]]+)\]\(([^)\s]+)\)$/;

export function PlanMap({
  plan,
  activeRun,
  threadRef,
  rows,
  rowLabel,
}: {
  plan: OrchestrationV2PlanArtifact;
  activeRun: boolean;
  threadRef: ScopedThreadRef;
  /** The Run panel's rows, used to expand delegated steps. Omit for plain steps. */
  rows?: ReadonlyArray<RunPanelRow> | undefined;
  rowLabel?: ((row: RunPanelRow) => string) | undefined;
}) {
  const gt = useGT();
  const [openOverride, setOpenOverride] = useState<Record<string, boolean>>({});
  if (plan.kind !== "todo_list")
    return (
      <div className="whitespace-pre-wrap wrap-anywhere">
        <ChatMarkdown
          text={plan.markdown}
          cwd={undefined}
          threadRef={threadRef}
          customBlocks={false}
          parseRawHtml={false}
        />
      </div>
    );
  const { steps } = plan;
  const done = steps.filter((step) => step.status === "completed").length;
  const finished = steps.length > 0 && done === steps.length;
  const elapsed = totalDurationMs(steps, activeRun);
  const source = plan.explanation ? SOURCE_LINK.exec(plan.explanation.trim()) : null;
  const showMeta = Boolean(plan.explanation) || (!finished && elapsed !== undefined);
  return (
    <>
      <div className="mt-0.5 mb-2.5 flex flex-col gap-1.5 px-2">
        {showMeta ? (
          <div className="flex items-baseline justify-between gap-3 text-xs">
            {source ? (
              <a
                className={cn(
                  "group inline-flex min-w-0 items-center gap-1 font-medium text-foreground",
                  FOCUS_RING,
                )}
                href={source[2]}
                target="_blank"
                rel="noreferrer noopener"
              >
                <FileText aria-hidden className="size-3 flex-none text-muted-foreground" />
                <span className="overflow-clip text-ellipsis whitespace-nowrap pointer-fine:group-hover:underline">
                  {source[1]}
                </span>
              </a>
            ) : plan.explanation ? (
              <div className="min-w-0 text-xs text-muted-foreground">
                <ChatMarkdown
                  inline
                  text={plan.explanation}
                  cwd={undefined}
                  threadRef={threadRef}
                  customBlocks={false}
                  parseRawHtml={false}
                />
              </div>
            ) : (
              <span />
            )}
            {!finished && elapsed !== undefined ? (
              <span className="flex-none text-2xs tabular-nums text-muted-foreground">
                {gt("{duration} elapsed", { duration: formatMinutes(elapsed, gt) })}
              </span>
            ) : null}
          </div>
        ) : null}
        <div
          className="flex gap-0.5"
          role="img"
          aria-label={gt("{done} of {total} steps done", { done, total: steps.length })}
        >
          {steps.map((step) => {
            const tone = stepTone(step, activeRun, childOf(step, rows));
            return (
              <span
                key={JSON.stringify([step.id, step.text])}
                className={cn("h-1 flex-1 rounded-full", BAR_TONE[tone])}
              />
            );
          })}
        </div>
      </div>
      <StepList
        steps={steps}
        activeRun={activeRun}
        rows={rows}
        rowLabel={rowLabel}
        isOpen={(step) => openOverride[step.id] ?? step.status === "running"}
        onToggle={(step, open) => setOpenOverride((current) => ({ ...current, [step.id]: open }))}
        stoppedAt={plan.updatedAt ? DateTime.toEpochMillis(plan.updatedAt) : undefined}
        finishedDurationMs={finished ? elapsed : undefined}
        showFinished={finished}
      />
    </>
  );
}

function StepList({
  steps,
  activeRun,
  rows,
  rowLabel,
  isOpen,
  onToggle,
  showFinished,
  finishedDurationMs,
  stoppedAt,
  nodes = buildPlanHierarchy(steps),
}: {
  steps: ReadonlyArray<OrchestrationV2PlanStep>;
  activeRun: boolean;
  nodes?: ReadonlyArray<PlanNode>;
  rows?: ReadonlyArray<RunPanelRow> | undefined;
  rowLabel?: ((row: RunPanelRow) => string) | undefined;
  isOpen?: ((step: OrchestrationV2PlanStep) => boolean) | undefined;
  onToggle?: ((step: OrchestrationV2PlanStep, open: boolean) => void) | undefined;
  showFinished?: boolean | undefined;
  finishedDurationMs?: number | undefined;
  /** When the plan was last written; a stopped step's time is measured up to it. */
  stoppedAt?: number | undefined;
}) {
  const gt = useGT();
  const idWidth = Math.min(8, Math.max(2, ...nodes.map((node) => node.id.length)));
  return (
    <ol className={styles["plan-list"]} style={{ "--plan-id-w": `${idWidth}ch` } as never}>
      {nodes.map((node) => {
        const nested =
          node.children.length > 0 ? (
            <div className="ms-[15px] border-s border-(--border) ps-2">
              <StepList
                steps={steps}
                nodes={node.children}
                activeRun={activeRun}
                rows={rows}
                rowLabel={rowLabel}
                isOpen={isOpen}
                onToggle={onToggle}
                stoppedAt={stoppedAt}
              />
            </div>
          ) : null;
        const step = node.step;
        if (!step)
          return (
            <li key={`group-${node.id}`}>
              <div className={styles["plan-row"]}>
                <span className="font-mono text-xs font-semibold text-foreground">{node.id}</span>
              </div>
              {nested}
            </li>
          );
        const child = childOf(step, rows);
        const tone = stepTone(step, activeRun, child);
        const [Icon, iconTone] = TONE_ICON[tone];
        const open = child !== undefined && (isOpen?.(step) ?? false);
        // A stopped step shows its time up to the last plan write, but only live steps count toward the plan total.
        const ms =
          stepDurationMs(step, activeRun) ??
          (tone === "stopped" && stoppedAt !== undefined
            ? elapsedSinceAnchor(step, stoppedAt)
            : undefined);
        const label =
          tone === "stopped"
            ? gt("Last reported running")
            : tone === "failed"
              ? child?.status === "interrupted"
                ? gt("Interrupted")
                : gt("Failed")
              : tone === "done"
                ? gt("Done")
                : tone === "now"
                  ? gt("Running")
                  : gt("Queued");
        const content = (
          <>
            <span className="inline-flex flex-none self-start pt-px" role="img" aria-label={label}>
              <Icon aria-hidden className={cn("size-4", iconTone)} />
            </span>
            <span className={PLAN_ID}>{node.id}</span>
            <span className={"flex min-w-0 flex-1 flex-col gap-0.5"}>
              <span className="flex min-w-0 items-baseline gap-1">
                {child ? (
                  <Bot aria-hidden className="size-3 flex-none self-center text-muted-foreground" />
                ) : null}
                <Tooltip>
                  <TooltipTrigger render={<span className={cn(styles["plan-text"], PLAN_TEXT)} />}>
                    {node.label}
                  </TooltipTrigger>
                  <TooltipPopup side="top">{node.label}</TooltipPopup>
                </Tooltip>
              </span>
              {tone === "stopped" ? (
                <span className="text-2xs leading-3.5 text-warning-foreground">
                  {gt("Last reported running")}
                </span>
              ) : null}
            </span>
            {ms !== undefined ? (
              <span className={cn(styles["plan-dur"], PLAN_DUR, "font-mono")}>
                {formatMinutes(ms, gt)}
              </span>
            ) : child && step.status === "pending" ? (
              <span className={cn(styles["plan-dur"], PLAN_DUR, "font-sans")}>{gt("Queued")}</span>
            ) : null}
            {rows ? (
              <span className={PLAN_CHEV}>
                {child ? (
                  <ChevronRight aria-hidden className="size-3 group-aria-expanded:rotate-90" />
                ) : null}
              </span>
            ) : null}
          </>
        );
        return (
          <li key={JSON.stringify([step.id, step.text])} data-status={tone}>
            {child ? (
              <button
                type="button"
                className={cn(styles["plan-row"], "group")}
                data-tone={tone === "pending" ? undefined : tone}
                aria-expanded={open}
                onClick={() => onToggle?.(step, !open)}
              >
                {content}
              </button>
            ) : (
              <div className={styles["plan-row"]} data-tone={tone === "pending" ? undefined : tone}>
                {content}
              </div>
            )}
            {nested}
            {open && child?.thread ? (
              <DelegateBlock row={child} threadRef={child.thread} rowLabel={rowLabel} />
            ) : null}
          </li>
        );
      })}
      {showFinished ? (
        <li>
          <div className={styles["plan-row"]} data-tone="finished">
            <span className="inline-flex flex-none self-start pt-px">
              <Flag aria-hidden className="size-4 text-success" />
            </span>
            <span className={PLAN_ID} />
            <span className={"flex min-w-0 flex-1 flex-col gap-0.5"}>
              <span className={cn(styles["plan-text"], PLAN_TEXT)}>{gt("Plan finished")}</span>
            </span>
            {finishedDurationMs !== undefined ? (
              <span className={cn(styles["plan-dur"], PLAN_DUR, "font-mono")}>
                {formatMinutes(finishedDurationMs, gt)}
              </span>
            ) : null}
            {rows ? <span className={PLAN_CHEV} /> : null}
          </div>
        </li>
      ) : null}
    </ol>
  );
}

function DelegateBlock({
  row,
  threadRef,
  rowLabel,
}: {
  row: RunPanelRow;
  threadRef: ScopedThreadRef;
  rowLabel?: ((row: RunPanelRow) => string) | undefined;
}) {
  const gt = useGT();
  const thread = useQuietThreadProjection(threadRef);
  const status = useThreadStatus(threadRef);
  const environment = useEnvironment(threadRef.environmentId);
  const providers = useEnvironmentProviders();
  const modelEntry = row.model
    ? providers
        .get(threadRef.environmentId)
        ?.flatMap((provider) =>
          provider.models
            .filter((model) => model.slug === row.model)
            .map((model) => ({ model, driver: provider.driver })),
        )[0]
    : undefined;
  const modelLabel = modelEntry
    ? getTriggerDisplayModelName(modelEntry.model, modelEntry.driver)
    : row.model;
  const plan = thread
    ? deriveRunPanelModel({
        environmentId: threadRef.environmentId,
        projection: thread.projection,
        shells: [],
      }).plan
    : null;
  const steps = plan?.kind === "todo_list" ? plan.steps : [];
  const progress =
    steps.length > 0
      ? `${steps.filter((step) => step.status === "completed").length}/${steps.length}`
      : rowLabel?.(row);
  const meta = [modelLabel, progress].filter(Boolean).join(" · ");
  return (
    <div
      className={cn(
        styles["plan-child"],
        "ms-[15px] border-s border-(--border) pt-0.5 pb-1.5 ps-2",
      )}
    >
      <div className="flex min-h-7 items-center gap-2 px-2 text-xs">
        <Bot aria-hidden className="size-3.5 flex-none text-info-foreground" />
        <Link
          className={cn(
            "max-w-[60%] flex-none truncate font-medium text-foreground pointer-fine:hover:underline",
            FOCUS_RING,
          )}
          to="/$environmentId/$threadId"
          params={buildThreadRouteParams(threadRef)}
        >
          {row.title}
        </Link>
        <span className="min-w-0 flex-1 truncate tabular-nums text-muted-foreground">{meta}</span>
      </div>
      {status === "deleted" ? (
        <p className="px-2 text-xs text-muted-foreground">
          {gt("This child thread is no longer available.")}
        </p>
      ) : !thread ? (
        <p className="px-2 text-xs text-muted-foreground">
          {environment?.connection.phase === "connected"
            ? gt("Loading child activity…")
            : gt("Child activity is unavailable while disconnected.")}
        </p>
      ) : steps.length > 0 ? (
        <StepList
          steps={steps}
          activeRun={ACTIVE_STATUSES.includes(row.status)}
          stoppedAt={
            plan?.kind === "todo_list" && plan.updatedAt
              ? DateTime.toEpochMillis(plan.updatedAt)
              : undefined
          }
        />
      ) : null}
    </div>
  );
}
