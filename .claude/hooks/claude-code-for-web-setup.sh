#!/bin/bash
# SessionStart hook for Claude Code cloud sessions: installs dependencies and
# builds what the Launchline extension needs before an agent starts working.
set -euo pipefail

# Only run in Claude Code remote environments
if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

cd "$CLAUDE_PROJECT_DIR"

echo "=== Launchline cloud session setup ==="

# Install dependencies. grpc-tools downloads a prebuilt protoc in its install
# script; when that host is blocked, install without lifecycle scripts and use
# the system protoc instead (apt package protobuf-compiler).
echo "Installing dependencies..."
if ! bun install; then
  echo "bun install failed (likely a blocked binary download); retrying without install scripts..."
  bun install --ignore-scripts
fi

GRPC_TOOLS_DIR=$(node -e 'console.log(require("path").dirname(require.resolve("grpc-tools/package.json",{paths:["apps/vscode"]})))' 2>/dev/null || true)
if [ -n "$GRPC_TOOLS_DIR" ] && [ ! -e "$GRPC_TOOLS_DIR/bin/protoc" ] && command -v protoc >/dev/null 2>&1; then
  echo "Using system protoc for grpc-tools"
  mkdir -p "$GRPC_TOOLS_DIR/bin"
  ln -sf "$(command -v protoc)" "$GRPC_TOOLS_DIR/bin/protoc"
fi

# SDK packages resolve each other through compiled dist/.
echo "Building SDK packages..."
bun run build:sdk

# Generate gRPC/protobuf types for the extension and webview.
echo "Generating proto types..."
(cd apps/vscode && bun run protos)

echo ""
echo "Session setup complete. See AGENTS.md for build, test and packaging commands."
