import "server-only";

import { currentUser } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { cache } from "react";

import { runAsUser } from "@/lib/db/context";
import { HOME_PATH } from "@/lib/routeAccess";

export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
}

export const getUser = cache(async (): Promise<SessionUser | null> => {
  const user = await currentUser();
  if (!user) return null;
  return {
    id: user.id,
    email: user.primaryEmailAddress?.emailAddress ?? "",
    name: user.fullName,
    image: user.hasImage ? user.imageUrl : null,
  };
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getUser();
  if (!user) redirect(HOME_PATH);
  return user;
}

export async function requireApiUser(): Promise<SessionUser | NextResponse> {
  const user = await getUser();
  if (user) return user;
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

export function withApiUser<Args extends unknown[]>(
  handler: (user: SessionUser, ...args: Args) => Promise<Response>,
): (...args: Args) => Promise<Response> {
  return async (...args) => {
    const user = await requireApiUser();
    if (user instanceof NextResponse) return user;
    return runAsUser(user.id, "app", () => handler(user, ...args));
  };
}
