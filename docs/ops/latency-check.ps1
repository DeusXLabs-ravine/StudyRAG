<#
.SYNOPSIS
  Measures round-trip time from THIS machine to candidate hosting regions.
  Run it from a connection in Lagos/Abuja (school Wi-Fi, mobile hotspot, home ISP).

.DESCRIPTION
  For each target it times TCP connects to port 443 (a close proxy for network RTT),
  then times one full HTTPS request (DNS + TCP + TLS + first byte) to show what a
  fresh page load costs. Prints median, p95 and loss per target, and writes a CSV.
  Read-only: opens connections only, sends no student or project data.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\latency-check.ps1
  powershell -ExecutionPolicy Bypass -File .\latency-check.ps1 -Samples 30 -VpsHost my-vps.example.com
#>
param(
  [int]$Samples = 20,
  [string]$VpsHost = 'coolify.desuxlabs.com',   # the Sydney VPS (public Coolify hostname)
  [string]$OutFile = "latency-$(Get-Date -Format 'yyyyMMdd-HHmm').csv"
)

$targets = @(
  @{ Label = 'Sydney VPS (Desux)';       Host = $VpsHost },
  @{ Label = 'AWS Sydney ref';           Host = 'ec2.ap-southeast-2.amazonaws.com' },
  @{ Label = 'AWS London ref';           Host = 'ec2.eu-west-2.amazonaws.com' },
  @{ Label = 'AWS Frankfurt ref';        Host = 'ec2.eu-central-1.amazonaws.com' },
  @{ Label = 'AWS Paris ref';            Host = 'ec2.eu-west-3.amazonaws.com' },
  @{ Label = 'AWS Cape Town ref';        Host = 'ec2.af-south-1.amazonaws.com' }
)

function Get-TcpRtt([string]$HostName, [int]$Port = 443, [int]$TimeoutMs = 3000) {
  $c = New-Object System.Net.Sockets.TcpClient
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  try {
    $t = $c.ConnectAsync($HostName, $Port)
    if ($t.Wait($TimeoutMs) -and $c.Connected) { return [math]::Round($sw.Elapsed.TotalMilliseconds, 1) }
    return $null
  } catch { return $null } finally { $c.Close() }
}

function Get-Percentile([double[]]$Values, [double]$P) {
  if (-not $Values -or $Values.Count -eq 0) { return $null }
  $s = $Values | Sort-Object
  $i = [math]::Min($s.Count - 1, [math]::Ceiling($P * $s.Count) - 1)
  return $s[[math]::Max(0, $i)]
}

function Get-HttpsTotalMs([string]$HostName) {
  try {
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    $req = [System.Net.HttpWebRequest]::Create("https://$HostName/")
    $req.Timeout = 8000; $req.AllowAutoRedirect = $false; $req.KeepAlive = $false
    try { $resp = $req.GetResponse(); $resp.Close() } catch [System.Net.WebException] { if ($_.Exception.Response) { $_.Exception.Response.Close() } else { return $null } }
    return [math]::Round($sw.Elapsed.TotalMilliseconds, 0)
  } catch { return $null }
}

Write-Host "Latency check from this machine ($Samples TCP samples per target). Started $(Get-Date -Format s)"
$rows = @()
foreach ($t in $targets) {
  $ok = @(); $lost = 0
  [void](Get-TcpRtt $t.Host)                       # warm DNS, not counted
  for ($i = 0; $i -lt $Samples; $i++) {
    $r = Get-TcpRtt $t.Host
    if ($null -eq $r) { $lost++ } else { $ok += $r }
    Start-Sleep -Milliseconds 150
  }
  $http = Get-HttpsTotalMs $t.Host
  $row = [pscustomobject]@{
    Target    = $t.Label
    Host      = $t.Host
    MedianMs  = if ($ok.Count) { [math]::Round((Get-Percentile $ok 0.5), 1) } else { $null }
    P95Ms     = if ($ok.Count) { [math]::Round((Get-Percentile $ok 0.95), 1) } else { $null }
    MinMs     = if ($ok.Count) { ($ok | Measure-Object -Minimum).Minimum } else { $null }
    LossPct   = [math]::Round(100 * $lost / $Samples, 0)
    HttpsFreshMs = $http
  }
  $rows += $row
}

$rows | Format-Table -AutoSize
$rows | Export-Csv -NoTypeInformation -Path $OutFile
Write-Host "Saved $OutFile"

$vps = $rows | Where-Object Host -eq $VpsHost
$eu  = $rows | Where-Object { $_.Host -like '*eu-west-2*' -or $_.Host -like '*eu-central-1*' } | Sort-Object MedianMs | Select-Object -First 1
if ($vps -and $vps.MedianMs -and $eu -and $eu.MedianMs) {
  $delta = [math]::Round($vps.MedianMs - $eu.MedianMs, 0)
  Write-Host ("Sydney VPS median {0} ms vs best EU ref {1} ms ({2}): difference {3} ms per round trip." -f $vps.MedianMs, $eu.MedianMs, $eu.Target, $delta)
  Write-Host "A fresh HTTPS connection costs about 3 round trips before data arrives."
  if ($vps.MedianMs -gt 200) { Write-Host "Decision hint: well above 200 ms; production in an EU region is worth the move." }
  elseif ($vps.MedianMs -gt 130) { Write-Host "Decision hint: 130-200 ms; usable with CDN and caching, EU still better." }
  else { Write-Host "Decision hint: under 130 ms; Sydney is acceptable." }
}
Write-Host "Run this from several places and times (school Wi-Fi, mobile data, evening peak) and keep the CSVs."
