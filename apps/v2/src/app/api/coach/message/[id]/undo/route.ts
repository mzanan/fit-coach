import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { undoCoachMessage } from "@/lib/data/writeUndo";
import { withApiUser } from "@/lib/session";
import { UNDO_FAILURES } from "@/lib/writeUndo";

export const POST = withApiUser(async (user, _request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const result = await undoCoachMessage(user.id, id);
  if (!result.ok) {
    return NextResponse.json({ error: UNDO_FAILURES[result.reason] }, { status: 409 });
  }
  revalidatePath("/");
  revalidatePath("/workout");
  revalidatePath("/body");
  return NextResponse.json({ content: result.content });
});
