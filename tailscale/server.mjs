import http from 'node:http';
import {panel} from './panel.mjs';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {spawn} from 'node:child_process';
import {credentials,copyToken,machine} from './windows.mjs';
import {invoke} from './mcp.mjs';

const mode = process.argv[2];
if (!['--share','--copy','--rotate'].includes(mode)) process.exit(2);
if (mode === '--share' && (!process.stdin.isTTY || !process.stdout.isTTY)) {
  console.error('Откройте START.cmd в отдельном интерактивном окне.');
  process.exit(1);
}
let target;
try {
  if (mode === '--share') target = machine();
} catch (error) {console.error(error.message);process.exit(1);}
const token = credentials(mode === '--rotate');
if (mode === '--copy' || mode === '--rotate') {
  copyToken(token);
  console.log('Токен скопирован. Вставьте в поле Bearer token и очистите буфер обмена.');
  process.exit(0);
}
const secret = Buffer.from('Bearer ' + token);
let busy = false;
const streams = new Map();

const server = http.createServer(async (req,res) => {
  const end = (status, data = '') => {res.writeHead(status); res.end(data);};
  res.setHeader('Cache-Control', 'no-store');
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

server.on('error', () => {console.error('Не удалось занять 127.0.0.1:3000. Проверьте, не запущена ли другая копия.'); process.exit(1);});
server.listen(3000,'127.0.0.1',() => {

  console.log('После подтверждения Funnel используйте настройки ниже.');
  console.log('MCP URL   https://' + target.dns + '/mcp');
  console.log('SSE URL   https://' + target.dns + '/sse');
  console.log('Bearer token   запустите TOKEN.cmd для копирования.');
  console.log('Оставьте окно открытым. Для остановки нажмите Ctrl+C.');
  const tunnel = spawn(target.cli,['funnel','--https=443','3000'],{stdio:['ignore','inherit','inherit']});
  const window = panel(target.dns);
  window.on('error',()=>console.error('Используйте URL из консоли и TOKEN.cmd.'));
  window.on('exit',code=>{if(code===0) process.exit(0);});
  process.on('exit',()=>{if(window.pid && window.exitCode===null) window.kill();});
  tunnel.on('error',()=>{console.error('Не удалось запустить Tailscale.');process.exit(1);});
  tunnel.on('exit',code=>process.exit(code || 0));
  process.on('exit',()=>{if (tunnel.exitCode === null) tunnel.kill();});
  process.on('SIGINT',()=>process.exit(0));
});
