// Minimal static file server for local use. Browsers block ES modules on file://.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { dirname, extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const HOST = "127.0.0.1";
const PORT = Number(process.env.PORT) || 8000;
const ROOT = dirname(fileURLToPath(import.meta.url));

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml; charset=utf-8",
  ".ico": "image/x-icon",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

function send(res, status, body, type = "text/plain; charset=utf-8", head = false) {
  res.writeHead(status, { "Content-Type": type, "X-Content-Type-Options": "nosniff" });
  res.end(head ? undefined : body);
}

// Returns an absolute path inside ROOT, or a numeric HTTP status on bad input.
function resolvePath(rawUrl) {
  const pathname = rawUrl.split("?")[0].split("#")[0];
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return 400;
  }
  if (decoded.includes("\0")) return 400;
  const relative = decoded === "/" ? "/index.html" : decoded;
  const full = resolve(ROOT, "." + relative);
  if (!full.startsWith(ROOT + sep)) return 403;
  return full;
}

async function handle(req, res) {
  const head = req.method === "HEAD";
  if (req.method !== "GET" && !head) return send(res, 405, "Method Not Allowed");
  const target = resolvePath(req.url || "/");
  if (typeof target === "number") return send(res, target, String(target), undefined, head);
  try {
    const info = await stat(target);
    if (!info.isFile()) return send(res, 404, "Not Found", undefined, head);
    const body = await readFile(target);
    const type = MIME[extname(target).toLowerCase()] || "application/octet-stream";
    return send(res, 200, body, type, head);
  } catch {
    return send(res, 404, "Not Found", undefined, head);
  }
}

createServer((req, res) => {
  handle(req, res).catch(() => send(res, 500, "Internal Server Error"));
}).listen(PORT, HOST, () => {
  console.log(`Serving on http://${HOST}:${PORT}`);
});
