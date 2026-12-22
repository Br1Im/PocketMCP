// Optional MCP transport. The EXE asks for local approval for every command.
import http from 'node:http';
import {spawn} from 'node:child_process';
import {randomBytes, timingSafeEqual} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {existsSync} from 'node:fs';

const release = fileURLToPath(new URL('./PocketMCP.exe', import.meta.url));
const exe = existsSync(release) ? release : fileURLToPath(new URL('./dist/PocketMCP.exe', import.meta.url));
if (!existsSync(exe)) throw Error('Missing dist/PocketMCP.exe');
const token = randomBytes(32).toString('hex');
const secret = Buffer.from('Bearer ' + token);
let busy = false;
const streams = new Map();

function invoke(message, response) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, ['--approval-only'], {stdio:['pipe','pipe','ignore']});
    const abort = () => child.kill();
    const timeout = setTimeout(abort, 130000);
    response.on('close', abort);
    let output = '';
    child.stdout.setEncoding('utf8').on('data', chunk => output += chunk);
    child.on('error', reject);
    child.stdin.on('error', () => {});
    child.on('close', code => {
      clearTimeout(timeout);
      response.off('close', abort);
      if (code !== 0 || !output.trim()) reject(Error('MCP stopped'));
      else resolve(output.trim());
    });
    child.stdin.end(JSON.stringify(message) + '\n');
  });
}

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
server.on('error', () => {console.error('Port 39741 unavailable'); process.exit(1);});
server.listen(39741,'127.0.0.1',() => {
  console.log('Pocket MCP | Bearer token (private):\n' + token);
  console.log('URL: append /mcp or /sse to your HTTPS address. Ctrl+C to stop.');
  if (process.argv.includes('--funnel')) {
    const tunnel = spawn(process.env.ProgramFiles + '/Tailscale/tailscale.exe',['funnel','--https=8443','39741'],{stdio:['inherit','pipe','pipe']});
    const show = chunk => {
      process.stdout.write(chunk);
      const address = chunk.toString().match(/https:\/\/[\w.-]+\.ts\.net:8443/);
      if (address) console.log('\nMCP URL: ' + address[0] + '/mcp\nSSE URL: ' + address[0] + '/sse\n');
    };
    tunnel.stdout.on('data',show);
    tunnel.stderr.on('data',show);
    tunnel.on('error',()=>{console.error('Install Tailscale first.');process.exit(1);});
    tunnel.on('exit',code => process.exit(code || 0));
  }
});


