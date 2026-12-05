import { signInMutation, userQuery } from "./functions";
import { toOwnUser } from "./model/users";

export const ensureMe = signInMutation({
  args: {},
  handler: async (ctx) => toOwnUser(ctx.user),
});

export const me = userQuery({
  args: {},
  handler: async (ctx) => toOwnUser(ctx.user),
});
