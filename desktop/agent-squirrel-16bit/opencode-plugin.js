import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

async function send(session, kind, id, timestamp, tool = "") {
  let bridge;
  try {
    bridge = JSON.parse(await readFile(join(homedir(), ".agent-squirrel-16bit-desktop", "bridge.json"), "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") console.error("Agent Squirrel: cannot read bridge:", error.message);
    return;
  }
  try {
    const response = await fetch(`http://127.0.0.1:${bridge.port}/event`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-squirrel-token": bridge.token },
      body: JSON.stringify({ source: "opencode", session, kind, id, timestamp, tool }),
      signal: AbortSignal.timeout(300),
    });
    if (!response.ok) console.error("Agent Squirrel: bridge rejected an event:", response.status);
  } catch (error) {
    if (error.cause?.code !== "ECONNREFUSED") {
      console.error("Agent Squirrel: cannot deliver OpenCode event:", error.message);
    }
  }
}

export default {
  id: "agent-squirrel-16bit-desktop",
  async server({ client }) {
    const parents = new Map();
    const activeChildren = new Set();
    const queues = new Map();
    function enqueue(session, kind, tool = "") {
      if (!session) return;
      const timestamp = Date.now();
      const id = randomUUID();
      const next = (queues.get(session) ?? Promise.resolve()).then(async () => {
        if (!parents.has(session)) {
          const result = await client.session.get({ path: { id: session } });
          if (!result.data) throw new Error("Cannot identify session");
          parents.set(session, result.data.parentID ?? null);
        }
        const parent = parents.get(session);
        if (!parent) {
          await send(session, kind, id, timestamp, tool);
        } else if (kind === "start" && !activeChildren.has(session)) {
          activeChildren.add(session);
          await send(parent, "subagent_start", id, timestamp);
        } else if (["stop", "failure", "end"].includes(kind) && activeChildren.delete(session)) {
          await send(parent, "subagent_end", id, timestamp);
        }
      }).catch(error => console.error("Agent Squirrel: OpenCode event failed:", error.message));
      queues.set(session, next);
      void next.finally(() => { if (queues.get(session) === next) queues.delete(session); });
    }
    return {
      async event({ event }) {
        const p = event.properties ?? {};
        if (event.type === "session.status" && p.status?.type === "busy") enqueue(p.sessionID, "start");
        else if (event.type === "session.status" && p.status?.type === "idle") enqueue(p.sessionID, "stop");
        else if (event.type === "session.error") enqueue(p.sessionID, "failure");
        else if (event.type === "session.deleted") enqueue(p.info?.id, "end");
      },
      async "tool.execute.before"(input) { enqueue(input.sessionID, "tool_start", input.tool); },
      async "tool.execute.after"(input) { enqueue(input.sessionID, "tool_end", input.tool); },
    };
  },
  setup(ctx) {
    const controller = new AbortController();
    const parents = new Map();
    const activeChildren = new Set();
    const types = {
      "session.execution.started": "start",
      "session.execution.succeeded": "success",
      "session.execution.failed": "failure",
      "session.execution.interrupted": "end",
      "session.deleted": "end",
    };
    void (async () => {
      try {
        for await (const event of ctx.event.subscribe({ signal: controller.signal, types: Object.keys(types) })) {
          const session = event.data?.sessionID;
          if (!session || !event.id || !types[event.type]) continue;
          try {
            if (!parents.has(session)) {
              const info = await ctx.session.get({ sessionID: session });
              parents.set(session, info.parentID ?? null);
            }
            const parent = parents.get(session);
            if (!parent) {
              await send(session, types[event.type], event.id, event.created);
            } else if (event.type === "session.execution.started" && !activeChildren.has(session)) {
              activeChildren.add(session);
              await send(parent, "subagent_start", event.id, event.created);
            } else if (event.type !== "session.execution.started" && activeChildren.delete(session)) {
              await send(parent, "subagent_end", event.id, event.created);
            }
          } catch (error) {
            console.error("Agent Squirrel: cannot identify OpenCode session:", error.message);
          }
          if (event.type === "session.deleted") parents.delete(session);
        }
      } catch (error) {
        if (!controller.signal.aborted) console.error("Agent Squirrel: OpenCode event stream failed:", error);
      }
    })();
    return () => controller.abort();
  },
};
