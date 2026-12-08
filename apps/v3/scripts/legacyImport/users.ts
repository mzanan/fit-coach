import type { Id } from "../../convex/_generated/dataModel";
import type { ConvexCall } from "./convexCli";
import type { LegacyReader } from "./reader";

export class StopError extends Error {}

export interface UserPair {
  legacyUserId: string;
  userId: Id<"users">;
}

export async function resolveUsers(
  reader: LegacyReader,
  call: ConvexCall,
  email: string,
): Promise<UserPair> {
  const legacy = await reader.findUser(email);
  if (legacy.length !== 1) {
    throw new StopError(
      legacy.length
        ? `${legacy.length} Neon users share the email ${email}; resolve that first.`
        : `No Neon user has the email ${email}.`,
    );
  }
  await reader.scope(legacy[0].id);
  const { userIds } = await call<{ userIds: Id<"users">[] }>("findUser", {
    email,
  });
  if (userIds.length !== 1) {
    throw new StopError(
      userIds.length
        ? `${userIds.length} Convex users share the email ${email}; resolve that first.`
        : `No Convex user has the email ${email}. Sign in to v3 once with that email, then run this again.`,
    );
  }
  return { legacyUserId: legacy[0].id, userId: userIds[0] };
}
