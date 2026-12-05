// Minimal static file server for the web app (`meeting-receipt web`). Binds to 127.0.0.1 only.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};
const ALLOWED_PREFIXES = ['/web/', '/src/'];
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

/**
 * Create the server (not listening).
 * @param {string} root package root directory
 */
export function createWebServer(root) {
  const base = resolve(root);
  return createServer(async (req, res) => {
    const send = (code, body, type = 'text/plain; charset=utf-8') => {
      res.writeHead(code, { 'content-type': type, 'x-content-type-options': 'nosniff', 'content-security-policy': CSP, 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' });
      res.end(body);
    };
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'Method not allowed');
    let path;
    try {
      path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
    } catch {
      return send(400, 'Bad request');
    }
    if (path === '/' || path === '/web') {
      res.writeHead(302, { location: '/web/' });
      return res.end();
    }
    if (path.endsWith('/')) path += 'index.html';
    if (path.includes('\0') || !ALLOWED_PREFIXES.some((p) => path.startsWith(p))) return send(404, 'Not found');
    const file = resolve(base, `.${path}`);
    // Check the prefix again after normalisation: "/src/..%2fpackage.json" decodes to a path outside src/.
    if (!ALLOWED_PREFIXES.some((p) => file.startsWith(resolve(base, `.${p}`) + sep))) return send(404, 'Not found');
    const type = TYPES[extname(file).toLowerCase()];
    if (!type) return send(404, 'Not found');
    try {
      const st = await stat(file);
      if (!st.isFile()) return send(404, 'Not found');
      const body = await readFile(file);
      return send(200, req.method === 'HEAD' ? '' : body, type);
    } catch {
      return send(404, 'Not found');
    }
  });
}

/**
 * Start serving and resolve with the URL.
 * @param {string} root
 * @param {number} port
 * @returns {Promise<{url: string, close: () => void}>}
 */
export function serve(root, port) {
  const server = createWebServer(root);
  return new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', () => {
      const addr = server.address();
      const p = typeof addr === 'object' && addr ? addr.port : port;
      ok({ url: `http://127.0.0.1:${p}/web/`, close: () => server.close() });
    });
  });
}
