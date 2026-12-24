import { createHash, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export function ownerGate(origin, path) {
  const url = new URL(origin);
  if (url.origin !== origin || (url.protocol !== "https:" &&
      !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)))) {
    throw new Error("Set a single HTTPS origin or local loopback URL without a trailing slash");
  }
  const value = readFileSync(resolve(path, "auth.sha256"), "ascii").trim();
  if (!/^[a-f0-9]{64}$/.test(value)) throw new Error("Invalid login verifier");
  const digest = Buffer.from(value, "hex");
  return (req, res) => {
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Cache-Control", "private, no-store");
    if (req.headers.host !== url.host ||
        (!["GET", "HEAD"].includes(req.method) && req.headers.origin !== origin)) {
      res.writeHead(403).end();
      return false;
    }
    const input = createHash("sha256").update(req.headers.authorization || "", "latin1").digest();
    if (!timingSafeEqual(input, digest)) {
      res.writeHead(401, { "WWW-Authenticate": 'Basic realm="Horolog"' }).end();
      return false;
    }
    return true;
  };
}
