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
    assert.deepEqual(activity.status(), { activity: "testing", label: "Checking the work" });
    activity.handle({ type: "tool.execution_complete", data: { toolCallId: "b", success: false } });
    assert.equal(activity.status().activity, "reading");
    activity.handle({ type: "tool.execution_complete", data: { toolCallId: "a", success: false } });
    assert.equal(activity.status().activity, "error");
    activity.handle({ type: "session.idle", data: {} });
    assert.equal(activity.status().activity, "error");
    activity.handle({ type: "user.message" });
    activity.handle({ type: "session.idle", data: { aborted: true } });
    assert.equal(activity.status().activity, "idle");
});
