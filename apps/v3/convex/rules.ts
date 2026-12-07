import { ConvexError, v } from "convex/values";
import { RULE_KEY_MAX } from "@/lib/constants";
import { userMutation, userQuery, userWrite } from "./functions";
import { assertTextSize } from "./model/jsonSize";
import { writeOnce } from "./model/receipts";
import { activeRules, ruleView, type UserRuleView } from "./model/rules";

export const listActive = userQuery({
  args: {},
  handler: async (ctx): Promise<UserRuleView[]> =>
    (await activeRules(ctx, ctx.user._id)).map(ruleView),
});

export const getActive = userQuery({
  args: { key: v.string() },
  handler: async (ctx, { key }): Promise<UserRuleView | null> => {
    const [rule] = await activeRules(ctx, ctx.user._id, key);
    return rule ? ruleView(rule) : null;
  },
});

export const saveWrite = userWrite({
  args: {
    key: v.string(),
    value: v.string(),
    idempotencyKey: v.optional(v.string()),
  },
  handler: async (
    ctx,
    { key, value, idempotencyKey },
  ): Promise<UserRuleView> => {
    if (!key || key.length > RULE_KEY_MAX) {
      throw new ConvexError(
        `Rule keys must have 1 to ${RULE_KEY_MAX} characters.`,
      );
    }
    assertTextSize("Rule value", value);
    return writeOnce(
      ctx,
      { idempotencyKey, tool: "save_rule", input: { key, value } },
      async () => {
        for (const previous of await activeRules(ctx, ctx.user._id, key)) {
          await ctx.db.patch("userRules", previous._id, { active: false });
        }
        const createdAt = Date.now();
        await ctx.db.insert("userRules", {
          userId: ctx.user._id,
          key,
          value,
          active: true,
          createdAt,
        });
        return { key, value, setAt: createdAt };
      },
    );
  },
});

export const save = userMutation(saveWrite);
