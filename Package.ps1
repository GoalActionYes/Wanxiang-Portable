#requires -Version 7.3
<#
Build from the original, public 4.0.0 portable runtime and this repository.
The asset list never comes from a personal installation.
#>
[CmdletBinding()]
param([Parameter(Mandatory)][string]$BaseZip, [Parameter(Mandatory)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
$baseRoot='Wanxiang-4.0.0/'
$expected='E5AF29D1C61FF0FE1B4C97C0860418EECD18DDB68B600F55C48235EED4AB5412'
$base=(Resolve-Path -LiteralPath $BaseZip).Path
if((Get-FileHash -Algorithm SHA256 -LiteralPath $base).Hash -ne $expected){ throw 'Incorrect base zip' }
$here=$PSScriptRoot
$v=(Get-Content -Raw -Encoding utf8 -LiteralPath "$here/resources/app/package.json" | ConvertFrom-Json).version
if($v -notmatch '^\d+\.\d+\.\d+$'){ throw 'Invalid version' }
$root="Wanxiang-$v/"
$folder=[IO.Path]::GetFullPath($OutputDirectory,$PWD.Path)
[void][IO.Directory]::CreateDirectory($folder)
$file="Wanxiang-$v-win-x64.zip"
$final=Join-Path $folder $file
$stage="$final.$([Guid]::NewGuid()).tmp"
if([IO.File]::Exists($final) -or [IO.File]::Exists("$final.sha256")){ throw 'Choose an unused build destination' }
$files=@(git -C $here -c core.quotepath=false ls-files -- resources LICENSE README.md)
if($LASTEXITCODE -or $files.Count -lt 100){ throw 'Build from a Git checkout' }
git -C $here diff --exit-code --quiet -- resources LICENSE README.md
if($LASTEXITCODE){ throw 'Unstaged source changes' }
$approved=[Collections.Generic.SortedDictionary[string,string]]::new([StringComparer]::Ordinal)
foreach($item in $files){
 if($item -in 'resources/wanxiang/build-scenes412.cjs','resources/wanxiang/inventory.test.cjs'){ continue }
 if($item -notmatch '^(README\.md|LICENSE|resources/(wanxiang|app)/[a-zA-Z0-9_.-]+\.(cs|cjs|js|html|json|css|txt|wat))$'){throw "Review file $item"}
 $path=Join-Path $here $item
 if((Get-Item -LiteralPath $path).LinkType -or (Get-Item -LiteralPath $path).Length -gt 2MB){throw "Unexpected source $item"}
 $approved.Add($item,$path)
}
$keep='AlbumDecode.exe','atlas-text.onnx','atlas-tokenizer.json','atlas-vocab.json','PdfPages.exe','search.wasm'
$seen=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
$stamp=[DateTimeOffset]::new(2026,12,29,0,0,0,[TimeSpan]::Zero)
function Add-ArchiveStream([string]$Name,[IO.Stream]$Stream){
 try {
  if(!$seen.Add($Name) -or $Name -match '(^/|\\|:|(^|/)\.\.(/|$)|\.sqlite|profiles\.json|\.private\.|WanxiangIdle|\.log$|\.tmp$)'){throw "Invalid path $Name"}
  $entry=$out.CreateEntry($root+$Name,[IO.Compression.CompressionLevel]::Optimal)
  $entry.LastWriteTime=$stamp
  $dst=$entry.Open()
  try{$Stream.CopyTo($dst,262144)} finally{$dst.Dispose()}
 } finally{$Stream.Dispose()}
}
$process=[Diagnostics.Process]::GetCurrentProcess()
$priority=$process.PriorityClass
try{
 $process.PriorityClass='BelowNormal'
 $source=[IO.Compression.ZipFile]::OpenRead($base)
 try{
  $out=[IO.Compression.ZipFile]::Open($stage,[IO.Compression.ZipArchiveMode]::Create)
  try{
   foreach($entry in $source.Entries){
    if(!$entry.FullName.StartsWith($baseRoot,[StringComparison]::Ordinal)){throw 'Unexpected base tree'}
    $key=$entry.FullName.Substring($baseRoot.Length)
    if(!$key -or $key.EndsWith('/') -or $approved.ContainsKey($key)){continue}
    if($key -match '^resources/(app|wanxiang)/([^/]+)$' -and $Matches[2] -notin $keep){throw "Unexpected obsolete asset $key"}
    Add-ArchiveStream $key $entry.Open()
   }
   foreach($pair in $approved.GetEnumerator()){ Add-ArchiveStream $pair.Key ([IO.File]::OpenRead($pair.Value)) }
  }finally{$out.Dispose()}
 }finally{$source.Dispose()}
 foreach($required in @('万象藏馆.exe','resources/runtime/node.exe','resources/wanxiang/links5.cjs','LICENSE','README.md')){
  if(!$seen.Contains($required)){throw "Missing asset $required"}
 }
 $check=[IO.Compression.ZipFile]::OpenRead($stage)
 try{
  if($check.Entries.Count -ne $seen.Count){throw 'Entry count mismatch'}
  foreach($entry in $check.Entries){
   $s=$entry.Open()
   try{
    $key=$entry.FullName.Substring($root.Length)
    $digest=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($s))
    if($approved.ContainsKey($key) -and $digest -ne (Get-FileHash -LiteralPath $approved[$key]).Hash){throw "Modified source $key"}
   }finally{$s.Dispose()}
  }
 }finally{$check.Dispose()}
 $sum=(Get-FileHash -LiteralPath $stage).Hash.ToLowerInvariant()
 [IO.File]::Move($stage,$final)
 [IO.File]::WriteAllText("$final.sha256","$sum  $file"+[char]10,[Text.Encoding]::ASCII)
 [pscustomobject]@{Archive=$final; Entries=$seen.Count; Bytes=(Get-Item -LiteralPath $final).Length; SHA256=$sum}
}finally{
 $process.PriorityClass=$priority
 if([IO.File]::Exists($stage)){[IO.File]::Delete($stage)}
}
