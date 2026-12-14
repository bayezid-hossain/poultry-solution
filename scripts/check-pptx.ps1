# Opens tmp/sample.pptx read-only in PowerPoint, asserts its structure and exports each slide as PNG.
# Run: powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check-pptx.ps1
# Import round trip: -Path tmp/import-roundtrip.pptx -ExpectFile tmp/import-expect.json -Basic
# (-Basic checks only the slide count, then exports the slide images into "<file name>-slides" next to the file.)
# Merged cells: when the expect file lists "merged" ([slide, row, col, rows, cols], 1-based), every cell of each area
# must report the top-left cell's position and the spanned size (that is how PowerPoint shows a merged area).
# Transitions and animations: -Path tmp/phase2-anim.pptx -ExpectFile tmp/phase2-anim-expect.json -Anim
# (-Anim checks each slide's transition and main animation sequence against the expect file's "anim", then exports the images.)
param([string]$Path = "$PSScriptRoot\..\tmp\sample.pptx", [string]$ExpectFile = "$PSScriptRoot\..\tmp\sample-expect.json", [switch]$Basic, [switch]$Anim)
$ErrorActionPreference = "Stop"
$expect = Get-Content $ExpectFile | ConvertFrom-Json
$full = (Resolve-Path $Path).Path
$app = New-Object -ComObject PowerPoint.Application
$p = $null
try {
    # ReadOnly, Untitled=false, WithWindow=false
    $p = $app.Presentations.Open($full, $true, $false, $false)
    $charts = 0; $tables = 0; $pictures = 0; $rotated = 0; $redWords = 0; $boldWords = 0
    foreach ($s in $p.Slides) { foreach ($sh in $s.Shapes) {
        if ($sh.HasChart) { $charts++ }
        # per-word formatting: a red underlined run and a bold run inside otherwise plain text
        if ($sh.HasTextFrame -and $sh.TextFrame.TextRange.Text -like "1. Search*") {
            $tr = $sh.TextFrame.TextRange
            foreach ($i in 1..$tr.Runs().Count) { $r = $tr.Runs($i)
                if ($r.Text -eq "farmers" -and $r.Font.Color.RGB -eq 255 -and $r.Font.Underline) { $redWords++ }
                if ($r.Text -eq "Search" -and $r.Font.Bold) { $boldWords++ } }
        }
        if ($sh.HasTable) { $tables++ }
        if ($sh.Type -eq 13) { $pictures++; if ([math]::Round($sh.Rotation) -eq 30) { $rotated++ } }
    } }
    "slides=$($p.Slides.Count) charts=$charts tables=$tables pictures=$pictures rotated30=$rotated redWords=$redWords boldWords=$boldWords"
    if ($p.Slides.Count -ne $expect.slides) { throw "slide count $($p.Slides.Count) != $($expect.slides)" }
    if ($expect.merged) {
        foreach ($m in $expect.merged) {
            $sl = $p.Slides([int]$m[0]); $tbl = $null
            foreach ($sh in $sl.Shapes) { if ($sh.HasTable) { $tbl = $sh.Table; break } }
            if (-not $tbl) { throw "slide $($m[0]): no table for merged cells" }
            $r0 = [int]$m[1]; $c0 = [int]$m[2]; $nr = [int]$m[3]; $nc = [int]$m[4]
            $w = 0; foreach ($j in $c0..($c0 + $nc - 1)) { $w += $tbl.Columns($j).Width }
            $h = 0; foreach ($i in $r0..($r0 + $nr - 1)) { $h += $tbl.Rows($i).Height }
            $a = $tbl.Cell($r0, $c0).Shape
            if ([math]::Abs($a.Width - $w) -gt 1 -or [math]::Abs($a.Height - $h) -gt 1) { throw "slide $($m[0]) cell ($r0,$c0): $($a.Width) x $($a.Height), expected merged $w x $h" }
            $last = $tbl.Cell($r0 + $nr - 1, $c0 + $nc - 1).Shape
            if ([math]::Abs($last.Left - $a.Left) -gt 0.5 -or [math]::Abs($last.Top - $a.Top) -gt 0.5) { throw "slide $($m[0]) cell ($r0,$c0): last covered cell is not part of the merged area" }
        }
        "merged areas=$($expect.merged.Count) ok"
    }
    if ($Anim) {
        # MsoAnimTriggerType: 1 = on click, 2 = with previous. EntryEffect 0 = no transition.
        for ($i = 0; $i -lt $expect.anim.Count; $i++) {
            $want = $expect.anim[$i]; $s = $p.Slides($i + 1)
            $entry = $s.SlideShowTransition.EntryEffect
            $seq = $s.TimeLine.MainSequence
            $got = @(); foreach ($k in 1..([math]::Max(1, $seq.Count))) { if ($k -le $seq.Count) { $e = $seq.Item($k); $got += "$($e.EffectType)/$($e.Timing.TriggerType)/$($e.Shape.Name)" } }
            "slide $($i + 1): transition=$($want.transition) EntryEffect=$entry effects=$($seq.Count) [$($got -join ', ')]"
            if (($want.transition -eq "none") -ne ($entry -eq 0)) { throw "slide $($i + 1): transition $($want.transition) but EntryEffect $entry" }
            if ($seq.Count -ne $want.effects.Count) { throw "slide $($i + 1): $($seq.Count) effects, expected $($want.effects.Count)" }
            for ($k = 0; $k -lt $want.effects.Count; $k++) {
                $e = $seq.Item($k + 1); $w = $want.effects[$k]
                if ($e.EffectType -ne $w.type) { throw "slide $($i + 1) effect $($k + 1): type $($e.EffectType) != $($w.type)" }
                if ($e.Timing.TriggerType -ne $w.trigger) { throw "slide $($i + 1) effect $($k + 1): trigger $($e.Timing.TriggerType) != $($w.trigger)" }
                if ($e.Shape.Name -ne $w.shape) { throw "slide $($i + 1) effect $($k + 1): shape $($e.Shape.Name) != $($w.shape)" }
                # fly in: MsoAnimDirection up 1, right 2, down 3, left 4 (the edge it comes from)
                if ($w.direction) { $d = @{ up = 1; right = 2; down = 3; left = 4 }[$w.direction]; if ($e.EffectParameters.Direction -ne $d) { throw "slide $($i + 1) effect $($k + 1): direction $($e.EffectParameters.Direction) != $d ($($w.direction))" } }
            }
        }
        $out = Join-Path (Split-Path $full) ([IO.Path]::GetFileNameWithoutExtension($full) + "-slides"); New-Item -ItemType Directory -Force $out | Out-Null
        foreach ($s in $p.Slides) { $s.Export((Join-Path $out ("slide{0:D2}.png" -f $s.SlideIndex)), "PNG", 1280, 720) }
        "PPTX ANIMATION CHECK PASSED (slide images in $out)"
        return
    }
    if ($Basic) {
        $out = Join-Path (Split-Path $full) ([IO.Path]::GetFileNameWithoutExtension($full) + "-slides"); New-Item -ItemType Directory -Force $out | Out-Null
        foreach ($s in $p.Slides) { $s.Export((Join-Path $out ("slide{0:D2}.png" -f $s.SlideIndex)), "PNG", 1280, 720) }
        "PPTX CHECK PASSED (slide images in $out)"
        return
    }
    if ($charts -lt 5) { throw "expected at least 5 native charts" }
    if ($tables -lt 8) { throw "expected at least 8 native tables" }
    if ($rotated -ne 1) { throw "expected the 30-degree rotated picture" }
    if ($redWords -ne 1 -or $boldWords -ne 1) { throw "expected one red underlined word and one bold word" }
    $out = Join-Path (Split-Path $full) "sample-slides"; New-Item -ItemType Directory -Force $out | Out-Null
    foreach ($s in $p.Slides) { $s.Export((Join-Path $out ("slide{0:D2}.png" -f $s.SlideIndex)), "PNG", 1280, 720) }
    "PPTX CHECK PASSED (slide images in $out)"
} finally {
    if ($p) { try { $p.Close() } catch {} }
    $app.Quit()
    [System.Runtime.InteropServices.Marshal]::ReleaseComObject($app) | Out-Null
}
