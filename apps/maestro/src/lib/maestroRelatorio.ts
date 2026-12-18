import * as Schema from "effect/Schema";

const text = Schema.String.check(Schema.isPattern(/\S/));
const httpUrl = Schema.String.check(Schema.isPattern(/^https?:\/\/\S+$/i));

const Relatorio = Schema.Struct({
  resumo: text,
  feito: Schema.Array(text),
  pendente: Schema.Array(text),
  links: Schema.Array(Schema.Struct({ label: text, url: httpUrl })),
  arquivos: Schema.Array(text),
});
const decode = Schema.decodeUnknownSync(Relatorio, { onExcessProperty: "error" });

export function parseMaestroRelatorio(source: string) {
  if (source.length > 65536) return null;
  try {
    return decode(JSON.parse(source));
  } catch {
    return null;
  }
}
export type MaestroRelatorio = NonNullable<ReturnType<typeof parseMaestroRelatorio>>;

const FENCE = /^```maestro-relatorio[ \t]*\n([\s\S]*?)\n```[ \t]*$/gm;

/** The last valid report fence in the newest message that has one; messages are oldest first. */
export function findFinalReport(messages: ReadonlyArray<string>): MaestroRelatorio | null {
  for (const message of messages.toReversed()) {
    const fences = [...message.matchAll(FENCE)];
    if (fences.length > 0) return parseMaestroRelatorio(fences.at(-1)![1]!);
  }
  return null;
}
