param([Parameter(Mandatory=$true)][string]$ExecutablePath,[Parameter(Mandatory=$true)][string]$OutputPath)
$ErrorActionPreference='Stop'
$lexiftAbsolute=[System.IO.Path]::GetFullPath($ExecutablePath)
if([System.IO.Path]::GetFileName($lexiftAbsolute) -notin @('Lexift.exe','lexift-desktop.exe')){throw 'Expected a Lexift executable'}
$lexiftRows=Get-CimInstance Win32_Process
$lexiftRoots=@($lexiftRows | Where-Object { $_.ExecutablePath -eq $lexiftAbsolute })
if($lexiftRoots.Count -ne 1){throw 'Expected exactly one matching Lexift process'}
$lexiftOwned=[System.Collections.Generic.HashSet[int]]::new()
[void]$lexiftOwned.Add([int]$lexiftRoots[0].ProcessId)
do {
 $lexiftAdded=$false
 foreach($lexiftRow in $lexiftRows){
  if($lexiftOwned.Contains([int]$lexiftRow.ParentProcessId) -and $lexiftOwned.Add([int]$lexiftRow.ProcessId)){$lexiftAdded=$true}
 }
} while($lexiftAdded)
$lexiftSamples=Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | Where-Object {$lexiftOwned.Contains([int]$_.IDProcess)} | Select-Object IDProcess,Name,WorkingSetPrivate
$lexiftTotal=($lexiftSamples | Measure-Object WorkingSetPrivate -Sum).Sum
$lexiftReport=@{timestamp=(Get-Date).ToString('o');executable=$lexiftAbsolute;privateWorkingSetMiB=[math]::Round($lexiftTotal/1MB,2);method='Sum of private working sets of the exact Lexift process tree';processes=@($lexiftSamples)}
$lexiftReport | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $OutputPath -Encoding utf8
$lexiftReport | Select-Object timestamp,privateWorkingSetMiB | ConvertTo-Json -Compress
