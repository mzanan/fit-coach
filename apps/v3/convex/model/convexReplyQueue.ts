import { internal } from "../_generated/api";
import { coachAgent } from "./coachAgent";
import type { ReplyQueue } from "./replyQueue";

export const convexReplyQueue: ReplyQueue = {
  async start(ctx, turn, prompt) {
    const { messageId, message } = await coachAgent.saveMessage(ctx, {
      threadId: turn.threadId,
      userId: turn.userId,
      prompt,
      generate: internal.coach.respond.respond,
    });
    return { messageId, order: message.order };
  },
  async continueAfterApproval(ctx, turn, decisions) {
    await coachAgent.respondToToolCallApprovals(ctx, {
      threadId: turn.threadId,
      decisions,
      generate: internal.coach.respond.respond,
    });
  },
  async retry(ctx, turn) {
    if (!turn.runId) return false;
    return await coachAgent.retryGeneration(ctx, {
      threadId: turn.threadId,
      promptMessageId: turn.runId,
    });
  },
  async recover(ctx, turn) {
    return await convexReplyQueue.retry(ctx, turn);
  },
  async stop() {},
  async clear() {},
};
