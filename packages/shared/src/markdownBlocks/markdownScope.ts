import * as Schema from "effect/Schema";

const text = Schema.String.check(Schema.isPattern(/\S/));
const MarkdownScope = Schema.Struct({
  title: text,
  unit: text,
  items: Schema.NonEmptyArray(
    Schema.Struct({
      label: text,
      count: Schema.Number.check(Schema.isFinite(), Schema.isGreaterThanOrEqualTo(0)),
      note: Schema.optionalKey(text),
    }),
  ).check(Schema.isMaxLength(20)),
  overlapping: Schema.optionalKey(Schema.Boolean),
  caveat: Schema.optionalKey(text),
});
const decode = Schema.decodeUnknownSync(MarkdownScope, { onExcessProperty: "error" });

export function parseMarkdownScope(source: string) {
  if (source.length > 65536) return null;
  try {
    return decode(JSON.parse(source));
  } catch {
    return null;
  }
}
export type MarkdownScopeDefinition = NonNullable<ReturnType<typeof parseMarkdownScope>>;
