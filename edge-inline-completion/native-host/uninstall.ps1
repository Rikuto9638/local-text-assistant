# Native Messaging ホストの登録を解除する。
$ErrorActionPreference = "Stop"

$hostName = "com.localassistant.inline_completion"
$regKey = "HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\$hostName"
$manifestPath = Join-Path $PSScriptRoot "$hostName.json"

if (Test-Path $regKey) {
    Remove-Item -Path $regKey -Force -Confirm:$false
    Write-Host "レジストリキーを削除しました: $regKey"
} else {
    Write-Host "レジストリキーは存在しません: $regKey"
}

if (Test-Path $manifestPath) {
    Remove-Item -Path $manifestPath -Force -Confirm:$false
    Write-Host "マニフェストを削除しました: $manifestPath"
}
