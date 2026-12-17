import * as Layer from "effect/Layer";

import * as ActivityFeed from "./ActivityFeed.ts";
import * as HunkApply from "./HunkApply.ts";
import * as Instructions from "./Instructions.ts";
import * as ReplyDraft from "./ReplyDraft.ts";
import * as ScheduledTaskExtras from "./ScheduledTaskExtras.ts";
import * as SettingsHistory from "./SettingsHistory.ts";
import * as ThreadCost from "./ThreadCost.ts";

export const layer = Layer.mergeAll(
  ActivityFeed.layer,
  HunkApply.layer,
  Instructions.layer,
  ReplyDraft.layer,
  ScheduledTaskExtras.layer,
  SettingsHistory.layer,
  ThreadCost.layer,
);
