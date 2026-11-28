This is the **Launchline** monorepo: a private, rebranded fork of Cline (Apache-2.0) that ships one product, the internal VS Code extension in `apps/vscode` (package `launchline-coder`). Toolchain is **Bun 1.4.x** (package manager + task runner) with **Node >=22** as the runtime. Do not use npm/yarn/pnpm.

Read `docs/enterprise/README.md` first: it explains the enterprise lock-down (Azure APIM + Microsoft Entra ID only, egress allowlist, removed providers/telemetry/cloud) and where the company values live (`apps/vscode/src/shared/enterprise/config.ts`).

Don't add `.changeset/` files or other per-PR changelog entries.

## Ground rules for changes
- Do not reintroduce third-party LLM providers, Cline Cloud/account calls, public marketplaces or telemetry. Outbound requests must go only to the APIM gateway, Microsoft Entra ID, loopback, or admin-approved hosts (`launchline.network.allowedHosts`).
- Model traffic must use the APIM fetch (`apps/vscode/src/enterprise/apim-fetch.ts`); never send a static API key.
- Brand values (product name, command prefix, data dirs, rules folder) come from `config.ts`; the SDK keeps matching constants in `sdk/packages/shared/src/storage/paths.ts`.

## Layout
- `apps/vscode/` — the extension host (`src/`) and React webview (`webview-ui/`).
- `sdk/packages/{shared,llms,agents,core,sdk,ui}` — the SDK packages bundled into the extension, published in-repo as `@launchline/*`. Plugins written for upstream Cline that import `@cline/*` are resolved to these packages at load time.

## Build / lint / test
- `bun install`. If the `grpc-tools` protoc download is blocked, symlink a system `protoc` into `node_modules/.bun/grpc-tools@*/node_modules/grpc-tools/bin/protoc`.
- SDK packages resolve each other through compiled `dist/`. Run `bun run build:sdk` after changing SDK source, before building or testing the extension.
- Extension (`apps/vscode`): `bun run check-types`, `bun run lint`, `bun run test:unit`, `bunx vitest run --config vitest.config.ts`.
- SDK: `bun run test:unit` in `sdk/packages/core`, `bunx vitest run` in `shared`, `llms`, `agents`.
- Package: `bun run package:vsix` (repo root) → `dist/launchline-coder.vsix`, followed by `scripts/audit-egress.mjs`.

### Known environment-only test failures (cloud containers)
- Tests that `chmod 0444` a file and expect a write to fail (`cline-rules`, `toggleClineRule`, two `plugin-uninstall` cases) fail when running as root.
- `net.test.ts > treats IPv4-mapped loopback as loopback` needs IPv6 sockets.
- `@launchline/core` `workspace-manifest.test.ts > readGitWorkspaceState > prefers origin…` fails where git `insteadOf` rewrites GitHub remotes.

## Running the extension
`DISPLAY=:1 code --no-sandbox --user-data-dir=/tmp/vscode-userdata --extensionDevelopmentPath=$PWD/apps/vscode <folder>` (when VS Code is installed), then open the Launchline view in the Activity Bar.
