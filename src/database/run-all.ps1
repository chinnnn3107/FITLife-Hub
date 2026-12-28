<#
.SYNOPSIS
  Rebuilds the FITLifeDB database from the scripts in this folder.

.DESCRIPTION
  Runs, in this order (files inside a folder run in name order):
    schema/  -> triggers/ -> views/ -> procedures/ -> seed/
  schema/01-create-tables.sql DROPS every table, so this always rebuilds from scratch
  and deletes all existing data. migrations/ is NOT run here (see README.md).

.EXAMPLE
  .\run-all.ps1 -Server "DESKTOP-DFPJBGJ\MSSQL2025" -User sa
  .\run-all.ps1 -Server localhost -User sa -NoSeed
  .\run-all.ps1 -Server localhost -WindowsAuth
  .\run-all.ps1 -Azure -Server "<server>.database.windows.net" -User <admin>
#>
param(
    [Parameter(Mandatory = $true)] [string] $Server,
    [string] $User = "sa",
    [switch] $WindowsAuth,
    [switch] $Azure,
    [switch] $NoSeed,
    [switch] $Force
)

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot

if (-not (Get-Command sqlcmd -ErrorAction SilentlyContinue)) {
    Write-Host "sqlcmd was not found. Install the SQL Server command-line tools first." -ForegroundColor Red
    exit 1
}

$folders = @("schema", "triggers", "views", "procedures")
if (-not $NoSeed) { $folders += "seed" }

$files = @()
foreach ($folder in $folders) {
    $dir = Join-Path $root $folder
    if (Test-Path $dir) {
        $files += Get-ChildItem -Path $dir -Filter *.sql | Sort-Object Name
    }
}

# Azure SQL: FITLifeDB is created in the portal, and a connection cannot switch databases.
# -N -d: check the server certificate and connect to FITLifeDB directly. -C: trust the local certificate.
if ($Azure) {
    $files = $files | Where-Object { $_.Name -ne "00-create-database.sql" }
    $connection = @("-N", "-d", "FITLifeDB")
} else {
    $connection = @("-C")
}

Write-Host "Server : $Server"
Write-Host "Scripts:"
$files | ForEach-Object { Write-Host ("  " + $_.Directory.Name + "/" + $_.Name) }

if (-not $Force) {
    $answer = Read-Host "This DELETES all data in FITLifeDB and rebuilds it. Type YES to continue"
    if ($answer -ne "YES") { Write-Host "Cancelled."; exit 0 }
}

$auth = @()
$passwordSetHere = $false
if ($WindowsAuth) {
    $auth = @("-E")
} else {
    if (-not $env:SQLCMDPASSWORD) {
        $secure = Read-Host "Password for $User" -AsSecureString
        $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
        $env:SQLCMDPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
        $passwordSetHere = $true
    }
    $auth = @("-U", $User)   # sqlcmd reads the password from SQLCMDPASSWORD
}

try {
    foreach ($f in $files) {
        Write-Host ("==> " + $f.Directory.Name + "/" + $f.Name) -ForegroundColor Cyan
        # -f 65001 read as UTF-8, -b stop on error
        & sqlcmd -S $Server @auth @connection -f 65001 -b -i $f.FullName
        if ($LASTEXITCODE -ne 0) {
            Write-Host ("Error in " + $f.Name + ", stopped.") -ForegroundColor Red
            exit 1
        }
    }
    Write-Host "Done. Compare the check results printed by the seed with README.md (Verifying the seed)." -ForegroundColor Green
}
finally {
    if ($passwordSetHere) { Remove-Item Env:SQLCMDPASSWORD -ErrorAction SilentlyContinue }
}
