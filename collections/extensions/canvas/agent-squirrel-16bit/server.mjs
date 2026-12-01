import { randomBytes } from "node:crypto";
import { createServer } from "node:http";

export async function startServer(page, store, getStatus, listeners) {
    const clients = new Set();
    const token = randomBytes(32).toString("hex");
    const server = createServer(async (request, response) => {
        response.setHeader("X-Content-Type-Options", "nosniff");
        try {
            if (request.method === "GET" && request.url === "/") {
                response.writeHead(200, {
                    "Content-Type": "text/html; charset=utf-8",
                    "Cache-Control": "no-store",
                });
                response.end(page.replace("__CANVAS_TOKEN__", token));
            } else if (request.method === "GET" && request.url === "/events") {
                response.writeHead(200, {
                    "Content-Type": "text/event-stream",
                    "Cache-Control": "no-cache, no-transform",
                    Connection: "keep-alive",
                });
                response.write(`data: ${JSON.stringify(getStatus())}\n\n`);
                listeners.add(response);
                clients.add(response);
                response.on("close", () => {
                    listeners.delete(response);
                    clients.delete(response);
                });
            } else if (request.method === "GET" && request.url === "/settings") {
                response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
                response.end(JSON.stringify(store.settings()));
            } else if (request.method === "POST" && request.url === "/settings") {
                if (request.headers["x-squirrel-token"] !== token ||
                    request.headers["content-type"] !== "application/json") {
                    response.writeHead(403).end("Forbidden");
                    return;
                }
                let body = "";
                for await (const chunk of request) {
                    body += chunk;
                    if (body.length > 1024) {
                        response.writeHead(413).end("Request too large");
                        return;
                    }
                }
                let input;
                try {
                    input = JSON.parse(body);
                    if (!input || typeof input !== "object" || Object.keys(input).length !== 2 ||
                        !Object.hasOwn(input, "key") || !Object.hasOwn(input, "value")) {
                        throw new TypeError("Invalid setting");
                    }
                } catch (error) {
                    if (error instanceof SyntaxError || error instanceof TypeError) {
                        response.writeHead(400).end("Invalid setting");
                        return;
                    }
                    throw error;
                }
                let settings;
                try {
                    settings = store.setSetting(input.key, input.value);
                } catch (error) {
                    if (error instanceof TypeError) {
                        response.writeHead(400).end("Invalid setting");
                        return;
                    }
                    throw error;
                }
                response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
                response.end(JSON.stringify(settings));
            } else {
                response.writeHead(404).end("Not found");
            }
        } catch (error) {
            console.error("Agent Squirrel server error:", error);
            if (!response.headersSent) response.writeHead(500);
            response.end("Agent Squirrel could not read or save data.");
        }
    });
    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing loopback server address");
    return { server, clients, url: `http://127.0.0.1:${address.port}/` };
}
