import agentTest from "@convex-dev/agent/test";
import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import type { Doc, Id } from "../_generated/dataModel";
import { api } from "../_generated/api";
import schema from "../schema";
import { modules } from "../test.setup";
import type { UndoResult } from "../model/undo";

type Fields = Record<string, unknown>;

export const userA = {
  subject: "user_a",
  issuer: "https://clerk.test",
  email: "a@example.com",
  name: "A",
};
export const userB = {
  subject: "user_b",
  issuer: "https://clerk.test",
  email: "b@example.com",
  name: "B",
};

function fixtureRef<Args extends Fields, Result>(name: string) {
  return makeFunctionReference<"mutation", Args, Result>(
    `testing/wrapper.fixture:${name}`,
  );
}

export const fixture = {
  insert: fixtureRef<{ table: string; fields: Fields }, string>("insert"),
  insertInternal: fixtureRef<{ table: string; fields: Fields }, string>(
    "insertInternal",
  ),
  patch: fixtureRef<{ table: string; id: string; fields: Fields }, null>(
    "patch",
  ),
  remove: fixtureRef<{ table: string; id: string }, null>("remove"),
  tombstone: fixtureRef<{ table: string; id: string }, null>("tombstone"),
  writeWithKey: fixtureRef<
    {
      key: string;
      table: string;
      id?: string;
      fields: Fields;
      noWrite?: boolean;
      fail?: boolean;
    },
    { logged: boolean; id?: string } | null
  >("writeWithKey"),
  undoKey: fixtureRef<{ key: string }, UndoResult>("undoKey"),
  undoChangeIds: fixtureRef<{ ids: Id<"writeChanges">[] }, UndoResult>(
    "undoChangeIds",
  ),
};

export function withoutOwner<T extends { userId: Id<"users"> }>(
  doc: T,
): Fields {
  return Object.fromEntries(
    Object.entries(doc).filter(([field]) => field !== "userId"),
  );
}

type ModuleLoaders = Record<string, () => Promise<unknown>>;

export async function setup(extraModules: ModuleLoaders = {}) {
  const t = convexTest(schema, {
    ...modules,
    "./testing/wrapper.fixture.ts": () => import("./wrapper.fixture"),
    ...extraModules,
  });
  agentTest.register(t);
  const asA = t.withIdentity(userA);
  const asB = t.withIdentity(userB);
  const a = await asA.mutation(api.users.ensureMe, { analyticsConsent: false });
  const b = await asB.mutation(api.users.ensureMe, { analyticsConsent: false });
  return { t, asA, asB, userAId: a._id, userBId: b._id };
}

export type Harness = Awaited<ReturnType<typeof setup>>;

export async function changesOf(
  t: Harness["t"],
  docId?: string,
): Promise<Doc<"writeChanges">[]> {
  const rows = await t.run((ctx) => ctx.db.query("writeChanges").collect());
  return docId === undefined ? rows : rows.filter((row) => row.docId === docId);
}
