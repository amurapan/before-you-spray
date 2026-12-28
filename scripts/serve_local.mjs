// Serves the four local builds on the origins build_sites.mjs uses by default,
// with the same headers as production (read from each site's vercel.json).
import http from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..", "sites");
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".ico": "image/x-icon" };

for (const [site, port, host] of [["field", 18080, "127.0.0.1"], ["ada", 18081, "127.0.0.1"], ["tomas", 18083, "::1"], ["june", 18084, "127.0.0.1"]]) {
  const dir = path.join(root, site);
  http
    .createServer((req, res) => {
      let rel = decodeURIComponent(new URL(req.url, "http://x").pathname);
      if (rel.endsWith("/")) rel += "index.html";
      const file = path.join(dir, path.normalize(rel));
      if (!file.startsWith(dir) || !existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end();
      const rules = JSON.parse(readFileSync(path.join(dir, "vercel.json"), "utf8")).headers;
      const headers = { "Content-Type": types[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" };
      for (const r of rules) if (new RegExp(`^${r.source}$`).test(rel)) for (const h of r.headers) headers[h.key] = h.value;
      res.writeHead(200, headers).end(readFileSync(file));
    })
    .listen(port, host);
}
