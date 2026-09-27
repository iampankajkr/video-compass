import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const file = fileURLToPath(new URL('./fixture-site/index.html', import.meta.url));
const server = createServer(async (_request, response) => {
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  response.end(await readFile(file));
});
server.listen(Number(process.env.FIXTURE_PORT ?? 4173), '127.0.0.1');
