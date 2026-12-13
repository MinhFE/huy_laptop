#Requires -Version 5.1
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$m1Source = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$m1Version = 'M1-RC2-HF1-20261130'
$m1Revision = 3
$m1ReleaseName = 'm1-rc2-hf1-20261130-r3'
$m1ReleaseDir = Join-Path $m1Source ('.runtime\releases\' + $m1ReleaseName)
$m1ArchiveName = 'Huy-Laptop-M1-RC2-HF1-20261130.zip'
$m1ArchivePath = Join-Path $m1ReleaseDir $m1ArchiveName
$m1ManifestName = 'SOURCE-MANIFEST.json'

if (Test-Path -LiteralPath $m1ReleaseDir) {
    throw "Thư mục gói đã tồn tại; không ghi đè: $m1ReleaseDir"
}

$m1DatasetRelative = 'docs/handoff/m1-r3/database/backup-2026-11-17T01-31-51.662Z-82f714fe/database.dump'
$m1DatasetPath = Join-Path $m1Source ($m1DatasetRelative -replace '/', '\')
$m1ExpectedDatasetHash = '7a540b91779dfacd6faa756d541e960f2f729dfa3745913358a988ce74997980'
if (-not (Test-Path -LiteralPath $m1DatasetPath -PathType Leaf)) { throw "Không tìm thấy dump R3: $m1DatasetPath" }
$m1DatasetHash = (Get-FileHash -LiteralPath $m1DatasetPath -Algorithm SHA256).Hash.ToLowerInvariant()
if ($m1DatasetHash -ne $m1ExpectedDatasetHash) { throw 'Checksum dump R3 không đúng; không đóng gói.' }

$m1ExcludedSegments = @('.git', '.runtime', 'node_modules', 'dist', 'coverage', 'test-results', 'playwright-report', '.vite', '.cache', '.agents', '.codegraph', '.codex', '.superpowers')
function Get-M1SourceFile {
    param([string]$Directory, [string[]]$ExcludedSegments)
    foreach ($m1Child in Get-ChildItem -LiteralPath $Directory -Force) {
        if (($m1Child.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) { continue }
        if ($m1Child.PSIsContainer) {
            if ($ExcludedSegments -contains $m1Child.Name) { continue }
            Get-M1SourceFile -Directory $m1Child.FullName -ExcludedSegments $ExcludedSegments
        } else {
            $m1Child
        }
    }
}

$m1Files = @()
foreach ($m1File in Get-M1SourceFile -Directory $m1Source -ExcludedSegments $m1ExcludedSegments) {
    $m1Relative = $m1File.FullName.Substring($m1Source.TrimEnd('\').Length + 1).Replace('\', '/')
    $m1Segments = $m1Relative.Split('/')
    if (@($m1Segments | Where-Object { $m1ExcludedSegments -contains $_ }).Count -gt 0) { continue }
    if (($m1File.Name -like '.env*') -and ($m1File.Name -cne '.env.example')) { continue }
    if ($m1Relative -match '^docs/handoff/m1-rc2/[^/]+\.ps1$') { continue }
    if ($m1Relative -ceq 'scripts/package-m1-rc2-hf1.ps1') { continue }
    $m1Hash = (Get-FileHash -LiteralPath $m1File.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    $m1Files += [PSCustomObject]@{ path = $m1Relative; bytes = [long]$m1File.Length; sha256 = $m1Hash }
}
if ($m1Files.Count -eq 0) { throw 'Danh sách file nguồn rỗng.' }
$m1Files = @($m1Files | Sort-Object -Property path)

$m1Manifest = [ordered]@{
    version = $m1Version
    revision = $m1Revision
    status = 'accepted_for_local_handoff'
    createdAt = [DateTime]::UtcNow.ToString('o')
    datasetArchiveSha256 = $m1DatasetHash
    configuredSecretsExcluded = $true
    exclusions = @(
        'Any .git, .runtime, node_modules, dist, coverage, test-results, playwright-report, .vite, .cache, .agents, .codegraph, .codex, and .superpowers directories'
        'All .env files except .env.example'
        'PowerShell handoff helpers in docs/handoff/m1-rc2 (provided beside the archive)'
        'This packaging script'
    )
    files = $m1Files
}
$m1ManifestJson = ConvertTo-Json -InputObject $m1Manifest -Depth 10
$m1Utf8 = [System.Text.UTF8Encoding]::new($false)
$m1ManifestBytes = $m1Utf8.GetBytes($m1ManifestJson)

New-Item -ItemType Directory -Path $m1ReleaseDir -ErrorAction Stop | Out-Null
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$m1Archive = [System.IO.Compression.ZipFile]::Open($m1ArchivePath, [System.IO.Compression.ZipArchiveMode]::Create)
try {
    foreach ($m1File in $m1Files) {
        $m1FullPath = Join-Path $m1Source ($m1File.path -replace '/', '\')
        $m1Entry = $m1Archive.CreateEntry($m1File.path, [System.IO.Compression.CompressionLevel]::Optimal)
        $m1Input = [System.IO.File]::OpenRead($m1FullPath)
        try {
            $m1Output = $m1Entry.Open()
            try { $m1Input.CopyTo($m1Output) } finally { $m1Output.Dispose() }
        } finally { $m1Input.Dispose() }
    }
    $m1ManifestEntry = $m1Archive.CreateEntry($m1ManifestName, [System.IO.Compression.CompressionLevel]::Optimal)
    $m1ManifestOutput = $m1ManifestEntry.Open()
    try { $m1ManifestOutput.Write($m1ManifestBytes, 0, $m1ManifestBytes.Length) } finally { $m1ManifestOutput.Dispose() }
} finally {
    $m1Archive.Dispose()
}

Write-Host 'Đang xác minh archive và từng file trong ZIP...'
$m1VerifyArchive = [System.IO.Compression.ZipFile]::OpenRead($m1ArchivePath)
try {
    $m1ArchiveManifestEntry = $m1VerifyArchive.GetEntry($m1ManifestName)
    if ($null -eq $m1ArchiveManifestEntry) { throw 'ZIP không có SOURCE-MANIFEST.json.' }
    $m1ManifestInput = $m1ArchiveManifestEntry.Open()
    try {
        $m1ManifestStream = New-Object System.IO.MemoryStream
        try { $m1ManifestInput.CopyTo($m1ManifestStream); $m1PackagedManifestBytes = $m1ManifestStream.ToArray() } finally { $m1ManifestStream.Dispose() }
    } finally { $m1ManifestInput.Dispose() }
    $m1PackagedManifest = [System.Text.Encoding]::UTF8.GetString($m1PackagedManifestBytes) | ConvertFrom-Json
    if ($m1PackagedManifest.version -ne $m1Version) { throw 'Phiên bản manifest trong ZIP không đúng.' }

    foreach ($m1File in $m1PackagedManifest.files) {
        $m1Entry = $m1VerifyArchive.GetEntry($m1File.path)
        if ($null -eq $m1Entry) { throw "Thiếu file trong ZIP: $($m1File.path)" }
        if ([long]$m1Entry.Length -ne [long]$m1File.bytes) { throw "Kích thước không đúng: $($m1File.path)" }
        $m1EntryStream = $m1Entry.Open()
        $m1Sha = [System.Security.Cryptography.SHA256]::Create()
        try { $m1ActualHash = $m1Sha.ComputeHash($m1EntryStream) } finally { $m1Sha.Dispose(); $m1EntryStream.Dispose() }
        $m1ActualHashText = ([System.BitConverter]::ToString($m1ActualHash)).Replace('-', '').ToLowerInvariant()
        if ($m1ActualHashText -ne $m1File.sha256) { throw "Checksum không đúng: $($m1File.path)" }
    }

    $m1Names = @($m1VerifyArchive.Entries | ForEach-Object { $_.FullName })
    if (@($m1Names | Where-Object { $_ -match '(^|/)\.env($|\.)' -and $_ -notmatch '(^|/)\.env\.example$' }).Count -gt 0) {
        throw 'ZIP chứa tệp cấu hình .env; dừng đóng gói.'
    }
} finally { $m1VerifyArchive.Dispose() }

$m1ArchiveHash = (Get-FileHash -LiteralPath $m1ArchivePath -Algorithm SHA256).Hash.ToLowerInvariant()
$m1ManifestSha = [System.Security.Cryptography.SHA256]::Create()
try { $m1ManifestHash = ([System.BitConverter]::ToString($m1ManifestSha.ComputeHash($m1ManifestBytes))).Replace('-', '').ToLowerInvariant() } finally { $m1ManifestSha.Dispose() }
[System.IO.File]::WriteAllText((Join-Path $m1ReleaseDir $m1ManifestName), $m1ManifestJson, $m1Utf8)
$m1Receipt = [ordered]@{
    version = $m1Version
    revision = $m1Revision
    status = 'accepted_for_local_handoff'
    archive = ".runtime/releases/$m1ReleaseName/$m1ArchiveName"
    archiveSha256 = $m1ArchiveHash
    bytes = (Get-Item -LiteralPath $m1ArchivePath).Length
    verifiedFiles = $m1Files.Count
    sourceManifestSha256 = $m1ManifestHash
    configuredSecretsExcluded = $true
    previousReleasePreserved = $true
    createdAt = [DateTime]::UtcNow.ToString('o')
}
[System.IO.File]::WriteAllText((Join-Path $m1ReleaseDir 'release-receipt.json'), (ConvertTo-Json -InputObject $m1Receipt -Depth 6), $m1Utf8)

Write-Host "Đã đóng gói: $m1ArchivePath"
Write-Host "Phiên bản: $m1Version; file đã xác minh: $($m1Files.Count)"
Write-Host "SHA-256: $m1ArchiveHash"
