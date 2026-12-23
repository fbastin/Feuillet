# server/texlive/feuillet-texlive.ps1, served as /local-texlive/feuillet-texlive.ps1
# Feuillet's TeX Live compile server on a Windows computer, with the TeX
# distribution installed on it (TeX Live, or MiKTeX): Feuillet compiles with
# it offline, or when its own server does not answer. What
# feuillet-texlive.sh does on Linux and macOS. In PowerShell:
#
#   & ([scriptblock]::Create((irm https://feuillet.example.org/local-texlive/feuillet-texlive.ps1))) https://feuillet.example.org
#       installs it, or updates it
#   & ([scriptblock]::Create((irm .../feuillet-texlive.ps1))) -Uninstall
#       removes it
#
# (Settings, Connectivity, Offline Mode gives these commands.)
#
# It installs only the server, in %LOCALAPPDATA%\feuillet-texlive, and a
# value of the user's Run key, which starts it hidden when the session
# opens: no administrator rights. It says so, and asks, first. Node.js 20 or
# newer and TeX Live or MiKTeX, with latexmk, must be there already; Pandoc
# too, for Word (Ghostscript, for its figures, comes with TeX Live and
# MiKTeX). The server listens on 127.0.0.1 only, for that Feuillet only.
#
# FEUILLET_TEXLIVE_PORT chooses another port than 7045; -Yes does not ask.
#
# This file is ASCII only: Windows PowerShell 5.1 reads what irm downloads
# as Latin-1. The French messages write their accents as \u00e9, which Text
# decodes. No exit: run from a script block, it would close the window.
param(
	[string]$Site = '',
	[switch]$Uninstall,
	[switch]$Yes
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol =
	[Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$Name = 'feuillet-texlive'
$RunKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$RunValue = 'Feuillet TeX Live'
$Dir = Join-Path $env:LOCALAPPDATA $Name
$Port = if ($env:FEUILLET_TEXLIVE_PORT) { $env:FEUILLET_TEXLIVE_PORT } else { '' }
$French = (Get-UICulture).TwoLetterISOLanguageName -eq 'fr' -or
	(Get-Culture).TwoLetterISOLanguageName -eq 'fr'

# The message in French or in English, its {0}, {1}... replaced by Values.
function Text {
	param([string]$Fr, [string]$En, [object[]]$Values = @())
	$template = if ($French) { [regex]::Unescape($Fr) } else { $En }
	if ($Values.Count -gt 0) { return $template -f $Values }
	return $template
}

function Say {
	param([string]$Fr, [string]$En, [object[]]$Values = @())
	Write-Host (Text $Fr $En $Values)
}

function Fail {
	param([string]$Fr, [string]$En, [object[]]$Values = @())
	throw (New-Object System.Exception (Text $Fr $En $Values))
}

function Confirm-Steps {
	if ($Yes) { return $true }
	$answer = Read-Host (Text 'Continuer ? [o/N]' 'Continue? [y/N]')
	if ($answer -match '^[oOyY]') { return $true }
	Say 'Rien n''a \u00e9t\u00e9 fait.' 'Nothing was done.'
	return $false
}

function Find-Program {
	param([string]$Program)
	$found = Get-Command $Program -CommandType Application -ErrorAction SilentlyContinue |
		Select-Object -First 1
	if ($found) { return $found.Path }
	return $null
}

# A program's output, whatever it writes to its errors: Windows PowerShell
# stops on them otherwise.
function Read-Program {
	param([string]$Program, [string[]]$Arguments)
	$previous = $ErrorActionPreference
	$ErrorActionPreference = 'Continue'
	try {
		return (& $Program @Arguments 2>&1 | ForEach-Object { "$_" }) -join "`n"
	} catch {
		return ''
	} finally {
		$ErrorActionPreference = $previous
	}
}

function Get-Health {
	try {
		return Invoke-RestMethod -Uri "http://127.0.0.1:$Port/health" -TimeoutSec 2 -UseBasicParsing
	} catch {
		return $null
	}
}

# The server's processes: Node.js running a file of the install folder, and
# what they started.
function Stop-Tree {
	param([int]$Id)
	Get-CimInstance Win32_Process -Filter "ParentProcessId = $Id" -ErrorAction SilentlyContinue |
		ForEach-Object { Stop-Tree $_.ProcessId }
	Stop-Process -Id $Id -Force -ErrorAction SilentlyContinue
}

function Stop-Server {
	$running = @(Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue |
		Where-Object { $_.CommandLine -and $_.CommandLine.Contains($Dir) })
	foreach ($process in $running) { Stop-Tree $process.ProcessId }
	if ($running.Count -gt 0) { Start-Sleep -Seconds 1 }
}

function Read-Installed {
	param([string]$Key)
	$file = Join-Path $Dir 'installed'
	if (-not (Test-Path $file)) { return '' }
	$line = Get-Content $file | Where-Object { $_ -like "$Key=*" } | Select-Object -First 1
	if ($line) { return $line.Substring($Key.Length + 1) }
	return ''
}

# Started when the session opens: starts the server hidden, its output in
# server.log, then ends.
$Launcher = @'
// Installed by feuillet-texlive.ps1, which removes it (-Uninstall).
// Started when the session opens (the user's Run key): starts Feuillet's
// compile server without a window, its output in server.log, then ends.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
const logPath = path.join(__dirname, 'server.log');
const big = fs.existsSync(logPath) && fs.statSync(logPath).size > 5 * 1024 * 1024;
const log = fs.openSync(logPath, big ? 'w' : 'a');
const child = spawn(process.execPath, [path.join(__dirname, 'server', 'server.js')], {
	cwd: __dirname,
	detached: true,
	windowsHide: true,
	stdio: ['ignore', log, log],
	env: { ...process.env, ...config.env },
});
child.unref();
'@

function Remove-Server {
	$hasRun = $null -ne (Get-ItemProperty -Path $RunKey -Name $RunValue -ErrorAction SilentlyContinue)
	if (-not (Test-Path $Dir) -and -not $hasRun) {
		Say 'Rien \u00e0 retirer : le serveur de compilation de Feuillet n''est pas install\u00e9 sur cet ordinateur.' `
			'Nothing to remove: Feuillet''s compile server is not installed on this computer.'
		return
	}
	Say 'Ce script va arr\u00eater et retirer :' 'This script will stop and remove:'
	if ($hasRun) {
		Say '  - la valeur \u00ab {0} \u00bb de {1}, qui le lance \u00e0 l''ouverture de session ;' `
			'  - the value "{0}" of {1}, which starts it when the session opens;' @($RunValue, $RunKey)
	}
	if (Test-Path $Dir) {
		Say '  - le dossier {0} (le serveur et ses fichiers de travail).' `
			'  - the folder {0} (the server and its working files).' @($Dir)
	}
	Say 'Node.js et TeX Live ou MiKTeX, qu''il n''a pas install\u00e9s, restent.' `
		'Node.js and TeX Live or MiKTeX, which it did not install, stay.'
	if (-not (Confirm-Steps)) { return }
	Stop-Server
	if ($hasRun) { Remove-ItemProperty -Path $RunKey -Name $RunValue }
	if (Test-Path $Dir) { Remove-Item -LiteralPath $Dir -Recurse -Force }
	Say 'Retir\u00e9. Dans Feuillet : Param\u00e8tres, Connectivit\u00e9, Mode hors ligne, \u00ab Ne plus l''utiliser \u00bb.' `
		'Removed. In Feuillet: Settings, Connectivity, Offline Mode, "Stop using it".'
}

function Install-Server {
	$installed = Test-Path (Join-Path $Dir 'installed')
	# Updating: the site and port it was installed for.
	if (-not $Site) { $Site = Read-Installed 'site' }
	if (-not $Port) { $Port = Read-Installed 'port' }
	if (-not $Port) { $Port = '7045' }
	if (-not $Site) {
		Fail 'Donnez l''adresse de Feuillet, par exemple : ... ))) https://feuillet.exemple.org' `
			'Give Feuillet''s address, for example: ... ))) https://feuillet.example.org'
	}
	$Site = ($Site -replace '[?#].*$', '') -replace '/+$', ''
	if ($Site -notmatch '^(https://|http://localhost|http://127\.0\.0\.1)') {
		Fail 'L''adresse de Feuillet commence par https:// : {0}' 'Feuillet''s address starts with https://: {0}' @($Site)
	}
	if ($Port -notmatch '^[0-9]+$') { Fail 'Port invalide : {0}' 'Invalid port: {0}' @($Port) }
	$Origin = ([uri]$Site).GetLeftPart([UriPartial]::Authority)
	$Remove = "& ([scriptblock]::Create((irm $Site/local-texlive/feuillet-texlive.ps1))) -Uninstall"

	$node = Find-Program 'node.exe'
	if (-not $node) {
		Fail 'Node.js 20 ou plus r\u00e9cent est n\u00e9cessaire : winget install OpenJS.NodeJS.LTS, ou https://nodejs.org' `
			'Node.js 20 or newer is needed: winget install OpenJS.NodeJS.LTS, or https://nodejs.org'
	}
	$nodeVersion = Read-Program $node @('--version')
	$major = 0
	if ($nodeVersion -match '^v([0-9]+)') { $major = [int]$Matches[1] }
	if ($major -lt 20) {
		Fail 'Node.js {0} est trop ancien : il faut la version 20 ou plus r\u00e9cente.' `
			'Node.js {0} is too old: version 20 or newer is needed.' @($nodeVersion)
	}
	$npm = Find-Program 'npm.cmd'
	if (-not $npm) { Fail 'npm, qui vient avec Node.js, est n\u00e9cessaire.' 'npm, which comes with Node.js, is needed.' }
	$latexmk = Find-Program 'latexmk.exe'
	if (-not $latexmk -or -not (Find-Program 'pdflatex.exe')) {
		Fail 'TeX Live ou MiKTeX, avec latexmk, est n\u00e9cessaire : https://tug.org/texlive/windows.html, ou winget install MiKTeX.MiKTeX' `
			'TeX Live or MiKTeX, with latexmk, is needed: https://tug.org/texlive/windows.html, or winget install MiKTeX.MiKTeX'
	}
	$banner = (Read-Program 'pdftex.exe' @('--version')) -split "`n" | Select-Object -First 1
	$distribution = 'TeX'
	if ($banner -match 'TeX Live ([0-9]{4})') { $distribution = "TeX Live $($Matches[1])" }
	$miktex = $banner -match 'MiKTeX'
	if ($miktex) {
		$distribution = 'MiKTeX'
		# MiKTeX's latexmk is a Perl script, which MiKTeX does not bring.
		if (-not (Find-Program 'perl.exe')) {
			Fail 'Avec MiKTeX, latexmk a besoin de Perl : winget install StrawberryPerl.StrawberryPerl, puis relancez cette commande dans une nouvelle fen\u00eatre.' `
				'With MiKTeX, latexmk needs Perl: winget install StrawberryPerl.StrawberryPerl, then run this command again in a new window.'
		}
	}

	# The port: free, or this server's already.
	if (-not $installed -and (Get-Health)) {
		Fail 'Le port {0} sert d\u00e9j\u00e0. Choisissez-en un autre : $env:FEUILLET_TEXLIVE_PORT = 7046, puis relancez la commande.' `
			'Port {0} is in use. Choose another: $env:FEUILLET_TEXLIVE_PORT = 7046, then run the command again.' @($Port)
	}

	Say 'Ce script va :' 'This script will:'
	Say '  - t\u00e9l\u00e9charger le serveur de compilation de Feuillet depuis {0},' `
		'  - download Feuillet''s compile server from {0},' @($Site)
	Say '    et la biblioth\u00e8que ws (npm), dans {0} ;' '    and the ws library (npm), into {0};' @($Dir)
	Say '  - ajouter la valeur \u00ab {0} \u00bb \u00e0 {1},' '  - add the value "{0}" to {1},' @($RunValue, $RunKey)
	Say '    qui le lance sans fen\u00eatre \u00e0 l''ouverture de votre session, sur 127.0.0.1:{0}, pour les pages de {1} seulement.' `
		'    which starts it without a window when your session opens, on 127.0.0.1:{0}, for the pages of {1} only.' @($Port, $Origin)
	Say 'Il compilera avec la distribution TeX de cet ordinateur ({0}, {1}).' `
		'It will compile with the TeX distribution of this computer ({0}, {1}).' @($distribution, (Split-Path $latexmk))
	if (-not (Find-Program 'pandoc.exe')) {
		Say 'Pandoc manque : l''export et l''import Word ne marcheront pas avec ce serveur (winget install JohnMacFarlane.Pandoc).' `
			'Pandoc is missing: Word export and import will not work with this server (winget install JohnMacFarlane.Pandoc).'
	}
	# TeX Live brings its own (rungs), and MiKTeX too (mgs): docx.lua.
	if (-not (@('gs.exe', 'gswin64c.exe', 'gswin32c.exe', 'rungs.exe', 'mgs.exe') | Where-Object { Find-Program $_ })) {
		Say 'Ghostscript manque : les documents Word n''auront ni les figures PDF ou EPS, ni les dessins TikZ (https://ghostscript.com ; ajoutez son dossier bin au PATH).' `
			'Ghostscript is missing: Word documents will have neither the PDF or EPS figures nor the TikZ drawings (https://ghostscript.com; add its bin folder to the PATH).'
	}
	if ($miktex -and (Read-Program 'initexmf.exe' @('--show-config-value=[MPM]AutoInstall')).Trim() -ne '1') {
		Say 'MiKTeX demande avant d''installer un paquet manquant, ce que le serveur, sans fen\u00eatre, ne peut pas : dans MiKTeX Console, Param\u00e8tres, choisissez d''installer les paquets manquants automatiquement.' `
			'MiKTeX asks before installing a missing package, which the server, without a window, cannot: in MiKTeX Console, Settings, choose to install missing packages automatically.'
	}
	Say 'Il n''installe rien d''autre. Pour le retirer, dans PowerShell :' 'It installs nothing else. To remove it, in PowerShell:'
	Say '  {0}' '  {0}' @($Remove)
	if (-not (Confirm-Steps)) { return }

	New-Item -ItemType Directory -Force -Path $Dir | Out-Null
	$new = Join-Path $Dir 'server.new'
	if (Test-Path $new) { Remove-Item -LiteralPath $new -Recurse -Force }
	New-Item -ItemType Directory -Path $new | Out-Null
	try {
		Invoke-WebRequest -Uri "$Site/local-texlive/server/files.txt" -OutFile (Join-Path $new 'files.txt') -UseBasicParsing
	} catch {
		Fail 'Le t\u00e9l\u00e9chargement depuis {0} a \u00e9chou\u00e9.' 'The download from {0} failed.' @($Site)
	}
	foreach ($file in Get-Content (Join-Path $new 'files.txt')) {
		if ($file -notmatch '^[^./\\][^/\\]*$') { continue }
		try {
			Invoke-WebRequest -Uri "$Site/local-texlive/server/$file" -OutFile (Join-Path $new $file) -UseBasicParsing
		} catch {
			Fail 'Le t\u00e9l\u00e9chargement de {0} a \u00e9chou\u00e9.' 'Downloading {0} failed.' @($file)
		}
	}
	Push-Location $new
	try {
		& $npm ci --omit=dev --no-audit --no-fund --loglevel=error | Out-Null
		$npmStatus = $LASTEXITCODE
	} finally {
		Pop-Location
	}
	if ($npmStatus -ne 0) { Fail 'npm n''a pas pu installer ws.' 'npm could not install ws.' }

	Stop-Server
	$server = Join-Path $Dir 'server'
	if (Test-Path $server) { Remove-Item -LiteralPath $server -Recurse -Force }
	Move-Item -LiteralPath $new -Destination $server
	New-Item -ItemType Directory -Force -Path (Join-Path $Dir 'work') | Out-Null
	$config = @{
		env = @{
			HOST = '127.0.0.1'
			PORT = $Port
			NODE_ENV = 'production'
			ALLOWED_ORIGINS = $Origin
			WORK_DIR = (Join-Path $Dir 'work')
			FILE_CACHE_DIR = (Join-Path $Dir 'cache')
		}
	}
	# Without the byte order mark Set-Content writes, which JSON.parse refuses.
	[IO.File]::WriteAllText((Join-Path $Dir 'config.json'), ($config | ConvertTo-Json))
	$launcherPath = Join-Path $Dir 'launcher.js'
	[IO.File]::WriteAllText($launcherPath, $Launcher)
	[IO.File]::WriteAllText((Join-Path $Dir 'installed'), "site=$Site`nport=$Port`n")
	# A new account may not have the key yet.
	if (-not (Test-Path $RunKey)) { New-Item -Path $RunKey -Force | Out-Null }
	Set-ItemProperty -Path $RunKey -Name $RunValue -Value "`"$node`" `"$launcherPath`""
	& $node $launcherPath

	$answer = $null
	for ($try = 0; $try -lt 20 -and -not $answer; $try++) {
		Start-Sleep -Seconds 1
		$answer = Get-Health
	}
	if (-not $answer) {
		Fail 'Le serveur ne r\u00e9pond pas sur 127.0.0.1:{0}. Son journal : {1}' `
			'The server does not answer on 127.0.0.1:{0}. Its log: {1}' @($Port, (Join-Path $Dir 'server.log'))
	}
	$year = if ($answer.year) { "TeX Live $($answer.year)" } else { $distribution }
	Say 'Le serveur de compilation de cet ordinateur r\u00e9pond sur ws://127.0.0.1:{0}/ ({1}).' `
		'This computer''s compile server answers on ws://127.0.0.1:{0}/ ({1}).' @($Port, $year)
	if ($Port -eq '7045') {
		Say 'Dans Feuillet : Param\u00e8tres, Connectivit\u00e9, Mode hors ligne, \u00ab Utiliser le TeX Live de cet ordinateur \u00bb.' `
			'In Feuillet: Settings, Connectivity, Offline Mode, "Use the TeX Live of this computer".'
	} else {
		Say 'Dans Feuillet : Param\u00e8tres, Compilation, LaTeX, \u00ab Serveur TeX Live de cet ordinateur \u00bb : ws://127.0.0.1:{0}/' `
			'In Feuillet: Settings, Compilation, LaTeX, "TeX Live server of this computer": ws://127.0.0.1:{0}/' @($Port)
	}
	Say 'Pour le retirer, dans PowerShell :' 'To remove it, in PowerShell:'
	Say '  {0}' '  {0}' @($Remove)
}

try {
	if ($env:OS -ne 'Windows_NT') {
		Fail 'Ce script est pour Windows ; ailleurs, feuillet-texlive.sh.' 'This script is for Windows; elsewhere, feuillet-texlive.sh.'
	}
	if ($Uninstall) { Remove-Server } else { Install-Server }
} catch {
	Write-Host $_.Exception.Message -ForegroundColor Red
	# Run unattended (-Yes, as in tests), the failure goes on to the caller.
	if ($Yes) { throw }
}
