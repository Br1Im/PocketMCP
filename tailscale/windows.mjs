import {execFile, execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync, mkdirSync, renameSync} from 'node:fs';
import {join} from 'node:path';
import {createInterface} from 'node:readline/promises';

const ps = join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
const args = ['-NoProfile','-NonInteractive','-Command'];
const systemEnv = {...process.env};
for (const key of Object.keys(systemEnv)) if (key.toLowerCase() === 'psmodulepath') delete systemEnv[key];
const directory = join(process.env.LOCALAPPDATA,'PocketMCP');
const file = join(directory,'access.dpapi');

export function credentials(rotate = false) {
  mkdirSync(directory,{recursive:true});
  if (!existsSync(file) || rotate) {
    const value = randomBytes(32).toString('hex');
    const protectedValue = execFileSync(ps,[...args,
      '$ErrorActionPreference="Stop"; ConvertTo-SecureString ([Console]::In.ReadToEnd()) -AsPlainText -Force | ConvertFrom-SecureString'
    ],{env:systemEnv,input:value,encoding:'utf8'}).trim();
    if (!protectedValue) throw Error('Windows could not protect the token');
    if (rotate) {
      const temp = file + '.' + randomBytes(8).toString('hex');
      writeFileSync(temp,protectedValue,{flag:'wx'});
      renameSync(temp,file);
    } else writeFileSync(file,protectedValue,{flag:'wx'});
    return value;
  }
  const value = execFileSync(ps,[...args,
    '$ErrorActionPreference="Stop"; $s=ConvertTo-SecureString ([Console]::In.ReadToEnd()); [System.Net.NetworkCredential]::new("",$s).Password'
  ],{env:systemEnv,input:readFileSync(file),encoding:'utf8'}).trim();
  if (!/^[0-9a-f]{64}$/.test(value)) throw Error('Invalid token');
  return value;
}

export function copyToken(value) {
  execFileSync(ps,[...args,'Set-Clipboard -Value ([Console]::In.ReadToEnd())'],{env:systemEnv,input:value});
}

export function machine(checkPort = true) {
  const cli = join(process.env.ProgramFiles,'Tailscale','tailscale.exe');
  if (!existsSync(cli)) throw Error('Установите Tailscale с https://tailscale.com/download/windows');
  const status = (...cmd) => JSON.parse(execFileSync(cli,[...cmd,'--json'],{encoding:'utf8',timeout:10000}).trim() || '{}');
  const device = status('status');
  if (device.BackendState !== 'Running') throw Error('Войдите в Tailscale.');
  const dns = device.Self.DNSName.replace(/\.$/,'');
  if (!/^[a-z0-9.-]+\.ts\.net$/i.test(dns)) throw Error('Проверьте MagicDNS в Tailscale.');
  if (!checkPort) return {cli,dns};
  const config = status('funnel','status') || {};
  

  if (config.TCP?.['443'] || config.Web?.[dns + ':443'])
    throw Error('Порт 443 уже используется. Существующий маршрут оставлен без изменений.');
  return {cli,dns};
}

export const tools = [{
  name:'run_powershell',
  description:'Request a PowerShell command on this Windows PC. Requires separate human approval on the PC. Use a short purpose and a clear, readable command. Do not retry denied requests.',
  inputSchema:{type:'object',properties:{purpose:{type:'string',maxLength:200},command:{type:'string',maxLength:4000}},required:['purpose','command']}
}];

export async function requestCommand(params, signal) {
  const {purpose, command} = params?.arguments || {};
  if (params?.name !== tools[0].name || !process.stdin.isTTY || !process.stdout.isTTY ||
      typeof purpose !== 'string' || typeof command !== 'string' ||
      purpose.length > 200 || command.length > 4000 || !command.trim() ||
      /[\p{C}\p{Zl}\p{Zp}]/u.test(purpose + command))
    throw Error('Use one readable line and an interactive Windows terminal.');

  const prompt = createInterface({input:process.stdin,output:process.stdout});
  const code = randomBytes(2).toString('hex');
  try {
    console.log('\nЗапрос от ИИ — ' + purpose);
    console.log('Команда PowerShell с правами вашей учётной записи\n\n' + command + '\n');
    const answer = await prompt.question('Для запуска введите ' + code + ' и Enter. Только Enter — отказ. ',{
      signal:AbortSignal.any([signal,AbortSignal.timeout(60000)])
    });
    if (answer !== code || signal.aborted) throw Error('Denied');
  } finally { prompt.close(); }
  return new Promise((resolve,reject) => {
    const script = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; $ErrorActionPreference='Stop';\n" + command;
    const child = execFile(ps,[...args,script],{env:systemEnv,cwd:process.env.USERPROFILE,timeout:60000,maxBuffer:128000,signal},
      (err,out,stderr) => {
        if (err) reject(Error('Command failed or timed out.'));
        else resolve((out + stderr).slice(0,64000) || 'OK');
      });
    child.stdin.end();
  });
}
