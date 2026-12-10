import { randomUUID } from "node:crypto";

const sources = ["list_sessions_and_chats", "get_sessions_status"];
const string = value => typeof value === "string" ? value : "";
const own = (value, key) => Object.hasOwn(value, key);

function parentOf(item, live) {
    // Explicit null is meaningful: a detached chat must not regain its old creator as parent.
    for (const row of [item, live]) {
        for (const key of ["parent_session_id", "creator_session_id", "coordinating_creator_session_id"]) {
            if (!own(row, key)) continue;
            if (row[key] === null) return null;
            if (typeof row[key] === "string" && row[key]) return row[key];
            throw new Error("The app returned an invalid session parent.");
        }
    }
    return null;
}

export function normalizeAppSessions(items, statuses) {
    if (!Array.isArray(items) || !Array.isArray(statuses?.sessions)) {
        throw new Error("Unexpected app session response; no hierarchy was inferred.");
    }
    const liveById = new Map(statuses.sessions.map(item => [item.id, item]));
    const ids = new Set();
    const sessions = items.map(item => {
        if (!item || typeof item.id !== "string" || !item.id || ids.has(item.id)) {
            throw new Error("The app returned a missing or duplicate session ID.");
        }
        ids.add(item.id);
        const live = liveById.get(item.id) || {};
        const reported = string(live.activity?.status);
        const waiting = live.repository_trust ? "Repository trust decision needed"
            : live.awaiting_user_input ? "Awaiting user input"
            : live.awaiting_plan_approval ? "Awaiting plan approval" : "";
        let status = "unknown";
        if (["offline", "reconnecting"].includes(reported)) status = reported;
        else if (waiting) status = "waiting";
        else if (live.last_error) status = "failed";
        else if (reported === "busy") status = "working";
        else if (reported === "idle") status = "idle";
        return {
            id: item.id, name: string(live.name || item.name || item.title) || "Untitled session",
            parentId: parentOf(item, live),
            coordinatorId: string(item.coordinating_creator_session_id || live.coordinating_creator_session_id) || null,
            kind: item.type === "chat" ? "chat" : "session",
            status, reportedActivity: reported || "not reported",
            activity: waiting || string(live.last_error?.message) || string(live.activity?.reason)
                || (reported === "busy" ? "Working in its own app session"
                    : reported === "idle" ? "Idle (not necessarily completed)" : "Current activity is not observable"),
            project: string(item.project_name || live.project_name),
            repo: string(item.project_repo || live.project_repo),
            mode: string(live.mode), isRunning: typeof live.is_running === "boolean" ? live.is_running : null,
        };
    });
    const byId = new Map(sessions.map(item => [item.id, item]));
    for (const item of sessions) {
        let root = item;
        let depth = 0;
        const visited = new Set([item.id]);
        while (root.parentId && byId.has(root.parentId)) {
            if (visited.has(root.parentId)) throw new Error("The app session hierarchy contains a cycle.");
            visited.add(root.parentId);
            root = byId.get(root.parentId);
            depth++;
        }
        item.rootId = root.id;
        item.depth = depth;
        item.parentMissing = !!item.parentId && !byId.has(item.parentId);
    }
    return sessions;
}

export function decodeAppTool(result) {
    if (!result || result.resultType !== "success") {
        const error = new Error(string(result?.textResultForLlm || result?.error) || "App session read did not succeed.");
        error.denied = ["denied", "rejected"].includes(result?.resultType);
        throw error;
    }
    if (result.structuredContent !== undefined) return result.structuredContent;
    const text = string(result.textResultForLlm).trim();
    const list = /^Found \d+ item\(s\):\s*([\s\S]+)$/.exec(text);
    try { return JSON.parse(list ? list[1] : text); }
    catch {
        throw new Error("The app returned an unreadable or truncated session response.");
    }
}

export function createAppSessionReader(session) {
    return async () => {
        let metadata = await session.rpc.tools.getCurrentMetadata();
        if (metadata.tools === null) {
            await session.rpc.tools.initializeAndValidate();
            metadata = await session.rpc.tools.getCurrentMetadata();
        }
        if (!Array.isArray(metadata.tools)) throw new Error("App tool metadata is not available.");
        const tools = sources.map(name => {
            const exact = metadata.tools.filter(tool => tool.name === name);
            const matches = exact.length ? exact : metadata.tools.filter(tool =>
                tool.namespacedName === name || [".", "__", "-"].some(separator => tool.name.endsWith(separator + name)));
            if (matches.length !== 1) {
                const error = new Error(matches.length ? `Ambiguous app tool: ${name}.` : `This host does not expose ${name}.`);
                error.unsupported = !matches.length;
                throw error;
            }
            return matches[0].name;
        });
        const results = await Promise.all(tools.map(name => session.rpc.tools.execute({
            name, arguments: {}, toolCallId: `team-activity-app:${randomUUID()}`,
        }).then(decodeAppTool)));
        return normalizeAppSessions(...results);
    };
}

export function connectAppSessions(session, model, {
    read = createAppSessionReader(session), intervalMs = 15000,
    schedule = setTimeout, cancel = clearTimeout, now = Date.now,
} = {}) {
    let closed = false;
    let pending;
    let timer;
    model.appSessions = {
        sessions: [], loading: true, available: null, stale: false,
        fetchedAt: null, error: "", refreshIntervalMs: intervalMs,
    };
    const refresh = () => {
        if (closed) return Promise.resolve();
        if (pending) return pending;
        cancel(timer);
        pending = (async () => {
            let retry = true;
            try {
                const sessions = await Promise.resolve().then(read);
                if (closed) return;
                model.appSessions = {
                    sessions, loading: false, available: true, stale: false,
                    fetchedAt: new Date(now()).toISOString(), error: "", refreshIntervalMs: intervalMs,
                };
            } catch (error) {
                if (closed) return;
                retry = !error.unsupported && !error.denied;
                model.appSessions = {
                    ...model.appSessions, loading: false, available: error.unsupported ? false : model.appSessions.available,
                    stale: !!model.appSessions.fetchedAt,
                    error: "App sessions unavailable: " + error.message,
                };
            } finally {
                pending = undefined;
                if (!closed) {
                    model.notify();
                    if (retry) timer = schedule(() => { void refresh(); }, intervalMs);
                }
            }
        })();
        return pending;
    };
    const ready = refresh();
    return { ready, refresh, close() { closed = true; cancel(timer); } };
}
