import { config } from "dotenv";
import { convexCaller } from "./convexCli";
import { importUser } from "./importUser";
import { checkParity } from "./parity";
import { openLegacyReader } from "./reader";
import { resolveUsers, StopError } from "./users";

const env = config({ path: ".env.local", quiet: true }).parsed ?? {};

const USAGE =
  "Usage: pnpm legacy <import|parity> <email> [--prod] [--prune]\n" +
  "  import   copies the user's Neon rows into Convex (re-runnable; --prune deletes rows gone from Neon)\n" +
  "  parity   compares Neon and Convex for that user and exits non-zero on any difference";

async function main(argv: string[]): Promise<number> {
  const flags = new Set(argv.filter((arg) => arg.startsWith("--")));
  const [command, email] = argv.filter((arg) => !arg.startsWith("--"));
  const unknown = [...flags].filter(
    (flag) => flag !== "--prod" && flag !== "--prune",
  );
  if (
    (command !== "import" && command !== "parity") ||
    !email ||
    unknown.length
  ) {
    console.error(USAGE);
    return 2;
  }
  if (flags.has("--prune") && command !== "import") {
    console.error("--prune only applies to import.");
    return 2;
  }
  const url = env.LEGACY_DATABASE_URL;
  if (!url) {
    console.error("LEGACY_DATABASE_URL is not set in .env.local.");
    return 2;
  }
  const call = convexCaller({ prod: flags.has("--prod") });
  const log = (line: string) => console.log(line);
  const reader = await openLegacyReader(url);
  try {
    log(
      `Target: ${flags.has("--prod") ? "production" : "dev"} Convex deployment`,
    );
    const users = await resolveUsers(reader, call, email);
    const ok =
      command === "import"
        ? await importUser(
            { call, reader, users, log },
            { prune: flags.has("--prune") },
          )
        : await checkParity(reader, call, users, log);
    return ok ? 0 : 1;
  } catch (error) {
    if (error instanceof StopError) {
      console.error(error.message);
      return 1;
    }
    throw error;
  } finally {
    await reader.close();
  }
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error);
    process.exit(1);
  },
);
