import * as Schema from "effect/Schema";

const text = Schema.String.check(Schema.isPattern(/\S/));
const MarkdownSwatches = Schema.Struct({
  title: Schema.optionalKey(text),
  items: Schema.NonEmptyArray(
    Schema.Struct({
      label: text,
      role: text,
      hex: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^#[0-9a-fA-F]{6}$/))),
      illustrative: Schema.optionalKey(Schema.Boolean),
    }),
  ).check(Schema.isMaxLength(12)),
});
const decode = Schema.decodeUnknownSync(MarkdownSwatches, { onExcessProperty: "error" });

export function parseMarkdownSwatches(source: string) {
  if (source.length > 65536) return null;
  try {
    return decode(JSON.parse(source));
  } catch {
    return null;
  }
}
export type MarkdownSwatchesDefinition = NonNullable<ReturnType<typeof parseMarkdownSwatches>>;
