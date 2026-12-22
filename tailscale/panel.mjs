import {spawn} from 'node:child_process';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const layout = String.raw`
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()
$f=New-Object Windows.Forms.Form
$f.Text='Pocket MCP   /   Tailscale   •   1.3'
$f.StartPosition='CenterScreen'
$f.FormBorderStyle='FixedSingle'
$f.MaximizeBox=$false
$f.ClientSize=New-Object Drawing.Size(720,550)
$f.BackColor=[Drawing.Color]::FromArgb(12,17,39)
$f.ForeColor=[Drawing.Color]::White
$f.Font=New-Object Drawing.Font('Segoe UI',11)
$cyan=[Drawing.Color]::FromArgb(66,239,222)
$pink=[Drawing.Color]::FromArgb(255,151,205)
$hero=New-Object Windows.Forms.PictureBox
$hero.SetBounds(0,0,720,240)
$hero.SizeMode='Zoom'
$hero.Image=[Drawing.Image]::FromFile((Join-Path $PWD 'pixel.png'))
$f.Controls.Add($hero)
function New-Caption($text,$y,$height,$color){
  $label=New-Object Windows.Forms.Label
  $label.SetBounds(28,$y,664,$height)
  $label.ForeColor=$color
  $label.Text=$text
  $f.Controls.Add($label)
  return $label
}
function New-ActionButton($text,$x,$color){
  $button=New-Object Windows.Forms.Button
  $button.SetBounds($x,346,322,48)
  $button.Text=$text
  $button.ForeColor=$f.BackColor
  $button.BackColor=$color
  $button.FlatStyle='Flat'
  $button.FlatAppearance.BorderSize=0
  $button.Cursor='Hand'
  $f.Controls.Add($button)
  return $button
}
$url='https://'+$env:POCKET_DNS+'/mcp'
$title=New-Caption 'Tailscale Funnel   /   Адрес сервера MCP' 263 28 $cyan
$field=New-Object Windows.Forms.TextBox
$field.ReadOnly=$true
$field.SetBounds(30,300,662,32)
$field.BackColor=[Drawing.Color]::FromArgb(33,40,73)
$field.ForeColor=$f.ForeColor
$field.Text=$url
$f.Controls.Add($field)
$copy=New-ActionButton 'Скопировать ссылку' 30 $cyan
$token=New-ActionButton 'Скопировать Bearer token' 370 $pink
$note=New-Caption 'Дождитесь подтверждения Funnel в окне START. Если Tailscale запросит разрешение, откройте ссылку из консоли.' 410 62 $f.ForeColor
$tip=New-Caption 'Проверяйте команды в окне START. Закрытие этой панели остановит сервер.' 484 58 $cyan
$copy.Add_Click({
  try {[Windows.Forms.Clipboard]::SetText($url); $note.Text='Ссылка скопирована. Вставьте её в поле URL в настройках MCP.'}
  catch {$note.Text='Буфер обмена занят. Повторите попытку.'}
})
$token.Add_Click({
  & $env:POCKET_NODE server.mjs --copy
  if ($LASTEXITCODE -eq 0) {$note.Text='Токен скопирован. Вставьте его в поле Bearer token и очистите буфер обмена. Не отправляйте токен в чат.'}
  else {$note.Text='Не удалось скопировать токен. Проверьте окно START.'}
})
$f.ActiveControl=$copy
[Windows.Forms.Application]::Run($f)
$hero.Image.Dispose()
`;

export function panel(dns) {
  const env = {...process.env,POCKET_DNS:dns,POCKET_NODE:process.execPath};
  for (const k of Object.keys(env)) if (k.toLowerCase()==='psmodulepath') delete env[k];
  return spawn(join(env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
    ['-STA','-NoProfile','-NonInteractive','-Command',layout],
    {cwd:fileURLToPath(new URL('.',import.meta.url)),env,stdio:['ignore','inherit','inherit']});
}
