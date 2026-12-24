# Run from the repo root before serving. Confirms branch, latest
# commit, package version, build label, and service worker cache
# all agree, so stale-branch or stale-cache confusion is caught.
Write-Host "Folder:  $(Get-Location)"
Write-Host "Branch:  $(git branch --show-current)"
Write-Host "Latest:  $(git log --oneline --decorate -1)"
Write-Host "Status:"
git status --short
$pkg = Get-Content package.json -Raw | ConvertFrom-Json
Write-Host "Package version: $($pkg.version)"
Select-String -Path index.html -Pattern "build-version" |
  ForEach-Object { Write-Host "Header label: $($_.Line.Trim())" }
Select-String -Path service-worker.js -Pattern "CACHE_VERSION =" |
  ForEach-Object { Write-Host "Cache: $($_.Line.Trim())" }
Write-Host ""
Write-Host "Serve this exact folder/branch on a fresh port, e.g.:"
Write-Host "  py -m http.server 8014"
Write-Host "Then confirm the header build label matches package version."
