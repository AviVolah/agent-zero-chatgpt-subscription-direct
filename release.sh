#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DIST_DIR="$ROOT/dist"
VERSION="$(node -p "require('./package.json').version")"
BUNDLE_ROOT="$DIST_DIR/agent0-chatgpt-provider-plugin-$VERSION"
ZIP_PATH="$BUNDLE_ROOT.zip"

rm -rf "$BUNDLE_ROOT" "$ZIP_PATH"
mkdir -p "$BUNDLE_ROOT"

for item in \
  .gitignore \
  bridge.ps1 \
  bridge.sh \
  cli.mjs \
  install.ps1 \
  install.sh \
  uninstall.ps1 \
  uninstall.sh \
  release.ps1 \
  release.sh \
  server.mjs \
  package.json \
  LICENSE \
  README.md \
  PUBLISHING.md \
  CONTRIBUTING.md \
  SECURITY.md \
  .toggle-1 \
  plugin.yaml \
  default_config.yaml \
  api \
  conf \
  plugin_helpers \
  webui \
  plugin
do
  if [[ ! -e "$ROOT/$item" ]]; then
    echo "Missing release asset: $item" >&2
    exit 1
  fi
  cp -R "$ROOT/$item" "$BUNDLE_ROOT/$item"
done

python3 - <<EOF
from pathlib import Path
import zipfile

root = Path(r"$BUNDLE_ROOT")
zip_path = Path(r"$ZIP_PATH")
with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
    for path in root.rglob("*"):
        zf.write(path, path.relative_to(root.parent))
print(zip_path)
EOF
