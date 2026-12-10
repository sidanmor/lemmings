import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";

const assets = {
    "/": ["index.html", "text/html; charset=utf-8"],
    "/app.js": ["app.js", "text/javascript; charset=utf-8"],
    "/style.css": ["style.css", "text/css; charset=utf-8"],
};

export async function startActivityServer(model, refreshTasks) {
    const token = randomBytes(32).toString("hex");
    const clients = new Set();
    let scheduled;
    const broadcast = () => {
        if (scheduled) return;
        scheduled = setTimeout(() => {
            scheduled = null;
            const payload = "data: " + JSON.stringify(model.snapshot()) + "\n\n";
            for (const client of clients) client.write(payload);
        }, 120);
    };
    model.listeners.add(broadcast);
    const server = createServer((req, res) => {
        void handle(req, res).catch(error => {
            if (!res.headersSent) res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "Request failed: " + error.message }));
        });
    });
    let origin;
    async function handle(req, res) {
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Referrer-Policy", "no-referrer");
        const host = `127.0.0.1:${server.address().port}`;
        if (req.headers.host !== host) { res.writeHead(403); res.end("Forbidden host"); return; }
        const url = new URL(req.url, origin);
        const supplied = Buffer.from(url.searchParams.get("token") || "");
        const expected = Buffer.from(token);
        if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
            res.writeHead(403); res.end("Forbidden"); return;
        }
        if (req.headers.origin && req.headers.origin !== origin) {
            res.writeHead(403); res.end("Forbidden origin"); return;
        }
        if (req.method !== "GET") { res.writeHead(405, { Allow: "GET" }); res.end(); return; }
        if (url.pathname === "/events") {
            res.writeHead(200, { "Content-Type": "text/event-stream", Connection: "keep-alive" });
            res.write("data: " + JSON.stringify(model.snapshot()) + "\n\n");
            clients.add(res);
            req.on("close", () => clients.delete(res));
            return;
        }
        if (url.pathname === "/state" || url.pathname === "/refresh") {
            if (url.pathname === "/refresh") {
                try { await refreshTasks(); }
                catch { /* The snapshot contains an explicit task-read error. */ }
            }
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify(model.snapshot()));
            return;
        }
        const asset = assets[url.pathname];
        if (!asset) { res.writeHead(404); res.end("Not found"); return; }
        let body = await readFile(new URL(asset[0], import.meta.url), "utf8");
        if (url.pathname === "/") {
            body = body.replaceAll("__TOKEN__", token);
            res.setHeader("Content-Security-Policy",
                "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; " +
                "img-src 'self' data:; base-uri 'none'; form-action 'none'");
        }
        res.writeHead(200, { "Content-Type": asset[1] });
        res.end(body);
    }
    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
    });
    origin = `http://127.0.0.1:${server.address().port}`;
    const heartbeat = setInterval(() => {
        for (const client of clients) client.write(": heartbeat\n\n");
    }, 15000);
    return {
        url: `${origin}/?token=${token}`,
        async close() {
            clearInterval(heartbeat);
            clearTimeout(scheduled);
            model.listeners.delete(broadcast);
            for (const client of clients) client.end();
            clients.clear();
            server.closeIdleConnections();
            await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
        },
    };
}
