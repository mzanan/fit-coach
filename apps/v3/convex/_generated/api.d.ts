/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as analytics from "../analytics.js";
import type * as functions from "../functions.js";
import type * as model_history from "../model/history.js";
import type * as model_jsonSize from "../model/jsonSize.js";
import type * as model_ownership from "../model/ownership.js";
import type * as model_receipts from "../model/receipts.js";
import type * as model_tableWriter from "../model/tableWriter.js";
import type * as model_tombstones from "../model/tombstones.js";
import type * as model_undo from "../model/undo.js";
import type * as model_users from "../model/users.js";
import type * as model_writeContext from "../model/writeContext.js";
import type * as probe from "../probe.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  analytics: typeof analytics;
  functions: typeof functions;
  "model/history": typeof model_history;
  "model/jsonSize": typeof model_jsonSize;
  "model/ownership": typeof model_ownership;
  "model/receipts": typeof model_receipts;
  "model/tableWriter": typeof model_tableWriter;
  "model/tombstones": typeof model_tombstones;
  "model/undo": typeof model_undo;
  "model/users": typeof model_users;
  "model/writeContext": typeof model_writeContext;
  probe: typeof probe;
  users: typeof users;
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
