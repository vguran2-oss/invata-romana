// Winziger statischer Server für die lokale Entwicklung: node tools/serve.mjs [port]
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const port = Number(process.argv[2]) || 8080;
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.mp3': 'audio/mpeg',
};

createServer(async (req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);

  // Nur für die Entwicklung: tools/make-icons (im Browser) speichert gerenderte PNG-Icons.
  if (req.method === 'POST' && urlPath === '/__save-icon') {
    const name = new URL(req.url, 'http://x').searchParams.get('name') ?? '';
    if (!/^[\w-]+\.png$/.test(name)) return void res.writeHead(400).end('Ungültiger Name');
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const b64 = Buffer.concat(chunks).toString('utf8').replace(/^data:image\/png;base64,/, '');
    await writeFile(join(root, 'assets', 'icons', name), Buffer.from(b64, 'base64'));
    return void res.writeHead(200).end('ok');
  }
  let file = normalize(join(root, urlPath));
  if (!file.startsWith(root)) {
    res.writeHead(403).end();
    return;
  }
  if (urlPath.endsWith('/')) file = join(file, 'index.html');
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(body);
  } catch {
    res.writeHead(404).end('Nicht gefunden');
  }
}).listen(port, () => console.log(`http://localhost:${port}/`));
