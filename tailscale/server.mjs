import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {panel} from './panel.mjs';
import {credentials,copyToken,machine} from './windows.mjs';
import {transport} from './transport.mjs';

if (process.argv[2] === '--copy') {
  copyToken(credentials());
  console.log('Токен скопирован. Не отправляйте его в чат.');
  process.exit(0);
}
if (process.argv[2] !== '--panel' || !process.stdin.isTTY || !process.stdout.isTTY) {
  console.error('Откройте START.cmd в отдельном интерактивном окне.');
  process.exit(2);
}

const ui = panel();
let active, url = '', state = 'off';
function update(note) {
  if (ui.stdin.writable) ui.stdin.write(JSON.stringify({state,url,note}) + '\n');
}
function stop(note) {
  const prior = active;
  active = undefined;
  state = 'off';
  if (prior) {
    prior.reset();
    prior.server.close();
    if (prior.tunnel?.pid && prior.tunnel.exitCode === null) prior.tunnel.kill();
  }
  update(note);
}
function start() {
  if (active) return;
  state = 'starting';
  update('Проверяем Tailscale и свободные порты…');
  let target;
  try {
    target = machine();
    url = 'https://' + target.dns + '/mcp';
  } catch (e) {
    return stop(e.message.startsWith('Command failed') ? 'Проверьте вход в Tailscale.' : e.message);
  }
  const session = transport(credentials());
  active = session;
  const fail = note => { if (active === session) stop(note); };
  session.server.on('error',()=>fail('Порт 3000 занят. Другие программы не затронуты.'));
  session.server.listen(3000,'127.0.0.1',() => {
    if (active !== session) return session.server.close();
    update('Дождитесь запуска Funnel. Если потребуется разрешение, откройте ссылку из окна START.');
    const tunnel = session.tunnel = spawn(target.cli,['funnel','--https=443','3000'],{stdio:['ignore','pipe','pipe']});
    const origin = 'https://' + target.dns;
    const show = line => {
      if (session !== active) return;
      console.log(line);
      if (state === 'starting' && line.includes(origin)) {
        state = 'on';
        console.log('MCP URL  ' + url + '\nSSE URL  ' + origin + '/sse');
        update('Funnel запущен. Вставьте ссылку и Bearer token в настройки вашего ИИ.');
      }
    };
    for (const input of [tunnel.stdout,tunnel.stderr]) createInterface({input}).on('line',show);
    tunnel.on('error',()=>fail('Не удалось запустить Tailscale.'));
    tunnel.on('exit',()=>fail('Funnel остановлен. Проверьте сообщения в окне START.'));
  });
}

createInterface({input:ui.stdout}).on('line',action=>{
  try {
    switch (action.trim()) {
      case 'ready':
        try { url = 'https://' + machine(false).dns + '/mcp'; } catch {}
        update('Включение откроет публичный адрес Tailscale Funnel с защитой Bearer token.');
        break;
      case 'start': start(); break;
      case 'stop': stop('MCP отключён. Панель можно оставить открытой.'); break;
      case 'copy':
        copyToken(credentials());
        update('Токен скопирован. Вставьте его в поле Bearer token и очистите буфер обмена.');
        break;
      case 'rotate': {
        const next = credentials(true);
        active?.reset(next);
        update('Старый токен отозван. Скопируйте новый токен и обновите его в клиенте.');
        break;
      }
    }
  } catch {
    stop('Операция не завершена. Проверьте доступ к профилю Windows и буферу обмена.');
  }
});
function quit(code) { stop(''); process.exit(code); }
ui.on('error',()=>quit(1));
ui.stdin.on('error',()=>quit(1));
ui.on('exit',code=>quit(code || 0));
process.on('SIGINT',()=>quit(0));
process.on('exit',()=>{if (active?.tunnel?.pid) active.tunnel.kill(); if(ui.pid && ui.exitCode===null) ui.kill();});
