import type { OrchestrationV2PlanStep } from "@t3tools/contracts";

export interface PlanNode {
  id: string;
  label: string;
  step?: OrchestrationV2PlanStep;
  children: PlanNode[];
}

const NUMBERED_STEP = /^(\d+(?:\.\d+)+|\d+[.)])\s+(.+)$/;

export function buildPlanHierarchy(steps: ReadonlyArray<OrchestrationV2PlanStep>) {
  const numbered = new Map<string, PlanNode>();
  const parents = new Map<PlanNode, PlanNode>();
  const candidates = steps.map((step) => {
    const match = step.parentId === undefined ? NUMBERED_STEP.exec(step.text.trim()) : null;
    const number = match?.[1]?.replace(/[.)]$/, "");
    const outline = number && number.split(".").length <= 8 ? number : undefined;
    const node: PlanNode = { id: step.id, label: step.text, step, children: [] };
    if (outline && !numbered.has(outline)) numbered.set(outline, node);
    return { node, outline, label: match?.[2] };
  });
  const byId = new Map(candidates.map(({ node }) => [node.id, node]));
  const roots: PlanNode[] = [];
  const attached = new Set<PlanNode>();
  function attach(node: PlanNode) {
    if (attached.has(node)) return;
    attached.add(node);
    const parent = parents.get(node);
    if (parent) {
      attach(parent);
      parent.children.push(node);
    } else roots.push(node);
  }
  function numberedParent(id: string): PlanNode | undefined {
    const separator = id.lastIndexOf(".");
    if (separator < 0) return undefined;
    const parentId = id.slice(0, separator);
    let parent = numbered.get(parentId);
    if (!parent) {
      parent = { id: parentId, label: parentId, children: [] };
      numbered.set(parentId, parent);
      const ancestor = numberedParent(parentId);
      if (ancestor) parents.set(parent, ancestor);
    }
    return parent;
  }
  for (const { node, outline } of candidates) {
    const parent =
      node.step?.parentId !== undefined
        ? byId.get(node.step.parentId)
        : outline
          ? numberedParent(outline)
          : undefined;
    if (!parent || parent === node) continue;
    let ancestor: PlanNode | undefined = parent;
    while (ancestor && ancestor !== node) ancestor = parents.get(ancestor);
    if (!ancestor) parents.set(node, parent);
  }
  const parentNodes = new Set(parents.values());
  for (const { node, outline, label } of candidates) {
    if (outline && label && (parents.has(node) || parentNodes.has(node))) {
      node.id = outline;
      node.label = label;
    }
    attach(node);
  }
  return roots;
}
