import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval("run due Stanford feeds", { minutes: 5 }, internal.ingest.runDue, {});

export default crons;
