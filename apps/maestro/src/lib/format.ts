import { formatDuration } from "@t3tools/shared/orchestrationTiming";
import {
  formatPercent as sharedPercent,
  formatTokens as sharedTokens,
  formatUsd as sharedUsd,
} from "@t3tools/shared/usageFormat";

const LOCALE = "pt-BR";

export { formatDuration };
export const formatTokens = (value: number) => sharedTokens(value, LOCALE);
export const formatUsd = (value: number) => sharedUsd(value, LOCALE);
export const formatPercent = (share: number, digits = 1) => sharedPercent(share, digits, LOCALE);
