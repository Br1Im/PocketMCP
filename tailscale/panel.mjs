import {spawn} from 'node:child_process';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

export const layout = String.raw`
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()
[Console]::OutputEncoding=New-Object Text.UTF8Encoding($false)
$gate=New-Object Threading.Mutex($false,'Local\PocketMCPControlPanel')
if (!$gate.WaitOne(0)){[void][Windows.Forms.MessageBox]::Show('Панель уже открыта.','Pocket MCP');exit}
$f=New-Object Windows.Forms.Form
$f.Text='Pocket MCP   /   Tailscale   •   1.4'
$f.Icon=New-Object Drawing.Icon((Join-Path $PWD 'pocket.ico'))
$f.StartPosition='CenterScreen'
$f.FormBorderStyle='FixedSingle'
$f.MaximizeBox=$false
$f.ClientSize=New-Object Drawing.Size(720,657)
$f.BackColor=[Drawing.Color]::FromArgb(12,17,39)
$f.ForeColor=[Drawing.Color]::White
$f.Font=New-Object Drawing.Font('Segoe UI',10)
$cyan=[Drawing.Color]::FromArgb(66,239,222)
$pink=[Drawing.Color]::FromArgb(255,151,205)
$muted=[Drawing.Color]::FromArgb(185,199,230)
$slate=[Drawing.Color]::FromArgb(33,40,73)
$hero=New-Object Windows.Forms.PictureBox
$hero.SetBounds(0,0,720,240)
$hero.SizeMode='Zoom'
$hero.Image=[Drawing.Image]::FromFile((Join-Path $PWD 'pixel.png'))
$f.Controls.Add($hero)
function New-Caption($text,$x,$y,$w,$h,$color){
  $label=New-Object Windows.Forms.Label
  $label.SetBounds($x,$y,$w,$h)
  $label.ForeColor=$color
  $label.Text=$text
  $f.Controls.Add($label)
  return $label
}
function New-ActionButton($text,$x,$y,$w,$color){
  $b=New-Object Windows.Forms.Button
  $b.SetBounds($x,$y,$w,42)
  $b.Text=$text
  $b.ForeColor=$f.BackColor
  $b.BackColor=$color
  $b.FlatStyle='Flat'
  $b.FlatAppearance.BorderSize=0
  $b.Cursor='Hand'
  $b.Font=New-Object Drawing.Font('Segoe UI',10,[Drawing.FontStyle]::Bold)
  $f.Controls.Add($b)
  return $b
}
function Send-Action($action){[Console]::WriteLine($action);[Console]::Out.Flush()}
$bars=0..4 | ForEach-Object {
  $bar=New-Object Windows.Forms.Panel
  $bar.SetBounds((30+7*$_),286,4,8)
  $bar.BackColor=$muted
  $f.Controls.Add($bar)
  $bar
}
$status=New-Caption 'MCP выключен' 80 265 375 35 $f.ForeColor
$status.Font=New-Object Drawing.Font('Segoe UI',15,[Drawing.FontStyle]::Bold)
$toggle=New-ActionButton 'Включить MCP' 477 262 213 $cyan
$toggle.Enabled=$false
$title=New-Caption 'Ссылка MCP' 28 325 658 24 $muted
$field=New-Object Windows.Forms.TextBox
$field.ReadOnly=$true
$field.SetBounds(30,359,422,28)
$field.BackColor=$slate
$field.ForeColor=$f.ForeColor
$field.Font=New-Object Drawing.Font('Consolas',11)
$field.Text='Войдите в Tailscale'
$f.Controls.Add($field)
$copy=New-ActionButton 'Скопировать ссылку' 477 350 213 $cyan
$copy.Enabled=$false
$token=New-ActionButton 'Скопировать токен' 30 412 321 $pink
$rotate=New-ActionButton 'Сменить токен' 369 412 321 $slate
$rotate.ForeColor=$pink
$note=New-Caption 'Проверяем Tailscale…' 28 473 666 54 $f.ForeColor
$rule=New-Object Windows.Forms.Panel
$rule.SetBounds(30,535,660,1)
$rule.BackColor=$slate
$f.Controls.Add($rule)
$tip=New-Caption 'Доступ к ПК   /   Только после подтверждения в окне START' 28 553 666 26 $cyan
$help=New-Caption 'PowerShell может читать и менять файлы с вашими правами. Проверяйте всю команду перед запуском. Для отказа нажмите Enter.' 28 585 666 64 $muted
$script:state='off'
$toggle.Add_Click({
  $toggle.Enabled=$false
  if ($script:state -eq 'off'){Send-Action 'start'}else{Send-Action 'stop'}
})
$copy.Add_Click({
  try {[Windows.Forms.Clipboard]::SetText($field.Text); $note.Text='Ссылка скопирована. Вставьте её в поле URL в настройках MCP.'}
  catch {$note.Text='Буфер обмена занят. Повторите попытку.'}
})
$token.Add_Click({Send-Action 'copy'})
$rotate.Add_Click({
  $choice=[Windows.Forms.MessageBox]::Show($f,'Старый токен перестанет работать, текущие подключения прервутся. После смены вставьте новый токен в настройки ИИ. Продолжить?','Сменить токен', 'YesNo','Question','Button2')
  if ($choice -eq 'Yes'){Send-Action 'rotate'}
})
function Show-State($eventData){
  $script:state=$eventData.state
  $note.Text=$eventData.note
  $toggle.Enabled=$true
  $copy.Enabled=[bool]$eventData.url
  if($eventData.url){$field.Text=$eventData.url}
  switch($script:state){
    'off' {$status.Text='MCP выключен';$toggle.Text='Включить MCP';$toggle.BackColor=$cyan;$status.ForeColor=$f.ForeColor}
    'starting' {$status.Text='Подключение…';$toggle.Text='Отменить';$toggle.BackColor=$pink;$status.ForeColor=$pink}
    'on' {$status.Text='MCP включён';$toggle.Text='Выключить MCP';$toggle.BackColor=$pink;$status.ForeColor=$cyan}
  }
}
$reader=[IO.StreamReader]::new([Console]::OpenStandardInput(),[Text.Encoding]::UTF8)
$script:pending=$reader.ReadLineAsync()
$timer=New-Object Windows.Forms.Timer
$timer.Interval=100
$script:frame=0
$timer.Add_Tick({
  if ($script:pending.IsCompleted){
    $line=$script:pending.GetAwaiter().GetResult()
    if($null -eq $line){$timer.Stop();$f.Close();return}
    Show-State ($line | ConvertFrom-Json)
    $script:pending=$reader.ReadLineAsync()
  }
  $script:frame=($script:frame+1)%60
  for($i=0;$i -lt 5;$i++){
    $h=6
    $c=$muted
    if($script:state -eq 'on'){
      $h=8+[int](18*[Math]::Abs([Math]::Sin($script:frame*[Math]::PI/10+$i*0.8)))
      $c=$cyan
    }elseif($script:state -eq 'starting'){
      $h=6+4*(($script:frame+$i)%5)
      $c=$pink
    }elseif(($script:frame%30) -eq $i){$h=11}
    $bars[$i].BackColor=$c
    $bars[$i].SetBounds((30+7*$i),(283-[int]($h/2)),4,$h)
  }
})
$f.Add_Shown({Send-Action 'ready';$timer.Start()})
[Windows.Forms.Application]::Run($f)
$timer.Stop()
$hero.Image.Dispose()
$gate.ReleaseMutex()
$gate.Dispose()
`;

export function panel() {
  const env = {...process.env};
  for (const k of Object.keys(env)) if (k.toLowerCase()==='psmodulepath') delete env[k];
  return spawn(join(env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
    ['-STA','-NoProfile','-NonInteractive','-Command',layout],
    {cwd:fileURLToPath(new URL('.',import.meta.url)),env,stdio:['pipe','pipe','inherit']});
}
