import { randomBytes } from "node:crypto";
import { chmod, mkdir, open, readFile, rename, unlink } from "node:fs/promises";
import { join } from "node:path";

export interface Settings {
  speed: string;
  showLegend: boolean;
  theme: string;
  birthday: string;
  floating: boolean;
  transparent: boolean;
}

export interface Event {
  source: string;
  session: string;
  kind: string;
  id: string;
  timestamp: number;
  tool: string;
}

interface Session {
  state: string;
  pending: boolean;
  tools: number;
  subagents: number;
  lastTimestamp: number;
  updated: number;
}

export interface Status {
  activity: string;
  label: string;
  activeTools: number;
  activeSubagents: number;
  acorns: number;
}

const speedOptions = ["slow", "normal", "fast", "off"];
const themeOptions = [
  "auto", "classic", "christmas", "halloween", "easter", "newyear",
  "valentines", "pride", "birthday",
];
const eventKinds = [
  "start", "success", "stop", "failure", "end", "tool_start", "tool_end",
  "subagent_start", "subagent_end",
];

export function defaultSettings(): Settings {
  return {
    speed: "normal",
    showLegend: true,
    theme: "auto",
    birthday: "",
    floating: false,
    transparent: false,
  };
}

export function validateBirthday(value: string): boolean {
  if (value === "") return true;
  if (!/^\d{2}-\d{2}$/.test(value)) return false;
  const month = Number(value.slice(0, 2));
  const day = Number(value.slice(3));
  const days = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1];
}

export function validateEvent(value: unknown): Event | undefined {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return;
  const event = value as Record<string, unknown>;
  if (Object.keys(event).some(key => !["source", "session", "kind", "id", "timestamp", "tool"].includes(key))) return;
  if (
    (event.source !== "copilot" && event.source !== "opencode")
    || typeof event.session !== "string" || event.session.length < 1 || Buffer.byteLength(event.session) > 200
    || typeof event.id !== "string" || event.id.length < 1 || Buffer.byteLength(event.id) > 200
    || typeof event.kind !== "string" || !eventKinds.includes(event.kind)
    || !Number.isSafeInteger(event.timestamp) || (event.timestamp as number) < 0
    || (event.tool !== undefined && (typeof event.tool !== "string" || Buffer.byteLength(event.tool) > 100))
  ) return;
  return { ...event, tool: event.tool ?? "" } as Event;
}

export class ActivityModel {
  private readonly sessions = new Map<string, Session>();
  private readonly seen = new Set<string>();

  observe(event: Event): boolean {
    this.expire();
    const eventKey = JSON.stringify([event.source, event.id]);
    if (this.seen.has(eventKey)) return false;
    this.seen.add(eventKey);
    if (this.seen.size > 10_000) this.seen.clear();

    const key = JSON.stringify([event.source, event.session]);
    if (event.kind === "end") {
      const session = this.sessions.get(key);
      if (session && event.timestamp >= session.lastTimestamp) this.sessions.delete(key);
      return false;
    }

    const session = this.sessions.get(key) ?? {
      state: "idle",
      pending: false,
      tools: 0,
      subagents: 0,
      lastTimestamp: 0,
      updated: Date.now(),
    };
    if (event.timestamp < session.lastTimestamp) return false;
    session.lastTimestamp = event.timestamp;
    session.updated = Date.now();
    let earned = false;
    switch (event.kind) {
      case "start":
        session.pending = true;
        session.state = "thinking";
        break;
      case "tool_start": {
        session.tools = Math.min(1000, session.tools + 1);
        const tool = event.tool.toLowerCase();
        session.state = ["grep", "glob", "search", "rg"].some(name => tool.includes(name))
          ? "searching"
          : ["edit", "write", "patch", "create"].some(name => tool.includes(name))
            ? "writing"
            : ["read", "view"].some(name => tool.includes(name)) ? "reading" : "working";
        break;
      }
      case "tool_end":
        if (session.tools > 0) {
          session.tools--;
          session.state = session.tools > 0 ? "working" : "thinking";
        }
        break;
      case "subagent_start":
        session.subagents = Math.min(1000, session.subagents + 1);
        break;
      case "subagent_end":
        session.subagents = Math.max(0, session.subagents - 1);
        break;
      case "success":
        if (session.pending) {
          earned = event.source === "opencode";
          session.pending = false;
          session.state = "done";
          session.tools = 0;
          session.subagents = 0;
        }
        break;
      case "stop":
        session.pending = false;
        if (session.state !== "error") session.state = "done";
        session.tools = 0;
        session.subagents = 0;
        break;
      case "failure":
        session.pending = false;
        session.state = "error";
        session.tools = 0;
        session.subagents = 0;
        break;
    }
    this.sessions.set(key, session);
    return earned;
  }

  status(acorns: number): Status {
    this.expire();
    const priority = ["error", "waiting", "testing", "writing", "searching", "reading", "working", "thinking", "done", "idle"];
    const activity = priority.find(state => [...this.sessions.values()].some(session => session.state === state)) ?? "idle";
    const labels: Record<string, string> = {
      error: "Something needs attention",
      waiting: "Waiting for permission",
      testing: "Checking the work",
      writing: "Making changes",
      searching: "Looking for clues",
      reading: "Reading up",
      working: "Hard at work",
      thinking: "Thinking things through",
      done: "All done!",
      idle: "Waiting for a task",
    };
    const sessions = [...this.sessions.values()];
    return {
      activity,
      label: labels[activity],
      activeTools: sessions.reduce((total, session) => total + session.tools, 0),
      activeSubagents: sessions.reduce((total, session) => total + session.subagents, 0),
      acorns,
    };
  }

  private expire(): void {
    const cutoff = Date.now() - 3_600_000;
    for (const [key, session] of this.sessions) {
      if (session.updated < cutoff) this.sessions.delete(key);
    }
  }
}

interface Saved {
  settings: Settings;
  acorns: number;
}

export class CompanionStore {
  readonly model = new ActivityModel();
  readonly dir: string;
  private readonly connectedSources = new Set<string>();
  private saved: Saved;
  private error: string | undefined;
  private pending = Promise.resolve();

  private constructor(dir: string, saved: Saved) {
    this.dir = dir;
    this.saved = saved;
  }

  static async load(dir: string): Promise<CompanionStore> {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    if (process.platform !== "win32") {
      await chmod(dir, 0o700);
    }
    let saved: Saved;
    try {
      saved = parseSaved(JSON.parse(await readFile(join(dir, "settings.json"), "utf8")));
    } catch (error) {
      if (isCode(error, "ENOENT")) saved = { settings: defaultSettings(), acorns: 0 };
      else if (error instanceof SyntaxError) throw new Error(`Invalid saved settings: ${error.message}`);
      else if (isCode(error, "EACCES")) throw new Error(`Cannot read settings: ${error.message}`);
      else if (error instanceof Error && error.message.startsWith("Invalid saved settings:")) throw error;
      else throw error;
    }
    return new CompanionStore(dir, saved);
  }

  getSettings(): Settings {
    return { ...this.saved.settings };
  }

  getStatus(): Status {
    if (this.error) throw new Error(this.error);
    return this.model.status(this.saved.acorns);
  }

  getConnectedSources(): string[] {
    return [...this.connectedSources];
  }

  setSetting(key: unknown, value: unknown): Promise<Settings> {
    return this.enqueue(async () => {
      const old = { ...this.saved.settings };
      if (key === "speed" && typeof value === "string" && speedOptions.includes(value)) this.saved.settings.speed = value;
      else if (key === "theme" && typeof value === "string" && themeOptions.includes(value)) this.saved.settings.theme = value;
      else if (key === "birthday" && typeof value === "string" && validateBirthday(value)) this.saved.settings.birthday = value;
      else if (key === "showLegend" && typeof value === "boolean") this.saved.settings.showLegend = value;
      else if (key === "floating" && typeof value === "boolean") this.saved.settings.floating = value;
      else if (key === "transparent" && typeof value === "boolean") this.saved.settings.transparent = value;
      else throw new Error("Invalid setting");
      try {
        await this.persist();
      } catch (error) {
        this.saved.settings = old;
        throw new Error(`Could not save setting: ${messageOf(error)}`);
      }
      return this.getSettings();
    });
  }

  observe(event: Event): Promise<void> {
    return this.enqueue(async () => {
      this.connectedSources.add(event.source);
      if (!this.model.observe(event)) return;
      if (this.saved.acorns >= Number.MAX_SAFE_INTEGER) throw new Error("Acorn count overflow");
      this.saved.acorns++;
      try {
        await this.persist();
      } catch (error) {
        this.saved.acorns--;
        this.error = `Could not save acorns: ${messageOf(error)}`;
        throw error;
      }
    });
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.pending.then(operation);
    this.pending = result.then(() => undefined, () => undefined);
    return result;
  }

  private async persist(): Promise<void> {
    const destination = join(this.dir, "settings.json");
    const temporary = join(this.dir, `.settings-${randomBytes(8).toString("hex")}.tmp`);
    const file = await open(temporary, "wx", 0o600);
    try {
      await file.writeFile(JSON.stringify(this.saved));
      await file.sync();
    } catch (error) {
      await file.close();
      await unlink(temporary).catch(() => undefined);
      throw error;
    }
    await file.close();
    try {
      await rename(temporary, destination);
    } catch (error) {
      await unlink(temporary).catch(() => undefined);
      throw error;
    }
  }
}

function parseSaved(value: unknown): Saved {
  if (!isRecord(value) || Object.keys(value).some(key => !["settings", "acorns"].includes(key))) {
    throw new Error("Invalid saved settings: unexpected data shape");
  }
  const settings = value.settings;
  const allowed = ["speed", "showLegend", "theme", "birthday", "floating", "transparent"];
  if (!isRecord(settings) || Object.keys(settings).some(key => !allowed.includes(key))) {
    throw new Error("Invalid saved settings: unexpected settings shape");
  }
  if (
    ("floating" in settings && typeof settings.floating !== "boolean")
    || ("transparent" in settings && typeof settings.transparent !== "boolean")
  ) throw new Error("Invalid saved settings: invalid legacy window settings");
  if (
    typeof settings.speed !== "string" || !speedOptions.includes(settings.speed)
    || typeof settings.theme !== "string" || !themeOptions.includes(settings.theme)
    || typeof settings.birthday !== "string" || !validateBirthday(settings.birthday)
    || typeof settings.showLegend !== "boolean"
    || !Number.isSafeInteger(value.acorns) || (value.acorns as number) < 0
  ) throw new Error("Invalid saved settings: invalid values");
  return {
    settings: {
      speed: settings.speed,
      showLegend: settings.showLegend,
      theme: settings.theme,
      birthday: settings.birthday,
      floating: settings.floating === true,
      transparent: settings.transparent === true,
    },
    acorns: value.acorns as number,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isCode(error: unknown, code: string): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && error.code === code;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
