import { test } from "node:test";
import assert from "node:assert/strict";
import { ActivityModel, connectActivity } from "./activity.mjs";
import { startActivityServer } from "./server.mjs";

let sequence = 0;
const event = (type, data = {}, agentId) => ({
    id: `e${++sequence}`, type, data, agentId, timestamp: new Date().toISOString(),
});

test("tracks dispatched agent work, tool attribution, messages and completion without inventing task ownership", () => {
    const model = new ActivityModel("session", "C:\\project");
    model.ingest(event("tool.execution_start", {
        toolCallId: "spawn", toolName: "task", arguments: { prompt: "Implement the feature" },
    }));
    model.ingest(event("subagent.started", {
        toolCallId: "spawn", agentDisplayName: "Builder", executionMode: "background",
    }, "worker"));
    model.ingest(event("tool.execution_start", { toolCallId: "read", toolName: "view" }, "worker"));
    model.ingest(event("tool.execution_complete", { toolCallId: "read", success: true }));
    model.ingest(event("assistant.message", { content: "Built the feature" }, "worker"));
    model.ingest(event("subagent.completed", { toolCallId: "spawn", durationMs: 2000 }, "worker"));
    const run = model.snapshot().agents.find(a => a.name === "Builder");
    assert.equal(run.status, "completed");
    assert.equal(run.task, "Implement the feature");
    assert.equal(run.finishedTools, 1);
    assert.equal(run.result, "Built the feature");
    assert.equal(run.parentId, "main");
    assert.deepEqual(model.tasks, []);
});

test("distinguishes waiting, failed tools, cancelled runs and failed runs", () => {
    const model = new ActivityModel("s");
    model.ingest(event("tool.execution_start", { toolCallId: "q", toolName: "functions.ask_user" }));
    assert.equal(model.agent("main").status, "waiting");
    model.ingest(event("tool.execution_complete", { toolCallId: "q", success: false }));
    assert.equal(model.agent("main").status, "working");
    assert.equal(model.agent("main").failedTools, 1);
    model.ingest(event("subagent.started", { toolCallId: "a" }, "a"));
    model.ingest(event("subagent.completed", { toolCallId: "a", cancelled: true }, "a"));
    model.ingest(event("subagent.started", { toolCallId: "b" }, "b"));
    model.ingest(event("subagent.failed", { toolCallId: "b", error: "Failure" }, "b"));
    assert.equal(model.agent("a").status, "cancelled");
    assert.equal(model.agent("b").status, "failed");
});

test("deduplicates replayed events and bounds the visible timeline", () => {
    const model = new ActivityModel("s");
    const first = event("tool.execution_start", { toolCallId: "one", toolName: "view" });
    model.ingest(first);
    model.ingest(first);
    assert.equal(model.agent("main").tools, 1);
    for (let i = 0; i < 250; i++) model.ingest(event("assistant.message", { content: `<script>${i}</script>` }));
    assert.equal(model.events.length, 200);
    assert.equal(model.agent("main").result, "<script>249</script>");
});

test("replays every history page, deduplicates concurrent live events and refreshes todos", async () => {
    let listener;
    let reads = 0;
    const start = event("assistant.turn_start");
    const complete = event("session.idle");
    const model = new ActivityModel("s");
    const connection = connectActivity({
        on(handler) { listener = handler; return () => { listener = null; }; },
        rpc: {
            eventLog: { async read() {
                reads++;
                if (reads === 1) {
                    listener(start);
                    return { events: [start], cursor: "next", hasMore: true, cursorStatus: "ok" };
                }
                return { events: [complete], cursor: "end", hasMore: false, cursorStatus: "ok" };
            } },
            plan: { async readSqlTodosWithDependencies() {
                return { rows: [{ id: "task", title: "Work", status: "done" }], dependencies: [] };
            } },
        },
    }, model);
    await connection.ready;
    assert.equal(reads, 2);
    assert.equal(model.agent("main").status, "idle");
    assert.equal(model.tasks[0].status, "done");
    assert.equal(model.loading, false);
    connection.close();
    assert.equal(listener, null);
});

test("surfaces history and task failures without disabling live observation", async () => {
    let listener;
    const model = new ActivityModel("s");
    const connection = connectActivity({
        on(handler) { listener = handler; return () => {}; },
        rpc: {
            eventLog: { async read() { throw new Error("History denied"); } },
            plan: { async readSqlTodosWithDependencies() { throw new Error("Tasks denied"); } },
        },
    }, model);
    await connection.ready;
    assert.match(model.errors.history, /History denied/);
    assert.match(model.errors.tasks, /Tasks denied/);
    listener(event("assistant.turn_start"));
    assert.equal(model.agent("main").status, "working");
    connection.close();
});

function connectHistory(model, read) {
    let listener;
    const connection = connectActivity({
        on(handler) { listener = handler; return () => {}; },
        rpc: {
            eventLog: { read: options => read(options, e => listener(e)) },
            plan: { async readSqlTodosWithDependencies() { return { rows: [], dependencies: [] }; } },
        },
    }, model);
    return connection;
}

test("history-only running and waiting events cannot establish current activity on reopen", async () => {
    const model = new ActivityModel("s");
    const connection = connectHistory(model, async options => {
        assert.equal(options.includeEphemeral, false);
        return { events: [
            event("assistant.turn_start"),
            event("tool.execution_start", { toolCallId: "read", toolName: "view" }),
            event("tool.execution_complete", { toolCallId: "read", success: true }),
            event("assistant.message", { content: "Finished" }),
            event("subagent.started", { toolCallId: "worker" }, "worker"),
            event("tool.execution_start", { toolCallId: "q", toolName: "ask_user" }, "waiting"),
        ], hasMore: false };
    });
    await connection.ready;
    for (const agent of model.agents.values()) assert.equal(agent.status, "unknown");
    assert.equal(model.agent("main").finishedTools, 1);
    assert.equal(model.agent("main").result, "Finished");
    connection.close();
});

test("live events overlapping history retain status, order and single-count attribution", async () => {
    const model = new ActivityModel("s");
    const old = event("assistant.turn_start");
    const start = event("tool.execution_start", { toolCallId: "live", toolName: "view" });
    const done = event("tool.execution_complete", { toolCallId: "live", success: true });
    const next = event("assistant.turn_start");
    let reads = 0;
    const connection = connectHistory(model, async (_options, emit) => {
        if (++reads === 1) {
            for (const e of [start, done, event("session.idle"), next]) emit(e);
            return { events: [old, start], hasMore: true, cursor: "next" };
        }
        return { events: [done, next], hasMore: false };
    });
    await connection.ready;
    assert.equal(model.agent("main").status, "working");
    assert.equal(model.agent("main").activity, "Thinking");
    assert.equal(model.agent("main").tools, 1);
    assert.equal(model.agent("main").finishedTools, 1);
    connection.close();
});

test("a live event also returned in history establishes current activity", async () => {
    const model = new ActivityModel("s");
    const start = event("assistant.turn_start");
    const connection = connectHistory(model, async (_options, emit) => {
        emit(start);
        return { events: [start], hasMore: false };
    });
    await connection.ready;
    assert.equal(model.agent("main").status, "working");
    connection.close();
});

test("live-only events buffered during replay override historical activity", async () => {
    for (const type of ["assistant.turn_start", "session.idle"]) {
        const model = new ActivityModel("s");
        const connection = connectHistory(model, async (_options, emit) => {
            emit(event(type));
            return { events: [event("assistant.turn_start")], hasMore: false };
        });
        await connection.ready;
        assert.equal(model.agent("main").status, type === "session.idle" ? "idle" : "working");
        connection.close();
    }
});

test("late tool completions preserve terminal and idle status and activity", () => {
    for (const type of ["subagent.completed", "subagent.failed", "session.task_complete", "session.idle", "session.shutdown"]) {
        for (const success of [true, false]) {
            const model = new ActivityModel("s");
            const agentId = type.startsWith("subagent.") ? "worker" : undefined;
            model.ingest(event("tool.execution_start", { toolCallId: "late", toolName: "view" }, agentId));
            model.ingest(event(type, { toolCallId: "worker", error: "Failed" }, agentId));
            const agent = model.agent(agentId || "main");
            const { status, activity } = agent;
            model.ingest(event("tool.execution_complete", { toolCallId: "late", success }));
            assert.equal(agent.status, status, type);
            assert.equal(agent.activity, activity, type);
            assert.equal(agent.finishedTools, 1);
            assert.equal(agent.failedTools, success ? 0 : 1);
        }
    }
});

test("history preserves explicit results and closes unfinished subagents on shutdown", async () => {
    const model = new ActivityModel("s");
    const history = [];
    for (const [id, type] of [
        ["completed", "subagent.completed"], ["failed", "subagent.failed"],
        ["cancelled", "subagent.completed"], ["unfinished", null],
    ]) {
        history.push(event("subagent.started", { toolCallId: id }, id));
        if (type) history.push(event(type, { toolCallId: id, cancelled: id === "cancelled" }, id));
    }
    history.push(event("session.shutdown"));
    const connection = connectHistory(model, async () => ({ events: history, hasMore: false }));
    await connection.ready;
    for (const status of ["completed", "failed", "cancelled"]) assert.equal(model.agent(status).status, status);
    assert.equal(model.agent("unfinished").status, "offline");
    assert.equal(model.agent("main").status, "offline");
    connection.close();
});

test("shutdown closes unfinished subagents without replacing observed terminal results", () => {
    const model = new ActivityModel("s");
    for (const id of ["unfinished", "finished", "failed"]) {
        model.ingest(event("subagent.started", { toolCallId: id }, id));
    }
    model.ingest(event("subagent.completed", { toolCallId: "finished" }, "finished"));
    model.ingest(event("subagent.failed", { toolCallId: "failed", error: "Failed" }, "failed"));
    model.ingest(event("session.shutdown"));
    assert.equal(model.agent("unfinished").status, "offline");
    assert.equal(model.agent("finished").status, "completed");
    assert.equal(model.agent("failed").status, "failed");
});

test("serves only authenticated loopback reads and reflects refresh results", async () => {
    const model = new ActivityModel("actual-session");
    const server = await startActivityServer(model, async () => { model.tasks = [{ id: "real", status: "done" }]; });
    const url = new URL(server.url);
    const request = pathname => new URL(pathname + url.search, url);
    try {
        assert.equal((await fetch(new URL("/state", url))).status, 403);
        assert.equal((await fetch(request("/state"), { headers: { Origin: "https://evil.example" } })).status, 403);
        assert.equal((await fetch(request("/state"), { method: "POST" })).status, 405);
        const page = await fetch(url);
        assert.match(page.headers.get("content-security-policy"), /script-src 'self'/);
        assert.match(await page.text(), /Team Activity/);
        const state = await (await fetch(request("/refresh"))).json();
        assert.equal(state.sessionId, "actual-session");
        assert.equal(state.tasks[0].id, "real");
        assert.equal((await fetch(request("/missing"))).status, 404);
    } finally { await server.close(); }
});
