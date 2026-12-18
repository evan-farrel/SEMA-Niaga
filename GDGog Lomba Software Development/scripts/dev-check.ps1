$ErrorActionPreference = 'Stop'
Write-Host '=== SEMA NiagaAgent Multi-Language Environment Check ===' -ForegroundColor Cyan

$tools = @(
    @{ Name = 'Node.js'; Cmd = 'node' },
    @{ Name = 'npm'; Cmd = 'npm' },
    @{ Name = 'PHP'; Cmd = 'php' },
    @{ Name = 'Java'; Cmd = 'java' },
    @{ Name = 'Javac'; Cmd = 'javac' },
    @{ Name = 'Go'; Cmd = 'go' },
    @{ Name = 'G++ (C++17)'; Cmd = 'g++' },
    @{ Name = 'Git'; Cmd = 'git' }
)

foreach ($tool in $tools) {
    $found = Get-Command $tool.Cmd -ErrorAction SilentlyContinue
    if ($found) {
        Write-Host ("[OK]   {0,-14} -> {1}" -f $tool.Name, $found.Source) -ForegroundColor Green
    } else {
        Write-Host ("[MISS] {0,-14} -> belum tersedia di PATH" -f $tool.Name) -ForegroundColor Yellow
    }
}

if (Get-Command node -ErrorAction SilentlyContinue) {
    node --check server.js
    node --check api/api-git.js
    Write-Host '[OK] Sintaks Node.js (server.js & api/api-git.js) valid.' -ForegroundColor Green
}
