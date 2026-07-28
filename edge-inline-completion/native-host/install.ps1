# Edge に Native Messaging ホストを登録する。
# 使い方:
#   .\install.ps1 -ExtensionId <edge://extensions で確認した拡張機能 ID>
param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[a-p]{32}$')]
    [string]$ExtensionId
)

$ErrorActionPreference = "Stop"

$hostName = "com.localassistant.inline_completion"
$hostDir = $PSScriptRoot
$batPath = Join-Path $hostDir "host.bat"
$manifestPath = Join-Path $hostDir "$hostName.json"

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Error "node が見つかりません。Node.js をインストールしてください。"
}

$manifest = [ordered]@{
    name            = $hostName
    description     = "Local inline completion native host"
    path            = $batPath
    type            = "stdio"
    allowed_origins = @("chrome-extension://$ExtensionId/")
}
$manifest | ConvertTo-Json | Set-Content -Path $manifestPath -Encoding utf8

$regKey = "HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\$hostName"
New-Item -Path $regKey -Force | Out-Null
Set-ItemProperty -Path $regKey -Name "(default)" -Value $manifestPath

Write-Host "登録が完了しました。"
Write-Host "  マニフェスト : $manifestPath"
Write-Host "  レジストリ   : $regKey"
Write-Host "Edge の拡張機能を再読み込みしてから動作確認してください。"
