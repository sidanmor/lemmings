import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeAppSessions, decodeAppTool, createAppSessionReader, connectAppSessions } from "./app-sessions.mjs";
import { ActivityModel } from "./activity.mjs";

const item = (id, fields = {}) => ({ id, name: id, type: "session", ...fields });
const status = (id, fields = {}) => ({ id, activity: { status: "idle" }, ...fields });
const success = data => ({ resultType: "success", textResultForLlm: JSON.stringify(data) });

test("keeps app project/chat children, grandchildren and unrelated families separate", () => {
    const sessions = normalizeAppSessions([
        item("root"),
        item("child", { creator_session_id: "root", coordinating_creator_session_id: "different-coordinator" }),
        item("grandchild", { type: "chat", parent_session_id: "child" }),
        item("other"), item("other-child", { parent_session_id: "other" }),
    ], { sessions: [status("child", { activity: { status: "busy" } })] });
    const child = sessions.find(row => row.id === "child");
    const grandchild = sessions.find(row => row.id === "grandchild");
    assert.equal(child.parentId, "root");
    assert.equal(child.coordinatorId, "different-coordinator");
    assert.equal(child.status, "working");
    assert.equal(grandchild.rootId, "root");
    assert.equal(grandchild.depth, 2);
    assert.equal(sessions.find(row => row.id === "other-child").rootId, "other");
});

test("explicit detachment wins over historical creators and live fallback relationships", () => {
    const rows = normalizeAppSessions([
        item("root"), item("detached", { parent_session_id: null, creator_session_id: "root" }),
    ], { sessions: [status("detached", { parent_session_id: "root" })] });
    assert.equal(rows[1].parentId, null);
    assert.equal(rows[1].rootId, "detached");
    const project = normalizeAppSessions([item("detached", { creator_session_id: null, coordinating_creator_session_id: null })],
        { sessions: [status("detached", { creator_session_id: "old-parent" })] });
    assert.equal(project[0].parentId, null);
});

test("retains missing parent IDs, refuses cycles and does not invent a family", () => {
    const [orphan] = normalizeAppSessions([item("orphan", { creator_session_id: "missing" })], { sessions: [] });
    assert.equal(orphan.parentId, "missing");
    assert.equal(orphan.parentMissing, true);
    assert.equal(orphan.rootId, "orphan");
    assert.throws(() => normalizeAppSessions([item("a", { parent_session_id: "b" }), item("b", { parent_session_id: "a" })],
        { sessions: [] }), /cycle/);
    assert.throws(() => normalizeAppSessions([item("a"), item("a")], { sessions: [] }), /duplicate/);
});

test("uses reported activity, never process existence as completion, and preserves unknowns", () => {
    const rows = normalizeAppSessions([
        item("idle"), item("unobserved"), item("input"), item("plan"), item("trust"), item("error"), item("offline"),
    ], { sessions: [
        status("idle", { is_running: false }),
        { id: "unobserved", is_running: false },
        status("input", { awaiting_user_input: true }),
        status("plan", { awaiting_plan_approval: true }),
        status("trust", { repository_trust: { pending: true } }),
        status("error", { last_error: { message: "Failed request" } }),
        status("offline", { activity: { status: "offline" } }),
    ] });
    assert.deepEqual(rows.map(row => row.status), ["idle", "unknown", "waiting", "waiting", "waiting", "failed", "offline"]);
    assert.match(rows[0].activity, /not necessarily completed/);
    assert.equal(rows[1].isRunning, false);
});

test("decodes native envelopes and fails explicitly for denied or truncated output", () => {
    assert.deepEqual(decodeAppTool({ resultType: "success", structuredContent: [] }), []);
    assert.deepEqual(decodeAppTool({ resultType: "success", textResultForLlm: 'Found 1 item(s):\n[{"id":"a"}]' }), [{ id: "a" }]);
    assert.throws(() => decodeAppTool({ resultType: "denied", textResultForLlm: "Denied" }), error => error.denied === true);
    assert.throws(() => decodeAppTool(success("not session JSON").textResultForLlm), /did not succeed/);
    assert.throws(() => decodeAppTool({ resultType: "success", textResultForLlm: "Output too large to read at once" }), /unreadable or truncated/);
});

test("uses only the two registered read-only app tools with distinguishable observer IDs", async () => {
    const calls = [];
    const read = createAppSessionReader({ rpc: { tools: {
        async getCurrentMetadata() { return { tools: [
            { name: "functions.list_sessions_and_chats" }, { name: "functions.get_sessions_status" },
            { name: "create_session" },
        ] }; },
        async execute(args) {
            calls.push(args);
            return args.name.endsWith("list_sessions_and_chats") ? success([item("root")]) : success({ sessions: [status("root")] });
        },
    } } });
    const rows = await read();
    assert.equal(rows.length, 1);
    assert.equal(calls.length, 2);
    for (const call of calls) {
        assert.match(call.name, /list_sessions_and_chats|get_sessions_status/);
        assert.deepEqual(call.arguments, {});
        assert.match(call.toolCallId, /^team-activity-app:/);
    }
});

test("unavailable or ambiguous tools never execute a guessed replacement", async () => {
    let executed = false;
    for (const tools of [
        [],
        [{ name: "a.get_sessions_status" }, { name: "b.get_sessions_status" }, { name: "list_sessions_and_chats" }],
    ]) {
        const read = createAppSessionReader({ rpc: { tools: {
            async getCurrentMetadata() { return { tools }; },
            execute() { executed = true; },
        } } });
        await assert.rejects(read());
    }
    assert.equal(executed, false);
});

test("refreshes with a single in-flight read, marks failures stale, and recovers", async () => {
    const model = new ActivityModel("s");
    const scheduled = [];
    let mode = "pending";
    let resolve;
    let reads = 0;
    const connection = connectAppSessions({}, model, {
        read() {
            reads++;
            if (mode === "pending") return new Promise(done => { resolve = done; });
            if (mode === "failure") throw new Error("Status offline");
            return [item("replacement")];
        },
        schedule(callback, ms) { scheduled.push({ callback, ms }); return 1; }, cancel() {},
        now: () => 1000,
    });
    const same = connection.refresh();
    await Promise.resolve();
    resolve([item("root")]);
    await Promise.all([connection.ready, same]);
    assert.equal(reads, 1);
    assert.equal(scheduled[0].ms, 15000);
    mode = "failure";
    await connection.refresh();
    assert.equal(model.appSessions.stale, true);
    assert.equal(model.appSessions.sessions[0].id, "root");
    assert.match(model.appSessions.error, /Status offline/);
    mode = "success";
    await connection.refresh();
    assert.equal(model.appSessions.stale, false);
    assert.equal(model.appSessions.sessions[0].id, "replacement");
    connection.close();
});

test("missing capability stops polling and a closed observer ignores pending reads", async () => {
    for (const denied of [false, true]) {
        const model = new ActivityModel("s");
        let scheduled = 0;
        const connection = connectAppSessions({}, model, {
            read: async () => { const error = new Error("Not permitted"); error.denied = denied; error.unsupported = !denied; throw error; },
            schedule() { scheduled++; }, cancel() {},
        });
        await connection.ready;
        assert.equal(scheduled, 0);
        assert.match(model.appSessions.error, /Not permitted/);
        connection.close();
    }
    const model = new ActivityModel("s");
    let resolve;
    const connection = connectAppSessions({}, model, {
        read: () => new Promise(done => { resolve = done; }), schedule() {}, cancel() {},
    });
    await Promise.resolve();
    connection.close();
    resolve([item("must-not-appear")]);
    await connection.ready;
    assert.deepEqual(model.appSessions.sessions, []);
});

test("observer polling never counts as coordinator tool work or changes idle state", () => {
    const model = new ActivityModel("s");
    model.ingest({ id: "idle", type: "session.idle", timestamp: "now", data: {} });
    for (const type of ["tool.execution_start", "tool.execution_complete"]) {
        model.ingest({ id: type, type, data: { toolCallId: "team-activity-app:read", toolName: "get_sessions_status", success: true } });
    }
    assert.equal(model.agent("main").status, "idle");
    assert.equal(model.agent("main").tools, 0);
    assert.equal(model.events.length, 1);
});
