# Build the Bio Mantra debug APK (Windows PowerShell). Run from frontend/:
#   powershell -ExecutionPolicy Bypass -File .\build_apk.ps1
# Needs the Android SDK + JDK 21 from setup_android_sdk.ps1 (Gradle 8.11 cannot run on Java 25/26).
# The app's default server is, in order: $env:VITE_API_URL, VITE_API_URL in frontend/.env, else the
# online backend https://biomantra-api.onrender.com. The app's Settings page can change it later.
# Laptop + Wi-Fi demo: $env:VITE_API_URL = "http://192.168.x.x:8000"; .\build_apk.ps1
# Online (https only, no cleartext http):  $env:CAP_RELEASE = "1"; .\build_apk.ps1
# Copies the result to ..\BioMantra.apk.
$ErrorActionPreference = "Stop"
$DefaultServer = "https://biomantra-api.onrender.com"

function Get-ServerUrl {
    # Pick the server URL baked into the APK: env var, then .env, then the online backend.
    if ($env:VITE_API_URL) { return $env:VITE_API_URL }
    if (Test-Path ".env") {
        $line = Select-String -Path ".env" -Pattern '^\s*VITE_API_URL\s*=\s*(\S+)' | Select-Object -First 1
        if ($line) { return $line.Matches[0].Groups[1].Value }
    }
    return $DefaultServer
}

$server = Get-ServerUrl
$env:VITE_API_URL = $server
Write-Host "Server address built into the APK: $server"
if ($env:CAP_RELEASE -eq "1" -and $server -notlike "https://*") { throw "CAP_RELEASE=1 blocks plain http, so $server would not work. Use an https server." }
$sdk = "$env:LOCALAPPDATA\Android\Sdk"
$jdk = "$env:LOCALAPPDATA\Android\jdk-21"
if (-not (Test-Path $sdk)) { throw "Android SDK not found at $sdk. Run setup_android_sdk.ps1 first." }
if (-not (Test-Path "$jdk\bin\java.exe")) { throw "JDK 21 not found at $jdk. Run setup_android_sdk.ps1 first." }
$env:JAVA_HOME = $jdk
$env:ANDROID_HOME = $sdk
"sdk.dir=$($sdk -replace '\\','/')" | Out-File -Encoding ascii android\local.properties

function Invoke-Step([string]$What, [scriptblock]$Action) {
    # Run a native command and stop with a clear message if it fails.
    & $Action
    if ($LASTEXITCODE -ne 0) { throw "$What failed (exit code $LASTEXITCODE)" }
}

Invoke-Step "npm run build" { npm run build }
if (-not (Select-String -Path "dist\assets\*.js" -SimpleMatch $server -Quiet)) { throw "The built app does not contain $server" }
Write-Host "Checked: the built app contains $server"
Invoke-Step "cap sync" { npx cap sync android }
Push-Location android
try { Invoke-Step "gradle assembleDebug" { .\gradlew.bat assembleDebug } } finally { Pop-Location }
$apk = "android\app\build\outputs\apk\debug\app-debug.apk"
Copy-Item $apk "..\BioMantra.apk" -Force
Write-Host "APK: $((Resolve-Path ..\BioMantra.apk).Path)"
