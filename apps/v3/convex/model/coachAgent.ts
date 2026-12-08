import {
  Agent,
  stepCountIs,
  type ContextHandler,
  type OnSaveMessagesArgs,
} from "@convex-dev/agent";
import { makeFunctionReference } from "convex/server";
import { aiErrorReply } from "@/lib/ai/coachReplyText";
import { trimCoachHistory } from "@/lib/ai/coachTurnParts";
import { COACH_MAX_TOOL_STEPS } from "@/lib/ai/limits";
import { staticReplyModel } from "@/lib/ai/staticReplyModel";
import { components } from "../_generated/api";

export const COACH_RECENT_MESSAGES = 200;

const onSaveMessages = makeFunctionReference<
  "mutation",
  OnSaveMessagesArgs,
  null
>("coach/turns:onSave") as unknown as NonNullable<
  ConstructorParameters<typeof Agent>[1]["onSaveMessages"]
>;

export const coachContextHandler: ContextHandler = async (_ctx, args) => [
  ...trimCoachHistory(args.recent, args.inputPrompt[0]?.role !== "user"),
  ...args.inputMessages,
  ...args.inputPrompt,
  ...args.existingResponses,
];

export const coachAgent: Agent = new Agent(components.agent, {
  name: "coach",
  languageModel: staticReplyModel(aiErrorReply()),
  stopWhen: stepCountIs(COACH_MAX_TOOL_STEPS),
  contextOptions: { recentMessages: COACH_RECENT_MESSAGES },
  contextHandler: coachContextHandler,
  onSaveMessages,
});
