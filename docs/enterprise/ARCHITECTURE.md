# Launchline — Technical Documentation

This document explains how Launchline is built: what it is, how a request flows from the chat box to Azure, where every company-specific value lives, which upstream features were removed and how, and how the build, test and release pipeline works.

- For **step-by-step recipes** (change the logo, a text, the gateway URL, the model list, add a backend API, release a new version…), see **[CHANGE-GUIDE.md](CHANGE-GUIDE.md)**.
- For the **overview, open questions and acceptance test**, see **[README.md](README.md)**.

---

## Contents

1. [What Launchline is](#1-what-launchline-is)
2. [Repository layout](#2-repository-layout)
3. [Runtime architecture](#3-runtime-architecture)
4. [The enterprise layer (`config.ts`, `src/enterprise/`)](#4-the-enterprise-layer)
5. [How a model request flows](#5-how-a-model-request-flows)
6. [Authentication with Microsoft Entra ID](#6-authentication-with-microsoft-entra-id)
7. [Network lock-down (egress)](#7-network-lock-down-egress)
8. [Configuration reference](#8-configuration-reference)
9. [Branding: where each visible element comes from](#9-branding-where-each-visible-element-comes-from)
10. [Data on disk](#10-data-on-disk)
11. [Rules, workflows, hooks, skills and ignore files](#11-rules-workflows-hooks-skills-and-ignore-files)
12. [Extension host ↔ webview communication (gRPC over postMessage)](#12-extension-host--webview-communication)
13. [The SDK packages (`@launchline/*`)](#13-the-sdk-packages-launchline)
14. [What was removed or disabled, and where](#14-what-was-removed-or-disabled-and-where)
15. [Telemetry and observability](#15-telemetry-and-observability)
16. [Build, test and packaging pipeline](#16-build-test-and-packaging-pipeline)
17. [Security model and known limits](#17-security-model-and-known-limits)
18. [Glossary](#18-glossary)

---

## 1. What Launchline is

Launchline is a VS Code extension: an AI coding agent that plans, reads and edits files, runs terminal commands and creates checkpoints, asking for approval before acting. It is a private fork of the open-source **Cline** extension (v4.1.28, Apache-2.0, upstream commit `cbc7d14`), changed so that:

| Requirement | How it is met |
| --- | --- |
| Rebranded, no collision with `saoudrizwan.claude-dev` | Extension id `launchline-internal.launchline-coder`; all commands/views/settings use `launchline.*`; data in `~/.launchline` |
| All LLM traffic through Azure APIM → Azure AI Foundry | Only the OpenAI-compatible provider exists; it is forced onto the APIM URL and a fetch wrapper refuses any other URL |
| Developers authenticate with Microsoft Entra ID | `DefaultAzureCredential` (`az login`, managed identity, …) with a VS Code Microsoft-account fallback; bearer token per request |
| No external providers, Cline Cloud, public marketplace or PostHog | Code deleted or disabled at the source; Cline Cloud URLs point at a non-resolvable `.invalid` host; an egress allowlist is compiled into the bundle |
| Internal `.vsix` distribution | `bun run package:vsix` → `dist/launchline-coder.vsix`, followed by a static egress audit |

---

## 2. Repository layout

```
Launchline/
├── apps/vscode/                      ← the extension (package "launchline-coder")
│   ├── package.json                  ← VS Code manifest: name, publisher, commands, views, settings
│   ├── assets/icons/                 ← icon.png (marketplace/extension list), icon.svg (activity bar)
│   ├── walkthrough/step1..5.md       ← "Get started" walkthrough pages
│   ├── src/                          ← extension host (Node.js) code
│   │   ├── extension.ts              ← activation: registers commands, views, guards
│   │   ├── common.ts                 ← host-independent initialisation
│   │   ├── registry.ts               ← command/view ids built from the brand prefix
│   │   ├── config.ts                 ← (disabled) Cline Cloud endpoints
│   │   ├── enterprise/               ← Entra ID auth, APIM fetch, egress guard, settings
│   │   ├── shared/enterprise/        ← config.ts (company values) + models.ts (shared with webview)
│   │   ├── sdk/                      ← adapter between the extension and the @launchline SDK
│   │   ├── core/controller/<svc>/    ← gRPC handlers called by the webview (one file per RPC)
│   │   ├── core/storage/             ← StateManager (settings/state), disk paths
│   │   ├── hosts/vscode/             ← code that talks to the VS Code API directly
│   │   └── services/                 ← telemetry (no-op), MCP hub, browser, etc.
│   ├── proto/cline/*.proto           ← gRPC service definitions (extension ↔ webview)
│   ├── webview-ui/                   ← React UI shown in the sidebar
│   │   ├── src/components/           ← screens: chat, settings, history, mcp, rules…
│   │   ├── src/assets/BrandLogo.tsx  ← logo on the home screen
│   │   └── src/theme.css             ← brand accent colour
│   ├── scripts/audit-egress.mjs      ← static check run after packaging
│   ├── scripts/ui-preview/           ← screenshot tool for UI changes (not shipped)
│   └── esbuild.mjs                   ← bundles src/ into dist/extension.js
├── sdk/packages/                     ← SDK bundled into the extension (@launchline/*)
│   ├── shared/   llms/   agents/   core/   sdk/   ui/
├── docs/enterprise/                  ← README (overview), ARCHITECTURE (this file), CHANGE-GUIDE, screenshots
├── LICENSE  NOTICE  SECURITY.md  AGENTS.md
└── package.json                      ← workspace root: build:sdk, package:vsix, test scripts
```

---

## 3. Runtime architecture

```
┌──────────────────────────── VS Code ─────────────────────────────┐
│                                                                  │
│  Sidebar webview (React, webview-ui/)                            │
│   CSP: connect-src 'none'  →  cannot call any server itself      │
│        │  gRPC-style messages over window.postMessage            │
│        ▼                                                         │
│  Extension host (Node.js, dist/extension.js)                     │
│   ├─ controller handlers  (src/core/controller/**)               │
│   ├─ StateManager         (settings, task history)               │
│   │     └─ applyEnterpriseApiConfiguration()  ← locks provider   │
│   ├─ SDK adapter          (src/sdk/**) → @launchline/core agent  │
│   │     └─ @launchline/llms  → OpenAI-compatible vendor only     │
│   │            └─ fetch = createApimFetch()  ← APIM only + token │
│   ├─ Entra ID             (src/enterprise/entra-auth.ts)         │
│   └─ egress guard on every fetch/axios in the bundle             │
└──────────────┬──────────────────────────────┬────────────────────┘
               │ HTTPS + Bearer <Entra token> │ token requests
               ▼                              ▼
     Azure API Management            login.microsoftonline.com
       → Azure AI Foundry
```

**Two processes matter:**

- The **extension host** (`apps/vscode/src`, bundled to `dist/extension.js` by esbuild) does all real work: state, files, terminals, the agent loop and every network call.
- The **webview** (`apps/vscode/webview-ui`, built by Vite into `webview-ui/build`) is only UI. Its Content-Security-Policy (`src/core/webview/WebviewProvider.ts`) sets `connect-src 'none'` and `img-src` to local/data only, so it cannot reach the network.

The **agent loop** (planning, tool calls, compaction, checkpoints) runs inside `@launchline/core` (`sdk/packages/core`), driven by the adapter in `apps/vscode/src/sdk/` (`SdkController`, `cline-session-factory.ts`).

---

## 4. The enterprise layer

All fork-specific logic is concentrated in a few places so it is easy to find and review.

### 4.1 `apps/vscode/src/shared/enterprise/config.ts` — single source of truth

Imported by both the extension host and the webview (so it must not import Node or VS Code APIs). Contains:

| Export | Meaning |
| --- | --- |
| `ENTERPRISE_BRAND` | `productName`, `commandPrefix` (`launchline`), `supportContact` |
| `ENTERPRISE_HOME_DIR_NAME`, `ENTERPRISE_DOCUMENTS_DIR_NAME` | `~/.launchline`, `~/Documents/Launchline` |
| `ENTERPRISE_RULES_DIR_NAME`, `LEGACY_RULES_DIR_NAME`, `WORKSPACE_RULES_DIR_NAMES` | `.launchlinerules` (+ `.clinerules` fallback) |
| `ENTERPRISE_IGNORE_FILE_NAME`, `LEGACY_IGNORE_FILE_NAME` | `.launchlineignore` (+ `.clineignore`) |
| `ENTERPRISE_DOCS_BASE_URL` | base of "learn more" links |
| `ENTERPRISE_WALKTHROUGH_ID` | walkthrough id used by "Take a Tour" |
| `ENTERPRISE_NETWORK_DEFAULTS` | `apimBaseUrl`, `apiVersion`, `endpointStyle`, `entraScope`, `entraTenantId`, `subscriptionKeyHeader`, `subscriptionKey`, `extraHeaders`, `requestTimeoutMs` |
| `ENTERPRISE_IDENTITY_HOSTS` | Entra ID hosts always allowed by the egress guard |
| `ENTERPRISE_SETTING_KEYS` | names of the machine-scoped VS Code settings |
| `APPROVED_MODELS`, `DEFAULT_APPROVED_MODEL_ID`, `findApprovedModel()` | the Azure AI Foundry deployments offered in the UI |
| `ENTERPRISE_SHOW_USAGE_COSTS` | show/hide dollar costs (default hidden) |
| `ENTERPRISE_API_PROVIDER` (`openai`), `ENTERPRISE_SDK_PROVIDER_ID` (`openai-compatible`), `ENTRA_ID_API_KEY_PLACEHOLDER` | internal constants for the locked provider |

Values marked `TODO(enterprise)` are placeholders to be replaced before release.

### 4.2 `apps/vscode/src/shared/enterprise/models.ts`

- `toOpenAiCompatibleModelInfo(model)` / `approvedModelCapabilities(model)` — convert an `APPROVED_MODELS` entry into the shapes the UI and SDK expect.
- `resolveApprovedModel(config, mode)` — the approved model for Plan/Act mode (falls back to the default).
- `applyEnterpriseApiConfiguration(config, network)` — **the lock**. Whatever was stored, it returns a configuration with provider `openai`, base URL = APIM, `azureIdentity: true`, the configured `api-version`, no custom headers, a placeholder key, and approved model ids/info. Called by `StateManager.getApiConfiguration()` (every read) and by `buildSdkProviderConfig()`.

### 4.3 `apps/vscode/src/enterprise/`

| File | Responsibility |
| --- | --- |
| `settings.ts` | `getEnterpriseNetworkConfig()` — compiled defaults overridden by machine-scoped VS Code settings and the build-time subscription key |
| `entra-auth.ts` | token acquisition, caching, `EntraAuthError`, interactive Microsoft sign-in |
| `apim-fetch.ts` | `createApimFetch()` — the only transport for model traffic |
| `egress-guard.ts` | allowlist checks for `fetch` and axios; `EgressBlockedError` |
| `egress-inject.ts` | esbuild `inject` shim that replaces every free `fetch` in the bundle with the guarded one |
| `disabled.ts` | `FeatureDisabledError` thrown by removed features (sign-in, CLI install, …) |
| `enterprise.test.ts`, `rules-folder.test.ts` | unit tests for the above |

VS Code commands for this layer live in `apps/vscode/src/hosts/vscode/enterprise-commands.ts` (code that uses the `vscode` API must live under `hosts/vscode/`, enforced by a lint rule).

---

## 5. How a model request flows

1. The developer types a task in the chat box (webview) → `TaskService.newTask` RPC.
2. `SdkController` builds a session with `buildSessionConfig()` (`src/sdk/cline-session-factory.ts`):
   - reads `StateManager.getApiConfiguration()` — already locked to `openai` + APIM URL + approved model;
   - forces `providerId = "openai"` if anything else slipped through (runtime selections, `providers.json`);
   - sets `baseUrl` to the effective APIM URL and validates the model against `APPROVED_MODELS`;
   - injects the approved catalog as `knownModels` (context window, max output, capabilities);
   - sets `providerConfig.fetch = resolveProviderFetch()` → a single cached `createApimFetch()`.
3. `@launchline/core` runs the agent loop and calls `@launchline/llms`.
4. `@launchline/llms` only allows the `openai-compatible` provider id (`builtins-runtime.ts` → `ENTERPRISE_ALLOWED_PROVIDER_IDS`) and only compiles the OpenAI-compatible vendor (`ai-sdk.ts` → `createProviderModule`). Anything else throws `ProviderDisabledError`.
5. The OpenAI-compatible vendor (Vercel AI SDK `@ai-sdk/openai-compatible`) builds `POST {baseUrl}/chat/completions` and calls the supplied fetch.
6. `createApimFetch()`:
   - rejects the call (`ApimDestinationError`) unless the URL is on the APIM origin **and** under the APIM base path, over HTTPS;
   - in `azure-deployments` style, rewrites the path to `/deployments/{model}/chat/completions`;
   - appends `api-version` if configured;
   - gets a token (`getEntraAccessToken()`), sets `Authorization: Bearer …`, removes any `api-key` header;
   - adds the APIM subscription key header and extra routing headers if configured;
   - turns HTTP 401/403 into a readable JSON error (and clears the token cache on 401).
7. The streamed response flows back through the SDK to the webview as chat messages.

Standalone (non-task) model calls — e.g. **Generate Commit Message** — go through `buildApiHandler()` in `src/sdk/sdk-api-handler.ts`, which applies the same lock and the same fetch.

---

## 6. Authentication with Microsoft Entra ID

`src/enterprise/entra-auth.ts`:

1. **`DefaultAzureCredential`** (`@azure/identity`), optionally pinned to `entraTenantId`. It tries, in order: environment variables (service principal), workload identity, managed identity, **Azure CLI (`az login`)**, Azure Developer CLI, Azure PowerShell.
2. If that fails, a **silent VS Code Microsoft account session** (`vscode.authentication.getSession("microsoft", [scope, VSCODE_TENANT:<tenant>])`).
3. If both fail → `EntraAuthError` with instructions (`az login` or **Launchline: Sign in with Microsoft**), shown in the chat as the error in screenshot 4.

The scope is `entraScope` (default `https://cognitiveservices.azure.com/.default`; use `api://<APIM_APP_ID>/.default` if APIM validates a custom audience). Tokens are cached per scope until 5 minutes before expiry; concurrent requests share one acquisition. A 401 from the gateway clears the cache so the next request re-acquires.

Commands:
- **Launchline: Sign in with Microsoft** — interactive VS Code Microsoft sign-in for developers without the Azure CLI.
- **Launchline: Show Network Diagnostics** — prints the effective APIM URL, style, api-version, scope, tenant, whether a subscription key is set, whether a token can be acquired, and the allowed hosts.

---

## 7. Network lock-down (egress)

Defense in depth, from the outside in:

| Layer | What it does | Where |
| --- | --- | --- |
| Source removal | Third-party vendors, account/cloud code, PostHog, marketplace fetch, link previews, Chromium download, model-list fetchers deleted or stubbed | see §14 |
| Cline Cloud endpoints | `app/api/mcp` base URLs = `https://cline-cloud.disabled.invalid` (RFC 2606, never resolves) | `apps/vscode/src/config.ts`, `sdk/packages/shared/src/runtime/cline-environment.ts` |
| Provider allowlist | only provider id `openai-compatible` can be instantiated | `sdk/packages/llms/src/providers/builtins-runtime.ts` |
| APIM fetch | model traffic only to the APIM base URL | `src/enterprise/apim-fetch.ts` |
| Egress guard | every `fetch` in the bundle (esbuild `inject`), `@/shared/net` fetches and the default axios instance check an allowlist: APIM host, `login.microsoftonline.com`, `login.windows.net`, loopback, `launchline.network.allowedHosts` | `src/enterprise/egress-guard.ts`, `egress-inject.ts`, `esbuild.mjs`, `src/shared/net.ts`, `src/extension.ts` |
| Webview CSP | `connect-src 'none'`, no remote images | `src/core/webview/WebviewProvider.ts` |
| Static audit | fails packaging if PostHog / public marketplace / Cline telemetry endpoint is bundled or the guards are missing | `scripts/audit-egress.mjs` |

The egress guard affects **only this extension's bundle**; the global `fetch` used by other extensions is never patched. Blocked requests are logged to the *Launchline* output channel.

Not covered by the guard (by design or by nature): processes the agent starts in the terminal (they run with the developer's normal permissions), and libraries that open raw sockets without `fetch`/axios. `@azure/identity` uses Node's `https` module for Entra ID, which is allowed anyway.

---

## 8. Configuration reference

### 8.1 Compile-time (in `config.ts`)

See §4.1. Changing these requires a rebuild.

### 8.2 Machine-scoped VS Code settings (no rebuild)

Declared in `apps/vscode/package.json` → `contributes.configuration` with `"scope": "machine"`, read by `src/enterprise/settings.ts` (and `egress-guard.ts` for hosts). Machine scope means they can be set in user/machine settings or pushed by device management, but **not** by a repository's `.vscode/settings.json`.

| Setting | Type | Overrides |
| --- | --- | --- |
| `launchline.apim.baseUrl` | string | APIM base URL |
| `launchline.apim.apiVersion` | string | `api-version` query parameter |
| `launchline.apim.endpointStyle` | `openai-v1` \| `azure-deployments` | request path style |
| `launchline.apim.subscriptionKey` | string | APIM subscription key (dual auth) |
| `launchline.apim.headers` | object | extra static headers |
| `launchline.entra.scope` | string | Entra ID scope |
| `launchline.entra.tenantId` | string | Entra ID tenant |
| `launchline.network.allowedHosts` | string[] | extra allowed hosts (`host` or `*.suffix`) |

### 8.3 Build-time environment

| Variable | Used by | Effect |
| --- | --- | --- |
| `LAUNCHLINE_APIM_SUBSCRIPTION_KEY` | `esbuild.mjs` → `settings.ts` | bakes a subscription key into the bundle |
| `IS_DEV` | `esbuild.mjs` | dev builds only |

### 8.4 Runtime environment

| Variable | Effect |
| --- | --- |
| `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, … | standard `DefaultAzureCredential` inputs |
| `CLINE_OTEL_*` | internal OpenTelemetry export (§15) |
| `CLINE_DIR`, `CLINE_DATA_DIR` | override the data directory (defaults `~/.launchline`, `~/.launchline/data`) |

---

## 9. Branding: where each visible element comes from

| Visible element | Source |
| --- | --- |
| Extension name in the Extensions view / installer | `apps/vscode/package.json` → `displayName`, `description`, `publisher`, `icon` |
| Extension icon (Extensions view, marketplace card) | `apps/vscode/assets/icons/icon.png` |
| Activity Bar icon + sidebar title | `package.json` → `viewsContainers.activitybar[0]` (`icon.svg`, `title`) |
| Home-screen logo | `webview-ui/src/assets/BrandLogo.tsx` (rendered by `components/welcome/HomeHeader.tsx`) |
| Home-screen heading ("What can I do for you?") | `components/welcome/HomeHeader.tsx` |
| Quick-win suggestions | `components/welcome/quickWinTasks.ts`, `SuggestedTasks.tsx` |
| Accent colour | `webview-ui/src/theme.css` → `--color-cline` (other colours follow the VS Code theme) |
| Product name inside the UI | mostly the literal `Launchline` in webview components; `ENTERPRISE_BRAND.productName` in About, settings, errors |
| Command Palette entries | `package.json` → `contributes.commands` (`category` + `title`) |
| Settings page title in VS Code settings | `package.json` → `contributes.configuration.title` |
| Walkthrough | `package.json` → `contributes.walkthroughs` + `walkthrough/step*.md` |
| Model panel ("Launchline AI Gateway") | `webview-ui/src/components/settings/ApiOptions.tsx` |
| About page | `components/settings/sections/AboutSection.tsx` |
| Error texts (sign-in, blocked request, disabled feature) | `src/enterprise/entra-auth.ts`, `apim-fetch.ts`, `egress-guard.ts`, `disabled.ts`, `webview-ui/src/components/chat/ErrorRow.tsx` |
| Output channel / terminal / comment names | `ENTERPRISE_BRAND.productName` (`hosts/vscode/hostbridge/env/debugLog.ts`, terminal registry, review controller) |
| Agent's self-identity ("You are Launchline…") | `sdk/packages/shared/src/prompt/system/act.ts`, `yolo.ts`; fallback in `src/sdk/cline-session-factory.ts` |
| Webview page `<title>` | `src/core/webview/WebviewProvider.ts` |
| Legal | `LICENSE` (unchanged), `NOTICE`, About page "Legal" section |

---

## 10. Data on disk

| Path | Contents |
| --- | --- |
| `~/.launchline/data/` | global state and settings (`globalState.json`), secrets, task history, `settings/` (MCP settings), logs |
| `~/.launchline/rules`, `~/.launchline/skills`, … | global rules/skills/workflows/hooks (SDK layout) |
| `~/Documents/Launchline/{Rules,Workflows,Hooks,MCP}` | global items created from the UI |
| `<workspace>/.launchlinerules/` | workspace rules, `workflows/`, `hooks/`, `skills/` |
| `<workspace>/.launchlineignore` | files the agent may not read |
| VS Code global storage for the extension | migrated into `~/.launchline/data` on first run |

Paths are defined in `apps/vscode/src/core/storage/disk.ts`, `src/shared/storage/storage-context.ts` and `sdk/packages/shared/src/storage/paths.ts` (which must use the same names as `config.ts`). `CLINE_DIR` / `CLINE_DATA_DIR` override the location.

---

## 11. Rules, workflows, hooks, skills and ignore files

| Item | Created in | Also read from (fallback) |
| --- | --- | --- |
| Rules (folder or single file) | `.launchlinerules/` | `.clinerules/`, `.cline/rules/`, `AGENTS.md`, global rule folders |
| Workflows | `.launchlinerules/workflows/` | `.clinerules/workflows/`, global folders |
| Hooks | `.launchlinerules/hooks/` | `.clinerules/hooks/`, `~/Documents/Launchline/Hooks` |
| Skills | `.launchlinerules/skills/` | `.clinerules/skills/`, `.cline/skills`, `.claude/skills`, `.agents/skills`, global |
| Ignore | `.launchlineignore` | `.clineignore` (patterns from both apply) |

Discovery lists the legacy folder before the branded one; the config watcher keeps the **last** file per rule name, so `.launchlinerules/x.md` wins over `.clinerules/x.md`. Hooks from both folders run; the UI refuses to create a hook that already exists in the legacy folder.

Implementation: `sdk/packages/shared/src/storage/paths.ts` (`resolveWorkspaceRulesConfigPaths`, hooks/skills/workflows search paths), `sdk/packages/core/src/extensions/config/user-instruction-config-loader.ts`, and in the extension `core/context/instructions/user-instructions/{cline-rules,rule-helpers,workflows}.ts`, `core/hooks/{utils,hook-factory}.ts`, `core/controller/file/{createHook,deleteHook,toggleHook,refreshHooks}.ts`, `core/ignore/ClineIgnoreController.ts`.

---

## 12. Extension host ↔ webview communication

The webview talks to the extension with a gRPC-style protocol carried over `postMessage`:

- Services and messages are defined in `apps/vscode/proto/cline/*.proto` (e.g. `state.proto`, `models.proto`, `file.proto`).
- `bun run protos` (`scripts/build-proto.mjs`) generates:
  - TypeScript types in `src/shared/proto/`;
  - the webview client `webview-ui/src/services/grpc-client.ts` (e.g. `ModelsServiceClient.refreshOpenAiModels(...)`);
  - the host-side registry `src/generated/hosts/vscode/protobus-services.ts`, which maps each RPC `X` of service `FooService` to the handler exported from **`src/core/controller/foo/X.ts`** (file name = RPC name, function name = RPC name).
- State is pushed to the webview through the streaming RPC `StateService.subscribeToState`; the payload is built by `src/core/controller/state/getStateToPostToWebview.ts` and typed by `ExtensionState` in `src/shared/ExtensionMessage.ts`.
- VS Code toolbar buttons (`launchline.settingsButtonClicked`, …) reach the webview through `UiService.subscribeTo*ButtonClicked` streams.

The service names keep the upstream `cline.` prefix (`cline.StateService`); they are internal and never shown to users.

---

## 13. The SDK packages (`@launchline/*`)

| Package | Role in Launchline |
| --- | --- |
| `@launchline/shared` | types, storage paths, prompts, Cline-Cloud environment (disabled) |
| `@launchline/llms` | model gateway; only the OpenAI-compatible vendor is compiled; provider allowlist; static model catalogs (inert metadata) |
| `@launchline/agents` | agent runtime primitives |
| `@launchline/core` | sessions, tools, compaction, checkpoints, rules/skills discovery, MCP, plugins |
| `@launchline/sdk` | public SDK surface (used by plugins) |
| `@launchline/ui` | shared UI components/theme |

They resolve each other through compiled `dist/` folders, so **run `bun run build:sdk` after changing SDK code**. The extension bundles them into `dist/extension.js`; the plugin runtime ships them under `dist/plugin-runtime/node_modules/@launchline/`. Plugins that import `@cline/*` are mapped to `@launchline/*` (`sdk/packages/core/src/extensions/plugin/plugin-module-import.ts`, `services/plugin-install.ts`).

---

## 14. What was removed or disabled, and where

| Area | State | Location |
| --- | --- | --- |
| Third-party LLM vendors (Anthropic, Bedrock, Vertex, Gemini, Mistral, Ollama, Cline/ClinePass, OpenAI Responses/Codex, community bridges, SAP, Dify, OpenRouter/Vercel transports) | deleted; npm deps removed | `sdk/packages/llms/src/providers/vendors/`, `ai-sdk.ts`, `builtins-runtime.ts`, `package.json` |
| Audio transcription (OpenAI, Vercel, ElevenLabs) | stubbed (throws) | `sdk/packages/llms/src/transcription.ts` |
| Provider dropdown, API keys, per-provider settings, model pickers | deleted; replaced by locked panel | `webview-ui/src/components/settings/ApiOptions.tsx` |
| Cline account, onboarding, credits/ClinePass errors | deleted | `webview-ui/src/components/{account,onboarding}` (removed), `ErrorRow.tsx` |
| Sign-in RPCs (Cline, OpenRouter, Requesty, Hicap, Codex, OCA) | throw `FeatureDisabledError` | `src/core/controller/account/*`, `ocaAccount/*` |
| Deep-link callbacks and LG CNS webhook installer | removed (only `/task` remains) | `src/services/uri/SharedUriHandler.ts` |
| Cline Cloud sessions | always off | `src/services/cloud/cloudSessionsFeature.ts` |
| Remote banners, remote org config | never fetched | `src/services/banner/BannerService.ts`, `src/core/storage/remote-config/fetch.ts` |
| Public MCP marketplace | empty catalog | `src/core/controller/marketplace/marketplace-helpers.ts` |
| Model-list fetchers (OpenRouter, Groq, Baseten, Vercel, Hicap, Requesty, HuggingFace, Ollama, LM Studio, AIHubMix, OCA, SAP, Cline feed, `models.dev`) | return empty / gated | `src/core/controller/models/*`, `providerCatalogShared.ts`, `sdk/packages/core/src/services/llms/provider-defaults.ts` |
| Link previews, image probing | stubbed | `src/integrations/misc/link-preview.ts`, `src/core/controller/web/*` |
| Chromium download (puppeteer-chromium-resolver) | removed | `src/services/browser/utils.ts` |
| `npm install -g cline` | removed | `src/core/controller/state/installClineCli.ts` |
| PostHog (telemetry, feature flags, error tracking, webview) | deleted; factories no-op | `src/services/{telemetry,feature-flags,error}/`, `webview-ui` |
| CLI, hub, desktop app, examples, evals, public docs, publish workflows | removed from the repo | git history |

Kept: local and admin-approved MCP servers, `fetch_web_content` (allow-listed hosts only), checkpoints, hooks, worktrees, plugins (local), runtime OpenTelemetry to an internal collector.

---

## 15. Telemetry and observability

- No PostHog, no build-time telemetry keys, no Cline collector. `TelemetryProviderFactory.getDefaultConfigs()` returns `[{ type: "no-op" }]` unless runtime OpenTelemetry is configured.
- **Internal OpenTelemetry** (roadmap Phase 2): set `CLINE_OTEL_TELEMETRY_ENABLED=1`, `CLINE_OTEL_METRICS_EXPORTER`/`CLINE_OTEL_LOGS_EXPORTER=otlp`, `CLINE_OTEL_EXPORTER_OTLP_PROTOCOL`, `CLINE_OTEL_EXPORTER_OTLP_ENDPOINT`, `CLINE_OTEL_EXPORTER_OTLP_HEADERS`, and add the collector host to `launchline.network.allowedHosts`. Config parsing: `src/shared/services/config/otel-config.ts`.
- Local diagnostics: the *Launchline* output channel (blocked requests, token errors), **Show Network Diagnostics**.

---

## 16. Build, test and packaging pipeline

| Step | Command (from repo root unless noted) |
| --- | --- |
| Install | `bun install` (if the `grpc-tools` protoc download is blocked: `bun install --ignore-scripts` + system `protoc`, see `.claude/hooks/claude-code-for-web-setup.sh`) |
| Build SDK | `bun run build:sdk` |
| Generate protos | `cd apps/vscode && bun run protos` |
| Typecheck | `cd apps/vscode && bun run check-types` |
| Lint | `cd apps/vscode && bun run lint` |
| Unit tests (extension) | `cd apps/vscode && bun run test:unit` and `bunx vitest run --config vitest.config.ts` |
| Unit tests (webview) | `cd apps/vscode/webview-ui && bunx vitest run` |
| Unit tests (SDK) | `cd sdk/packages/core && bun run test:unit`; `bunx vitest run` in `shared`, `llms`, `agents` |
| UI screenshots | `cd apps/vscode && bun run build:webview && bun run ui:preview` |
| Package | `bun run package:vsix` → `dist/launchline-coder.vsix` (runs `vscode:prepublish` = typecheck + lint + production build, then `vsce package`, then `scripts/audit-egress.mjs`) |

The pre-commit hook (`.husky/pre-commit`) runs a `gitleaks` secret scan (v8.19+) and `lint-staged`.

Known environment-only test failures in cloud containers are listed in `AGENTS.md`.

---

## 17. Security model and known limits

- **Trust boundary:** the developer's machine. The extension can read/write workspace files and run commands with the developer's permissions, after approval (or auto-approval for the actions the developer enables).
- **Model traffic:** only to APIM, authenticated per request with an Entra ID token; static API keys are never sent.
- **Settings that change where traffic goes are machine-scoped**, so a cloned repository cannot redirect tokens.
- **Terminal commands** the agent runs are not network-restricted by the extension; rely on approvals, hooks (e.g. a `PreToolUse` hook) and corporate network controls.
- **Static catalog strings** for removed providers remain in the bundle (unreachable metadata); the runtime guards block any attempt to use them.
- **Verification:** `scripts/audit-egress.mjs` (static) and the proxy-based acceptance test in `README.md` §5 (runtime, authoritative).

---

## 18. Glossary

| Term | Meaning |
| --- | --- |
| APIM | Azure API Management, the company AI gateway in front of Azure AI Foundry |
| Azure AI Foundry deployment | a named model deployment (e.g. `gpt-4.1`) — used as the model id |
| Entra ID | Microsoft's identity platform (formerly Azure AD) |
| Extension host | the Node.js process where the extension's backend code runs |
| Webview | the sandboxed browser page that renders the sidebar UI |
| Egress guard | the allowlist check applied to every outbound request from the bundle |
| Machine-scoped setting | a VS Code setting that cannot be set from a workspace's `.vscode/settings.json` |
| Plan / Act mode | the agent either plans (no changes) or acts (edits/commands) |
| Checkpoint | a snapshot of the workspace the agent can restore |
