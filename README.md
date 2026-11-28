# Launchline

Private, rebranded fork of [Cline](https://github.com/cline/cline) (Apache 2.0) for internal distribution as a VS Code extension.

- **All LLM traffic** goes through the company **Azure API Management** gateway fronting **Azure AI Foundry** (OpenAI-compatible API).
- **Authentication** is Microsoft Entra ID via `@azure/identity` (`az login`, VS Code Microsoft account, managed identity…).
- **Removed:** third-party LLM providers, Cline Cloud / account sign-in, public MCP marketplace, remote banners & feature flags, PostHog telemetry.
- **Egress allowlist** built into the extension bundle: APIM, Entra ID, loopback and admin-approved hosts only.

Start here: **[docs/enterprise/README.md](docs/enterprise/README.md)** — configuration, build, packaging, verification and the open questions to fill in.

## Repository layout

| Path | What it is |
| --- | --- |
| `apps/vscode/` | The VS Code extension (`launchline-coder`) and its React webview (`webview-ui/`) |
| `apps/vscode/src/shared/enterprise/config.ts` | **Single source of truth** for company values (brand, APIM URL, Entra scope, approved models) |
| `apps/vscode/src/enterprise/` | Entra ID auth, APIM fetch, egress guard, setting overrides |
| `sdk/packages/*` | Upstream Cline SDK packages bundled into the extension (`@launchline/llms` restricted to the OpenAI-compatible vendor) |

## Quick build

```bash
bun install            # Bun 1.4.x, Node >= 22
bun run package:vsix   # -> dist/launchline-coder.vsix
```

License: Apache-2.0 (see `LICENSE` and `NOTICE`).
