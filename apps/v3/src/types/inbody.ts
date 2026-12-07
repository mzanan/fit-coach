import type { api } from "@convex/_generated/api";
import type { FunctionReturnType } from "convex/server";

export type InbodyImportResult = FunctionReturnType<
  typeof api.inbody.importScan
>;
export type SavedScan = Extract<InbodyImportResult, { status: "saved" }>["saved"];
export type ExistingScan = Extract<
  InbodyImportResult,
  { status: "duplicate" }
>["existing"];
