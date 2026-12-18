import * as Schema from "effect/Schema";

/** Lucide icon names an agent may use; the prompt lists the same set. */
const FACT_ICONS = [
  "circle-x",
  "triangle-alert",
  "info",
  "circle-check",
  "git-pull-request",
  "git-branch",
  "package",
  "key-round",
  "files",
  "file-code",
  "wrench",
  "database",
  "server",
  "shield",
  "clock",
  "bug",
  "gauge",
  "terminal",
  "link",
  "users",
] as const;
export type FactIcon = (typeof FACT_ICONS)[number];

const FACT_TONES = ["problem", "warn", "info", "ok"] as const;
export type FactTone = (typeof FACT_TONES)[number];

const text = Schema.String.check(Schema.isPattern(/\S/));
const MarkdownFacts = Schema.Struct({
  title: Schema.optionalKey(text),
  items: Schema.NonEmptyArray(
    Schema.Struct({
      title: text,
      brief: text,
      details: Schema.optionalKey(text),
      tone: Schema.optionalKey(Schema.Literals(FACT_TONES)),
      icon: Schema.optionalKey(Schema.Literals(FACT_ICONS)),
    }),
  ).check(Schema.isMaxLength(12)),
});
const decode = Schema.decodeUnknownSync(MarkdownFacts, { onExcessProperty: "error" });

export function parseMarkdownFacts(source: string) {
  if (source.length > 65536) return null;
  try {
    return decode(JSON.parse(source));
  } catch {
    return null;
  }
}
export type MarkdownFactsDefinition = NonNullable<ReturnType<typeof parseMarkdownFacts>>;

/** Counts per tone in severity order, leaving out tones no item uses and untoned items. */
export function factToneCounts(items: MarkdownFactsDefinition["items"]) {
  return FACT_TONES.map((tone) => ({
    tone,
    count: items.filter((item) => item.tone === tone).length,
  })).filter((entry) => entry.count > 0);
}
