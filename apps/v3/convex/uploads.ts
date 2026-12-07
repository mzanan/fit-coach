import { ConvexError, v } from "convex/values";
import { internalUserMutation } from "./functions";
import { claimUpload, dropUpload, UPLOAD_NOT_FOUND } from "./model/uploads";

export const claim = internalUserMutation({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, { storageId }): Promise<number> => {
    const size = await claimUpload(ctx, ctx.user._id, storageId);
    if (size === null) throw new ConvexError(UPLOAD_NOT_FOUND);
    return size;
  },
});

export const drop = internalUserMutation({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, { storageId }): Promise<void> =>
    dropUpload(ctx, ctx.user._id, storageId),
});
