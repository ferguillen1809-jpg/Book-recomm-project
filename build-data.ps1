# Regenerates book-recs-mvp/data.js from a Goodreads library export CSV.
# Usage (from repo root or this folder):
#   powershell -ExecutionPolicy Bypass -File ".\scripts\build-data.ps1"
# Optional: -CsvPath "C:\path\to\goodreads_library_export.csv"

param(
  [string]$CsvPath = "",
  [string]$OutPath = ""
)

$bookProject = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
if (-not $CsvPath) {
  $CsvPath = Join-Path $bookProject "goodreads_library_export.csv"
}
if (-not $OutPath) {
  $OutPath = Join-Path (Split-Path $PSScriptRoot -Parent) "data.js"
}

if (-not (Test-Path -LiteralPath $CsvPath)) {
  Write-Error "CSV not found: $CsvPath - use -CsvPath"
  exit 1
}

$ErrorActionPreference = 'Stop'
$Inv = [System.Globalization.CultureInfo]::InvariantCulture
$csv = Import-Csv -LiteralPath $CsvPath -Encoding UTF8

function Get-Year($row) {
  $o = ($row.'Original Publication Year' -as [string]).Trim()
  $p = ($row.'Year Published' -as [string]).Trim()
  if ($o -and $o -match '^\d{4}$') { return [int]$o }
  if ($p -and $p -match '^\d{4}$') { return [int]$p }
  return $null
}

function Parse-AvgRating($row) {
  $s = ($row.'Average Rating' -as [string])
  if ([string]::IsNullOrWhiteSpace($s)) { return 0 }
  $s = $s.Trim() -replace ',', '.'
  $v = 0.0
  [void][double]::TryParse($s, [System.Globalization.NumberStyles]::Any, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$v)
  if ($v -lt 0) { return 0 }
  return [math]::Round($v, 2)
}

$books = foreach ($row in $csv) {
  $yr = Get-Year $row
  $rating = 0
  [void][int]::TryParse(($row.'My Rating' -as [string]).Trim(), [ref]$rating)
  $avg = Parse-AvgRating $row
  [pscustomobject]@{
    id        = ($row.'Book Id' -as [string]).Trim()
    title     = ($row.Title -as [string])
    author    = ($row.Author -as [string])
    category  = ($row.'Exclusive Shelf' -as [string]).Trim()
    rating    = $rating
    year      = $yr
    avgRating = $avg
  }
}

$suggested = $books | Where-Object { $_.category -eq 'to-read' }

$jsonBooks = $books | ConvertTo-Json -Depth 5 -Compress
$jsonSug = $suggested | ForEach-Object {
  $blurb = [string]::Format($Inv, "Goodreads avg {0}/5 - on your to-read shelf.", $_.avgRating)
  [pscustomobject]@{
    id        = $_.id
    title     = $_.title
    author    = $_.author
    category  = $_.category
    blurb     = $blurb
    avgRating = $_.avgRating
  }
} | ConvertTo-Json -Depth 5 -Compress

$escBooks = $jsonBooks.Replace('\', '\\').Replace("'", "\'")
$escSug = $jsonSug.Replace('\', '\\').Replace("'", "\'")

$leaf = Split-Path -Leaf $CsvPath
$header = @"
/**
 * Auto-generated from Goodreads library export.
 * category = Exclusive Shelf: read, to-read, currently-reading, ...
 * Source: $leaf
 */
"@

$nl = [Environment]::NewLine
$js = $header + $nl + "window.BOOK_LIBRARY = JSON.parse('" + $escBooks + "');" + $nl + "window.SUGGESTED_POOL = JSON.parse('" + $escSug + "');" + $nl

Set-Content -LiteralPath $OutPath -Value $js -Encoding UTF8
$bc = @($books).Count
$sc = @($suggested).Count
Write-Host ('Wrote {0} ({1} books, {2} to-read).' -f $OutPath, $bc, $sc)
