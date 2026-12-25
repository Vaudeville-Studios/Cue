$ErrorActionPreference = 'Stop'
$source = Join-Path $PSScriptRoot 'Cue.exe'
$folder = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Programs\Cue'
$exe = Join-Path $folder 'Cue.exe'
if (Test-Path -LiteralPath $exe) { throw "Cue is already installed at $exe. Quit and remove that copy before reinstalling." }
New-Item -Path $folder -ItemType Directory -Force | Out-Null
Copy-Item -LiteralPath $source -Destination $exe
if ((Get-FileHash -LiteralPath $source).Hash -ne (Get-FileHash -LiteralPath $exe).Hash) { throw 'Copy verification failed.' }
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'LICENSE') -Destination $folder
$menu = Join-Path ([Environment]::GetFolderPath('Programs')) 'Cue.lnk'
if (Test-Path -LiteralPath $menu) { throw "Start Menu link exists at $menu. Open $exe directly." }
$link = (New-Object -ComObject WScript.Shell).CreateShortcut($menu)
$link.TargetPath = $exe
$link.WorkingDirectory = $folder
$link.Save()
Start-Process -FilePath $exe -WorkingDirectory $folder -WindowStyle Hidden
