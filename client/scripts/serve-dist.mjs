// Serves the built client (dist/) with a single-page-app fallback. No dependencies, so the container starts at once:
// `npx --yes serve` had to download a package first, and on a cold start that alone could eat the 30-second health check.
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)), 'dist');
const port = Number(process.env.PORT ?? 3000);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
  '.wav': 'audio/wav', '.mp4': 'video/mp4', '.webm': 'video/webm', '.txt': 'text/plain; charset=utf-8', '.map': 'application/json',
};

function fileFor(urlPath) {
  const clean = normalize(decodeURIComponent(urlPath.split('?')[0] ?? '/')).replace(/^([/\\])+/, '');
  const full = join(root, clean);
  if (!full.startsWith(root)) return null;
  try { const s = statSync(full); if (s.isFile()) return full; if (s.isDirectory()) { const i = join(full, 'index.html'); if (statSync(i).isFile()) return i; } } catch { /* not a file */ }
  return null;
}

createServer((req, res) => {
  try {
    let file = fileFor(req.url ?? '/');
    // A path with an extension that does not exist is a real 404; anything else is a page of the app.
    if (!file && extname(req.url?.split('?')[0] ?? '') === '') file = join(root, 'index.html');
    if (!file) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('Not found'); return; }
    const type = TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream';
    const immutable = file.includes(`${join(root, 'assets')}`);
    res.writeHead(200, { 'content-type': type, 'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache' });
    if (req.method === 'HEAD') { res.end(); return; }
    createReadStream(file).pipe(res);
  } catch { res.writeHead(500); res.end('Error'); }
}).listen(port, '0.0.0.0', () => console.log(`client served on :${port} from ${root}`));
