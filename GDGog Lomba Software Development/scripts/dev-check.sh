set -euo pipefail

echo "=== SEMA NiagaAgent Multi-Language Environment Check ==="

check_cmd() {
  local label="$1"
  local cmd="$2"
  if command -v "$cmd" >/dev/null 2>&1; then
    echo "[OK] $label -> $(command -v "$cmd")"
  else
    echo "[SKIP] $label ($cmd belum terpasang di PATH)"
  fi
}

check_cmd "Node.js" "node"
check_cmd "npm" "npm"
check_cmd "PHP" "php"
check_cmd "Java" "java"
check_cmd "Javac" "javac"
check_cmd "Go" "go"
check_cmd "G++ (C++17)" "g++"
check_cmd "Git" "git"

if command -v node >/dev/null 2>&1; then
  echo "Memeriksa sintaks JavaScript..."
  node --check server.js
  node --check api/api-git.js
  echo "[OK] Sintaks server.js & api/api-git.js valid."
fi
