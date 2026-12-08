# Opens tmp/sample.pptx read-only in PowerPoint, asserts its structure and exports each slide as PNG.
# Run: powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check-pptx.ps1
param([string]$Path = "$PSScriptRoot\..\tmp\sample.pptx")
$ErrorActionPreference = "Stop"
$expect = Get-Content "$PSScriptRoot\..\tmp\sample-expect.json" | ConvertFrom-Json
$full = (Resolve-Path $Path).Path
$app = New-Object -ComObject PowerPoint.Application
$p = $null
try {
    # ReadOnly, Untitled=false, WithWindow=false
    $p = $app.Presentations.Open($full, $true, $false, $false)
    $charts = 0; $tables = 0; $pictures = 0; $rotated = 0
    foreach ($s in $p.Slides) { foreach ($sh in $s.Shapes) {
        if ($sh.HasChart) { $charts++ }
        if ($sh.HasTable) { $tables++ }
        if ($sh.Type -eq 13) { $pictures++; if ([math]::Round($sh.Rotation) -eq 30) { $rotated++ } }
    } }
    "slides=$($p.Slides.Count) charts=$charts tables=$tables pictures=$pictures rotated30=$rotated"
    if ($p.Slides.Count -ne $expect.slides) { throw "slide count $($p.Slides.Count) != $($expect.slides)" }
    if ($charts -lt 5) { throw "expected at least 5 native charts" }
    if ($tables -lt 8) { throw "expected at least 8 native tables" }
    if ($rotated -ne 1) { throw "expected the 30-degree rotated picture" }
    $out = Join-Path (Split-Path $full) "sample-slides"; New-Item -ItemType Directory -Force $out | Out-Null
    foreach ($s in $p.Slides) { $s.Export((Join-Path $out ("slide{0:D2}.png" -f $s.SlideIndex)), "PNG", 1280, 720) }
    "PPTX CHECK PASSED (slide images in $out)"
} finally {
    if ($p) { try { $p.Close() } catch {} }
    $app.Quit()
    [System.Runtime.InteropServices.Marshal]::ReleaseComObject($app) | Out-Null
}
