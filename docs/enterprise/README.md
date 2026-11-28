# Launchline — Enterprise Build Guide

Launchline is a private fork of [Cline](https://github.com/cline/cline) v4.1.28 (Apache-2.0, upstream commit `cbc7d14`), rebranded for internal distribution. It routes **all LLM traffic through the company Azure API Management (APIM) gateway** fronting **Azure AI Foundry**, authenticates developers with **Microsoft Entra ID**, and contains **no third-party LLM providers, no Cline Cloud, no public MCP marketplace and no public telemetry**.

**Documentation set**

| Document | Use it for |
| --- | --- |
| This README | overview, configuration summary, acceptance test, open questions |
| [ARCHITECTURE.md](ARCHITECTURE.md) | detailed technical documentation: request flow, auth, egress, data, what was removed and where |
| [CHANGE-GUIDE.md](CHANGE-GUIDE.md) | step-by-step recipes: logos, texts, colours, gateway, models, hosts, new APIs/settings/commands, releases |

> Upstream v4 moved inference into the `@launchline/llms` SDK package, so several paths in the original spec (`src/api/providers/openai.ts`, `buildApiHandler()` in `src/api/index.ts`) no longer exist. The table in [§6](#6-spec-traceability) maps every spec item to the file that implements it.

## Screenshots

Rendered from the real webview bundle shipped in the `.vsix` (dark theme, placeholder branding and APIM URL). The surrounding VS Code frame is a mock, because VS Code could not be installed in the build container.

| Home | Model settings | Task with edit approval |
| --- | --- | --- |
| ![Home](screenshots/1-home.png) | ![Model settings](screenshots/2-settings-model.png) | ![Task](screenshots/3-task-edit-approval.png) |

| Entra ID sign-in error | About | Rules panel (`.launchlinerules`) |
| --- | --- | --- |
| ![Entra ID error](screenshots/4-entra-id-sign-in-error.png) | ![About](screenshots/5-settings-about.png) | ![Rules](screenshots/6-rules-panel.png) |

---

## 1. Where the company values live

**Everything environment-specific is in one file:** [`apps/vscode/src/shared/enterprise/config.ts`](../../apps/vscode/src/shared/enterprise/config.ts). Every value marked `TODO(enterprise)` must be set before an internal release.

| Constant | Purpose | Current placeholder |
| --- | --- | --- |
| `ENTERPRISE_BRAND.productName` / `commandPrefix` / `supportContact` | Product name, `launchline.*` command prefix, help contact | `Launchline` / `launchline` / generic text |
| `ENTERPRISE_NETWORK_DEFAULTS.apimBaseUrl` | APIM gateway base URL | `https://contoso-ai-gateway.azure-api.net/openai/v1` |
| `…apiVersion` | `api-version` query parameter (omit if not required) | none |
| `…endpointStyle` | `openai-v1` (`/chat/completions`, model in body) or `azure-deployments` (`/deployments/{model}/chat/completions`) | `openai-v1` |
| `…entraScope` | Entra ID scope | `https://cognitiveservices.azure.com/.default` |
| `…entraTenantId` | Pin token acquisition to the company tenant | none |
| `…subscriptionKeyHeader` | Header for APIM dual auth | `Ocp-Apim-Subscription-Key` |
| `ENTERPRISE_SHOW_USAGE_COSTS` | Show per-task dollar costs in the UI (off: billing is central, prices are 0) | `false` |
| `APPROVED_MODELS` | Foundry deployment names + context window, max output, tools, vision, reasoning | `gpt-4.1`, `gpt-4o`, `o4-mini` |
| `ENTERPRISE_DOCS_BASE_URL` | Base URL for "learn more" links | upstream docs |
| `ENTERPRISE_HOME_DIR_NAME` / `ENTERPRISE_DOCUMENTS_DIR_NAME` | Global data folders (`~/.launchline`, `~/Documents/Launchline`) | — |
| `ENTERPRISE_RULES_DIR_NAME` / `ENTERPRISE_IGNORE_FILE_NAME` | Workspace rules folder and ignore file (`.launchlinerules/`, `.launchlineignore`); `.clinerules/` and `.clineignore` stay as fallbacks | — |

The manifest identity is in [`apps/vscode/package.json`](../../apps/vscode/package.json): `name: launchline-coder`, `displayName: Launchline`, `publisher: launchline-internal`.

**Renaming the product later:** update `ENTERPRISE_BRAND`, the manifest fields and command ids in `package.json`, then search/replace the literal `Launchline` in `apps/vscode` (UI copy) and `sdk/packages/shared/src/prompt/system/*.ts` (agent identity). Replace `apps/vscode/assets/icons/icon.png` (128×128 or larger), `icon.svg` (monochrome, Activity Bar), `webview-ui/src/assets/BrandLogo.tsx` and the `--color-cline` accent in `webview-ui/src/theme.css`. All of these are currently neutral placeholders.

### Runtime overrides (no rebuild)

Admins can override the network values with **machine-scoped** VS Code settings, for example pushed by Intune/MDM or a DevContainer image. Machine scope means a repository's `.vscode/settings.json` **cannot** redirect traffic or tokens.

| Setting | Overrides |
| --- | --- |
| `launchline.apim.baseUrl` | APIM base URL (e.g. the sandbox gateway for validation) |
| `launchline.apim.apiVersion` | `api-version` |
| `launchline.apim.endpointStyle` | `openai-v1` / `azure-deployments` |
| `launchline.apim.subscriptionKey` | APIM subscription key (dual auth only) |
| `launchline.apim.headers` | Extra static routing headers |
| `launchline.entra.scope` | Entra ID scope (e.g. `api://<APIM_APP_ID>/.default`) |
| `launchline.entra.tenantId` | Tenant id |
| `launchline.network.allowedHosts` | Extra approved internal hosts (exact or `*.suffix`), e.g. internal MCP servers or an OTEL collector |

The subscription key can also be baked in at build time: `LAUNCHLINE_APIM_SUBSCRIPTION_KEY=… bun run package:vsix`. Never commit it.

---

## 2. How requests are locked down

```
Webview (CSP: connect-src 'none', img-src self/data only)
   │ gRPC over postMessage
Extension host ── StateManager.getApiConfiguration()  ← overlay: provider=openai-compatible, APIM URL,
   │                                                     Entra ID, approved models only (whatever is stored)
   ├─ session factory / standalone handler → providerId forced to "openai-compatible"
   │      fetch = createApimFetch():  • refuses any URL outside the APIM base URL
   │                                  • Authorization: Bearer <Entra ID token>  (static keys dropped)
   │                                  • subscription key, routing headers, api-version, deployment routing
   │                                  • 401/403 → actionable "az login / Sign in with Microsoft" message
   └─ egress guard (esbuild `inject` + @/shared/net + axios interceptor) on *every* fetch in the bundle:
          allowed = APIM host, login.microsoftonline.com, login.windows.net, loopback, launchline.network.allowedHosts
@launchline/llms: only the OpenAI-compatible vendor is compiled in; only provider id "openai-compatible" can be instantiated
```

- **Entra ID** ([`src/enterprise/entra-auth.ts`](../../apps/vscode/src/enterprise/entra-auth.ts)): `DefaultAzureCredential` (env → workload identity → managed identity → Azure CLI → Azure Developer CLI → Azure PowerShell), then a silent VS Code Microsoft-account session. Tokens are cached until 5 minutes before expiry. The command **Launchline: Sign in with Microsoft** starts an interactive VS Code Microsoft sign-in.
- **Egress guard** ([`src/enterprise/egress-guard.ts`](../../apps/vscode/src/enterprise/egress-guard.ts)) is scoped to this extension's bundle; the global `fetch` used by other extensions is never patched. Blocked requests are logged to the *Launchline* output channel.
- **Cline Cloud endpoints** (extension `src/config.ts` and SDK `cline-environment.ts`) point at `https://cline-cloud.disabled.invalid` (RFC 2606 `.invalid` never resolves). `endpoints.json` is ignored.
- **Diagnostics:** **Launchline: Show Network Diagnostics** prints the effective gateway, scope, token status and allowed hosts.

## 3. What was removed or disabled

| Area | Change |
| --- | --- |
| LLM providers | `@launchline/llms` vendors deleted (Anthropic, Bedrock, Vertex, Gemini, Mistral, Ollama, Cline/ClinePass, OpenAI Responses/Codex, community/CLI bridges, SAP, Dify); OpenRouter/Vercel transports removed from the OpenAI-compatible vendor; npm deps dropped; hosted transcription stubbed |
| Provider UI | Provider dropdown, API key inputs and all per-provider settings/model pickers deleted; `ApiOptions` is a locked panel (gateway, Entra ID status, approved model, reasoning effort) |
| Cline account | `AccountView`, `ClineAccountInfoCard`, onboarding/sign-in, account navbar/title button, credit/ClinePass error rows deleted; login RPC handlers (Cline, OpenRouter, Requesty, Hicap, Codex, OCA) throw `FeatureDisabledError`; deep-link auth callbacks removed |
| Cloud | Cloud sessions forced off; Cloud model tab and toggle removed |
| Telemetry | PostHog telemetry/feature-flag/error providers and `posthog-js`/`posthog-node` removed; build-time telemetry keys and build-time OTEL removed; SDK account flags fail closed |
| Remote content | Remote banners & banner events, org remote config, "What's New" modal, Cline recommended-model feed, third-party model-list refreshes, `models.dev` catalog, link previews/OG scraping, Chromium download, `npm install -g cline`, LG CNS webhook deep link |
| MCP marketplace | Public catalog (`cline.github.io`) never fetched — the catalog is empty until an internal registry is wired in (Phase 3) |
| Repo | CLI, hub, desktop/examples, rollout loader, evals, public docs site and upstream publish workflows removed |

Kept intentionally: user-configured local MCP servers, the `fetch_web_content` tool (only reaches allow-listed hosts), and **runtime** OpenTelemetry export to an internal collector (Phase 2).

## 3a. Workspace rules folder (`.launchlinerules/`)

| What | Branded (preferred) | Legacy fallback (still read) |
| --- | --- | --- |
| Rules (folder or single file) | `.launchlinerules/` / `.launchlinerules` | `.clinerules/` / `.clinerules`, plus upstream `.cline/rules/` |
| Workflows | `.launchlinerules/workflows/` | `.clinerules/workflows/` |
| Hooks | `.launchlinerules/hooks/` | `.clinerules/hooks/` |
| Skills | `.launchlinerules/skills/` | `.clinerules/skills/` |
| Ignore file | `.launchlineignore` | `.clineignore` |

- **New** rules, workflows and hooks created from the UI go into `.launchlinerules/`.
- **Both** folders are loaded. If a rule or workflow with the same name exists in both, the `.launchlinerules/` one wins.
- Hooks in either folder run; legacy hooks can still be toggled and deleted from the UI, and creating a hook that already exists in `.clinerules/hooks/` is refused (no duplicate runs).
- Patterns from both ignore files apply, and both files are themselves hidden from the agent.
- Nothing is moved or rewritten automatically; teams can migrate by renaming `.clinerules` → `.launchlinerules` whenever they like.
- Global (per-user) rules live in `~/.launchline/rules` and `~/Documents/Launchline/Rules`.

The SDK constant `ENTERPRISE_RULES_DIR_NAME` (`sdk/packages/shared/src/storage/paths.ts`) must stay equal to the one in `config.ts`.

## 3b. Package names

The SDK packages are named `@launchline/shared`, `@launchline/llms`, `@launchline/agents`, `@launchline/core`, `@launchline/sdk` and `@launchline/ui` (upstream: `@cline/*`); the packaged plugin runtime ships them under `dist/plugin-runtime/node_modules/@launchline/`. For compatibility, plugins that import `@cline/*` (written for upstream Cline) are resolved to the matching `@launchline/*` package, and `@cline/*` dependencies in installed plugins are treated as host-provided. Code identifiers (`ClineCore`, `ClineMessage`, …) and the internal webview protocol (`cline.*` services) are unchanged; they are not visible to users.

## 4. Build, test, package

Requirements: Bun 1.4.x, Node ≥ 22.

```bash
bun install                      # if protoc download is blocked, symlink a system protoc into grpc-tools/bin
bun run build:sdk                # build the SDK packages bundled into the extension
cd apps/vscode
bun run check-types              # extension + webview TypeScript
bun run lint
bun run test:unit                # bun unit suites
bunx vitest run --config vitest.config.ts   # SDK-adapter suites
cd ../.. && bun run package:vsix # -> dist/launchline-coder.vsix (+ egress audit)
```

Install for testing: `code --install-extension dist/launchline-coder.vsix`.

`scripts/audit-egress.mjs` (runs after packaging) fails if PostHog, the public marketplace catalog or the Cline telemetry endpoint is bundled, or if the egress guard / APIM fetch / Entra ID code is missing. It also reports remaining *static* mentions of public hosts — these are inert metadata from the upstream model catalog (documentation links, provider descriptions) that are unreachable and blocked at runtime.

### Status at hand-off (this commit)

- `check-types`, `lint`: pass.
- `@launchline/llms`: 648/648 pass; `@launchline/shared`: 522 pass; `@launchline/agents`: 160/160 pass.
- `@launchline/core`: 3521 pass, 3 fail — two need read-only files (root ignores `chmod`) and one is the cloud-VM git-remote artifact noted in `AGENTS.md`.
- Extension `test:unit`: 1164 pass, 2 fail — both create a read-only file with `chmod 0444` and expect the write to fail; the build container runs as root, which ignores file permissions. Not related to the fork.
- Extension vitest suites: 1453 pass, 1 fail — `IPv4-mapped loopback` needs IPv6 sockets, which the build container lacks (`EAFNOSUPPORT`).
- Upstream tests that asserted the removed multi-provider / Cline Cloud / banner / remote-config behaviour were removed or rewritten; new tests cover the APIM fetch, Entra ID auth, egress guard and the locked configuration (`src/enterprise/enterprise.test.ts`).
- Not run here (no VS Code / APIM in the build container): `test:integration`, `test:e2e`, and the live proxy test below.

## 5. Acceptance test (run before each internal release)

1. Install the `.vsix` in a clean VS Code profile on a machine that can reach the **APIM sandbox**. Set `launchline.apim.baseUrl` (user settings) to the sandbox gateway.
2. Route VS Code through an inspecting proxy, e.g. `mitmproxy --mode regular` with `"http.proxy": "http://127.0.0.1:8080"` and the mitm CA trusted (`NODE_EXTRA_CA_CERTS`). Also set `HTTPS_PROXY` for the Azure CLI.
3. Run `az login`, open Launchline, run **Show Network Diagnostics** (token must be `OK`).
4. Run a task that streams a reply, reads and edits files, runs a terminal command and creates a checkpoint; then restore the checkpoint.
5. Verify in the proxy log:
   - [ ] Outbound HTTPS only to `login.microsoftonline.com` (token refresh) and the APIM host.
   - [ ] Zero requests to `cline.bot`, `posthog.com`, `openrouter.ai`, `anthropic.com`, `openai.com` (also check `models.dev`, `storage.googleapis.com`, `github.io`).
   - [ ] Authentication succeeds silently after `az login`; after `az logout` the chat shows the "run `az login`" message.
   - [ ] Streaming, tool calls (file edits, terminal commands) and checkpoints work end to end.

   VS Code itself (marketplace, updates, settings sync) also makes requests; disable them in the test profile or filter by process.

## 6. Spec traceability

| Spec item | Implementation |
| --- | --- |
| 1 · Retain LICENSE/NOTICE | `LICENSE` (unchanged), `NOTICE` (new — upstream had none) at the repo root and in `apps/vscode/`, both shipped in the `.vsix` |
| 2.1 · Manifest / namespace | `apps/vscode/package.json`, root `package.json`, `src/registry.ts` (prefix from `ENTERPRISE_BRAND`) |
| 2.1 · Icons & assets | `assets/icons/icon.{png,svg}` placeholders, `cline-bot.woff` icon font removed (SCM button uses `$(sparkle)`), `webview-ui/src/assets/BrandLogo.tsx`, theme accent |
| 2.1 · Webview copy / walkthrough | UI copy sweep, `walkthrough/*.md` (local, no remote images), walkthrough id `LaunchlineWalkthrough` |
| 2.1 · Rules folder (optional) | `.launchlinerules/` + `.launchlineignore`, with `.clinerules/` / `.clineignore` fallback — see §3a |
| 2.2 · Defaults (provider, base URL, Azure identity, api-version, models) | `src/shared/enterprise/{config,models}.ts`, `StateManager.getApiConfiguration()` overlay |
| 2.2 · `DefaultAzureCredential`, scope, headers, errors | `src/enterprise/{entra-auth,apim-fetch,settings}.ts`, `src/sdk/{cline-session-factory,sdk-api-handler}.ts`, `webview-ui/src/components/chat/ErrorRow.tsx` |
| 2.3 · Delete providers / handler factory | `sdk/packages/llms/src/providers/{ai-sdk,builtins-runtime}.ts`, deleted `vendors/*` |
| 2.3 · Settings & auth UI | `webview-ui/src/components/settings/ApiOptions.tsx`, `sections/ApiConfigurationSection.tsx`, deleted `components/account`, `onboarding`, `settings/providers` |
| 2.3 · MCP registry & update checks | `src/core/controller/marketplace/marketplace-helpers.ts`; no update checks remain (`isBundledConfig()` is true) |
| 2.4 · Backend telemetry | `src/services/{telemetry,feature-flags,error}/*Factory.ts` (no-op), PostHog files deleted |
| 2.4 · Frontend telemetry | `posthog-js` removed (`Providers.tsx`, `CustomPostHogProvider.tsx` deleted); CSP `connect-src 'none'` |
| 3.1 · Build pipeline | `bun install` (`install:all`), `check-types`, `lint`, tests, `package:vsix` |
| 3.2 · Verification | §5 above, `scripts/audit-egress.mjs`, **Show Network Diagnostics** |

## 7. Open configuration questions

1. **Branding:** final `name`, `displayName`, `publisher` and support contact (the rules folder is `.launchlinerules/`; rename it together with the product).
2. **APIM:** exact base URL, `api-version`, and endpoint style (`openai-v1` vs `azure-deployments`).
3. **Entra ID:** default Cognitive Services scope or a custom `api://<APIM_APP_ID>/.default`; tenant id; whether APIM also requires `Ocp-Apim-Subscription-Key`.
4. **Models:** Foundry deployment names with context window and max output tokens (and which support tools, vision, reasoning effort).
5. **Distribution:** manual `.vsix` from a portal, an internal Open VSX registry, or MDM/Intune.

## 8. Roadmap (post-MVP)

- **Phase 2 — OpenTelemetry:** set the `CLINE_OTEL_*` / `OTEL_*` runtime environment variables to an internal Azure Monitor / Application Insights collector and add its host to `launchline.network.allowedHosts`.
- **Phase 3 — Internal MCP registry:** make `fetchMarketplaceCatalog()` read an internal JSON catalog (host it on an allow-listed domain).
- **Phase 4 — Org rules & hooks:** starter repo with `.clinerules/` and `PreToolUse` hooks.
- **Phase 5 — CI/CD:** build `package:vsix` on merge (upstream workflows were removed because they published to the public marketplace with Cline's secrets), publish to Azure Artifacts / Open VSX, roll out via MDM.
