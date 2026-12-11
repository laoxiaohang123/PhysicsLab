$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding($false)

$srcDir = Join-Path $PSScriptRoot 'src'
$tplPath = Join-Path $srcDir 'index.template.html'
$cssPath = Join-Path $srcDir 'style.css'

$html = [System.IO.File]::ReadAllText($tplPath, $utf8)
$css  = [System.IO.File]::ReadAllText($cssPath, $utf8)

$coreJs = @(
  'optics-physics.js',
  'optics-render.js',
  'app.js'
)
$expJs = Get-ChildItem -Path $srcDir -Filter 'exp-*.js' | Sort-Object Name | ForEach-Object { $_.Name }
$allJs = $coreJs + $expJs

$jsCombined = ($allJs | ForEach-Object {
  $filePath = Join-Path $srcDir $_
  "// ===== src/$_ =====`n" + [System.IO.File]::ReadAllText($filePath, $utf8)
}) -join "`n`n"

if (-not $html.Contains('<!-- INLINE_STYLE -->')) {
  throw 'Template missing <!-- INLINE_STYLE --> placeholder'
}
if (-not $html.Contains('<!-- INLINE_SCRIPT -->')) {
  throw 'Template missing <!-- INLINE_SCRIPT --> placeholder'
}

$html = $html.Replace('<!-- INLINE_STYLE -->', "<style>`n$css`n</style>")
$html = $html.Replace('<!-- INLINE_SCRIPT -->', "<script>`n$jsCombined`n</script>")

$outPath = Join-Path $PSScriptRoot 'index.html'
[System.IO.File]::WriteAllText($outPath, $html, $utf8)
$size = (Get-Item $outPath).Length
Write-Host "Built $outPath ($size bytes) with modules: $($allJs -join ', ')"
