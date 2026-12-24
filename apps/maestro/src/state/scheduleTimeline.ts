// oxlint-disable effecttsgo/global-date -- Pure local-time formatting, outside an Effect runtime.
import type { ScheduledTask } from "@t3tools/contracts/scheduledTask";

const DAY_NAMES = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"] as const;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const timeOfDay = (value: string) => {
  const [hours = "0", minutes = "0"] = value.split(":");
  return Number(minutes) === 0 ? `${Number(hours)}h` : `${Number(hours)}h${minutes}`;
};

const list = (names: ReadonlyArray<string>) =>
  names.length < 2
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;

function weekdays(days: ReadonlyArray<number> | undefined): string {
  const sorted = [...new Set(days ?? [])].toSorted((a, b) => a - b);
  if (sorted.length === 0 || sorted.length === 7) return "todo dia";
  const key = sorted.join();
  if (key === "1,2,3,4,5") return "de segunda a sexta";
  if (key === "0,6") return "aos fins de semana";
  const [only] = sorted;
  if (sorted.length === 1 && only !== undefined) {
    return `${only === 0 || only === 6 ? "todo" : "toda"} ${DAY_NAMES[only]}`;
  }
  return list(sorted.map((day) => DAY_NAMES[day] ?? ""));
}

function every(ms: number): string {
  if (ms % DAY === 0) return ms === DAY ? "todo dia" : `a cada ${ms / DAY} dias`;
  if (ms % HOUR === 0) return ms === HOUR ? "a cada hora" : `a cada ${ms / HOUR} h`;
  if (ms % MINUTE === 0) return ms === MINUTE ? "a cada minuto" : `a cada ${ms / MINUTE} min`;
  return `a cada ${Math.round(ms / 1000)} s`;
}

const onceFormat = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short" });

/** The rhythm in plain pt-BR: "toda segunda às 9h", "a cada 15 min". */
export function rhythmText(schedule: ScheduledTask["schedule"]): string {
  switch (schedule.type) {
    case "interval":
      return every(schedule.everyMs);
    case "fixed_time":
      return `${weekdays(schedule.weekdays)} às ${timeOfDay(schedule.timeOfDay)}`;
    case "once": {
      const at = new Date(schedule.runAt);
      const time = `${at.getHours()}h${at.getMinutes() === 0 ? "" : String(at.getMinutes()).padStart(2, "0")}`;
      return `uma vez, em ${onceFormat.format(at)} às ${time}`;
    }
    case "webhook":
      return "a cada chamada do webhook";
  }
}

const relative = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto" });

/** "há 2 horas", "em 5 minutos", "amanhã"; "agora" inside the same minute. */
export function relativeTime(iso: string, now: number): string {
  const diff = Date.parse(iso) - now;
  const abs = Math.abs(diff);
  if (abs < MINUTE) return "agora";
  if (abs < HOUR) return relative.format(Math.round(diff / MINUTE), "minute");
  if (abs < DAY) return relative.format(Math.round(diff / HOUR), "hour");
  return relative.format(Math.round(diff / DAY), "day");
}

type Scheduled = {
  readonly task: Pick<ScheduledTask, "id" | "title" | "enabled" | "nextRunAt" | "lastRunAt">;
};

/** Active schedules by next run (those without one last), then the paused ones by title. */
export function orderSchedules<T extends Scheduled>(items: ReadonlyArray<T>): ReadonlyArray<T> {
  const next = (item: T) => item.task.nextRunAt ?? "9999";
  return items.toSorted((a, b) =>
    a.task.enabled !== b.task.enabled
      ? a.task.enabled
        ? -1
        : 1
      : a.task.enabled
        ? next(a).localeCompare(next(b))
        : a.task.title.localeCompare(b.task.title),
  );
}

export interface LineMarks<T> {
  /** Oldest first, so the newest sits next to "agora". */
  readonly past: ReadonlyArray<{ readonly item: T; readonly at: string }>;
  /** Soonest first. */
  readonly next: ReadonlyArray<{ readonly item: T; readonly at: string }>;
}

export const PAST_MARKS = 3;
export const NEXT_MARKS = 4;

/** One mark per schedule on each side: its last run to the left, its next run to the right. */
export function lineMarks<T extends Scheduled>(items: ReadonlyArray<T>): LineMarks<T> {
  const past = items.flatMap((item) =>
    item.task.lastRunAt === null ? [] : [{ item, at: item.task.lastRunAt }],
  );
  const next = items.flatMap((item) =>
    item.task.enabled && item.task.nextRunAt !== null ? [{ item, at: item.task.nextRunAt }] : [],
  );
  return {
    past: past
      .toSorted((a, b) => b.at.localeCompare(a.at))
      .slice(0, PAST_MARKS)
      .reverse(),
    next: next.toSorted((a, b) => a.at.localeCompare(b.at)).slice(0, NEXT_MARKS),
  };
}
