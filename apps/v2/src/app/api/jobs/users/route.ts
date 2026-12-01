import { NextResponse } from "next/server";

import { listUserIds } from "@/lib/data/users";
import { isJobRequest } from "@/lib/jobs/jobAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<NextResponse> {
  if (!isJobRequest(req, process.env.JOBS_SECRET)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ userIds: await listUserIds() });
}
