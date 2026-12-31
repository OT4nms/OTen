# One-step Windows 10/11 build + optional user PATH registration for OTen.exe
param(
    [string]$BuildDir = "build"
)

$ErrorActionPreference = "Stop"

if (-not $env:VCPKG_ROOT) {
    throw "VCPKG_ROOT is not set. Install vcpkg and set VCPKG_ROOT first."
}

$here = (Get-Location).Path
if ($here -match '[^\x00-\x7F]') {
    throw "Current path contains non-ASCII characters ('$here'). Move oten-cpp to a plain ASCII path like C:\oten-cpp and run again."
}

$toolchain = Join-Path $env:VCPKG_ROOT "scripts\buildsystems\vcpkg.cmake"

$qtPrefix = $env:Qt6_DIR
if (-not $qtPrefix -and (Test-Path "C:\Qt")) {
    $found = Get-ChildItem "C:\Qt" -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match '^6\.' } |
        Sort-Object Name -Descending |
        ForEach-Object {
            Get-ChildItem $_.FullName -Directory -ErrorAction SilentlyContinue |
                Where-Object { $_.Name -like 'msvc*' } |
                Sort-Object Name -Descending |
                Select-Object -First 1
        } | Select-Object -First 1
    if ($found) { $qtPrefix = $found.FullName }
}

if (-not $qtPrefix) {
    Write-Host "[INFO] Prebuilt Qt 6 not found in C:\Qt (much faster than compiling from source)."
    Write-Host "Install it in ~2 min via:"
    Write-Host "  pip install aqtinstall"
    Write-Host "  aqt install-qt windows desktop 6.8.2 win64_msvc2022_64 -O C:\Qt"
    throw "Qt 6 not found. Set Qt6_DIR or install prebuilt Qt 6 to C:\Qt."
}

Write-Host "[INFO] Using Qt 6 at: $qtPrefix"
Write-Host "[1/4] Configuring OTen (C++20 + prebuilt Qt 6 + libsodium + SQLite3)..."
cmake -B $BuildDir -S . -DCMAKE_TOOLCHAIN_FILE="$toolchain" -DVCPKG_TARGET_TRIPLET=x64-windows -DCMAKE_PREFIX_PATH="$qtPrefix"
if ($LASTEXITCODE -ne 0) { throw "CMake configure failed (exit $LASTEXITCODE)." }

Write-Host "[2/4] Building Release OTen.exe..."
cmake --build $BuildDir --config Release
if ($LASTEXITCODE -ne 0) { throw "CMake build failed (exit $LASTEXITCODE)." }

Write-Host "[3/4] Running security self-tests..."
ctest --test-dir $BuildDir -C Release --output-on-failure
if ($LASTEXITCODE -ne 0) { throw "Security tests failed (exit $LASTEXITCODE)." }

$releaseDir = (Resolve-Path (Join-Path $BuildDir "Release")).Path
Copy-Item -LiteralPath ".\scripts\oten.cmd" -Destination (Join-Path $releaseDir "oten.cmd") -Force

Write-Host "[4/4] Registering 'oten' command in your Windows user PATH (optional)..."
& ".\scripts\register_oten_path.ps1" -InstallDir $releaseDir
Write-Host ""
Write-Host "[OK] Done! Open a new Windows Terminal or CMD and type: oten"
