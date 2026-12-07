import type { api } from "@convex/_generated/api";
import type { FunctionReturnType } from "convex/server";

export type AiEvent = FunctionReturnType<typeof api.aiEvents.recent>[number];
