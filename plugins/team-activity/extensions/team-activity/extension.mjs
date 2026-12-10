import { joinSession, createCanvas, CanvasError } from "@microsoft/copilot-sdk/extension";
import manifest from "./extension.json" with { type: "json" };
import { startActivityServer } from "./server.mjs";
import { ActivityModel, connectActivity } from "./activity.mjs";
import { connectAppSessions } from "./app-sessions.mjs";

const panels = new Map();
const [declaration] = manifest.canvases;

function panel(instanceId) {
    const entry = panels.get(instanceId);
    if (!entry) throw new CanvasError("not_open", "Open Team Activity first.");
    return entry;
}

const handlers = {
    snapshot: ({ instanceId }) => panel(instanceId).model.snapshot(),
    refresh: async ({ instanceId }) => {
        const entry = panel(instanceId);
        // Both readers report their own failures in the returned snapshot.
        await Promise.allSettled([entry.connection.refreshTasks(), entry.appConnection.refresh()]);
        return entry.model.snapshot();
    },
};

await joinSession({
    canvases: { definitions: [createCanvas({
        ...declaration,
        actions: declaration.actions.map(action => ({ ...action, handler: handlers[action.name] })),
        open: async ctx => {
            let entry = panels.get(ctx.instanceId);
            if (!entry) {
                const model = new ActivityModel(ctx.session.sessionId, ctx.workingDirectory);
                const connection = connectActivity(ctx.session, model);
                const appConnection = connectAppSessions(ctx.session, model);
                try {
                    const server = await startActivityServer(model, () =>
                        Promise.allSettled([connection.refreshTasks(), appConnection.refresh()]));
                    entry = { model, connection, appConnection, ...server };
                    panels.set(ctx.instanceId, entry);
                } catch (error) {
                    connection.close();
                    appConnection.close();
                    throw error;
                }
            }
            return { title: "Team Activity", url: entry.url };
        },
        onClose: async ({ instanceId }) => {
            const entry = panels.get(instanceId);
            if (!entry) return;
            panels.delete(instanceId);
            entry.connection.close();
            entry.appConnection.close();
            await entry.close();
        },
    })] },
});
