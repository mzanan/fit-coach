import { api } from "../_generated/api";
import type { Harness } from "./harness.fixture";
import { userA, userB } from "./harness.fixture";

export const MCP_TEST_KEY = "mcp-test-key";

export const SECRET_MEAL = {
  name: "Secret juice",
  category: "breakfast",
  protein_g: 1,
  fat_g: 0,
  carbs_g: 20,
  confirmed: true,
};

export function asClerk(who: "A" | "B") {
  process.env.MCP_KEY = MCP_TEST_KEY;
  return {
    mcpKey: MCP_TEST_KEY,
    clerkId: who === "A" ? userA.subject : userB.subject,
  };
}

export async function logSecretMealForA(
  h: Harness,
  idempotencyKey?: string,
): Promise<unknown> {
  return await h.t.mutation(api.mcp.write, {
    ...asClerk("A"),
    tool: "log_estimated_meal",
    input: SECRET_MEAL,
    idempotencyKey,
  });
}

export async function liveMealsOf(h: Harness, userId: Harness["userAId"]) {
  return (await h.t.run((ctx) => ctx.db.query("meals").collect())).filter(
    (meal) => meal.userId === userId && meal.deletedAt === undefined,
  );
}
