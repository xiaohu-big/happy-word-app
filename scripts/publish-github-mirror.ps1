param(
  [string]$Owner = "xiaohu-big",
  [string]$Repository = "happy-word-app",
  [string]$Branch = "main",
  [string[]]$ApiIps = @("20.205.243.168", "140.82.114.6"),
  [int]$MaxAttempts = 6
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$token = (gh auth token).Trim()
if (-not $token) {
  throw "GitHub CLI is not authenticated."
}

function Invoke-GitHubApi {
  param(
    [string]$Method,
    [string]$Path,
    [object]$Body,
    [int[]]$AllowedStatuses = @()
  )

  $lastError = "No API request was attempted."
  for ($attempt = 1; $attempt -le $MaxAttempts; $attempt++) {
    foreach ($apiIp in $ApiIps) {
      $output = [System.IO.Path]::GetTempFileName()
      $payload = [System.IO.Path]::GetTempFileName()
      try {
        $arguments = @(
          "-sS",
          "-4",
          "--http1.1",
          "--ssl-no-revoke",
          "--resolve", "api.github.com:443:$apiIp",
          "--connect-timeout", "20",
          "--max-time", "90",
          "-X", $Method,
          "-H", "Authorization: Bearer $token",
          "-H", "Accept: application/vnd.github+json",
          "-H", "X-GitHub-Api-Version: 2022-11-28",
          "-H", "User-Agent: happy-word-mirror",
          "-o", $output,
          "-w", "%{http_code}"
        )
        if ($null -ne $Body) {
          $json = $Body | ConvertTo-Json -Depth 20 -Compress
          [System.IO.File]::WriteAllText(
            $payload,
            $json,
            [System.Text.UTF8Encoding]::new($false)
          )
          $arguments += @(
            "-H", "Content-Type: application/json",
            "--data-binary", "@$payload"
          )
        }
        $arguments += "https://api.github.com$Path"
        $statusText = & curl.exe @arguments
        $curlExitCode = $LASTEXITCODE
        $text = [System.IO.File]::ReadAllText($output)
        if ($curlExitCode -eq 0) {
          $status = [int]$statusText
          if (($status -ge 200 -and $status -lt 300) -or $status -in $AllowedStatuses) {
            return [pscustomobject]@{
              Status = $status
              Text = $text
              Json = if ($text) { $text | ConvertFrom-Json } else { $null }
            }
          }
          $lastError = "HTTP $status $text"
          if ($status -ge 400 -and $status -lt 500 -and $status -notin 408, 429) {
            throw $lastError
          }
        } else {
          $lastError = "curl exited with code $curlExitCode $text"
        }
      } finally {
        Remove-Item -LiteralPath $output, $payload -Force -ErrorAction SilentlyContinue
      }
    }
    Start-Sleep -Seconds ([Math]::Min(10, $attempt * 2))
  }
  throw "GitHub API request failed after $MaxAttempts attempts. $lastError"
}

Push-Location $root
try {
  $ref = Invoke-GitHubApi -Method "GET" -Path "/repos/$Owner/$Repository/git/ref/heads/$Branch"
  $parentSha = $ref.Json.object.sha
  $parent = Invoke-GitHubApi -Method "GET" -Path "/repos/$Owner/$Repository/git/commits/$parentSha"
  $baseTreeSha = $parent.Json.tree.sha
  $remoteTree = Invoke-GitHubApi -Method "GET" -Path "/repos/$Owner/$Repository/git/trees/$baseTreeSha`?recursive=1"

  $remoteFiles = @{}
  foreach ($item in $remoteTree.Json.tree) {
    if ($item.type -eq "blob") {
      $remoteFiles[$item.path] = $item.sha
    }
  }

  $localFiles = @{}
  foreach ($line in (git ls-tree -r HEAD)) {
    if ($line -match "^(\d+) blob ([0-9a-f]+)\t(.+)$") {
      $localFiles[$Matches[3]] = [pscustomobject]@{
        Mode = $Matches[1]
        Sha = $Matches[2]
      }
    }
  }

  $changedPaths = @(
    $localFiles.Keys |
      Where-Object {
        -not $remoteFiles.ContainsKey($_) -or
        $remoteFiles[$_] -ne $localFiles[$_].Sha
      } |
      Sort-Object
  )
  $deletedPaths = @(
    $remoteFiles.Keys |
      Where-Object { -not $localFiles.ContainsKey($_) } |
      Sort-Object
  )

  if ($changedPaths.Count -eq 0 -and $deletedPaths.Count -eq 0) {
    Write-Output "GitHub mirror is already current at $parentSha."
    return
  }

  $entries = [System.Collections.Generic.List[object]]::new()
  foreach ($path in $changedPaths) {
    $localSha = $localFiles[$path].Sha
    $existingBlob = Invoke-GitHubApi -Method "GET" -Path "/repos/$Owner/$Repository/git/blobs/$localSha" -AllowedStatuses @(404)
    if ($existingBlob.Status -eq 200) {
      $blobSha = $localSha
    } else {
      $content = [System.IO.File]::ReadAllBytes((Join-Path $root $path))
      $blob = Invoke-GitHubApi -Method "POST" -Path "/repos/$Owner/$Repository/git/blobs" -Body @{
        content = [Convert]::ToBase64String($content)
        encoding = "base64"
      }
      $blobSha = $blob.Json.sha
    }
    $entries.Add(@{
      path = $path
      mode = $localFiles[$path].Mode
      type = "blob"
      sha = $blobSha
    })
    Write-Output "Prepared $path"
  }

  foreach ($path in $deletedPaths) {
    $entries.Add(@{
      path = $path
      mode = "100644"
      type = "blob"
      sha = $null
    })
    Write-Output "Removed $path"
  }

  $tree = Invoke-GitHubApi -Method "POST" -Path "/repos/$Owner/$Repository/git/trees" -Body @{
    base_tree = $baseTreeSha
    tree = $entries.ToArray()
  }
  $commitMessage = ((git log -1 --format=%B) -join "`n").Trim()
  $commit = Invoke-GitHubApi -Method "POST" -Path "/repos/$Owner/$Repository/git/commits" -Body @{
    message = $commitMessage
    tree = $tree.Json.sha
    parents = @($parentSha)
  }
  $updatedRef = Invoke-GitHubApi -Method "PATCH" -Path "/repos/$Owner/$Repository/git/refs/heads/$Branch" -Body @{
    sha = $commit.Json.sha
    force = $false
  }

  Write-Output "Updated $Branch to $($updatedRef.Json.object.sha)."
  Write-Output "Changed $($changedPaths.Count) files and removed $($deletedPaths.Count) files."
} finally {
  Pop-Location
}
