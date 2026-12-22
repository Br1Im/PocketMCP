import http from 'node:http';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {invoke} from './mcp.mjs';

export function transport(token) {
  let secret = Buffer.from('Bearer ' + token);
  let busy = false;
  const streams = new Map();

  const server = http.createServer(async (req,res) => {
    const end = (status, data = '') => {res.writeHead(status); res.end(data);};
    res.setHeader('Cache-Control', 'no-store');
    const sessionKey = secret;
    const provided = Buffer.from(req.headers.authorization || '');
    if (secret.length !== provided.length || !timingSafeEqual(secret, provided)) {
      res.setHeader('WWW-Authenticate','Bearer');
      return end(401);
    }
    if (req.headers.origin) return end(403);
    const url = new URL('http://localhost' + req.url);
    if (req.method === 'GET' && url.pathname === '/sse') {
      if (streams.size >= 8) return end(429);
      const id = randomBytes(20).toString('hex');
      streams.set(id,res);
      res.writeHead(200, {'Content-Type':'text/event-stream'});
      res.write('event: endpoint\ndata: /messages?sessionId=' + id + '\n\n');
      const keepAlive = setInterval(() => res.write(': ping\n\n'),20000);
      res.on('close', () => {clearInterval(keepAlive); streams.delete(id);});
      return;
    }
    if (req.method !== 'POST') return end(405);
    const stream = url.pathname === '/messages' && streams.get(url.searchParams.get('sessionId'));
    if (!stream && !['/mcp','/sse'].includes(url.pathname)) return end(404);
    if (!req.headers['content-type']?.startsWith('application/json')) return end(415);
    let message;
    try {
      let raw = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 65536) return end(413);
      }
      message = JSON.parse(raw);
      if (message?.jsonrpc !== '2.0' || typeof message.method !== 'string') return end(400);
    } catch {return end(400);}
    if (secret !== sessionKey || res.destroyed) return end(401);
    if (!Object.hasOwn(message,'id')) return end(202);
    if (busy) return end(429);
    busy = true;
    try {
      if (stream) end(202);
      const data = await invoke(message, stream || res);
      if (stream) stream.write('event: message\ndata: ' + data + '\n\n');
      else { res.setHeader('Content-Type','application/json'); end(200,data); }
    } catch { if (!stream) end(500); }
    finally { busy = false; }
  });


  const sockets = new Set();
  server.on('connection', socket => {
    sockets.add(socket);
    socket.once('close',()=>sockets.delete(socket));
  });
  function reset(next) {
    secret = next ? Buffer.from('Bearer ' + next) : randomBytes(64);
    for(const socket of sockets) socket.destroy();
    streams.clear();
  }
  return {server, reset};
}
