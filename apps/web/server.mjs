import { createServer } from "node:http";
import { resolve } from "node:path";
import next from "next";
import { ownerGate } from "./owner.mjs";

const port = Number(process.env.PORT || 3000);
const hostname = process.env.OWNER_BIND || "127.0.0.1";
const origin = process.env.HOROLOG_PUBLIC_WEB_URL || `http://localhost:${port}`;
const gate = ownerGate(origin, process.env.OWNER_SECRET_DIR || resolve(import.meta.dirname, "../../.secrets"));
const dev = process.argv.includes("--dev");
const app = next({ dev, hostname, port });
await app.prepare();
const handle = app.getRequestHandler();
const server = createServer((req, res) => {
  if (!gate(req, res)) return;
  // Only the same-origin FastAPI rewrite needs to verify the owner again.
  if (!req.url.startsWith("/api/")) delete req.headers.authorization;
  for (const key of Object.keys(req.headers)) {
    if (key === "forwarded" || key.startsWith("x-forwarded-")) delete req.headers[key];
  }
  req.headers["x-forwarded-proto"] = new URL(origin).protocol.slice(0, -1);
  handle(req, res).catch(() => {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
});
// No upgraded connections in the deployed calendar. Live updates use HTTP SSE.
server.on("upgrade", (_req, socket) => socket.destroy());
server.listen(port, hostname);
