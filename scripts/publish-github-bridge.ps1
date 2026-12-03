param(
  [string]$Owner = "xiaohu-big",
  [string]$Repository = "happy-word",
  [string]$ApiIp = "140.82.114.6"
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
    [object]$Body
  )
  $output = [System.IO.Path]::GetTempFileName()
  $payload = [System.IO.Path]::GetTempFileName()
  try {
    $arguments = @(
      "-sS",
      "-4",
      "--http1.1",
      "--ssl-no-revoke",
      "--resolve", "api.github.com:443:$ApiIp",
      "--connect-timeout", "20",
      "--max-time", "90",
      "-X", $Method,
      "-H", "Authorization: Bearer $token",
      "-H", "Accept: application/vnd.github+json",
      "-H", "X-GitHub-Api-Version: 2022-11-28",
      "-H", "User-Agent: happy-word-bridge",
      "-o", $output,
      "-w", "%{http_code}"
    )
    if ($null -ne $Body) {
      $json = $Body | ConvertTo-Json -Depth 20 -Compress
      [System.IO.File]::WriteAllText($payload, $json, [System.Text.UTF8Encoding]::new($false))
      $arguments += @(
        "-H", "Content-Type: application/json",
        "--data-binary", "@$payload"
      )
    }
    $arguments += "https://api.github.com$Path"
    $status = [int](& curl.exe @arguments)
    $text = [System.IO.File]::ReadAllText($output)
    return [pscustomobject]@{
      Status = $status
      Text = $text
      Json = if ($text) { $text | ConvertFrom-Json } else { $null }
    }
  } finally {
    Remove-Item -LiteralPath $output, $payload -Force -ErrorAction SilentlyContinue
  }
}

$pages = Invoke-GitHubApi -Method "POST" -Path "/repos/$Owner/$Repository/pages" -Body @{
  build_type = "workflow"
}
if ($pages.Status -eq 409) {
  $pages = Invoke-GitHubApi -Method "PUT" -Path "/repos/$Owner/$Repository/pages" -Body @{
    build_type = "workflow"
  }
}
if ($pages.Status -notin 200, 201, 204) {
  throw "Could not configure GitHub Pages: HTTP $($pages.Status) $($pages.Text)"
}
Write-Output "GitHub Pages workflow source enabled."

$workflowPath = ".github/workflows/deploy.yml"
$workflowFile = Join-Path $root $workflowPath
$content = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($workflowFile))
$existing = Invoke-GitHubApi -Method "GET" -Path "/repos/$Owner/$Repository/contents/$workflowPath`?ref=main"
$body = @{
  message = "ci: build from Gitee and deploy GitHub Pages"
  content = $content
  branch = "main"
}
if ($existing.Status -eq 200) {
  $body.sha = $existing.Json.sha
}
$updated = Invoke-GitHubApi -Method "PUT" -Path "/repos/$Owner/$Repository/contents/$workflowPath" -Body $body
if ($updated.Status -notin 200, 201) {
  throw "Could not publish workflow: HTTP $($updated.Status) $($updated.Text)"
}
Write-Output "Workflow published to main."

$siteUrl = "https://$Owner.github.io/$Repository/"
$repo = Invoke-GitHubApi -Method "PATCH" -Path "/repos/$Owner/$Repository" -Body @{
  description = "今日有芬英语学习 PWA - 源码来自 Gitee"
  homepage = $siteUrl
}
if ($repo.Status -notin 200, 201) {
  Write-Output "Repository metadata update skipped: HTTP $($repo.Status)"
}

Write-Output "SITE_URL=$siteUrl"
Write-Output "ACTIONS_URL=https://github.com/$Owner/$Repository/actions"
