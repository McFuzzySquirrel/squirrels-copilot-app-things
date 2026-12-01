import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createCanvas, joinSession } from "@microsoft/copilot-sdk/extension";
import { Activity } from "./activity.mjs";
import { startServer } from "./server.mjs";
import { Storage } from "./storage.mjs";

const page = await readFile(new URL("./squirrel.html", import.meta.url), "utf8");
const activity = new Activity();
const servers = new Map();
const listeners = new Set();
let store;

const settingsStore = {
    settings: () => store.settings(),
    setSetting: (key, value) => store.setSetting(key, value),
};

function getStatus() {
    return { ...activity.status(), acorns: store.collection().acorns };
}

function broadcast() {
    const message = `data: ${JSON.stringify(getStatus())}\n\n`;
    for (const response of listeners) response.write(message);
}

const session = await joinSession({
    canvases: { definitions: [createCanvas({
        id: "agent-squirrel-16bit",
        displayName: "Agent Squirrel 16-bit",
        description: "A 16-bit-inspired squirrel reacting to this session's agent activity.",
        inputSchema: { type: "object", properties: {}, additionalProperties: false },
        actions: [{
            name: "get_status",
            description: "Get the squirrel's current activity.",
            inputSchema: { type: "object", properties: {}, additionalProperties: false },
            handler: () => getStatus(),
        }],
        open: async ({ instanceId }) => {
            let entry = servers.get(instanceId);
            if (!entry) {
                entry = await startServer(page, settingsStore, getStatus, listeners);
                servers.set(instanceId, entry);
            }
            return { title: "Agent Squirrel 16-bit", url: entry.url };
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

const copilotHome = process.env.COPILOT_HOME || join(homedir(), ".copilot");
if (!/^[a-zA-Z0-9._-]+$/.test(session.sessionId)) throw new Error("Invalid session ID");
const workspace = session.workspacePath || join(copilotHome, "session-state", session.sessionId);
store = new Storage(join(copilotHome, "extensions", "agent-squirrel-16bit", "artifacts"), join(workspace, "files"));

for (const type of ["user.message", "assistant.turn_start", "tool.execution_start",
    "tool.execution_complete", "permission.requested", "permission.completed",
    "session.error", "session.idle", "session.autopilot_stopped",
    "subagent.started", "subagent.completed", "subagent.failed"]) {
    session.on(type, event => {
        try {
            activity.handle(event);
            store.observe(event);
            broadcast();
        } catch (error) {
            console.error("Agent Squirrel activity error:", error);
            void session.log("Agent Squirrel could not save or update its activity.", { level: "error" });
        }
    });
}
