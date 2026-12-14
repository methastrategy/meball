<#
.SYNOPSIS
    Sync & Reconcile meBall Paper-Trading Shadow Ledger via POST /api/v1/live/ledger.
.DESCRIPTION
    Captures today's upcoming recommended/+EV picks (point-in-time) and reconciles
    recently settled fixtures (-2d..0d) into the shadow ledger.
.EXAMPLE
    .\scripts\sync-ledger.ps1
    .\scripts\sync-ledger.ps1 -BaseUrl "https://meball.vercel.app"
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $false)]
    [string]$BaseUrl = "http://localhost:3000",

    [Parameter(Mandatory = $false)]
    [int]$TimeoutSec = 30
)

$ErrorActionPreference = "Stop"
$trimmedBase = $BaseUrl.TrimEnd("/")
$endpoint = "$trimmedBase/api/v1/live/ledger"

Write-Host "[meBall] Syncing Shadow Ledger -> POST $endpoint" -ForegroundColor Cyan

try {
    $response = Invoke-RestMethod `
        -Uri $endpoint `
        -Method Post `
        -Headers @{ Accept = "application/json" } `
        -TimeoutSec $TimeoutSec

    $cap = $response.capture
    $rec = $response.reconcile
    $sum = $response.summary

    $fmt = { param($v) if ($null -eq $v) { "N/A" } else { "$v" } }

    Write-Host "[meBall] Sync complete." -ForegroundColor Green
    Write-Host ("  Captured New   : {0} (skipped existing: {1})" -f $cap.captured, $cap.skippedExisting)
    Write-Host ("  Reconciled     : {0} settled" -f $rec.settled)
    Write-Host ("  Ledger Totals  : {0} total | {1} settled | {2} pending" -f $sum.totalCaptured, $sum.settled, $sum.pending)
    Write-Host ("  1X2 Hit / ROI  : {0}% | Flat 1u ROI: {1}%" -f (& $fmt $sum.hitRate1x2Pct), (& $fmt $sum.flatRoi1x2Pct))
    Write-Host ("  +EV Value ROI  : {0}% (n={1})" -f (& $fmt $sum.positiveEvRoiPct), $sum.positiveEvSettled)
    Write-Host ("  Calibration    : Avg Brier={0} | Avg LogLoss={1}" -f (& $fmt $sum.avgBrier), (& $fmt $sum.avgLogLoss))
    exit 0
} catch {
    Write-Error "[meBall] Shadow Ledger sync failed: $($_.Exception.Message)"
    exit 1
}
