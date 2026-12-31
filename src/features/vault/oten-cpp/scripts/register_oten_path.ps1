# Register OTen in current user's Windows PATH (no admin rights required).
# Typing `oten` in Windows Terminal or CMD will launch OTen.exe detached.
param(
    [Parameter(Mandatory = $true)]
    [string]$InstallDir
)

$resolved = (Resolve-Path -LiteralPath $InstallDir -ErrorAction Stop).Path
$exePath = Join-Path $resolved "OTen.exe"

if (-not (Test-Path -LiteralPath $exePath)) {
    throw "OTen.exe was not found in '$resolved'. Build the Release target first."
}

$currentPath = [Environment]::GetEnvironmentVariable("Path", "User")
$entries = if ([string]::IsNullOrWhiteSpace($currentPath)) { @() } else { $currentPath -split ";" }

if ($entries -contains $resolved) {
    Write-Host "[OK] '$resolved' is already registered in your user PATH."
    exit 0
}

Write-Host "This will add '$resolved' to your USER PATH so typing 'oten' launches OTen.exe."
$reply = Read-Host "Type 'CONFIRM' to update your user PATH"
if ($reply -ne "CONFIRM") {
    Write-Host "[INFO] Cancelled. PATH was not modified."
    exit 0
}

$newPath = ($entries + $resolved) -join ";"
[Environment]::SetEnvironmentVariable("Path", $newPath, "User")
Write-Host "[OK] Registered. Open a new terminal window and type: oten"
