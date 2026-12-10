const relevant = new Set([
    "assistant.turn_start", "assistant.message", "session.idle", "session.error",
    "session.shutdown", "session.task_complete", "subagent.started", "subagent.completed",
    "subagent.failed", "subagent.configured", "tool.execution_start", "tool.execution_complete",
]);
const text = (value, limit = 4000) => typeof value === "string" ? value.slice(0, limit) : "";
const terminal = new Set(["completed", "cancelled", "failed", "offline"]);

export class ActivityModel {
    constructor(sessionId, directory) {
        this.sessionId = sessionId;
        this.directory = directory || "";
        this.agents = new Map();
        this.aliases = new Map();
        this.calls = new Map();
        this.seen = new Set();
        this.events = [];
        this.tasks = [];
        this.dependencies = [];
        this.listeners = new Set();
        this.loading = true;
        this.errors = {};
        this.lastEventAt = null;
        this.agent("main", "Coordinator");
    }

    agent(id, name) {
        if (!this.agents.has(id)) this.agents.set(id, {
            id, name: name || "Agent run", status: "unknown", task: "", activity: "No activity observed",
            parentId: id === "main" ? null : "main", tools: 0, finishedTools: 0, failedTools: 0,
            startedAt: null, updatedAt: null, result: "", model: "", mode: "",
        });
        return this.agents.get(id);
    }

    notify() {
        for (const listener of this.listeners) listener();
    }

    ingest(event, { live = true } = {}) {
        if (!event || !relevant.has(event.type) || this.seen.has(event.id)) return;
        if (event.data?.toolCallId?.startsWith("team-activity-app:")) return;
        this.seen.add(event.id);
        const d = event.data || {};
        const lifecycle = event.type.startsWith("subagent.");
        const rawId = event.agentId || d.agentId;
        let id = rawId ? (this.aliases.get(rawId) || rawId) : "main";
        if (lifecycle && d.toolCallId) {
            id = this.aliases.get(d.toolCallId) || (rawId && this.aliases.get(rawId)) || d.toolCallId;
            this.aliases.set(d.toolCallId, id);
            if (rawId) this.aliases.set(rawId, id);
        }
        if (event.type === "tool.execution_complete" && this.calls.has(d.toolCallId)) {
            id = this.calls.get(d.toolCallId).agentId;
        }
        const a = this.agent(id, d.agentDisplayName || d.agentName);
        const at = event.occurredAt || event.timestamp;
        a.updatedAt = at;
        this.lastEventAt = event.timestamp;
        let summary = "";
        let kind = "activity";

        switch (event.type) {
            case "subagent.started": {
                const call = this.calls.get(d.toolCallId);
                a.name = text(d.agentDisplayName || d.agentName) || a.name;
                a.task = text(call?.task || d.agentDescription);
                a.parentId = d.parentId || call?.agentId || "main";
                a.status = "working";
                a.activity = "Agent started";
                a.startedAt = at;
                a.mode = text(d.executionMode);
                a.model = text(d.model);
                summary = "Started: " + (a.task || a.name);
                kind = "dispatch";
                break;
            }
            case "subagent.configured":
                a.model = text(d.model);
                break;
            case "subagent.completed":
                a.status = d.cancelled ? "cancelled" : "completed";
                a.activity = d.cancelled ? "Run cancelled" : "Run completed";
                if (d.totalToolCalls !== undefined) a.tools = d.totalToolCalls;
                if (d.durationMs !== undefined) a.durationMs = d.durationMs;
                summary = a.activity;
                kind = a.status;
                break;
            case "subagent.failed":
                a.status = "failed";
                a.activity = "Run failed";
                a.error = text(d.error);
                summary = a.error || a.activity;
                kind = "failed";
                break;
            case "assistant.turn_start":
                a.status = "working";
                a.activity = "Thinking";
                a.startedAt ||= at;
                break;
            case "tool.execution_start": {
                const name = text(d.toolName, 200);
                const args = d.arguments && typeof d.arguments === "object" ? d.arguments : {};
                const label = text(args.description || args.message || args.title, 240);
                this.calls.set(d.toolCallId, { agentId: id, name, task: text(args.prompt || args.description) });
                a.tools++;
                a.status = /(^|[.:_])(ask_user|exit_plan_mode)$/.test(name) ? "waiting" : "working";
                a.activity = label || name;
                summary = name + (label ? ": " + label : "");
                kind = a.status === "waiting" ? "waiting" : "tool";
                break;
            }
            case "tool.execution_complete": {
                const call = this.calls.get(d.toolCallId);
                a.finishedTools++;
                if (!d.success) a.failedTools++;
                if (!terminal.has(a.status) && a.status !== "idle") {
                    a.status = "working";
                    a.activity = d.success ? "Processing results" : "Tool reported an error";
                }
                summary = (call?.name || "Tool") + (d.success ? " finished" : " failed");
                if (!d.success && d.error?.message) summary += ": " + text(d.error.message, 500);
                kind = d.success ? "tool" : "failed";
                if (this.calls.size > 2000) {
                    // Retain launch metadata long enough to correlate delayed lifecycle events.
                    this.calls.delete(this.calls.keys().next().value);
                }
                break;
            }
            case "assistant.message":
                if (!d.content) break;
                a.result = text(d.content, 8000);
                summary = text(d.content, 500);
                kind = "message";
                break;
            case "session.idle":
                a.status = "idle";
                a.activity = "Ready for the next request";
                summary = "Session idle";
                break;
            case "session.shutdown":
                a.status = "offline";
                a.activity = "Session ended";
                if (id === "main") {
                    for (const agent of this.agents.values()) {
                        if (terminal.has(agent.status)) continue;
                        agent.status = "offline";
                        agent.activity = "Session ended";
                        agent.updatedAt = at;
                    }
                }
                summary = a.activity;
                break;
            case "session.task_complete":
                a.status = "completed";
                a.activity = "Task completed";
                a.result = text(d.summary, 8000) || a.result;
                summary = a.activity;
                kind = "completed";
                break;
            case "session.error":
                a.status = "failed";
                a.activity = "Session error";
                a.error = text(d.message);
                summary = a.error || a.activity;
                kind = "failed";
                break;
        }
        // Durable history cannot establish current activity: session.idle is ephemeral.
        if (!live && (a.status === "working" || a.status === "waiting")) {
            a.status = "unknown";
            a.activity = "Historical activity; current status unobserved";
        }
        if (summary) {
            this.events.push({ id: event.id, agentId: id, at, kind, summary });
            if (this.events.length > 200) this.events.shift();
        }
        this.notify();
    }

    snapshot() {
        return {
            sessionId: this.sessionId, directory: this.directory,
            loading: this.loading, errors: this.errors, lastEventAt: this.lastEventAt,
            agents: [...this.agents.values()], tasks: this.tasks, dependencies: this.dependencies,
            events: this.events, readOnly: true,
            appSessions: this.appSessions,
        };
    }
}

export function connectActivity(session, model) {
    let closed = false;
    let replaying = true;
    let pending = [];
    let taskRead;
    const refreshTasks = () => {
        if (taskRead) return taskRead;
        taskRead = session.rpc.plan.readSqlTodosWithDependencies().then(result => {
            if (closed) return;
            model.tasks = result.rows;
            model.dependencies = result.dependencies;
            delete model.errors.tasks;
        }).catch(error => {
            if (!closed) model.errors.tasks = "Tasks unavailable: " + error.message;
            throw error;
        }).finally(() => {
            taskRead = null;
            if (!closed) model.notify();
        });
        return taskRead;
    };
    let taskDirty = false;
    const readTasks = async () => {
        taskDirty = true;
        if (readTasks.running) return;
        readTasks.running = true;
        try {
            while (taskDirty && !closed) {
                taskDirty = false;
                try { await refreshTasks(); } catch { /* The failure is visible in model.errors. */ }
            }
        } finally { readTasks.running = false; }
    };
    const unsubscribe = session.on(event => {
        if (closed) return;
        if (event.type === "session.todos_changed") void readTasks();
        if (replaying) pending.push(event);
        else model.ingest(event);
    });
    const ready = (async () => {
        try {
            let cursor;
            do {
                const page = await session.rpc.eventLog.read({
                    ...(cursor ? { cursor } : {}), max: 1000, includeEphemeral: false, agentScope: "all",
                });
                if (closed) return;
                if (page.cursorStatus === "expired") {
                    model.errors.history = "Some older history is no longer available. Showing observed events.";
                }
                for (const event of page.events) {
                    // Shared IDs anchor buffered live events (including ephemerals) in history order.
                    const overlap = pending.findIndex(live => live.id === event.id);
                    if (overlap !== -1) {
                        for (const live of pending.splice(0, overlap + 1)) model.ingest(live);
                    }
                    model.ingest(event, { live: false });
                }
                if (!page.hasMore) break;
                if (cursor === page.cursor) throw new Error("History cursor did not advance.");
                cursor = page.cursor;
            } while (!closed);
        } catch (error) {
            if (!closed) model.errors.history = "History unavailable: " + error.message + ". Live observation continues.";
        } finally {
            replaying = false;
            if (!closed) {
                for (const event of pending) model.ingest(event);
                pending = [];
                model.loading = false;
                model.notify();
            }
        }
        await readTasks();
    })();
    return {
        ready, refreshTasks,
        close() { closed = true; pending = []; unsubscribe(); },
    };
}
