import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createCanvas, joinSession } from "@microsoft/copilot-sdk/extension";
import { Activity } from "./activity.mjs";

const page = await readFile(new URL("./squirrel.html", import.meta.url));
const activity = new Activity();
const servers = new Map();
const listeners = new Set();

function broadcast() {
    const message = `data: ${JSON.stringify(activity.status())}\n\n`;
    for (const response of listeners) response.write(message);
}

async function startServer() {
    const clients = new Set();
    const server = createServer((request, response) => {
        if (request.method !== "GET") {
            response.writeHead(405, { Allow: "GET" }).end();
        } else if (request.url === "/") {
            response.writeHead(200, {
                "Content-Type": "text/html; charset=utf-8",
                "Cache-Control": "no-store",
                "X-Content-Type-Options": "nosniff",
            });
            response.end(page);
        } else if (request.url === "/events") {
            response.writeHead(200, {
                "Content-Type": "text/event-stream",
                "Cache-Control": "no-cache, no-transform",
                Connection: "keep-alive",
                "X-Content-Type-Options": "nosniff",
            });
            response.write(`data: ${JSON.stringify(activity.status())}\n\n`);
            listeners.add(response);
            clients.add(response);
            response.on("close", () => {
                listeners.delete(response);
                clients.delete(response);
            });
        } else {
            response.writeHead(404).end();
        }
    });
    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing loopback server address");
    return { server, clients, url: `http://127.0.0.1:${address.port}/` };
}

const session = await joinSession({
    canvases: { definitions: [createCanvas({
        id: "agent-squirrel",
        displayName: "Agent Squirrel",
        description: "An animated squirrel reacting to this session's agent activity.",
        inputSchema: { type: "object", properties: {}, additionalProperties: false },
        actions: [{
            name: "get_status",
            description: "Get the squirrel's current activity.",
            inputSchema: { type: "object", properties: {}, additionalProperties: false },
            handler: () => activity.status(),
        }],
        open: async ({ instanceId }) => {
            let entry = servers.get(instanceId);
            if (!entry) {
                entry = await startServer();
                servers.set(instanceId, entry);
            }
            return { title: "Agent Squirrel", url: entry.url };
        },
        onClose: async ({ instanceId }) => {
            const entry = servers.get(instanceId);
            if (!entry) return;
            servers.delete(instanceId);
            for (const client of entry.clients) client.end();
            await new Promise((resolve, reject) => entry.server.close(error => error ? reject(error) : resolve()));
        },
    })] },
});

for (const type of ["user.message", "assistant.turn_start", "tool.execution_start",
    "tool.execution_complete", "session.error", "session.idle"]) {
    session.on(type, event => {
        activity.handle(event);
        broadcast();
    });
}
