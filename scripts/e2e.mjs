#!/usr/bin/env node
/**
 * End-to-end runner.
 *
 * Provisions a real PostgreSQL database (or uses TEST_DATABASE_URL), applies
 * migrations, seeds the public demo fixtures, builds the production app, starts
 * it on a free local port, runs Playwright, then cleans everything up.
 */
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import net from "node:net";
import path from "node:path";
import process from "node:process";

const root = path.resolve(import.meta.dirname, "..");
const isWindows = process.platform === "win32";

function runNode(script, args, env) {
  return spawnSync(process.execPath, [path.join(root, script), ...args], {
    cwd: root,
    env,
    stdio: "inherit",
  });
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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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
      `Refusing to run E2E against "${database}". The test database name must end with "_test".`,
    );
  }
}

async function provisionDatabase() {
  const externalUrl = process.env.TEST_DATABASE_URL;
  if (externalUrl) {
    assertTestDatabase(externalUrl);
    return {
      url: externalUrl,
      stop: async () => {},
    };
  }

  const port = await getFreePort();
  const containerName = `chuheng-e2e-db-${process.pid}-${randomUUID().slice(0, 8)}`;
  const dockerRun = spawnSync(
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
      "-c",
      "max_connections=100",
    ],
    { encoding: "utf8" },
  );
  if (dockerRun.status !== 0) {
    throw new Error(
      "Could not start a disposable PostgreSQL container. Is Docker running?\n" +
        (dockerRun.stderr || dockerRun.stdout || ""),
    );
  }

  for (let attempt = 0; attempt < 120; attempt += 1) {
    const probe = spawnSync(
      "docker",
      ["exec", containerName, "pg_isready", "-U", "postgres", "-d", "chuheng_test"],
      { stdio: "ignore" },
    );
    if (probe.status === 0) break;
    if (attempt === 119) {
      spawnSync("docker", ["rm", "-f", containerName], { stdio: "ignore" });
      throw new Error("PostgreSQL E2E container did not become ready");
    }
    await sleep(500);
  }

  return {
    url: `postgresql://postgres:postgres@127.0.0.1:${port}/chuheng_test?schema=public`,
    stop: async () => {
      spawnSync("docker", ["rm", "-f", containerName], { stdio: "ignore" });
    },
  };
}

async function waitForServer(url, serverProcess) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (serverProcess.exitCode !== null) {
      throw new Error(`Next.js server exited early with code ${serverProcess.exitCode}`);
    }
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(1500),
      });
      if (response.ok) return;
    } catch {
      // Keep polling until the server accepts requests.
    }
    await sleep(500);
  }
  throw new Error("Next.js E2E server did not become ready");
}

async function main() {
  const database = await provisionDatabase();
  let serverProcess = null;
  try {
    const appPort = await getFreePort();
    const baseUrl = `http://127.0.0.1:${appPort}`;
    const env = {
      ...process.env,
      DATABASE_URL: database.url,
      DIRECT_URL: database.url,
      TEST_DATABASE_URL: database.url,
      APP_ORIGIN: baseUrl,
      COOKIE_SECURE: "false",
      NODE_ENV: "production",
      E2E_BASE_URL: baseUrl,
    };

    console.log("[e2e] applying migrations");
    const migrated = runNode(
      "node_modules/prisma/build/index.js",
      ["migrate", "deploy"],
      env,
    );
    if (migrated.status !== 0) throw new Error("prisma migrate deploy failed");

    console.log("[e2e] seeding demo fixtures");
    const seeded = runNode(
      "node_modules/tsx/dist/cli.mjs",
      ["prisma/seed-demo.ts"],
      env,
    );
    if (seeded.status !== 0) throw new Error("demo seed failed");

    console.log("[e2e] building production app");
    const built = runNode(
      "node_modules/next/dist/bin/next",
      ["build"],
      env,
    );
    if (built.status !== 0) throw new Error("next build failed");

    console.log(`[e2e] starting app at ${baseUrl}`);
    serverProcess = spawn(
      process.execPath,
      [
        path.join(root, "node_modules/next/dist/bin/next"),
        "start",
        "-H",
        "127.0.0.1",
        "-p",
        String(appPort),
      ],
      {
        cwd: root,
        env,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    serverProcess.stdout.on("data", (chunk) => {
      process.stdout.write(`[next] ${chunk}`);
    });
    serverProcess.stderr.on("data", (chunk) => {
      process.stderr.write(`[next:err] ${chunk}`);
    });
    await waitForServer(baseUrl, serverProcess);

    console.log("[e2e] running Playwright");
    const playwright = runNode(
      "node_modules/@playwright/test/cli.js",
      ["test"],
      env,
    );
    process.exitCode = playwright.status ?? 1;
  } finally {
    if (serverProcess) {
      console.log("[e2e] stopping app server");
      serverProcess.kill();
      if (isWindows) {
        spawnSync(
          "taskkill",
          ["/PID", String(serverProcess.pid), "/T", "/F"],
          { stdio: "ignore" },
        );
      }
    }
    await database.stop();
  }
}

main().catch((error) => {
  console.error(`[e2e] ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
});
