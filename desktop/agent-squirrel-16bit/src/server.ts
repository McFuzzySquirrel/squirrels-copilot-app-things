import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { chmod, mkdir, open, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CompanionStore, validateEvent } from "./model.js";
import { configureIntegration, createBridgeToken } from "./integration.js";

interface BridgeInfo {
  port: number;
  token: string;
}

interface ServerOptions {
  dataDir?: string;
  webRoot?: string;
  pluginFile?: string;
  hookFile?: string;
  powershellHookFile?: string;
  bashNode?: string;
}

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export async function createCompanionServer(options: ServerOptions = {}): Promise<{
  server: Server;
  store: CompanionStore;
  url: string;
  close: () => Promise<void>;
}> {
  const dataDir = options.dataDir ?? join(homedir(), ".agent-squirrel-16bit-desktop");
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  if (process.platform !== "win32") {
    await chmod(dataDir, 0o700);
  }
  const releaseLock = await acquireLock(join(dataDir, "server.lock"));
  let server: Server | undefined;
  try {
    const store = await CompanionStore.load(dataDir);
    let origin = "";
    server = createServer((request, response) => {
      void handleRequest(request, response, {
        origin,
        dataDir,
        store,
        webRoot: options.webRoot ?? join(projectRoot, "dist"),
        pluginFile: options.pluginFile,
        hookFile: options.hookFile,
        powershellHookFile: options.powershellHookFile,
        bashNode: options.bashNode,
      }).catch(error => {
        console.error("Agent Squirrel request failed:", error);
        if (!response.headersSent) sendJson(response, 500, { error: "Internal server error" });
        else response.destroy();
      });
    });
    await new Promise<void>((resolveListen, reject) => {
      server?.once("error", reject);
      server?.listen(0, "127.0.0.1", () => {
        server?.removeListener("error", reject);
        resolveListen();
      });
    });
    const runningServer = server;
    const address = runningServer.address();
    if (!address || typeof address === "string") throw new Error("Cannot determine local server address");
    origin = `http://127.0.0.1:${address.port}`;

    const bridge: BridgeInfo = { port: address.port, token: createBridgeToken() };
    await writePrivateJson(join(dataDir, "bridge.json"), bridge);

    return {
      server: runningServer,
      store,
      url: origin,
      close: async () => {
        try {
          await closeServer(runningServer);
          await rm(join(dataDir, "bridge.json"), { force: true });
        } finally {
          await releaseLock();
        }
      },
    };
  } catch (error) {
    if (server?.listening) await closeServer(server).catch(() => undefined);
    await releaseLock();
    throw new Error(`Cannot start local companion: ${messageOf(error)}`);
  }
}

async function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
  context: {
    origin: string;
    dataDir: string;
    store: CompanionStore;
    webRoot: string;
    pluginFile?: string;
    hookFile?: string;
    powershellHookFile?: string;
    bashNode?: string;
  },
): Promise<void> {
  addSecurityHeaders(response);
  const expectedHost = context.origin.replace("http://", "");
  if (request.headers.host !== expectedHost) {
    sendJson(response, 403, { error: "Invalid host" });
    return;
  }
  const requestOrigin = request.headers.origin;
  if (requestOrigin && requestOrigin !== context.origin) {
    sendJson(response, 403, { error: "Invalid origin" });
    return;
  }

  const method = request.method ?? "";
  const path = new URL(request.url ?? "/", context.origin).pathname;
  if (method === "GET" && (path === "/" || path === "/index.html")) {
    try {
      const html = await readFile(join(context.webRoot, "index.html"));
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      response.end(html);
    } catch (error) {
      sendJson(response, 500, { error: `Cannot load local UI: ${messageOf(error)}` });
    }
    return;
  }
  if (method === "GET" && path === "/events") {
    streamEvents(response, context.store);
    return;
  }
  if (method === "GET" && path === "/api/settings") {
    sendJson(response, 200, context.store.getSettings());
    return;
  }
  if (method !== "POST") {
    sendJson(response, 404, { error: "Not found" });
    return;
  }

  let body: unknown;
  try {
    body = await readJsonBody(request, path === "/event" ? 4096 : 4096);
  } catch (error) {
    sendJson(response, error instanceof RangeError ? 413 : 400, { error: messageOf(error) });
    return;
  }

  if (path === "/event") {
    const supplied = request.headers["x-squirrel-token"];
    const bridge = await readBridge(join(context.dataDir, "bridge.json"));
    if (requestOrigin || !authorized(supplied, bridge.token)) {
      response.writeHead(403);
      response.end();
      return;
    }
    const event = validateEvent(body);
    if (!event) {
      sendJson(response, 400, { error: "Invalid event" });
      return;
    }
    try {
      await context.store.observe(event);
      response.writeHead(204);
      response.end();
    } catch (error) {
      sendJson(response, 500, { error: messageOf(error) });
    }
    return;
  }

  if (requestOrigin !== context.origin) {
    sendJson(response, 403, { error: "Invalid origin" });
    return;
  }
  if (path === "/api/settings") {
    if (!isRecord(body) || Object.keys(body).length !== 2 || !("key" in body) || !("value" in body)) {
      sendJson(response, 400, { error: "Invalid setting" });
      return;
    }
    try {
      sendJson(response, 200, await context.store.setSetting(body.key, body.value));
    } catch (error) {
      const message = messageOf(error);
      sendJson(response, message === "Invalid setting" ? 400 : 500, { error: message });
    }
    return;
  }
  if (path === "/api/integration") {
    if (!isRecord(body) || Object.keys(body).length !== 2 || !("source" in body) || !("install" in body)) {
      sendJson(response, 400, { error: "Invalid integration request" });
      return;
    }
    try {
      const message = await configureIntegration(body.source, body.install, {
        pluginFile: context.pluginFile,
        hookFile: context.hookFile,
        powershellHookFile: context.powershellHookFile,
        bashNode: context.bashNode,
      });
      sendJson(response, 200, { message });
    } catch (error) {
      sendJson(response, 400, { error: messageOf(error) });
    }
    return;
  }
  sendJson(response, 404, { error: "Not found" });
}

function streamEvents(response: ServerResponse, store: CompanionStore): void {
  response.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
  });
  const send = () => {
    try {
      response.write(`data: ${JSON.stringify({
        ...store.getStatus(),
        connectedSources: store.getConnectedSources(),
      })}\n\n`);
    } catch (error) {
      response.write(`event: error\ndata: ${JSON.stringify({ message: messageOf(error) })}\n\n`);
    }
  };
  send();
  const timer = setInterval(send, 1000);
  response.on("close", () => {
    clearInterval(timer);
  });
}

async function readJsonBody(request: IncomingMessage, maxBytes: number): Promise<unknown> {
  const contentType = request.headers["content-type"]?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") throw new Error("Expected JSON");
  const length = Number(request.headers["content-length"] ?? 0);
  if (length > maxBytes) throw new RangeError("Request body is too large");
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > maxBytes) throw new RangeError("Request body is too large");
    chunks.push(buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new Error("Invalid JSON");
  }
}

async function readBridge(path: string): Promise<BridgeInfo> {
  const value: unknown = JSON.parse(await readFile(path, "utf8"));
  if (
    !isRecord(value) || !Number.isInteger(value.port) || (value.port as number) < 1
    || (value.port as number) > 65535 || typeof value.token !== "string"
    || value.token.length !== 64
  ) throw new Error("Invalid bridge information");
  return { port: value.port as number, token: value.token };
}

function authorized(value: string | string[] | undefined, expected: string): boolean {
  if (typeof value !== "string") return false;
  const actualBytes = Buffer.from(value);
  const expectedBytes = Buffer.from(expected);
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes);
}

async function writePrivateJson(path: string, value: unknown): Promise<void> {
  const temporary = `${path}.${randomBytes(8).toString("hex")}.tmp`;
  await writeFile(temporary, JSON.stringify(value), { mode: 0o600, flag: "wx" });
  try {
    await rename(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

function addSecurityHeaders(response: ServerResponse): void {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'");
}

function sendJson(response: ServerResponse, status: number, value: unknown): void {
  if (response.headersSent) return;
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolveClose, reject) => {
    server.close(error => error ? reject(error) : resolveClose());
    server.closeAllConnections();
  });
}

async function acquireLock(path: string): Promise<() => Promise<void>> {
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      const file = await open(path, "wx", 0o600);
      try {
        await file.writeFile(String(process.pid));
        await file.sync();
      } catch (error) {
        await file.close();
        await rm(path, { force: true });
        throw error;
      } finally {
        await file.close().catch(() => undefined);
      }
      return async () => {
        const owner = await readFile(path, "utf8").catch(() => "");
        if (owner === String(process.pid)) await rm(path, { force: true });
      };
    } catch (error) {
      if (!isCode(error, "EEXIST")) throw error;
      const ownerText = await readFile(path, "utf8").catch(() => "");
      const owner = Number(ownerText);
      if (Number.isSafeInteger(owner) && owner > 0) {
        if (isProcessRunning(owner)) throw new Error(`The local companion is already running (PID ${owner}).`);
        await rm(path, { force: true });
        continue;
      }
      await new Promise(resolveWait => setTimeout(resolveWait, 50));
    }
  }
  throw new Error(`Cannot acquire local companion lock at ${path}; inspect and remove it if no companion is running.`);
}

function isProcessRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return isCode(error, "EPERM");
  }
}

function isCode(error: unknown, code: string): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && error.code === code;
}

async function main(): Promise<void> {
  const app = await createCompanionServer();
  console.log(`Agent Squirrel is running locally at ${app.url}\nKeep this terminal open while using the companion.`);
  const shutdown = () => {
    void app.close().then(() => process.exit(0), error => {
      console.error("Could not stop local server cleanly:", error);
      process.exit(1);
    });
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch(error => {
    console.error("Cannot start Agent Squirrel:", error);
    process.exitCode = 1;
  });
}
