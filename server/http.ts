import { createServer, type IncomingMessage } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/** Serves web-standard requests and answers with Node. */
export function listen(origin: string, answer: (request: Request, raw: IncomingMessage) => Promise<Response>) {
  const server = createServer(async (req, res) => {
    try {
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) for (const one of [v ?? []].flat()) headers.append(k, one);
      const bare = req.method === 'GET' || req.method === 'HEAD';
      const out = await answer(new Request(new URL(req.url ?? '/', origin), { method: req.method, headers, ...(bare ? {} : { body: Readable.toWeb(req) as BodyInit, duplex: 'half' }) } as RequestInit), req);
      res.writeHead(out.status, Object.fromEntries(out.headers));
      if (out.body && req.method !== 'HEAD') await pipeline(Readable.fromWeb(out.body as any), res); else res.end();
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error('[http]', e);
      if (res.headersSent) res.destroy(); else res.writeHead(500).end();
    }
  });
  server.requestTimeout = 10 * 60_000;
  return server;
}
