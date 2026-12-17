import { formatDuration as sharedDuration } from "@t3tools/shared/orchestrationTiming";
import {
  formatPercent as sharedPercent,
  formatTokens as sharedTokens,
  formatUsd as sharedUsd,
} from "@t3tools/shared/usageFormat";

const LOCALE = "pt-BR";

const number = new Intl.NumberFormat(LOCALE);
const UNITS = { ms: "ms", s: "s", m: "min", h: "h" } as const;

/** "47 ms", "2,5 s", "2 min 14 s": the shared format with a space and a decimal comma. */
export const formatDuration = (ms: number) =>
  sharedDuration(ms).replace(
    /(\d+(?:\.\d+)?)(ms|s|m|h)/g,
    (_, n: string, unit: keyof typeof UNITS) => `${number.format(Number(n))} ${UNITS[unit]}`,
  );
export const formatTokens = (value: number) => sharedTokens(value, LOCALE);
export const formatUsd = (value: number) => sharedUsd(value, LOCALE);
export const formatPercent = (share: number, digits = 1) => sharedPercent(share, digits, LOCALE);
