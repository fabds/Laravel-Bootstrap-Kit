import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPlan } from "./planner.js";
import { formatPlan, runPlan } from "./runner.js";
import { catalogPayload, readJson, sendJson } from "./http.js";

const currentDirectory = fileURLToPath(new URL(".", import.meta.url));
const publicDirectory = resolve(currentDirectory, "../public");

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml"
};

export async function startGuiServer(options = {}) {
  const requestedPort = Number(options.port ?? 4321);

  const server = createServer(async (request, response) => {
    try {
      await handleRequest(request, response);
    } catch (error) {
      sendJson(response, 500, { error: error instanceof Error ? error.message : String(error) });
    }
  });

  await new Promise((resolvePromise, reject) => {
    server.once("error", reject);
    server.listen(requestedPort, "127.0.0.1", () => resolvePromise());
  });

  const address = server.address();
  return {
    server,
    port: typeof address === "object" && address ? address.port : requestedPort
  };
}

async function handleRequest(request, response) {
  const url = new URL(request.url ?? "/", "http://localhost");

  if (request.method === "GET" && url.pathname === "/api/catalog") {
    sendJson(response, 200, catalogPayload());
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/plan") {
    const body = await readJson(request);
    const plan = buildPlan(body);
    sendJson(response, 200, { ...plan, formatted: formatPlan(plan) });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/run") {
    const body = await readJson(request);
    if (body.confirm !== true) {
      sendJson(response, 400, { error: "Run requests require confirm: true." });
      return;
    }
    const plan = buildPlan(body.config ?? body);
    const log = await runPlan(plan, { startAt: body.startAt });
    sendJson(response, 200, { ok: true, log });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/run-stream") {
    const body = await readJson(request);
    if (body.confirm !== true) {
      sendJson(response, 400, { error: "Run requests require confirm: true." });
      return;
    }

    const plan = buildPlan(body.config ?? body);
    response.writeHead(200, {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-cache",
      "x-content-type-options": "nosniff"
    });

    let sentError = false;
    const sendEvent = (event) => {
      if (event.type === "error" || event.type === "fatal") sentError = true;
      response.write(`${JSON.stringify(event)}\n`);
    };

    try {
      await runPlan(plan, { onLog: sendEvent, startAt: body.startAt });
    } catch (error) {
      if (!sentError) {
        sendEvent({ type: "fatal", error: error instanceof Error ? error.message : String(error) });
      }
    } finally {
      response.end();
    }
    return;
  }

  if (request.method === "GET") {
    await serveStatic(url.pathname, response);
    return;
  }

  sendJson(response, 405, { error: "Method not allowed" });
}

async function serveStatic(pathname, response) {
  const safePath = pathname === "/" ? "/index.html" : pathname;
  const target = resolve(join(publicDirectory, safePath));

  if (!target.startsWith(publicDirectory)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  try {
    const content = await readFile(target);
    response.writeHead(200, {
      "content-type": mimeTypes[extname(target)] ?? "application/octet-stream"
    });
    response.end(content);
  } catch {
    response.writeHead(404);
    response.end("Not found");
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const portArg = process.argv.find((arg) => arg.startsWith("--port="));
  const port = portArg ? Number(portArg.split("=")[1]) : 4321;
  const instance = await startGuiServer({ port });
  console.log(`Laravel Kit GUI running at http://localhost:${instance.port}`);
}
