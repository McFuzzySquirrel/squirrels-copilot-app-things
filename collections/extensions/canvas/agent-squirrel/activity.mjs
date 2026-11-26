const labels = {
    idle: "Waiting for a task",
    thinking: "Thinking things through",
    searching: "Looking for clues",
    reading: "Reading up",
    writing: "Making changes",
    testing: "Checking the work",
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
    #state = "idle";
    #failed = false;

    status() {
        return { activity: this.#state, label: labels[this.#state] };
    }

    handle(event) {
        switch (event.type) {
            case "user.message":
                this.#failed = false;
                this.#state = "thinking";
                break;
            case "assistant.turn_start":
                if (!this.#active.size) this.#state = "thinking";
                break;
            case "tool.execution_start":
                this.#active.set(event.data.toolCallId, classify(event.data));
                this.#state = classify(event.data);
                break;
            case "tool.execution_complete":
                if (!this.#active.has(event.data.toolCallId)) break;
                this.#active.delete(event.data.toolCallId);
                this.#failed = !event.data.success;
                this.#state = this.#active.size
                    ? Array.from(this.#active.values()).at(-1)
                    : this.#failed ? "error" : "thinking";
                break;
            case "session.error":
                this.#failed = true;
                this.#state = "error";
                break;
            case "session.idle":
                this.#active.clear();
                this.#state = event.data.aborted ? "idle" : this.#failed ? "error" : "done";
                break;
        }
    }
}
