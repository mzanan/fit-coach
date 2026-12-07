import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.daily(
  "daily maintenance",
  { hourUTC: 20, minuteUTC: 0 },
  internal.maintenance.runAll,
  {},
);

crons.interval(
  "recover stuck coach turns",
  { minutes: 1 },
  internal.coach.chat.recoverStuck,
  {},
);

export default crons;
