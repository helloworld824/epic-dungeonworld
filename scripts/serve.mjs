import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';

const root = resolve('dist');
const types = { '.html': 'text/html', '.css': 'text/css', '.mjs': 'text/javascript', '.json': 'application/json' };
const port = Number(process.env.DW_PREVIEW_PORT || 4173);
const mount = (process.env.DW_PREVIEW_PREFIX || '').replace(/\/$/, '');

createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (!path.startsWith(mount + '/')) throw new Error('Unknown path');
    let target = resolve(root, '.' + path.slice(mount.length));
    if (target !== root && !target.startsWith(root + sep)) throw new Error('Unknown path');
    if ((await stat(target)).isDirectory()) target = resolve(target, 'index.html');
    const body = await readFile(target);
    res.writeHead(200, { 'content-type': (types[extname(target)] || 'application/octet-stream') + '; charset=utf-8' });
    res.end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}${mount}/`));
