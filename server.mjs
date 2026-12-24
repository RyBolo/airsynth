// Serves public/ to this computer only. Browsers need http://localhost (not a file) for the camera.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('./public', import.meta.url)), port = Number(process.env.PORT) || 5177;
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm' };

createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = normalize(join(root, path === '/' ? 'index.html' : path));
    if (!file.startsWith(root + sep)) throw new Error('outside public');
    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache',
      // Blocks the page from contacting any other server, so video can't leave the computer.
      'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; img-src 'self' data:; object-src 'none'",
    });
    res.end(body);
  } catch { res.writeHead(404).end('Not found'); }
}).on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} is busy. Airsynth may already be running: http://localhost:${port}` : e.message);
  process.exit(1);
}).listen(port, '127.0.0.1', () => console.log(`Airsynth is running at http://localhost:${port}  (Ctrl+C to stop)`));
