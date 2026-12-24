import { PullRequestChecksState, PullRequestReviewDecision } from "@t3tools/contracts/pullRequest";
import * as Schema from "effect/Schema";

const text = Schema.String.check(Schema.isPattern(/\S/));
const id = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_-]+$/));
const count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
const nonEmpty = Schema.makeFilter((value: object) => Object.keys(value).length > 0);
// Absolute local path, optionally `:line` or `:line:col`, as in chat Markdown file links.
const isLocalPath = (value: string) => /^\/[^\s/]\S*$/.test(value);
const isResourceUrl = (value: string) => {
  if (isLocalPath(value)) return true;
  try {
    const { protocol } = new URL(value);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
};
const MarkdownResources = Schema.Struct({
  title: text,
  scope: Schema.optionalKey(text),
  asOf: Schema.optionalKey(
    Schema.String.check(
      Schema.makeFilter(
        (value) => /^\d{4}-\d{2}-\d{2}/.test(value) && !Number.isNaN(Date.parse(value)),
      ),
    ),
  ),
  coverage: Schema.Literals(["all", "subset", "unknown"]),
  groups: Schema.optionalKey(
    Schema.NonEmptyArray(
      Schema.Struct({
        id: id,
        label: text,
        collapsed: Schema.optionalKey(Schema.Boolean),
      }),
    ).check(Schema.isMaxLength(10)),
  ),
  items: Schema.Array(
    Schema.Struct({
      group: Schema.optionalKey(id),
      id: Schema.optionalKey(text),
      title: text,
      url: Schema.optionalKey(Schema.String.check(Schema.makeFilter(isResourceUrl))),
      state: Schema.optionalKey(text),
      summary: Schema.optionalKey(text),
      meta: Schema.optionalKey(
        Schema.Array(Schema.Struct({ label: text, value: text })).check(Schema.isMaxLength(6)),
      ),
      diff: Schema.optionalKey(
        Schema.Struct({
          additions: Schema.optionalKey(count),
          deletions: Schema.optionalKey(count),
          files: Schema.optionalKey(count),
        }).check(nonEmpty),
      ),
      checks: Schema.optionalKey(PullRequestChecksState),
      review: Schema.optionalKey(PullRequestReviewDecision),
      comments: Schema.optionalKey(
        Schema.Struct({ human: Schema.optionalKey(count), agent: Schema.optionalKey(count) }).check(
          nonEmpty,
        ),
      ),
      next: Schema.optionalKey(text),
      stale: Schema.optionalKey(Schema.Boolean),
    }),
  ).check(Schema.isMaxLength(50)),
  correction: Schema.optionalKey(text),
  caveat: Schema.optionalKey(text),
});
const decode = Schema.decodeUnknownSync(MarkdownResources, { onExcessProperty: "error" });

export function parseMarkdownResources(source: string) {
  if (source.length > 65536) return null;
  try {
    const resources = decode(JSON.parse(source));
    const declared = resources.groups ?? [];
    const ids = new Set(declared.map((group) => group.id));
    if (ids.size !== declared.length) return null;
    if (resources.items.some((item) => item.group !== undefined && !ids.has(item.group))) {
      return null;
    }
    return resources;
  } catch {
    return null;
  }
}
export type MarkdownResourcesDefinition = NonNullable<ReturnType<typeof parseMarkdownResources>>;
