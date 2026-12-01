import { NextResponse } from "next/server";

import { isJobRequest } from "@/lib/jobs/jobAuth";
import { maintenanceJobInput, runMaintenanceJob } from "@/lib/jobs/maintenanceJob";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request): Promise<NextResponse> {
  if (!isJobRequest(req, process.env.JOBS_SECRET)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const parsed = maintenanceJobInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }
  return NextResponse.json(await runMaintenanceJob(parsed.data));
}
