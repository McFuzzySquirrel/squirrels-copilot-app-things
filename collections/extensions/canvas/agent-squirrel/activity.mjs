const labels = {
    idle: "Waiting for a task",
    thinking: "Thinking things through",
    searching: "Looking for clues",
    reading: "Reading up",
    writing: "Making changes",
    testing: "Checking the work",
    waiting: "Waiting for permission",
    working: "Hard at work",
    error: "Something needs attention",
    done: "All done!",
};

function classify(data) {
    const name = (data.toolName ?? "").toLowerCase();
    const command = typeof data.arguments?.command === "string" ? data.arguments.command : "";
    if (/\b(test|vitest|jest|pytest|rspec|typecheck|lint)\b/i.test(command)) return "testing";
    if (/search|grep|glob|codegraph|(^|[._-])rg$/.test(name)) return "searching";
    if (/edit|patch|write|create_file/.test(name)) return "writing";
    if (/view|read|get_file/.test(name)) return "reading";
    return "working";
}

export class Activity {
    #active = new Map();
    #permissions = new Set();
    #subagents = new Set();
    #state = "idle";
    #sessionError = false;

    status() {
        const activity = this.#permissions.size ? "waiting" : this.#state;
        return { activity, label: labels[activity], activeTools: this.#active.size, activeSubagents: this.#subagents.size };
    }

    handle(event) {
        if (event.checkpoint) return;
        switch (event.type) {
            case "subagent.started":
                this.#subagents.add(event.data.toolCallId);
                break;
            case "subagent.completed":
            case "subagent.failed":
                this.#subagents.delete(event.data.toolCallId);
                break;
            case "user.message":
                if (event.agentId) break;
                this.#sessionError = false;
                if (!this.#active.size) this.#state = "thinking";
                break;
            case "assistant.turn_start":
                if (event.agentId) break;
                this.#sessionError = false;
                if (!this.#active.size) this.#state = "thinking";
                break;
            case "tool.execution_start":
                this.#active.set(event.data.toolCallId, classify(event.data));
                this.#state = classify(event.data);
                break;
            case "tool.execution_complete":
                if (!this.#active.has(event.data.toolCallId)) break;
                this.#active.delete(event.data.toolCallId);
                this.#state = this.#active.size
                    ? Array.from(this.#active.values()).at(-1)
                    : !event.data.success ? "error" : "thinking";
                break;
            case "permission.requested":
                if (!event.data.resolvedByHook) this.#permissions.add(event.data.requestId);
                break;
            case "permission.completed":
                this.#permissions.delete(event.data.requestId);
                break;
            case "session.error":
                if (event.agentId) break;
                this.#sessionError = true;
                this.#state = "error";
                break;
            case "session.idle":
                this.#active.clear();
                this.#permissions.clear();
                this.#state = event.data.aborted ? "idle" : this.#sessionError ? "error" : "done";
                break;
        }
    }
}
