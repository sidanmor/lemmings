const $ = id => document.getElementById(id);
const token = new URLSearchParams(location.search).get("token");
const endpoint = path => `${path}?token=${encodeURIComponent(token)}`;
let state;
let selected = { type: "agent", id: "main" };
let paused = false;
let latest;
let view = "graph";
let connection = "Connecting";
let activitySource = "runtime";
let familyId = "";
let familyOptions = "";

function appSessions() { return state.appSessions?.sessions || []; }
function familySessions() { return appSessions().filter(item => item.rootId === familyId); }
function updateFamilies() {
    const sessions = appSessions();
    const roots = sessions.filter(item => item.id === item.rootId);
    if (!roots.some(item => item.id === familyId)) {
        familyId = sessions.find(item => item.id === state.sessionId)?.rootId || "";
    }
    const options = [["", "Choose a session family"], ...roots.map(item => [
        item.id, `${item.name}${item.parentMissing ? " (parent not listed)" : ""}${item.rootId === sessions.find(row => row.id === state.sessionId)?.rootId ? " (this session)" : ""}`,
    ])];
    const encoded = JSON.stringify(options);
    if (encoded !== familyOptions) {
        $("family").replaceChildren(...options.map(([value, name]) => {
            const option = el("option", "", name);
            option.value = value;
            return option;
        }));
        familyOptions = encoded;
    }
    $("family").value = familyId;
}

function el(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined) node.textContent = value;
    return node;
}
function badge(status) {
    const known = ["working", "waiting", "idle", "completed", "failed", "cancelled", "unknown", "offline", "reconnecting", "pending", "in_progress", "blocked", "done"];
    return el("span", `badge ${known.includes(status) ? status : "unknown"}`, (status || "unknown").replaceAll("_", " "));
}
function time(value) {
    const date = new Date(value);
    return value && Number.isFinite(date.getTime()) ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "Not observed";
}
function matches(item) {
    const status = $("status").value;
    const query = $("search").value.toLowerCase();
    return (status === "all" || item.status === status) &&
        [item.name, item.title, item.task, item.description, item.activity].some(value => (value || "").toLowerCase().includes(query));
}
function choose(type, id) {
    selected = { type, id };
    render();
}
function isSelected(type, id) { return selected.type === type && selected.id === id; }
function buttonFor(type, item, graph) {
    const name = item.name || item.title || item.id || "Untitled task";
    const button = el("button", (graph ? "node" : "list-row") + (isSelected(type, item.id) ? " selected" : ""));
    button.dataset.key = `${type}:${item.id}`;
    button.setAttribute("aria-label", `${name}, ${item.status || "unknown"}`);
    button.setAttribute("aria-pressed", String(isSelected(type, item.id)));
    if (graph && type === "agent" && item.parentId) {
        const parent = state.agents.find(agent => agent.id === item.parentId);
        button.append(el("span", "ancestry", `From ${parent?.name || "parent run (not observed)"}`));
    }
    if (type === "session") {
        const parent = appSessions().find(row => row.id === item.parentId);
        button.append(el("span", "ancestry", item.parentId
            ? `Child of ${parent?.name || item.parentId + " (not listed)"}`
            : "Root app session"));
    }
    const top = el("span", "node-top");
    top.append(el("strong", "", name), badge(item.status));
    button.append(top);
    button.append(el(graph ? "p" : "small", "", item.activity || item.description || "No description recorded"));
    button.addEventListener("click", () => choose(type, item.id));
    return button;
}
function renderGraph(agents, tasks) {
    const graph = $("graph");
    graph.replaceChildren();
    if (!agents.length && !tasks.length) { graph.append(el("p", "empty", "No agents or tasks match your filters.")); return; }
    const groups = [
        ["Session coordinator", agents.filter(a => a.id === "main"), "agent"],
        ["Dispatched agent runs", agents.filter(a => a.id !== "main"), "agent"],
        ["Session tasks", tasks, "task"],
    ];
    for (const [label, items, type] of groups) {
        if (!items.length) continue;
        const lane = el("div", "lane");
        lane.append(el("h3", "lane-title", `${label} (${items.length})`));
        for (const item of items) lane.append(buttonFor(type, item, true));
        graph.append(lane);
    }
    if (state.agents.length === 1 && !$("search").value && $("status").value === "all") {
        graph.append(el("p", "empty", "No subagent runs observed yet. Dispatched runtime agents will appear here automatically."));
    }
    requestAnimationFrame(drawConnections);
}
function renderSessionGraph(sessions) {
    const graph = $("graph");
    graph.replaceChildren();
    if (!sessions.length) {
        const message = state.appSessions?.loading ? "Reading app sessions..."
            : !familyId ? "Choose an app session family above."
            : "No app sessions in this family match your filters.";
        graph.append(el("p", "empty", message));
        return;
    }
    const depths = [...new Set(sessions.map(item => item.depth))].sort((a, b) => a - b);
    for (const depth of depths) {
        const lane = el("div", "lane");
        lane.append(el("h3", "lane-title", depth ? `Child sessions - level ${depth}` : "Top listed session"));
        for (const item of sessions.filter(row => row.depth === depth)) lane.append(buttonFor("session", item, true));
        graph.append(lane);
    }
    if (familySessions().length === 1) graph.append(el("p", "empty", "No app child sessions are listed for this family."));
    requestAnimationFrame(drawConnections);
}
function drawConnections() {
    const graph = $("graph");
    graph.querySelector("svg")?.remove();
    if (graph.hidden) return;
    const bounds = graph.getBoundingClientRect();
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "connections");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("width", String(bounds.width));
    svg.setAttribute("height", String(bounds.height));
    const nodes = new Map([...graph.querySelectorAll("button[data-key]")].map(node => [node.dataset.key, node]));
    const edges = activitySource === "app"
        ? familySessions().filter(item => item.parentId).map(item => [`session:${item.parentId}`, `session:${item.id}`])
        : [
        ...state.agents.filter(a => a.parentId).map(a => [`agent:${a.parentId}`, `agent:${a.id}`]),
        ...state.dependencies.map(edge => [`task:${edge.dependsOn}`, `task:${edge.todoId}`]),
    ];
    for (const [from, to] of edges) {
        if (!nodes.has(from) || !nodes.has(to)) continue;
        const a = nodes.get(from).getBoundingClientRect();
        const b = nodes.get(to).getBoundingClientRect();
        const x1 = a.left + a.width / 2 - bounds.left;
        const y1 = a.bottom - bounds.top;
        const x2 = b.left + b.width / 2 - bounds.left;
        const y2 = b.top - bounds.top;
        const path = document.createElementNS(svg.namespaceURI, "path");
        path.setAttribute("d", `M${x1},${y1} C${x1},${y1 + 20} ${x2},${y2 - 20} ${x2},${y2}`);
        svg.append(path);
    }
    graph.prepend(svg);
}
function renderLists(agents, tasks) {
    const list = $("lists");
    list.replaceChildren();
    for (const [label, items, type] of [["Agents", agents, "agent"], ["Tasks", tasks, "task"]]) {
        list.append(el("h3", "list-title", `${label} (${items.length})`));
        if (!items.length) list.append(el("p", "empty", `No matching ${label.toLowerCase()}.`));
        for (const item of items) list.append(buttonFor(type, item, false));
    }
}
function renderSessionList(sessions) {
    $("lists").replaceChildren(el("h3", "list-title", `App sessions (${sessions.length})`));
    if (!sessions.length) $("lists").append(el("p", "empty", "No app sessions match the selected family and filters."));
    for (const item of sessions.slice().sort((a, b) => a.depth - b.depth)) $("lists").append(buttonFor("session", item, false));
}
function field(list, label, value) { list.append(el("dt", "", label), el("dd", "", String(value))); }
function renderDetails() {
    const target = $("details");
    target.replaceChildren();
    const item = (selected.type === "session" ? appSessions() : selected.type === "agent" ? state.agents : state.tasks)
        .find(row => row.id === selected.id);
    if (!item) { target.append(el("p", "empty", "Select an agent or task to inspect its work.")); return; }
    target.append(badge(item.status), el("h3", "", item.name || item.title || item.id));
    target.append(el("p", "", selected.type === "session" ? "Separate app session (not a runtime subagent)"
        : selected.type === "agent" ? item.task || "Current session coordinator" : item.description || "No description recorded"));
    const list = el("dl");
    if (selected.type === "session") {
        field(list, "Activity", item.activity);
        field(list, "Session ID", item.id);
        field(list, "Parent", item.parentId ? appSessions().find(row => row.id === item.parentId)?.name
            || `${item.parentId} (not listed)` : "No parent reported");
        field(list, "Kind", item.kind === "chat" ? "Chat" : "Project session");
        field(list, "App status", item.reportedActivity);
        field(list, "Process", item.isRunning === null ? "Not reported" : item.isRunning ? "Running" : "Not running");
        if (item.coordinatorId && item.coordinatorId !== item.parentId) field(list, "Coordinator", item.coordinatorId);
        if (item.project) field(list, "Project", item.project);
        if (item.repo) field(list, "Repository", item.repo);
        if (item.mode) field(list, "Mode", item.mode);
        field(list, "Observed", time(state.appSessions?.fetchedAt));
        if (state.appSessions?.stale) field(list, "Freshness", "Stale - last successful snapshot");
        target.append(list, el("p", "", "Open this session's native chat for its task details, tool calls and results. Idle does not imply completed."));
        return;
    } else if (selected.type === "agent") {
        field(list, "Activity", item.activity);
        field(list, "Updated", time(item.updatedAt));
        field(list, "Tool calls", `${item.tools} observed / ${item.failedTools} failed`);
        if (item.model) field(list, "Model", item.model);
        if (item.mode) field(list, "Execution", item.mode);
        if (item.durationMs !== undefined) field(list, "Duration", `${(item.durationMs / 1000).toFixed(1)} seconds`);
    } else {
        field(list, "Owner", "Not provided by session task data");
        const dependencies = state.dependencies.filter(edge => edge.todoId === item.id);
        field(list, "Depends on", dependencies.map(edge => state.tasks.find(task => task.id === edge.dependsOn)?.title || edge.dependsOn).join(", ") || "No dependencies recorded");
        field(list, "Progress", item.status === "done" ? "Completed" : "No percentage reported");
    }
    target.append(list);
    if (item.error) target.append(el("p", "error", item.error));
    if (item.result) target.append(el("h4", "detail-label", "Latest message / result"), el("pre", "", item.result));
    const events = state.events.filter(event => event.agentId === item.id).slice(-5).reverse();
    if (events.length) {
        target.append(el("h4", "detail-label", "Recent activity"));
        for (const event of events) target.append(el("p", "", `${time(event.at)}  ${event.summary}`));
    }
}
function renderTimeline() {
    const list = $("events");
    list.replaceChildren();
    const query = $("search").value.toLowerCase();
    const rows = state.events.filter(event => {
        const agent = state.agents.find(a => a.id === event.agentId);
        return (!$("status").value || $("status").value === "all" || agent?.status === $("status").value) &&
            (!query || `${event.summary} ${agent?.name || ""}`.toLowerCase().includes(query));
    }).slice().reverse();
    if (!rows.length) list.append(el("li", "empty", state.loading ? "Reading activity..." : "No activity matches your filters."));
    for (const event of rows) {
        const row = el("li", `event ${event.kind}`);
        const at = el("time", "", time(event.at));
        if (event.at) at.dateTime = event.at;
        const agent = state.agents.find(a => a.id === event.agentId);
        const button = el("button", "", agent?.name || "Agent");
        button.addEventListener("click", () => choose("agent", event.agentId));
        row.append(at, button, el("p", "", event.summary));
        list.append(row);
    }
}
function render() {
    $("connection").textContent = paused ? "Feed paused" : connection;
    $("connection").className = !paused && connection === "Live" ? "live" : "";
    if (!state) return;
    const focusKey = document.activeElement?.dataset.key;
    const scrollTop = $("events").scrollTop;
    $("project").textContent = state.directory.split(/[\\/]/).filter(Boolean).pop() || "Copilot session";
    $("project").title = state.directory;
    $("session-id").textContent = state.sessionId;
    updateFamilies();
    const app = activitySource === "app";
    const observed = app ? familySessions() : state.agents;
    $("label-agents").textContent = app ? "Sessions in family" : "Agent runs";
    $("label-tasks").textContent = app ? "Child sessions" : "Tasks completed";
    $("metric-agents").textContent = app ? observed.length : state.agents.filter(a => a.id !== "main").length;
    $("metric-working").textContent = observed.filter(a => a.status === "working").length;
    $("metric-attention").textContent = observed.filter(a => ["waiting", "failed"].includes(a.status)).length;
    $("metric-tasks").textContent = app ? observed.filter(item => item.parentId).length
        : `${state.tasks.filter(t => t.status === "done").length} / ${state.tasks.length}`;
    $("updated").textContent = app ? state.appSessions?.fetchedAt ? `Snapshot ${time(state.appSessions.fetchedAt)}` : "No app snapshot"
        : state.lastEventAt ? `Last event ${time(state.lastEventAt)}` : "No events observed";
    $("family-label").hidden = !app;
    $("app-note").hidden = !app;
    $("app-note").className = "source-note" + (state.appSessions?.stale ? " stale" : "");
    $("app-note").textContent = state.appSessions?.error
        ? `${state.appSessions.error}${state.appSessions.stale ? " Showing a stale snapshot." : ""}`
        : state.appSessions?.loading ? "Reading app session hierarchy and status..."
        : `App metadata/status refreshed every ${(state.appSessions?.refreshIntervalMs || 15000) / 1000}s. Last successful read: ${time(state.appSessions?.fetchedAt)}. Child tool streams and tasks are not included.`;
    $("runtime-timeline").hidden = app;
    $("board-title").textContent = app ? "App session family" : "Live workspace";
    $("board-note").textContent = app
        ? "Connections use app-reported parent IDs. Missing parents and unknown/stale status are not inferred. Unlisted or archived sessions may be absent."
        : "Solid connections show dispatch ancestry. Session tasks are separate; ownership is not inferred.";
    $("loading").hidden = app || !state.loading;
    const errors = $("errors");
    const errorText = Object.values(state.errors).join("\n");
    if (errors.textContent !== errorText) errors.textContent = errorText;
    errors.className = errorText ? "error" : "";
    const agents = state.agents.filter(matches);
    const tasks = state.tasks.filter(matches);
    if (app) {
        const sessions = familySessions().filter(matches);
        renderSessionGraph(sessions);
        renderSessionList(sessions);
    } else {
        renderGraph(agents, tasks);
        renderLists(agents, tasks);
    }
    $("graph").hidden = view !== "graph";
    $("lists").hidden = view !== "list";
    renderDetails();
    renderTimeline();
    $("events").scrollTop = scrollTop;
    if (focusKey) {
        const visible = view === "graph" ? $("graph") : $("lists");
        [...visible.querySelectorAll("button")].find(button => button.dataset.key === focusKey)?.focus({ preventScroll: true });
    }
}
$("search").addEventListener("input", render);
$("status").addEventListener("change", render);
$("family").addEventListener("change", () => {
    familyId = $("family").value;
    selected = { type: "session", id: familyId };
    render();
});
for (const name of ["runtime", "app"]) $(name + "-source").addEventListener("click", () => {
    activitySource = name;
    $("runtime-source").setAttribute("aria-pressed", String(name === "runtime"));
    $("app-source").setAttribute("aria-pressed", String(name === "app"));
    selected = name === "app" ? { type: "session", id: familyId } : { type: "agent", id: "main" };
    render();
});
for (const name of ["graph", "list"]) $(name + "-view").addEventListener("click", () => {
    view = name;
    $("graph-view").setAttribute("aria-pressed", String(view === "graph"));
    $("list-view").setAttribute("aria-pressed", String(view === "list"));
    render();
});
$("pause").addEventListener("click", () => {
    paused = !paused;
    $("pause").textContent = paused ? "Resume feed" : "Pause feed";
    if (!paused && latest) state = latest;
    render();
});
$("refresh").addEventListener("click", async () => {
    $("refresh").disabled = true;
    try {
        const response = await fetch(endpoint("/refresh"));
        if (!response.ok) throw new Error(`Refresh failed (${response.status})`);
        latest = await response.json();
        if (!paused) state = latest;
        render();
    } catch (error) {
        $("errors").textContent = error.message;
        $("errors").className = "error";
    } finally { $("refresh").disabled = false; }
});
const source = new EventSource(endpoint("/events"));
source.onopen = () => { connection = "Live"; render(); };
source.onerror = () => { connection = "Disconnected - reconnecting"; render(); };
source.onmessage = event => {
    try {
        latest = JSON.parse(event.data);
        if (!paused) { state = latest; render(); }
    } catch {
        $("errors").textContent = "Could not read the activity stream. Refresh or reopen the canvas.";
        $("errors").className = "error";
    }
};
window.addEventListener("pagehide", () => source.close());
new ResizeObserver(() => { if (state) requestAnimationFrame(drawConnections); }).observe($("graph"));
