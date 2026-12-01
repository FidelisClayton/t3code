import { expect, it } from "vite-plus/test";
import { buildPlanHierarchy } from "./planHierarchy";

it("nests explicit children while preserving their reported metadata", () => {
  const child = {
    id: "child",
    text: "Implement",
    status: "running",
    parentId: "parent",
    assignee: "agent",
    durationMs: 100,
  } as const;
  const [parent] = buildPlanHierarchy([
    child,
    { id: "parent", text: "Build", status: "pending" },
    { id: "flat", text: "Review", status: "pending" },
  ]);
  expect(parent?.step?.id).toBe("parent");
  expect(parent?.children[0]?.step).toBe(child);
});

it("groups legacy numbered text under missing numeric parents without counting headings as steps", () => {
  const tree = buildPlanHierarchy([
    { id: "U1", text: "3.1 Accept finite-wheel geometry", status: "completed" },
    { id: "U2", text: "3.2 Implement sampling", status: "running" },
    { id: "U3", text: "4.1.1 Review sampling", status: "pending" },
    { id: "U4", text: "Unnumbered", status: "pending" },
  ]);
  expect(tree.map((node) => node.id)).toEqual(["3", "4", "U4"]);
  expect(tree[0]?.step).toBeUndefined();
  expect(tree[0]?.children.map((node) => [node.id, node.label])).toEqual([
    ["3.1", "Accept finite-wheel geometry"],
    ["3.2", "Implement sampling"],
  ]);
  expect(tree[1]?.children[0]?.children[0]?.step?.id).toBe("U3");
});

it("uses reported numbered parents and leaves ordinary flat plans unchanged", () => {
  const steps = [
    { id: "U1", text: "1. Build", status: "pending" },
    { id: "U2", text: "1.1 Implement", status: "pending" },
    { id: "U3", text: "Release", status: "pending" },
  ] as const;
  const tree = buildPlanHierarchy(steps);
  expect(tree).toHaveLength(2);
  expect(tree[0]?.step).toBe(steps[0]);
  expect(tree[0]?.children[0]?.step).toBe(steps[1]);
  expect(tree[1]?.step).toBe(steps[2]);
});

it("keeps missing parents and cycles visible and gives explicit parents precedence", () => {
  const tree = buildPlanHierarchy([
    { id: "a", text: "1.1 A", parentId: "b", status: "pending" },
    { id: "b", text: "B", parentId: "a", status: "pending" },
    { id: "c", text: "C", parentId: "missing", status: "pending" },
    { id: "d", text: "D", parentId: "d", status: "pending" },
  ]);
  expect(tree.map((node) => node.id)).toEqual(["b", "c", "d"]);
  expect(tree[0]?.children[0]?.id).toBe("a");
  expect(tree[0]?.children[0]?.label).toBe("1.1 A");
});

it("keeps duplicate provider ids, standalone numbers, and overly deep outlines intact", () => {
  const steps = [
    { id: "step-1", text: "3.1 First", status: "pending" },
    { id: "step-1", text: "3.2 Second", status: "running" },
    { id: "step-2", text: "12. Standalone", status: "pending" },
    { id: "step-3", text: "3 files to review", status: "pending" },
    { id: "step-4", text: "1.2.3.4.5.6.7.8.9 Too deep", status: "pending" },
  ] as const;
  const tree = buildPlanHierarchy(steps);
  expect(tree[0]?.children.map((node) => node.step)).toEqual(steps.slice(0, 2));
  expect(tree.slice(1).map((node) => [node.id, node.label])).toEqual([
    ["12", "Standalone"],
    ["step-3", "3 files to review"],
    ["step-4", "1.2.3.4.5.6.7.8.9 Too deep"],
  ]);
});

it("shows the outline number on top-level steps that sit beside nested ones", () => {
  const tree = buildPlanHierarchy(
    ["1. Read", "2.1 A", "2.2 B", "3. Run", "4. Open"].map((text, i) => ({
      id: `acp-step-${i + 1}`,
      text,
      status: "pending" as const,
    })),
  );
  expect(tree.map((node) => [node.id, node.label])).toEqual([
    ["1", "Read"],
    ["2", "2"],
    ["3", "Run"],
    ["4", "Open"],
  ]);
});

it("renames flat numbered lists but keeps a duplicated outline's second step raw", () => {
  const flat = buildPlanHierarchy([
    { id: "a", text: "1. A", status: "pending" },
    { id: "b", text: "2. B", status: "pending" },
  ]);
  expect(flat.map((node) => [node.id, node.label])).toEqual([
    ["1", "A"],
    ["2", "B"],
  ]);
  const dup = buildPlanHierarchy([
    { id: "a", text: "2. A", status: "pending" },
    { id: "b", text: "2. B", status: "pending" },
  ]);
  expect(dup.map((node) => [node.id, node.label])).toEqual([
    ["2", "A"],
    ["b", "2. B"],
  ]);
});
