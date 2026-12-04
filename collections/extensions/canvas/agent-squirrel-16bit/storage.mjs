import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { automaticTheme, validBirthday } from "./seasons.mjs";

const themes = ["auto", "classic", "christmas", "halloween", "easter", "newyear", "valentines", "pride", "birthday"];
const validBackground = value => typeof value === "string" && (value === "" || /^#[0-9a-f]{6}$/i.test(value));

function readJson(path, fallback) {
    try {
        return JSON.parse(readFileSync(path, "utf8"));
    } catch (error) {
        if (error.code === "ENOENT") return fallback;
        throw error;
    }
}

function writeJson(path, value) {
    mkdirSync(dirname(path), { recursive: true });
    const temporary = `${path}.${randomUUID()}.tmp`;
    writeFileSync(temporary, JSON.stringify(value), { mode: 0o600 });
    renameSync(temporary, path);
}

export class Storage {
    constructor(globalPath, sessionPath) {
        this.globalPath = globalPath;
        this.sessionFile = join(sessionPath, "agent-squirrel-16bit", "acorns.json");
    }

    settings() {
        const speed = readJson(join(this.globalPath, "speed.json"), "normal");
        const showLegend = readJson(join(this.globalPath, "show-legend.json"), true);
        const theme = readJson(join(this.globalPath, "theme.json"), "auto");
        const birthday = readJson(join(this.globalPath, "birthday.json"), "");
        const background = readJson(join(this.globalPath, "background.json"), "");
        if (!["slow", "normal", "fast", "off"].includes(speed) || typeof showLegend !== "boolean" || !themes.includes(theme) || !validBirthday(birthday) || !validBackground(background)) {
            throw new Error("Invalid saved Agent Squirrel settings");
        }
        return { speed, showLegend, theme, birthday, background, activeTheme: theme === "auto" ? automaticTheme(new Date(), birthday) : theme };
    }

    setSetting(key, value) {
        if (key === "speed" && ["slow", "normal", "fast", "off"].includes(value)) {
            writeJson(join(this.globalPath, "speed.json"), value);
        } else if (key === "showLegend" && typeof value === "boolean") {
            writeJson(join(this.globalPath, "show-legend.json"), value);
        } else if (key === "theme" && themes.includes(value)) {
            writeJson(join(this.globalPath, "theme.json"), value);
        } else if (key === "birthday" && validBirthday(value)) {
            writeJson(join(this.globalPath, "birthday.json"), value);
        } else if (key === "background" && validBackground(value)) {
            writeJson(join(this.globalPath, "background.json"), value);
        } else {
            throw new TypeError("Invalid Agent Squirrel setting");
        }
        return this.settings();
    }

    collection() {
        const value = readJson(this.sessionFile, { acorns: 0, pending: false });
        if (!Number.isSafeInteger(value.acorns) || value.acorns < 0 || typeof value.pending !== "boolean") {
            throw new Error("Invalid saved Agent Squirrel collection");
        }
        return value;
    }

    observe(event) {
        if (event.agentId || event.checkpoint) return;
        const collection = this.collection();
        if (event.type === "user.message" || event.type === "assistant.turn_start") {
            if (!collection.pending) writeJson(this.sessionFile, { ...collection, pending: true });
        } else if (event.type === "session.idle" && event.data.mode !== "autopilot") {
            if (collection.pending) {
                writeJson(this.sessionFile, {
                    acorns: collection.acorns + (event.data.aborted ? 0 : 1),
                    pending: false,
                });
            }
        } else if (event.type === "session.autopilot_stopped" && collection.pending) {
            writeJson(this.sessionFile, {
                acorns: collection.acorns + (event.data.reason === "task_complete" ? 1 : 0),
                pending: false,
            });
        }
    }
}
