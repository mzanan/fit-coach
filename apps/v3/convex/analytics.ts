import { v } from "convex/values";
import { sendServerEvent } from "../src/lib/analytics";
import { env } from "./_generated/server";
import { internalSystemAction } from "./functions";

export const capture = internalSystemAction({
  args: { event: v.string(), distinctId: v.union(v.string(), v.null()) },
  handler: async (_ctx, { event, distinctId }) => {
    const token = env.POSTHOG_PROJECT_TOKEN;
    if (!token) return;
    await sendServerEvent(token, event, distinctId);
  },
});
