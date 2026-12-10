/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as aiCatalog from "../aiCatalog.js";
import type * as aiCredentials from "../aiCredentials.js";
import type * as aiEvents from "../aiEvents.js";
import type * as aiKeys from "../aiKeys.js";
import type * as analytics from "../analytics.js";
import type * as bodyMeasurements from "../bodyMeasurements.js";
import type * as bodyScans from "../bodyScans.js";
import type * as catalog from "../catalog.js";
import type * as coach_capability from "../coach/capability.js";
import type * as coach_chat from "../coach/chat.js";
import type * as coach_queueSetting from "../coach/queueSetting.js";
import type * as coach_reads from "../coach/reads.js";
import type * as coach_respond from "../coach/respond.js";
import type * as coach_turns from "../coach/turns.js";
import type * as coach_worker from "../coach/worker.js";
import type * as coach_workerTurn from "../coach/workerTurn.js";
import type * as coach_writes from "../coach/writes.js";
import type * as crons from "../crons.js";
import type * as days from "../days.js";
import type * as exerciseCatalog from "../exerciseCatalog.js";
import type * as fatigueLogs from "../fatigueLogs.js";
import type * as functions from "../functions.js";
import type * as healthEvents from "../healthEvents.js";
import type * as importFiles from "../importFiles.js";
import type * as inbody from "../inbody.js";
import type * as legacyImport from "../legacyImport.js";
import type * as maintenance from "../maintenance.js";
import type * as mcp from "../mcp.js";
import type * as mdImport from "../mdImport.js";
import type * as mdImportCommit from "../mdImportCommit.js";
import type * as mdImportStore from "../mdImportStore.js";
import type * as mdImportWorker from "../mdImportWorker.js";
import type * as meals from "../meals.js";
import type * as memory from "../memory.js";
import type * as model_aiEvents from "../model/aiEvents.js";
import type * as model_aiKeys from "../model/aiKeys.js";
import type * as model_aiTelemetry from "../model/aiTelemetry.js";
import type * as model_body from "../model/body.js";
import type * as model_catalog from "../model/catalog.js";
import type * as model_catalogSources from "../model/catalogSources.js";
import type * as model_coachAgent from "../model/coachAgent.js";
import type * as model_coachCalls from "../model/coachCalls.js";
import type * as model_coachContext from "../model/coachContext.js";
import type * as model_coachJobs from "../model/coachJobs.js";
import type * as model_coachLive from "../model/coachLive.js";
import type * as model_coachMessages from "../model/coachMessages.js";
import type * as model_coachPlan from "../model/coachPlan.js";
import type * as model_coachReads from "../model/coachReads.js";
import type * as model_coachSend from "../model/coachSend.js";
import type * as model_coachThreads from "../model/coachThreads.js";
import type * as model_coachTools from "../model/coachTools.js";
import type * as model_coachWrites from "../model/coachWrites.js";
import type * as model_convexReplyQueue from "../model/convexReplyQueue.js";
import type * as model_counters from "../model/counters.js";
import type * as model_dayData from "../model/dayData.js";
import type * as model_days from "../model/days.js";
import type * as model_embeddedKeys from "../model/embeddedKeys.js";
import type * as model_exerciseCatalog from "../model/exerciseCatalog.js";
import type * as model_history from "../model/history.js";
import type * as model_jsonSize from "../model/jsonSize.js";
import type * as model_legacyChat from "../model/legacyChat.js";
import type * as model_maintenance from "../model/maintenance.js";
import type * as model_mcpAuth from "../model/mcpAuth.js";
import type * as model_meals from "../model/meals.js";
import type * as model_memory from "../model/memory.js";
import type * as model_modelRef from "../model/modelRef.js";
import type * as model_ownership from "../model/ownership.js";
import type * as model_plans from "../model/plans.js";
import type * as model_profiles from "../model/profiles.js";
import type * as model_receipts from "../model/receipts.js";
import type * as model_replyQueue from "../model/replyQueue.js";
import type * as model_routine from "../model/routine.js";
import type * as model_rules from "../model/rules.js";
import type * as model_tableWriter from "../model/tableWriter.js";
import type * as model_tombstones from "../model/tombstones.js";
import type * as model_undo from "../model/undo.js";
import type * as model_uploads from "../model/uploads.js";
import type * as model_users from "../model/users.js";
import type * as model_validate from "../model/validate.js";
import type * as model_valkeyQueue from "../model/valkeyQueue.js";
import type * as model_workerAuth from "../model/workerAuth.js";
import type * as model_workerJobs from "../model/workerJobs.js";
import type * as model_workouts from "../model/workouts.js";
import type * as model_writeContext from "../model/writeContext.js";
import type * as pendingItems from "../pendingItems.js";
import type * as plans from "../plans.js";
import type * as profile from "../profile.js";
import type * as progress from "../progress.js";
import type * as push from "../push.js";
import type * as pushSubscriptions from "../pushSubscriptions.js";
import type * as reminders from "../reminders.js";
import type * as routine from "../routine.js";
import type * as rules from "../rules.js";
import type * as today from "../today.js";
import type * as undo from "../undo.js";
import type * as uploads from "../uploads.js";
import type * as users from "../users.js";
import type * as workouts from "../workouts.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  aiCatalog: typeof aiCatalog;
  aiCredentials: typeof aiCredentials;
  aiEvents: typeof aiEvents;
  aiKeys: typeof aiKeys;
  analytics: typeof analytics;
  bodyMeasurements: typeof bodyMeasurements;
  bodyScans: typeof bodyScans;
  catalog: typeof catalog;
  "coach/capability": typeof coach_capability;
  "coach/chat": typeof coach_chat;
  "coach/queueSetting": typeof coach_queueSetting;
  "coach/reads": typeof coach_reads;
  "coach/respond": typeof coach_respond;
  "coach/turns": typeof coach_turns;
  "coach/worker": typeof coach_worker;
  "coach/workerTurn": typeof coach_workerTurn;
  "coach/writes": typeof coach_writes;
  crons: typeof crons;
  days: typeof days;
  exerciseCatalog: typeof exerciseCatalog;
  fatigueLogs: typeof fatigueLogs;
  functions: typeof functions;
  healthEvents: typeof healthEvents;
  importFiles: typeof importFiles;
  inbody: typeof inbody;
  legacyImport: typeof legacyImport;
  maintenance: typeof maintenance;
  mcp: typeof mcp;
  mdImport: typeof mdImport;
  mdImportCommit: typeof mdImportCommit;
  mdImportStore: typeof mdImportStore;
  mdImportWorker: typeof mdImportWorker;
  meals: typeof meals;
  memory: typeof memory;
  "model/aiEvents": typeof model_aiEvents;
  "model/aiKeys": typeof model_aiKeys;
  "model/aiTelemetry": typeof model_aiTelemetry;
  "model/body": typeof model_body;
  "model/catalog": typeof model_catalog;
  "model/catalogSources": typeof model_catalogSources;
  "model/coachAgent": typeof model_coachAgent;
  "model/coachCalls": typeof model_coachCalls;
  "model/coachContext": typeof model_coachContext;
  "model/coachJobs": typeof model_coachJobs;
  "model/coachLive": typeof model_coachLive;
  "model/coachMessages": typeof model_coachMessages;
  "model/coachPlan": typeof model_coachPlan;
  "model/coachReads": typeof model_coachReads;
  "model/coachSend": typeof model_coachSend;
  "model/coachThreads": typeof model_coachThreads;
  "model/coachTools": typeof model_coachTools;
  "model/coachWrites": typeof model_coachWrites;
  "model/convexReplyQueue": typeof model_convexReplyQueue;
  "model/counters": typeof model_counters;
  "model/dayData": typeof model_dayData;
  "model/days": typeof model_days;
  "model/embeddedKeys": typeof model_embeddedKeys;
  "model/exerciseCatalog": typeof model_exerciseCatalog;
  "model/history": typeof model_history;
  "model/jsonSize": typeof model_jsonSize;
  "model/legacyChat": typeof model_legacyChat;
  "model/maintenance": typeof model_maintenance;
  "model/mcpAuth": typeof model_mcpAuth;
  "model/meals": typeof model_meals;
  "model/memory": typeof model_memory;
  "model/modelRef": typeof model_modelRef;
  "model/ownership": typeof model_ownership;
  "model/plans": typeof model_plans;
  "model/profiles": typeof model_profiles;
  "model/receipts": typeof model_receipts;
  "model/replyQueue": typeof model_replyQueue;
  "model/routine": typeof model_routine;
  "model/rules": typeof model_rules;
  "model/tableWriter": typeof model_tableWriter;
  "model/tombstones": typeof model_tombstones;
  "model/undo": typeof model_undo;
  "model/uploads": typeof model_uploads;
  "model/users": typeof model_users;
  "model/validate": typeof model_validate;
  "model/valkeyQueue": typeof model_valkeyQueue;
  "model/workerAuth": typeof model_workerAuth;
  "model/workerJobs": typeof model_workerJobs;
  "model/workouts": typeof model_workouts;
  "model/writeContext": typeof model_writeContext;
  pendingItems: typeof pendingItems;
  plans: typeof plans;
  profile: typeof profile;
  progress: typeof progress;
  push: typeof push;
  pushSubscriptions: typeof pushSubscriptions;
  reminders: typeof reminders;
  routine: typeof routine;
  rules: typeof rules;
  today: typeof today;
  undo: typeof undo;
  uploads: typeof uploads;
  users: typeof users;
  workouts: typeof workouts;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  agent: import("@convex-dev/agent/_generated/component.js").ComponentApi<"agent">;
};
