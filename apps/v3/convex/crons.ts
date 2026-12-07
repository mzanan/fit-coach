import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.daily(
  "daily maintenance",
  { hourUTC: 20, minuteUTC: 0 },
  internal.maintenance.runAll,
  {},
);

export default crons;
