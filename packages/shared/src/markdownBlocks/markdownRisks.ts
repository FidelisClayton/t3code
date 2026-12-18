import * as Schema from "effect/Schema";

const text = Schema.String.check(Schema.isPattern(/\S/));
const MarkdownRisks = Schema.Struct({
  title: Schema.optionalKey(text),
  items: Schema.NonEmptyArray(
    Schema.Struct({
      title: text,
      impact: text,
      mitigation: Schema.optionalKey(text),
      evidence: Schema.Literals(["verified", "reported", "unverified"]),
      severity: Schema.optionalKey(Schema.Literals(["low", "medium", "high"])),
    }),
  ).check(Schema.isMaxLength(12)),
});
const decode = Schema.decodeUnknownSync(MarkdownRisks, { onExcessProperty: "error" });

export function parseMarkdownRisks(source: string) {
  if (source.length > 65536) return null;
  try {
    return decode(JSON.parse(source));
  } catch {
    return null;
  }
}
export type MarkdownRisksDefinition = NonNullable<ReturnType<typeof parseMarkdownRisks>>;
