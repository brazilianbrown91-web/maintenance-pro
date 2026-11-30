# إزالة التشغيل التلقائي لنظام إدارة الصيانة — البيانات (مجلد data) تبقى كما هي
$ErrorActionPreference = 'Stop'
$TaskName = 'MaintenancePro'
$RuleName = 'Maintenance Pro'

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { Write-Host '  يجب التشغيل كمسؤول. استخدم uninstall.bat' -ForegroundColor Red; exit 1 }

if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
  Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
}
# stop any node process still running this app
$app = Split-Path -Parent $PSScriptRoot
Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
  Where-Object { $_.CommandLine -like "*$app*server*index.js*" } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Get-NetFirewallRule -DisplayName $RuleName -ErrorAction SilentlyContinue | Remove-NetFirewallRule

Write-Host ''
Write-Host '  تم إيقاف النظام وإزالة التشغيل التلقائي ✔ (البيانات محفوظة في مجلد data)' -ForegroundColor Green
Write-Host ''
