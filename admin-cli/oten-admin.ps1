param(
    [string]$BaseUrl = ""
)

$ErrorActionPreference = "Stop"

# Ensure TLS 1.2 for Windows PowerShell 5.1 compatibility
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
} catch {}

function Write-Header {
    param([string]$Title, [string]$Subtitle = "")
    Clear-Host
    Write-Host "==============================================================" -ForegroundColor DarkCyan
    Write-Host "   OTen Admin Console  |  PowerShell Live CLI" -ForegroundColor Cyan
    if ($Title) {
        Write-Host "   $Title" -ForegroundColor White
    }
    if ($Subtitle) {
        Write-Host "   $Subtitle" -ForegroundColor DarkGray
    }
    Write-Host "==============================================================" -ForegroundColor DarkCyan
    Write-Host ""
}

function Pause-Console {
    Write-Host ""
    [void](Read-Host "Press Enter to return to menu")
}

function Normalize-BaseUrl {
    param([string]$Raw)
    $u = ($Raw -as [string]).Trim().TrimEnd("/")
    if (-not $u) { return "" }
    if ($u -notmatch "^https?://") {
        $u = "https://$u"
    }
    $parsed = $null
    if (-not [Uri]::TryCreate($u, [UriKind]::Absolute, [ref]$parsed)) {
        return ""
    }
    if ($parsed.Scheme -ne "https" -and $parsed.Scheme -ne "http") {
        return ""
    }
    return $parsed.GetLeftPart([UriPartial]::Authority).TrimEnd("/")
}

function Read-PlainPassword {
    param([string]$PromptText)
    $sec = Read-Host -Prompt $PromptText -AsSecureString
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
    try {
        return [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
    } finally {
        if ($bstr -ne [IntPtr]::Zero) {
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
        }
    }
}

function Get-HttpErrorMessage {
    param($Exception)
    try {
        if ($Exception.Response -and $Exception.Response.GetResponseStream) {
            $reader = New-Object System.IO.StreamReader($Exception.Response.GetResponseStream())
            $body = $reader.ReadToEnd()
            $reader.Close()
            if ($body) {
                $obj = $body | ConvertFrom-Json
                if ($obj.error) { return [string]$obj.error }
            }
        }
    } catch {}
    if ($Exception.Message) { return [string]$Exception.Message }
    return "Request failed."
}

function Invoke-OtenApi {
    param(
        [Parameter(Mandatory = $true)][string]$Method,
        [Parameter(Mandatory = $true)][string]$Path,
        $Body = $null,
        [string]$Token = ""
    )
    $uri = "$script:OtenUrl$Path"
    $headers = @{
        "Accept" = "application/json"
    }
    if ($Token) {
        $headers["Authorization"] = "Bearer $Token"
    }
    $params = @{
        Uri             = $uri
        Method          = $Method
        Headers         = $headers
        UseBasicParsing = $true
        TimeoutSec      = 30
    }
    if ($null -ne $Body) {
        $params["ContentType"] = "application/json; charset=utf-8"
        $params["Body"] = ($Body | ConvertTo-Json -Depth 10 -Compress)
    }
    try {
        return Invoke-RestMethod @params
    } catch {
        $msg = Get-HttpErrorMessage $_.Exception
        throw $msg
    }
}

# 1. Connect & Sign In
Write-Header "Connect to OTen Server" "Session tokens stay strictly in memory and are revoked on exit."

if (-not $BaseUrl) {
    $BaseUrl = Read-Host "OTen Server URL (e.g. https://your-app.run.app)"
}
$script:OtenUrl = Normalize-BaseUrl $BaseUrl
if (-not $script:OtenUrl) {
    Write-Host "[!] Invalid URL. Pass -BaseUrl https://your-oten-app.run.app" -ForegroundColor Red
    exit 1
}

$AdminName = (Read-Host "Admin Name").Trim()
$AdminPass = Read-PlainPassword "Admin Password"

if (-not $AdminName -or -not $AdminPass) {
    Write-Host "[!] Admin name and password are required." -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "Connecting to $script:OtenUrl ..." -ForegroundColor DarkGray

try {
    $loginRes = Invoke-OtenApi -Method "POST" -Path "/api/admin-cli/login" -Body @{
        name     = $AdminName
        password = $AdminPass
    }
} catch {
    Write-Host "[!] Sign-in failed: $_" -ForegroundColor Red
    $AdminPass = $null
    exit 1
}
$AdminPass = $null

$script:Token = [string]$loginRes.token
$script:AdminDisplayName = [string]$loginRes.admin_name
$script:OwnerEmail = [string]$loginRes.owner_email

function Show-Overview {
    Write-Header "System Overview" "$script:OtenUrl  |  Signed in as $script:AdminDisplayName"
    $ov = Invoke-OtenApi -Method "GET" -Path "/api/admin-console/overview" -Token $script:Token
    Write-Host ("  Total Users        : {0}" -f $ov.total_users) -ForegroundColor White
    Write-Host ("  Active Users       : {0}" -f $ov.active_users) -ForegroundColor Green
    Write-Host ("  Pro Users          : {0}" -f $ov.pro_users) -ForegroundColor Cyan
    Write-Host ("  Banned Users       : {0}" -f $ov.banned_users) -ForegroundColor Red
    Write-Host ("  Conversations      : {0}" -f $ov.total_conversations) -ForegroundColor White
    Write-Host ("  Total Messages     : {0}" -f $ov.total_messages) -ForegroundColor White
    Write-Host ("  Saved Games        : {0}" -f $ov.total_games) -ForegroundColor White
    Write-Host "--------------------------------------------------------------" -ForegroundColor DarkGray
    Write-Host ("  Today Requests     : {0}" -f $ov.today_requests) -ForegroundColor Yellow
    Write-Host ("  Today Tokens       : {0}" -f $ov.today_tokens) -ForegroundColor Yellow
    Write-Host ("  Today Images       : {0}" -f $ov.today_images) -ForegroundColor Yellow
    Write-Host ("  Free Daily Limit   : {0}" -f $ov.daily_limit) -ForegroundColor DarkGray
}

function Show-Users {
    Write-Header "Users Directory"
    $q = (Read-Host "Search name/email (Enter for all)").Trim()
    $st = (Read-Host "Status filter [all / active / banned] (default: all)").Trim().ToLower()
    if ($st -notin @("all", "active", "banned")) { $st = "all" }
    $encodedQ = [Uri]::EscapeDataString($q)
    $res = Invoke-OtenApi -Method "GET" -Path "/api/admin-console/users?q=$encodedQ&status=$st" -Token $script:Token
    $rows = @($res.users)
    if ($rows.Count -eq 0) {
        Write-Host "No users found." -ForegroundColor Yellow
        return
    }
    $table = $rows | ForEach-Object {
        [PSCustomObject]@{
            ID       = $_.id
            Email    = $_.email
            Role     = $_.role
            Plan     = $_.plan
            Studio   = if ([int]$_.game_studio_unlocked -eq 1) { "UNLOCKED" } else { "locked" }
            Status   = if ([int]$_.is_banned -eq 1) { "BANNED" } else { "active" }
            Today    = "$($_.today_used)/$($_.today_limit)"
            Msgs     = $_.messages_count
        }
    }
    $table | Format-Table -AutoSize | Out-String | Write-Host
}

function Show-UserDetails {
    Write-Header "Inspect User Details"
    $idRaw = (Read-Host "User ID").Trim()
    if ($idRaw -notmatch "^\d+$") { Write-Host "[!] Invalid user ID." -ForegroundColor Red; return }
    $res = Invoke-OtenApi -Method "GET" -Path "/api/admin-console/users/$idRaw/details" -Token $script:Token
    $u = $res.user
    Write-Host ("  ID         : {0}" -f $u.id) -ForegroundColor White
    Write-Host ("  Name       : {0}" -f $u.name) -ForegroundColor White
    Write-Host ("  Email      : {0}" -f $u.email) -ForegroundColor Cyan
    Write-Host ("  Role       : {0}" -f $u.role) -ForegroundColor White
    Write-Host ("  Plan       : {0}" -f $u.plan) -ForegroundColor Green
    Write-Host ("  Studio     : {0}" -f ($(if ([int]$u.game_studio_unlocked -eq 1) { "UNLOCKED" } else { "locked" }))) -ForegroundColor White
    Write-Host ("  Status     : {0}" -f ($(if ([int]$u.is_banned -eq 1) { "BANNED ($($u.banned_reason))" } else { "Active" }))) -ForegroundColor White
    Write-Host ("  Created    : {0}" -f $u.created_at) -ForegroundColor DarkGray
    Write-Host ("  Last Active: {0}" -f $u.last_active_at) -ForegroundColor DarkGray
    $convs = @($res.conversations)
    Write-Host ""
    Write-Host ("  Conversations ({0}):" -f $convs.Count) -ForegroundColor Cyan
    if ($convs.Count -gt 0) {
        $convs | Select-Object -First 15 id, title, message_count, updated_at | Format-Table -AutoSize | Out-String | Write-Host
    }
}

function Set-UserPlanAction {
    Write-Header "Change User Plan"
    $idRaw = (Read-Host "User ID").Trim()
    $plan = (Read-Host "New plan [free / pro]").Trim().ToLower()
    if ($idRaw -notmatch "^\d+$" -or $plan -notin @("free", "pro")) {
        Write-Host "[!] Invalid user ID or plan." -ForegroundColor Red
        return
    }
    $res = Invoke-OtenApi -Method "POST" -Path "/api/admin-console/users/$idRaw/plan" -Token $script:Token -Body @{
        plan = $plan
    }
    Write-Host "[OK] User #$($res.user_id) plan updated to '$($res.plan)'." -ForegroundColor Green
}

function Set-UserStudioAction {
    Write-Header "Game Studio Access"
    $idRaw = (Read-Host "User ID").Trim()
    $mode = (Read-Host "Action [unlock / lock]").Trim().ToLower()
    if ($idRaw -notmatch "^\d+$" -or $mode -notin @("unlock", "lock")) {
        Write-Host "[!] Invalid user ID or action." -ForegroundColor Red
        return
    }
    $unlocked = ($mode -eq "unlock")
    $res = Invoke-OtenApi -Method "POST" -Path "/api/admin-console/users/$idRaw/game-studio" -Token $script:Token -Body @{
        unlocked = $unlocked
    }
    Write-Host "[OK] User #$($res.user_id) Game Studio unlocked=$($res.game_studio_unlocked)." -ForegroundColor Green
}

function Set-UserBanAction {
    Write-Header "Ban / Unban / Revoke Sessions"
    $idRaw = (Read-Host "User ID").Trim()
    if ($idRaw -notmatch "^\d+$") { Write-Host "[!] Invalid user ID." -ForegroundColor Red; return }
    $action = (Read-Host "Action [ban / unban / revoke]").Trim().ToLower()
    if ($action -eq "ban") {
        $reason = (Read-Host "Reason (optional)").Trim()
        $null = Invoke-OtenApi -Method "POST" -Path "/api/admin-console/users/$idRaw/ban" -Token $script:Token -Body @{
            banned = $true
            reason = $reason
        }
        Write-Host "[OK] User #$idRaw banned and active sessions revoked." -ForegroundColor Yellow
    } elseif ($action -eq "unban") {
        $null = Invoke-OtenApi -Method "POST" -Path "/api/admin-console/users/$idRaw/ban" -Token $script:Token -Body @{
            banned = $false
        }
        Write-Host "[OK] User #$idRaw unbanned." -ForegroundColor Green
    } elseif ($action -eq "revoke") {
        $null = Invoke-OtenApi -Method "POST" -Path "/api/admin-console/users/$idRaw/revoke-sessions" -Token $script:Token -Body @{}
        Write-Host "[OK] Active sessions revoked for user #$idRaw." -ForegroundColor Green
    } else {
        Write-Host "[!] Unknown action." -ForegroundColor Red
    }
}

function Manage-Pricing {
    Write-Header "Pricing Configuration"
    $res = Invoke-OtenApi -Method "GET" -Path "/api/admin-console/pricing" -Token $script:Token
    $p = $res.pricing
    Write-Host ("  Currency                  : {0}" -f $p.currency) -ForegroundColor Cyan
    Write-Host ("  Pro Monthly               : {0}" -f $p.price_monthly) -ForegroundColor White
    Write-Host ("  Pro Yearly                : {0}" -f $p.price_yearly) -ForegroundColor White
    Write-Host ("  Game Studio Monthly       : {0}" -f $p.game_studio_price_monthly) -ForegroundColor White
    Write-Host ("  Pro Payment Link          : {0}" -f $p.payment_link) -ForegroundColor DarkGray
    Write-Host ("  Game Studio Payment Link  : {0}" -f $p.game_studio_payment_link) -ForegroundColor DarkGray
    Write-Host ("  Billing Note              : {0}" -f $p.billing_note) -ForegroundColor DarkGray
    Write-Host ""
    $edit = (Read-Host "Update pricing now? [y/N]").Trim().ToLower()
    if ($edit -ne "y") { return }

    $currency = (Read-Host "Currency [USD/EUR/MAD] ($($p.currency))").Trim().ToUpper()
    if (-not $currency) { $currency = $p.currency }

    $pmRaw = (Read-Host "Pro Monthly ($($p.price_monthly))").Trim()
    $pm = if ($pmRaw) { [double]$pmRaw } else { [double]$p.price_monthly }

    $pyRaw = (Read-Host "Pro Yearly ($($p.price_yearly))").Trim()
    $py = if ($pyRaw) { [double]$pyRaw } else { [double]$p.price_yearly }

    $gsRaw = (Read-Host "Game Studio Monthly ($($p.game_studio_price_monthly))").Trim()
    $gs = if ($gsRaw) { [double]$gsRaw } else { [double]$p.game_studio_price_monthly }

    $link = (Read-Host "Pro Payment Link (Enter to keep current)").Trim()
    if (-not $link) { $link = [string]$p.payment_link }

    $gsLink = (Read-Host "Game Studio Payment Link (Enter to keep current)").Trim()
    if (-not $gsLink) { $gsLink = [string]$p.game_studio_payment_link }

    $note = (Read-Host "Billing Note (Enter to keep current)").Trim()
    if (-not $note) { $note = [string]$p.billing_note }

    $updated = Invoke-OtenApi -Method "PUT" -Path "/api/admin-console/pricing" -Token $script:Token -Body @{
        currency                  = $currency
        price_monthly             = $pm
        price_yearly              = $py
        game_studio_price_monthly = $gs
        payment_link              = $link
        game_studio_payment_link  = $gsLink
        billing_note              = $note
    }
    Write-Host ("[OK] Pricing saved: {0} {1}/mo (yearly {2}, Studio {3}/mo)." -f $updated.pricing.currency, $updated.pricing.price_monthly, $updated.pricing.price_yearly, $updated.pricing.game_studio_price_monthly) -ForegroundColor Green
}

function Manage-UpgradeRequests {
    Write-Header "Upgrade Requests"
    $res = Invoke-OtenApi -Method "GET" -Path "/api/admin-console/upgrade-requests" -Token $script:Token
    $reqs = @($res.requests)
    if ($reqs.Count -eq 0) {
        Write-Host "No upgrade requests yet." -ForegroundColor Yellow
        return
    }
    $reqs | Select-Object id, status, product, billing_cycle, user_email, created_at | Format-Table -AutoSize | Out-String | Write-Host
    $idRaw = (Read-Host "Enter Request ID to resolve (or Enter to cancel)").Trim()
    if (-not $idRaw) { return }
    if ($idRaw -notmatch "^\d+$") { Write-Host "[!] Invalid request ID." -ForegroundColor Red; return }
    $action = (Read-Host "Action [approve / reject]").Trim().ToLower()
    if ($action -notin @("approve", "reject")) { Write-Host "[!] Invalid action." -ForegroundColor Red; return }
    $note = (Read-Host "Admin note (optional)").Trim()
    $null = Invoke-OtenApi -Method "POST" -Path "/api/admin-console/upgrade-requests/$idRaw/resolve" -Token $script:Token -Body @{
        action     = $action
        admin_note = $note
    }
    Write-Host "[OK] Request #$idRaw marked '$action'." -ForegroundColor Green
}

function Show-Activity {
    Write-Header "Recent Admin & System Activity"
    $res = Invoke-OtenApi -Method "GET" -Path "/api/admin-console/activity" -Token $script:Token
    $logs = @($res.logs)
    if ($logs.Count -eq 0) {
        Write-Host "No activity logs yet." -ForegroundColor Yellow
        return
    }
    $logs | Select-Object -First 25 timestamp, actor, action, target, status | Format-Table -AutoSize | Out-String | Write-Host
}

# 2. Main Interactive Loop
try {
    while ($true) {
        try {
            Show-Overview
        } catch {
            Write-Header "Connection Error" "$script:OtenUrl"
            Write-Host "[!] Could not load overview: $_" -ForegroundColor Red
        }

        Write-Host ""
        Write-Host "  [1] Users Directory & Search" -ForegroundColor Cyan
        Write-Host "  [2] Inspect User Details" -ForegroundColor Cyan
        Write-Host "  [3] Change User Plan (Free / Pro)" -ForegroundColor Cyan
        Write-Host "  [4] Toggle Game Studio Access (Unlock / Lock)" -ForegroundColor Cyan
        Write-Host "  [5] Ban / Unban / Revoke User Sessions" -ForegroundColor Cyan
        Write-Host "  [6] Pricing Configuration" -ForegroundColor Cyan
        Write-Host "  [7] Upgrade Requests" -ForegroundColor Cyan
        Write-Host "  [8] Activity / Audit Logs" -ForegroundColor Cyan
        Write-Host "  [R] Refresh Overview" -ForegroundColor DarkGray
        Write-Host "  [Q] Lock & Sign Out" -ForegroundColor Yellow
        Write-Host ""

        $choice = (Read-Host "Select option").Trim().ToUpper()
        try {
            switch ($choice) {
                "1" { Show-Users; Pause-Console }
                "2" { Show-UserDetails; Pause-Console }
                "3" { Set-UserPlanAction; Pause-Console }
                "4" { Set-UserStudioAction; Pause-Console }
                "5" { Set-UserBanAction; Pause-Console }
                "6" { Manage-Pricing; Pause-Console }
                "7" { Manage-UpgradeRequests; Pause-Console }
                "8" { Show-Activity; Pause-Console }
                "R" { continue }
                "Q" { break }
                default {
                    Write-Host "[!] Unknown option." -ForegroundColor Red
                    Start-Sleep -Milliseconds 650
                }
            }
            if ($choice -eq "Q") { break }
        } catch {
            Write-Host "[!] Action error: $_" -ForegroundColor Red
            Pause-Console
        }
    }
} finally {
    if ($script:Token) {
        try {
            $null = Invoke-OtenApi -Method "POST" -Path "/api/admin-cli/logout" -Token $script:Token -Body @{}
        } catch {}
        $script:Token = ""
    }
    Write-Host ""
    Write-Host "Signed out of OTen Admin Console." -ForegroundColor DarkGray
}
