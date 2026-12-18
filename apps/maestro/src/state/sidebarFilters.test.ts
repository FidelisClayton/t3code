// oxlint-disable effecttsgo/global-date -- Test fixtures read the wall clock directly.
import { describe, expect, it } from "vite-plus/test";

import type { ProjectView } from "./projects";
import {
  applySidebarFilters,
  DEFAULT_FILTERS,
  parseFilters,
  type SidebarFilters,
} from "./sidebarFilters";

const NOW = Date.parse("2026-12-16T12:00:00.000Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();

function view(id: string, agents: Array<[string, ProjectView["status"], string]>) {
  return {
    project: { environmentId: "env", id, title: id, workspaceRoot: "/w" },
    status: "working",
    agents: agents.map(([title, status, latestActivityAt]) => ({
      id: title,
      title,
      status,
      latestActivityAt,
    })),
    segments: { shown: [], more: 0 },
    line: null,
  } as unknown as ProjectView;
}

const projects = [
  view("p1", [
    ["a", "working", ago(60_000)],
    ["b", "waiting", ago(2 * 3_600_000)],
  ]),
  view("p2", [["c", "waiting", ago(3 * 86_400_000)]]),
  view("p3", []),
];

const run = (over: Partial<SidebarFilters>) =>
  applySidebarFilters(projects, { ...DEFAULT_FILTERS, ...over }, NOW).map((r) => [
    r.view.project.id,
    r.agents.map((a) => a.title),
  ]);

describe("applySidebarFilters", () => {
  it("passes everything through by default", () => {
    expect(run({})).toEqual([
      ["p1", ["a", "b"]],
      ["p2", ["c"]],
      ["p3", []],
    ]);
  });

  it("drops hidden projects", () => {
    expect(run({ hiddenProjects: ["env/p2"] }).map(([id]) => id)).toEqual(["p1", "p3"]);
  });

  it("keeps only matching agents and the projects that have them", () => {
    expect(run({ statuses: ["waiting"] })).toEqual([
      ["p1", ["b"]],
      ["p2", ["c"]],
    ]);
  });

  it("filters by activity window", () => {
    expect(run({ activity: "hour" })).toEqual([["p1", ["a"]]]);
    expect(run({ activity: "day" })).toEqual([["p1", ["a", "b"]]]);
  });

  it("combines status and activity", () => {
    expect(run({ statuses: ["waiting"], activity: "day" })).toEqual([["p1", ["b"]]]);
    expect(run({ statuses: ["waiting"], hiddenProjects: ["env/p1"] })).toEqual([["p2", ["c"]]]);
  });
});

describe("parseFilters", () => {
  it("falls back to defaults on bad data", () => {
    expect(parseFilters(null)).toEqual(DEFAULT_FILTERS);
    expect(parseFilters("{nope")).toEqual(DEFAULT_FILTERS);
    expect(parseFilters('{"statuses":"x","activity":"year","hiddenProjects":[1]}')).toEqual(
      DEFAULT_FILTERS,
    );
  });

  it("round-trips valid data", () => {
    const f: SidebarFilters = { hiddenProjects: ["env/p1"], statuses: ["error"], activity: "week" };
    expect(parseFilters(JSON.stringify(f))).toEqual(f);
  });
});
