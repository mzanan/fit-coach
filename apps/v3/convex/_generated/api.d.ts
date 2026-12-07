/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as aiCredentials from "../aiCredentials.js";
import type * as aiEvents from "../aiEvents.js";
import type * as analytics from "../analytics.js";
import type * as bodyMeasurements from "../bodyMeasurements.js";
import type * as bodyScans from "../bodyScans.js";
import type * as catalog from "../catalog.js";
import type * as days from "../days.js";
import type * as exerciseCatalog from "../exerciseCatalog.js";
import type * as fatigueLogs from "../fatigueLogs.js";
import type * as functions from "../functions.js";
import type * as healthEvents from "../healthEvents.js";
import type * as importFiles from "../importFiles.js";
import type * as legacyImport from "../legacyImport.js";
import type * as meals from "../meals.js";
import type * as memory from "../memory.js";
import type * as model_aiEvents from "../model/aiEvents.js";
import type * as model_body from "../model/body.js";
import type * as model_catalog from "../model/catalog.js";
import type * as model_counters from "../model/counters.js";
import type * as model_dayData from "../model/dayData.js";
import type * as model_days from "../model/days.js";
import type * as model_exerciseCatalog from "../model/exerciseCatalog.js";
import type * as model_history from "../model/history.js";
import type * as model_jsonSize from "../model/jsonSize.js";
import type * as model_meals from "../model/meals.js";
import type * as model_memory from "../model/memory.js";
import type * as model_ownership from "../model/ownership.js";
import type * as model_plans from "../model/plans.js";
import type * as model_profiles from "../model/profiles.js";
import type * as model_receipts from "../model/receipts.js";
import type * as model_routine from "../model/routine.js";
import type * as model_rules from "../model/rules.js";
import type * as model_tableWriter from "../model/tableWriter.js";
import type * as model_tombstones from "../model/tombstones.js";
import type * as model_undo from "../model/undo.js";
import type * as model_users from "../model/users.js";
import type * as model_validate from "../model/validate.js";
import type * as model_workouts from "../model/workouts.js";
import type * as model_writeContext from "../model/writeContext.js";
import type * as pendingItems from "../pendingItems.js";
import type * as plans from "../plans.js";
import type * as probe from "../probe.js";
import type * as profile from "../profile.js";
import type * as progress from "../progress.js";
import type * as pushSubscriptions from "../pushSubscriptions.js";
import type * as reminders from "../reminders.js";
import type * as routine from "../routine.js";
import type * as rules from "../rules.js";
import type * as today from "../today.js";
import type * as undo from "../undo.js";
import type * as users from "../users.js";
import type * as workouts from "../workouts.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  aiCredentials: typeof aiCredentials;
  aiEvents: typeof aiEvents;
  analytics: typeof analytics;
  bodyMeasurements: typeof bodyMeasurements;
  bodyScans: typeof bodyScans;
  catalog: typeof catalog;
  days: typeof days;
  exerciseCatalog: typeof exerciseCatalog;
  fatigueLogs: typeof fatigueLogs;
  functions: typeof functions;
  healthEvents: typeof healthEvents;
  importFiles: typeof importFiles;
  legacyImport: typeof legacyImport;
  meals: typeof meals;
  memory: typeof memory;
  "model/aiEvents": typeof model_aiEvents;
  "model/body": typeof model_body;
  "model/catalog": typeof model_catalog;
  "model/counters": typeof model_counters;
  "model/dayData": typeof model_dayData;
  "model/days": typeof model_days;
  "model/exerciseCatalog": typeof model_exerciseCatalog;
  "model/history": typeof model_history;
  "model/jsonSize": typeof model_jsonSize;
  "model/meals": typeof model_meals;
  "model/memory": typeof model_memory;
  "model/ownership": typeof model_ownership;
  "model/plans": typeof model_plans;
  "model/profiles": typeof model_profiles;
  "model/receipts": typeof model_receipts;
  "model/routine": typeof model_routine;
  "model/rules": typeof model_rules;
  "model/tableWriter": typeof model_tableWriter;
  "model/tombstones": typeof model_tombstones;
  "model/undo": typeof model_undo;
  "model/users": typeof model_users;
  "model/validate": typeof model_validate;
  "model/workouts": typeof model_workouts;
  "model/writeContext": typeof model_writeContext;
  pendingItems: typeof pendingItems;
  plans: typeof plans;
  probe: typeof probe;
  profile: typeof profile;
  progress: typeof progress;
  pushSubscriptions: typeof pushSubscriptions;
  reminders: typeof reminders;
  routine: typeof routine;
  rules: typeof rules;
  today: typeof today;
  undo: typeof undo;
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

export declare const components: {};
