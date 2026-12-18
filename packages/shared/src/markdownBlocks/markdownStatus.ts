import * as Schema from "effect/Schema";

const text = Schema.String.check(Schema.isPattern(/\S/));
const MarkdownStatus = Schema.Struct({
  title: text,
  attention: Schema.Literals(["none", "optional"]),
  state: Schema.Literals(["planned", "in_progress", "done", "unknown"]),
  body: text,
  default: Schema.optionalKey(text),
  notes: Schema.optionalKey(
    Schema.NonEmptyArray(
      Schema.Struct({
        kind: Schema.Literals(["tradeoff", "reversible", "correction"]),
        text: text,
        detail: Schema.optionalKey(text),
      }),
    ).check(Schema.isMaxLength(6)),
  ),
});
const decode = Schema.decodeUnknownSync(MarkdownStatus, { onExcessProperty: "error" });

export function parseMarkdownStatus(source: string) {
  if (source.length > 65536) return null;
  try {
    return decode(JSON.parse(source));
  } catch {
    return null;
  }
}
export type MarkdownStatusDefinition = NonNullable<ReturnType<typeof parseMarkdownStatus>>;
