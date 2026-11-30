# تثبيت نظام إدارة الصيانة كخدمة تعمل تلقائياً مع تشغيل Windows
# الاستخدام: شغّل install.bat (يطلب صلاحية المسؤول تلقائياً)
param([int]$Port = 3000)

$ErrorActionPreference = 'Stop'
$App = Split-Path -Parent $PSScriptRoot
$TaskName = 'MaintenancePro'
$RuleName = 'Maintenance Pro'

function Say($msg, $color = 'Gray') { Write-Host "  $msg" -ForegroundColor $color }
Write-Host ''
Write-Host '  ===== تثبيت نظام إدارة الصيانة =====' -ForegroundColor Cyan
Write-Host ''

# 1) صلاحية المسؤول
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { Say 'يجب التشغيل كمسؤول (Run as administrator). استخدم install.bat' 'Red'; exit 1 }

# 2) Node.js
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) { Say 'Node.js غير مثبت. حمّله من https://nodejs.org (نسخة LTS) ثم أعد التثبيت.' 'Red'; exit 1 }
$node = $nodeCmd.Source
$ver = [version]((& $node -v).TrimStart('v'))
if ($ver -lt [version]'22.13.0') { Say "إصدار Node.js الحالي $ver قديم. المطلوب 22.13 أو أحدث." 'Red'; exit 1 }
Say "Node.js $ver  ✔" 'Green'

# 3) تحذير مجلد OneDrive (المزامنة قد تتلف قاعدة البيانات)
if ($App -match 'OneDrive') {
  Say 'تنبيه: النظام موجود داخل مجلد OneDrive.' 'Yellow'
  Say 'يُنصح بنقل المجلد إلى C:\MaintenancePro ثم إعادة التثبيت من هناك.' 'Yellow'
}

# 4) مهمة تعمل عند بدء تشغيل الجهاز (حتى بدون تسجيل دخول) وتعيد التشغيل تلقائياً عند التوقف
New-Item -ItemType Directory -Force (Join-Path $App 'data') | Out-Null
$log = Join-Path $App 'data\server.log'
$cmdArgs = "/c `"`"$node`" `"$App\server\index.js`" --port=$Port >> `"$log`" 2>&1`""
$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument $cmdArgs -WorkingDirectory $App
$trigger = New-ScheduledTaskTrigger -AtStartup
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)

if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
  Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
}
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
Say 'التشغيل التلقائي مع Windows  ✔' 'Green'

# 5) جدار الحماية: السماح لأجهزة الشبكة الداخلية بالدخول
Get-NetFirewallRule -DisplayName $RuleName -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule -DisplayName $RuleName -Direction Inbound -Protocol TCP -LocalPort $Port -Action Allow -Profile Domain,Private | Out-Null
Say "فتح المنفذ $Port في جدار الحماية (الشبكات الخاصة)  ✔" 'Green'

# 6) التشغيل والتحقق
Start-ScheduledTask -TaskName $TaskName
$ok = $false
for ($i = 0; $i -lt 15 -and -not $ok; $i++) {
  Start-Sleep -Seconds 1
  try { Invoke-WebRequest "http://localhost:$Port/api/public/branding" -UseBasicParsing -TimeoutSec 3 | Out-Null; $ok = $true } catch {}
}
Write-Host ''
if (-not $ok) {
  Say 'لم يبدأ النظام. راجع السجل:' 'Red'
  Say $log 'Red'
  exit 1
}

Say 'النظام يعمل الآن ✔' 'Green'
Write-Host ''
Say "بوابة الإدارة (من هذا الجهاز):   http://localhost:$Port/admin/" 'White'
$ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
  Select-Object -ExpandProperty IPAddress
foreach ($ip in $ips) {
  Say "من الجوالات والأجهزة الأخرى:     http://${ip}:$Port/employee/   و   http://${ip}:$Port/admin/" 'White'
}
Write-Host ''
Say 'أول دخول للإدارة: admin / admin123 (سيُطلب تغييرها)' 'Yellow'
Say 'ملاحظة: إذا كانت شبكة الجهاز مصنفة "عامة" (Public) غيّرها إلى "خاصة" (Private) ليدخل الموظفون.' 'Yellow'
Write-Host ''
