import { test } from "node:test";
import { strict as assert } from "node:assert";
import { Activity } from "./activity.mjs";

test("tracks observed activity and completed work", () => {
    const activity = new Activity();
    assert.equal(activity.status().activity, "idle");
    activity.handle({ type: "user.message" });
    assert.equal(activity.status().activity, "thinking");
    activity.handle({ type: "tool.execution_start", data: { toolCallId: "a", toolName: "rg" } });
    assert.equal(activity.status().activity, "searching");
    activity.handle({ type: "tool.execution_complete", data: { toolCallId: "a", success: true } });
    assert.equal(activity.status().activity, "thinking");
    activity.handle({ type: "session.idle", data: {} });
    assert.equal(activity.status().activity, "done");
});

test("handles overlapping tools and failures without exposing arguments", () => {
    const activity = new Activity();
    activity.handle({ type: "tool.execution_start", data: { toolCallId: "a", toolName: "view" } });
    activity.handle({ type: "tool.execution_start", data: { toolCallId: "b", toolName: "bash", arguments: { command: "npm test secret" } } });
    assert.deepEqual(activity.status(), { activity: "testing", label: "Checking the work", activeTools: 2, activeSubagents: 0 });
    activity.handle({ type: "tool.execution_complete", data: { toolCallId: "b", success: false } });
    assert.equal(activity.status().activity, "reading");
    activity.handle({ type: "tool.execution_complete", data: { toolCallId: "a", success: false } });
    assert.equal(activity.status().activity, "error");
    activity.handle({ type: "session.idle", data: {} });
    assert.equal(activity.status().activity, "done");
    activity.handle({ type: "user.message" });
    activity.handle({ type: "session.idle", data: { aborted: true } });
    assert.equal(activity.status().activity, "idle");
});

test("recovers from tool errors but retains unrecovered session errors", () => {
    const activity = new Activity();
    activity.handle({ type: "tool.execution_start", data: { toolCallId: "a", toolName: "view" } });
    activity.handle({ type: "tool.execution_complete", data: { toolCallId: "a", success: false } });
    assert.equal(activity.status().activity, "error");
    activity.handle({ type: "assistant.turn_start" });
    assert.equal(activity.status().activity, "thinking");
    activity.handle({ type: "session.error" });
    activity.handle({ type: "session.idle", data: {} });
    assert.equal(activity.status().activity, "error");
    activity.handle({ type: "user.message" });
    activity.handle({ type: "session.idle", data: {} });
    assert.equal(activity.status().activity, "done");
});

test("shows pending permissions until all have been resolved", () => {
    const activity = new Activity();
    activity.handle({ type: "tool.execution_start", data: { toolCallId: "a", toolName: "bash", arguments: { command: "npm test" } } });
    activity.handle({ type: "permission.requested", data: { requestId: "p1" } });
    activity.handle({ type: "permission.requested", data: { requestId: "p2" } });
    activity.handle({ type: "tool.execution_start", data: { toolCallId: "b", toolName: "view" } });
    assert.deepEqual(activity.status(), { activity: "waiting", label: "Waiting for permission", activeTools: 2, activeSubagents: 0 });
    activity.handle({ type: "permission.completed", data: { requestId: "p1" } });
    assert.equal(activity.status().activity, "waiting");
    activity.handle({ type: "permission.completed", data: { requestId: "p2" } });
    assert.equal(activity.status().activity, "reading");
    activity.handle({ type: "permission.requested", data: { requestId: "p3", resolvedByHook: true } });
    assert.equal(activity.status().activity, "reading");
    activity.handle({ type: "permission.requested", data: { requestId: "p4" } });
    activity.handle({ type: "session.idle", data: { aborted: true } });
    assert.equal(activity.status().activity, "idle");
});

test("tracks concurrent subagent runs until completion, failure or cancellation", () => {
    const activity = new Activity();
    const event = (type, toolCallId, extra = {}) => ({ type, data: { toolCallId, ...extra } });
    activity.handle(event("subagent.started", "a"));
    activity.handle(event("subagent.started", "b"));
    activity.handle(event("subagent.started", "a"));
    assert.equal(activity.status().activeSubagents, 2);
    activity.handle({ type: "session.idle", data: {} });
    assert.equal(activity.status().activeSubagents, 2);
    activity.handle(event("subagent.completed", "a", { cancelled: true }));
    activity.handle(event("subagent.failed", "unknown"));
    assert.equal(activity.status().activeSubagents, 1);
    activity.handle({ ...event("subagent.started", "replayed"), checkpoint: true });
    assert.equal(activity.status().activeSubagents, 1);
    activity.handle(event("subagent.failed", "b"));
    assert.equal(activity.status().activeSubagents, 0);
    activity.handle(event("subagent.started", "a"));
    assert.equal(activity.status().activeSubagents, 1);
    activity.handle(event("subagent.completed", "a"));
    assert.equal(activity.status().activeSubagents, 0);
});
