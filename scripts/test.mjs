#!/usr/bin/env node
/**
 * One-command test runner.
 *
 * - Unit + integration tests run against a real PostgreSQL database.
 * - If TEST_DATABASE_URL is provided (CI), it is used directly.
 * - Otherwise a disposable postgres:16-alpine container is started on a free
 *   local port, migrated, tested, and removed.
 * - The database name must end with "_test" as a guard against accidentally
 *   pointing tests at a development or production database.
 */
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import net from "node:net";
import path from "node:path";
import process from "node:process";

const root = path.resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
let coverage = false;
let integrationOnly = false;
let vitestArgs = [];
for (const arg of args) {
  if (arg === "--coverage") coverage = true;
  else if (arg === "--integration-only") integrationOnly = true;
  else vitestArgs.push(arg);
}

function run(command, commandArgs, env = process.env) {
  return spawnSync(command, commandArgs, {
    cwd: root,
    env,
    stdio: "inherit",
  });
}

function runNode(script, scriptArgs, env) {
  return run(process.execPath, [path.join(root, script), ...scriptArgs], env);
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("Unable to allocate a local port"));
        return;
      }
      const { port } = address;
      server.close(() => resolve(port));
    });
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function assertTestDatabase(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("TEST_DATABASE_URL is not a valid URL");
  }
  const database = parsed.pathname.replace(/^\//, "");
  if (!database.endsWith("_test")) {
    throw new Error(
      `Refusing to run tests against "${database}". The test database name must end with "_test".`,
    );
  }
}

async function waitForDatabase(containerName, env, logLines) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const probe = spawnSync(
      "docker",
      ["exec", containerName, "pg_isready", "-U", "postgres", "-d", "chuheng_test"],
      { env, stdio: "ignore" },
    );
    if (probe.status === 0) return;
    if (attempt === 20) {
      const inspect = spawnSync("docker", ["logs", containerName], {
        env,
        encoding: "utf8",
      });
      logLines.push(`\n[docker logs]\n${inspect.stdout ?? ""}${inspect.stderr ?? ""}`);
    }
    await sleep(500);
  }
  throw new Error(
    `PostgreSQL test container did not become ready.\n${logLines.join("")}`,
  );
}

async function main() {
  let databaseUrl = process.env.TEST_DATABASE_URL;
  let containerName = null;
  const applicationEnv = { ...process.env };

  if (databaseUrl) {
    assertTestDatabase(databaseUrl);
    console.log("[test] using TEST_DATABASE_URL");
  } else {
    const port = await getFreePort();
    containerName = `chuheng-test-db-${process.pid}-${randomUUID().slice(0, 8)}`;
    const dockerCommand = spawnSync(
      "docker",
      [
        "run",
        "--rm",
        "-d",
        "--name",
        containerName,
        "-e",
        "POSTGRES_USER=postgres",
        "-e",
        "POSTGRES_PASSWORD=postgres",
        "-e",
        "POSTGRES_DB=chuheng_test",
        "-p",
        `127.0.0.1:${port}:5432`,
        "postgres:16-alpine",
      ],
      { encoding: "utf8" },
    );
    if (dockerCommand.status !== 0) {
      throw new Error(
        "Could not start a disposable PostgreSQL container. Is Docker running?\n" +
          (dockerCommand.stderr || dockerCommand.stdout || ""),
      );
    }
    databaseUrl = `postgresql://postgres:postgres@127.0.0.1:${port}/chuheng_test?schema=public`;
    console.log(`[test] started ${containerName} on port ${port}`);
    const logLines = [];
    await waitForDatabase(containerName, process.env, logLines);
  }

  assertTestDatabase(databaseUrl);
  applicationEnv.DATABASE_URL = databaseUrl;
  applicationEnv.DIRECT_URL = databaseUrl;
  applicationEnv.TEST_DATABASE_URL = databaseUrl;
  applicationEnv.NODE_ENV = "test";

  try {
    console.log("[test] applying committed migrations to test database");
    const migrate = runNode(
      "node_modules/prisma/build/index.js",
      ["migrate", "deploy"],
      applicationEnv,
    );
    if (migrate.status !== 0) {
      throw new Error("prisma migrate deploy failed");
    }

    console.log("[test] running tests");
    const vitestCommand = [
      "run",
      ...(integrationOnly ? ["tests/integration"] : []),
      ...(coverage ? ["--coverage"] : []),
      ...vitestArgs,
    ];
    const result = runNode(
      "node_modules/vitest/vitest.mjs",
      vitestCommand,
      applicationEnv,
    );
    process.exitCode = result.status ?? 1;
  } finally {
    if (containerName) {
      console.log(`[test] removing ${containerName}`);
      spawnSync("docker", ["rm", "-f", containerName], { stdio: "ignore" });
    }
  }
}

main().catch((error) => {
  console.error(`[test] ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
});
