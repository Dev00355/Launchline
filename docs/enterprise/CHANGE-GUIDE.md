# Launchline — Step-by-Step Change Guide

Practical recipes for changing Launchline: logos, texts, colours, the AI gateway, models, allowed hosts, backend APIs, settings, commands, rules, and releasing a new version. Each recipe lists the files to touch, the exact steps, and how to check the result.

Background on how things fit together is in **[ARCHITECTURE.md](ARCHITECTURE.md)**.

> All paths are relative to the repository root. Commands that start with `cd apps/vscode` run from the extension folder.

---

## Contents

**Start here**
- [0. One-time setup](#0-one-time-setup)
- [1. The everyday loop: change → check → package](#1-the-everyday-loop-change--check--package)

**Branding and content**
- [2. Change the logos and icons](#2-change-the-logos-and-icons)
- [3. Change the brand colour](#3-change-the-brand-colour)
- [4. Rename the product (name, publisher, prefix)](#4-rename-the-product-name-publisher-prefix)
- [5. Change texts in the UI](#5-change-texts-in-the-ui)
- [6. Change the walkthrough ("Get started")](#6-change-the-walkthrough-get-started)
- [7. Change the agent's identity / system prompt](#7-change-the-agents-identity--system-prompt)
- [8. Change error messages](#8-change-error-messages)
- [9. Change the support contact, docs links and legal text](#9-change-the-support-contact-docs-links-and-legal-text)

**AI gateway and models**
- [10. Change the APIM gateway (URL, api-version, path style)](#10-change-the-apim-gateway-url-api-version-path-style)
- [11. Change Entra ID settings (scope, tenant)](#11-change-entra-id-settings-scope-tenant)
- [12. Add an APIM subscription key or routing headers](#12-add-an-apim-subscription-key-or-routing-headers)
- [13. Add, remove or change approved models](#13-add-remove-or-change-approved-models)
- [14. Show or hide usage costs](#14-show-or-hide-usage-costs)

**Network and integrations**
- [15. Allow an internal host (MCP server, docs site, collector)](#15-allow-an-internal-host-mcp-server-docs-site-collector)
- [16. Connect an internal MCP registry (Customize → MCP)](#16-connect-an-internal-mcp-registry)
- [17. Send telemetry to an internal OpenTelemetry collector](#17-send-telemetry-to-an-internal-opentelemetry-collector)

**Extending the code**
- [18. Add a backend API the UI can call (new RPC)](#18-add-a-backend-api-the-ui-can-call-new-rpc)
- [19. Add a user setting shown in the Settings page](#19-add-a-user-setting-shown-in-the-settings-page)
- [20. Add an admin (machine-scoped) VS Code setting](#20-add-an-admin-machine-scoped-vs-code-setting)
- [21. Add a Command Palette command](#21-add-a-command-palette-command)
- [22. Change the rules folder or ignore file name](#22-change-the-rules-folder-or-ignore-file-name)
- [23. Hide a settings tab or feature toggle](#23-hide-a-settings-tab-or-feature-toggle)
- [24. Change SDK code (`sdk/packages/*`)](#24-change-sdk-code-sdkpackages)

**Release and distribution**
- [25. Release a new version](#25-release-a-new-version)
- [26. Distribute settings to developers' machines](#26-distribute-settings-to-developers-machines)
- [27. Pre-release checklist](#27-pre-release-checklist)
- [28. Troubleshooting](#28-troubleshooting)
- [Appendix: rules you must not break](#appendix-rules-you-must-not-break)

---

## 0. One-time setup

**Who needs what**

| Person | Needs |
| --- | --- |
| Developers who **use** Launchline | Only VS Code and the `.vsix` file. Nothing else. |
| Whoever **changes and builds** Launchline | A build toolchain — either GitHub's servers (option A, nothing to install) or a local machine (options B/C). |

**Why Bun?** The repository is a Bun monorepo: the lockfile (`bun.lock`), the workspace links between packages (`workspace:*`), the build scripts (`bun run …`, `bun -F …`) and the SDK bundler (`Bun.build`) all come from upstream Cline and require Bun. npm/yarn/pnpm cannot read this setup without a large rework. Node.js is still needed alongside Bun for a few scripts and for VS Code tooling. Bun installs like any other program, Windows included.

### Option A — no local installs: build on GitHub

The workflow `.github/workflows/build-vsix.yml` builds, tests and packages the extension on GitHub's servers on every push.

1. Make your change directly on GitHub (the ✏️ "Edit" button on a file, or "Add file → Upload files" for images like `apps/vscode/assets/icons/icon.png`) and commit it to your branch.
2. Open the repository's **Actions** tab → **Build VSIX** → the run for your commit.
3. When it is green, download **launchline-coder-vsix** under **Artifacts** (a zip containing `launchline-coder.vsix`).
4. Install it: VS Code → Extensions view → `…` menu → **Install from VSIX…**.

Good for logos, texts, model lists and gateway values. For bigger changes (new features), a local setup is more comfortable.

If APIM needs a subscription key baked into the build, add it as the repository secret `LAUNCHLINE_APIM_SUBSCRIPTION_KEY` (Settings → Secrets and variables → Actions).

### Option B — Windows 10/11 local setup (step by step)

Open **PowerShell** (normal, not admin, unless noted) and run:

1. **Install the tools** (winget is built into Windows 10/11):
   ```powershell
   winget install --id Git.Git -e
   winget install --id OpenJS.NodeJS.LTS -e
   winget install --id Microsoft.VisualStudioCode -e
   winget install --id Microsoft.AzureCLI -e
   powershell -c "irm bun.sh/install.ps1 | iex"
   ```
   Close and reopen PowerShell, then check: `git --version`, `node -v` (must be 22 or newer), `bun -v` (1.4.x), `code -v`, `az version`.
   (If `winget` is missing, install "App Installer" from the Microsoft Store, or download the same tools from their websites.)
2. **Allow long paths** (dependency folders are deep):
   ```powershell
   git config --global core.longpaths true
   ```
   and, once as administrator: `New-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem" -Name LongPathsEnabled -Value 1 -PropertyType DWORD -Force`
3. **Behind a corporate proxy?** Set it for the session (and ask IT for the proxy's root certificate file if TLS fails):
   ```powershell
   $env:HTTPS_PROXY = "http://proxy.example.com:8080"
   $env:NODE_EXTRA_CA_CERTS = "C:\certs\corp-root.pem"
   ```
4. **Get the code** (pick a short path, e.g. `C:\src`):
   ```powershell
   mkdir C:\src; cd C:\src
   git clone https://github.com/dev00355/launchline.git
   cd launchline
   git checkout claude/peaceful-tesla-iqu66q   # or your working branch
   ```
5. **Install dependencies and build the SDK**:
   ```powershell
   bun install
   bun run build:sdk
   ```
   If `bun install` fails while downloading `grpc-tools`/`protoc` (blocked network), run `bun install --ignore-scripts`, install protoc (`winget install --id Google.Protobuf -e`, or download `protoc-*-win64.zip` from the protobuf releases page) and copy `protoc.exe` into `node_modules\.bun\grpc-tools@*\node_modules\grpc-tools\bin\`.
6. **Build the package**:
   ```powershell
   bun run package:vsix
   ```
   Result: `dist\launchline-coder.vsix`. Install it with `code --install-extension dist\launchline-coder.vsix`.
7. **Develop with live debugging**: open the folder in VS Code (`code .`), copy `apps\vscode\.env.example` to `apps\vscode\.env`, then **Run and Debug → Run Extension (production)** (F5).
8. Optional: screenshots tool `cd apps\vscode; bunx playwright install chromium; bun run build:webview; bun run ui:preview`; commit hook `winget install --id Gitleaks.Gitleaks -e`.

All build scripts used above are cross-platform (no bash required).

### Option C — macOS / Linux local setup

1. Install Git, Node.js 22+, VS Code, Azure CLI, and Bun (`curl -fsSL https://bun.sh/install | bash`).
2. `git clone …`, `cd launchline`, `bun install`, `bun run build:sdk`.
3. If `bun install` fails on `grpc-tools`: `bun install --ignore-scripts`, install `protoc` (`brew install protobuf` / `apt-get install protobuf-compiler`) and link it:
   ```bash
   ln -sf "$(command -v protoc)" "$(node -e 'console.log(require("path").dirname(require.resolve("grpc-tools/package.json",{paths:["apps/vscode"]})))')/bin/protoc"
   ```
4. Optional: `cp apps/vscode/.env.example apps/vscode/.env` (debugger), `cd apps/vscode && bunx playwright install chromium` (screenshots), gitleaks v8.19+ (commit hook).

---

## 1. The everyday loop: change → check → package

| You changed… | Check it with | Time |
| --- | --- | --- |
| Webview UI (texts, logo, colours, React) | `cd apps/vscode && bun run build:webview && bun run ui:preview` → open `apps/vscode/ui-preview/screenshots/*.png` | ~1 min |
| Anything, in a real VS Code | Open the repo in VS Code → **Run and Debug** → **Run Extension (production)** (F5). A new VS Code window opens with your build. | ~1–2 min |
| Extension host code | `cd apps/vscode && bun run check-types && bun run lint && bun run test:unit` | ~2 min |
| SDK code | `bun run build:sdk`, then the relevant SDK tests (recipe 24) | ~3 min |
| Ready to ship | `bun run package:vsix` → `dist/launchline-coder.vsix` (+ egress audit) | ~3 min |

Install a packaged build locally: `code --install-extension dist/launchline-coder.vsix` (uninstall the old one first if the version is unchanged).

`ui:preview` writes 6 screenshots (home, model settings, task, sign-in error, About, Rules panel). Add `-- --light` for the light theme. They use sample data; only the panel content is real.

---

## 2. Change the logos and icons

VS Code shows **four** brand images. (There is no browser "favicon" in a VS Code extension; these are its equivalents.)

| Where it appears | File | Format / size |
| --- | --- | --- |
| Extensions view, install dialog, `.vsix` icon | `apps/vscode/assets/icons/icon.png` | PNG, square, **at least 128×128** (256×256 recommended), transparent or solid background |
| Activity Bar (left bar) and sidebar header | `apps/vscode/assets/icons/icon.svg` | SVG, square `viewBox`, **single colour** (VS Code recolours it for the theme), no fine detail (rendered at 24×24) |
| Home screen logo in the sidebar | `apps/vscode/webview-ui/src/assets/BrandLogo.tsx` | inline SVG React component; use `currentColor` so it follows the theme |
| Git "Generate Commit Message" button | `apps/vscode/package.json` → command `launchline.generateGitCommitMessage` → `"icon": "$(sparkle)"` | a built-in [codicon](https://microsoft.github.io/vscode-codicons/dist/codicon.html) name |

**Steps**

1. Replace `apps/vscode/assets/icons/icon.png` with your PNG (keep the file name).
2. Replace `apps/vscode/assets/icons/icon.svg` with your monochrome SVG (keep the file name). Tips: remove fixed `width`/`height` or keep them equal; use `fill="#1C1C24"` or `currentColor`; avoid gradients and text.
3. Edit `apps/vscode/webview-ui/src/assets/BrandLogo.tsx`: paste your SVG's inner elements in place of the placeholder `<rect>`/`<path>`, keep the `{...props}` on the `<svg>` element, set `viewBox` to your SVG's view box, and change `fill`/`stroke` colours to `currentColor` (or a fixed brand colour if the logo must keep its colours).
4. (Optional) To use a picture instead of SVG on the home screen: put the file in `apps/vscode/webview-ui/src/assets/` (e.g. `brand-logo.png`) and in `BrandLogo.tsx` do:
   ```tsx
   import logoUrl from "./brand-logo.png"
   const BrandLogo = (props: { className?: string }) => <img alt="Logo" className={props.className} src={logoUrl} />
   export default BrandLogo
   ```
5. Check: `cd apps/vscode && bun run build:webview && bun run ui:preview` (home logo, activity-bar icon), then F5 for the real Activity Bar and Extensions view.
6. Commit the image files and `BrandLogo.tsx`.

---

## 3. Change the brand colour

1. Edit `apps/vscode/webview-ui/src/theme.css`, line `--color-cline: #1f4ed8;` (the variable name is internal; only the value matters). It is used for brand accents (e.g. badges, highlighted items).
2. Everything else (backgrounds, text, buttons) follows the developer's VS Code theme on purpose — don't hard-code those.
3. Check with `bun run build:webview && bun run ui:preview` and `ui:preview -- --light`.

---

## 4. Rename the product (name, publisher, prefix)

Do this once, before the first internal release, because command ids and data folders change.

| What | File | Field |
| --- | --- | --- |
| Display name, internal name, publisher, description, links | `apps/vscode/package.json` | `displayName`, `name`, `publisher`, `description`, `author`, `repository`, `homepage` |
| Product name used in code and UI messages | `apps/vscode/src/shared/enterprise/config.ts` | `ENTERPRISE_BRAND.productName`, `supportContact` |
| Command/view/setting prefix (`launchline.*`) | `config.ts` → `ENTERPRISE_BRAND.commandPrefix` **and** every `launchline.` id in `apps/vscode/package.json` (commands, menus, keybindings, views, `viewsContainers` id `launchline-ActivityBar`, configuration keys, `when` clauses) | must match exactly |
| Data folders | `config.ts` → `ENTERPRISE_HOME_DIR_NAME`, `ENTERPRISE_DOCUMENTS_DIR_NAME` **and** `sdk/packages/shared/src/storage/paths.ts` → same constants | must match exactly |
| Rules folder / ignore file | recipe 22 | |
| Walkthrough id | `config.ts` → `ENTERPRISE_WALKTHROUGH_ID` **and** `package.json` → `contributes.walkthroughs[0].id` | must match |

**Steps**

1. Pick the new values, e.g. name `acme-coder`, display name `Acme Coder`, publisher `acme-internal`, prefix `acme`, data folder `.acme`.
2. Edit `config.ts` (`ENTERPRISE_BRAND`, folder names, walkthrough id).
3. Edit `apps/vscode/package.json`: identity fields, then replace every `launchline.` with `acme.` and `launchline-ActivityBar` with `acme-ActivityBar` (search & replace inside this file only).
4. Edit `sdk/packages/shared/src/storage/paths.ts`: `ENTERPRISE_HOME_DIR_NAME`, `ENTERPRISE_DOCUMENTS_DIR_NAME` (and `ENTERPRISE_RULES_DIR_NAME` if renaming the rules folder).
5. Replace the literal product name in UI copy: search the extension for `Launchline` and replace where it is user-visible text:
   ```bash
   grep -rn "Launchline" apps/vscode/webview-ui/src apps/vscode/src apps/vscode/walkthrough sdk/packages/shared/src/prompt --include=*.ts --include=*.tsx --include=*.md
   ```
   (Code identifiers like `LaunchlineWalkthrough` follow from step 2; file/folder names under `.launchlinerules` follow from recipe 22.)
6. Update `README.md`, `docs/enterprise/*`, `NOTICE`, `SECURITY.md`, `AGENTS.md` wording.
7. Rebuild and test everything (recipe 27), then check the Command Palette shows `Acme Coder: …` commands and the Activity Bar title.
8. Tell developers: settings move from `launchline.*` to `acme.*`, and the data folder changes (old tasks stay in `~/.launchline` unless you copy them).

> The SDK package names (`@launchline/*`) are internal and don't need to change with the product name.

---

## 5. Change texts in the UI

**Find the text first.** The fastest way is to search for a phrase you can see:
```bash
grep -rn "What can I do for you" apps/vscode/webview-ui/src
```

Common locations:

| Text | File |
| --- | --- |
| Home heading, "Take a Tour" | `apps/vscode/webview-ui/src/components/welcome/HomeHeader.tsx` |
| Quick-win suggestion cards | `webview-ui/src/components/welcome/quickWinTasks.ts`, `SuggestedTasks.tsx` |
| Chat messages ("Launchline wants to edit this file…") | `webview-ui/src/components/chat/ChatRow.tsx` |
| Chat input placeholder, Plan/Act tooltip | `webview-ui/src/components/chat/ChatTextArea.tsx` |
| Rotating tips while thinking | `webview-ui/src/components/chat/FeatureTip.tsx` |
| Auto-approve panel | `webview-ui/src/components/chat/auto-approve-menu/` |
| Model/gateway panel | `webview-ui/src/components/settings/ApiOptions.tsx` |
| Settings tabs and their titles | `webview-ui/src/components/settings/SettingsView.tsx` |
| Feature toggles and descriptions | `webview-ui/src/components/settings/sections/FeatureSettingsSection.tsx` |
| General settings (language, telemetry text) | `webview-ui/src/components/settings/sections/GeneralSettingsSection.tsx` |
| About page | `webview-ui/src/components/settings/sections/AboutSection.tsx` |
| Rules / Skills / Workflows panel | `webview-ui/src/components/cline-rules/` |
| MCP screens | `webview-ui/src/components/mcp/` |
| Command Palette titles, settings descriptions | `apps/vscode/package.json` (`contributes.commands`, `contributes.configuration`) |
| VS Code notifications from the extension | search `showMessage(` / `showInformationMessage(` in `apps/vscode/src` |

**Steps**

1. Edit the string. Prefer `ENTERPRISE_BRAND.productName` (import from `@shared/enterprise/config`) over typing the product name, so a future rename is one change.
2. If a test asserts the old text, update it (search the old phrase in `*.test.ts(x)` / `*.spec.tsx`).
3. Check: `cd apps/vscode && bun run build:webview && bun run ui:preview`; for logic or host texts also `bun run check-types && bun run test:unit` and `cd webview-ui && bunx vitest run`.

---

## 6. Change the walkthrough ("Get started")

1. Titles and short descriptions: `apps/vscode/package.json` → `contributes.walkthroughs[0]` (`title`, `description`, each step's `title` and `description`).
2. Page content: `apps/vscode/walkthrough/step1.md` … `step5.md` (Markdown).
3. Images: put them in `apps/vscode/walkthrough/` and reference them relatively (`![alt](./image.png)`). **Never** link remote images — they would be fetched from the internet when the page opens.
4. To add a step, add an entry to `steps` with a new `id` and `media.markdown` pointing at a new file.
5. Check in a real VS Code (F5) → Command Palette → **Launchline: Open Walkthrough**.

---

## 7. Change the agent's identity / system prompt

| What | File |
| --- | --- |
| "You are Launchline…" opening for normal tasks | `sdk/packages/shared/src/prompt/system/act.ts` |
| Same for background ("yolo") mode | `sdk/packages/shared/src/prompt/system/yolo.ts` |
| Fallback prompt if prompt building fails | `apps/vscode/src/sdk/cline-session-factory.ts` (search `You are ${ENTERPRISE_BRAND.productName}`) |
| Company-wide instructions for every repo | prefer a **global rule** file (`~/.launchline/rules/*.md` or `~/Documents/Launchline/Rules/*.md`) distributed to machines, or a `.launchlinerules/` folder in each repo — no rebuild needed |

**Steps** (when editing the prompt files)

1. Edit the text; keep the structure (tool usage instructions) intact.
2. `bun run build:sdk`
3. `cd sdk/packages/shared && bunx vitest run` (prompt snapshot tests, if any, will show what changed).
4. Rebuild/package the extension.

---

## 8. Change error messages

| Situation | File |
| --- | --- |
| No Entra ID token ("run `az login`…") | `apps/vscode/src/enterprise/entra-auth.ts` → `EntraAuthError` |
| Gateway returned 401/403 | `apps/vscode/src/enterprise/apim-fetch.ts` → `friendlyAuthFailure` |
| Request to a non-APIM URL for model traffic | `apim-fetch.ts` → `ApimDestinationError` |
| Request to a non-allowed host | `apps/vscode/src/enterprise/egress-guard.ts` → `EgressBlockedError` |
| Removed feature used | `apps/vscode/src/enterprise/disabled.ts` → `FeatureDisabledError` |
| Extra hint shown under API errors in chat | `apps/vscode/webview-ui/src/components/chat/ErrorRow.tsx` (`authGuidance`) |

After editing: `cd apps/vscode && bun test src/enterprise/enterprise.test.ts` (some tests check for `az login` in the message), then `bun run check-types`.

---

## 9. Change the support contact, docs links and legal text

1. **Support contact** (shown in errors and About): `config.ts` → `ENTERPRISE_BRAND.supportContact`.
2. **"Learn more" links** (rules, hooks, MCP, terminal, worktrees, auto-approve): `config.ts` → `ENTERPRISE_DOCS_BASE_URL`. Pages are appended to it (e.g. `/features/hooks`), so an internal mirror should keep the same page paths. To change one link only, search for `ENTERPRISE_DOCS_BASE_URL` in `apps/vscode/webview-ui/src`.
3. **Legal text**: About page → `AboutSection.tsx` ("Legal" section); `NOTICE` (keep the Apache-2.0 attribution); never edit `LICENSE`.
4. **Security contact**: `SECURITY.md` (replace the placeholders).

---

## 10. Change the APIM gateway (URL, api-version, path style)

**Option A — compiled default (all developers, needs a release)**

1. Edit `apps/vscode/src/shared/enterprise/config.ts` → `ENTERPRISE_NETWORK_DEFAULTS`:
   - `apimBaseUrl`: e.g. `https://<apim-name>.azure-api.net/openai/v1` (no trailing slash needed);
   - `apiVersion`: e.g. `"2024-10-21"`, or `undefined` if APIM doesn't need it;
   - `endpointStyle`:
     - `"openai-v1"` → `POST {apimBaseUrl}/chat/completions` with `"model": "<deployment>"` in the body (Azure AI Foundry / Azure OpenAI v1 API);
     - `"azure-deployments"` → `POST {apimBaseUrl}/deployments/<deployment>/chat/completions?api-version=…` (APIM APIs imported from the classic Azure OpenAI spec; base URL usually ends in `/openai`).
2. Rebuild and package (recipe 25).

**Option B — override without rebuilding (sandbox testing, per machine)**

Add to the developer's **user** `settings.json` (or push it, recipe 26):
```json
{
  "launchline.apim.baseUrl": "https://<sandbox-apim>.azure-api.net/openai/v1",
  "launchline.apim.apiVersion": "2024-10-21",
  "launchline.apim.endpointStyle": "openai-v1"
}
```
Then run **Launchline: Show Network Diagnostics** to confirm the effective values. The new host is automatically allowed by the egress guard.

**Verify:** start a task; in the *Launchline* output channel there must be no "Blocked" lines; with a proxy (README §5) traffic goes only to the APIM host.

---

## 11. Change Entra ID settings (scope, tenant)

- **Scope**: `config.ts` → `entraScope`, or the `launchline.entra.scope` setting.
  - Default `https://cognitiveservices.azure.com/.default` — when APIM forwards the token to Azure OpenAI / Foundry.
  - `api://<APIM_APP_ID>/.default` — when APIM's `validate-azure-ad-token` policy expects your own app registration as the audience.
- **Tenant**: `config.ts` → `entraTenantId`, or `launchline.entra.tenantId` — pins `az login` / VS Code sign-in tokens to the company tenant (recommended for guests and multi-tenant users).
- **Check**: run `az account get-access-token --scope "<scope>"` in a terminal; then **Launchline: Show Network Diagnostics** must say `Entra ID token: OK`.

If developers get consent errors with **Sign in with Microsoft** and a custom scope, your Entra admin must pre-authorize VS Code's client for that API, or developers use `az login` instead.

---

## 12. Add an APIM subscription key or routing headers

Only needed if APIM requires dual authentication (`Ocp-Apim-Subscription-Key`) or custom headers.

1. **Never commit the key.** Choose one:
   - build-time: `LAUNCHLINE_APIM_SUBSCRIPTION_KEY=<key> bun run package:vsix` (baked into that `.vsix`);
   - per machine: setting `launchline.apim.subscriptionKey` (pushed by device management).
2. Different header name: `config.ts` → `subscriptionKeyHeader`.
3. Static routing headers: `config.ts` → `extraHeaders: { "x-team": "platform" }`, or the `launchline.apim.headers` setting.
4. Check with **Show Network Diagnostics** ("Subscription key: configured").

---

## 13. Add, remove or change approved models

Models are the Azure AI Foundry **deployment names** published behind APIM.

1. Edit `apps/vscode/src/shared/enterprise/config.ts` → `APPROVED_MODELS`. Each entry:
   ```ts
   {
     id: "gpt-4.1",                 // deployment name, sent as "model" (or used in /deployments/<id>/)
     name: "GPT-4.1",               // shown in the dropdown and chat footer
     description: "General-purpose coding model (Azure AI Foundry)",
     contextWindow: 1_047_576,      // input+output tokens the deployment accepts
     maxOutputTokens: 32_768,       // max tokens per response
     supportsTools: true,           // must be true for the agent to edit files/run commands
     supportsImages: true,          // allows pasting screenshots
     supportsReasoningEffort: false,// o-series / gpt-5: shows the Reasoning Effort selector
     systemRole: "system",          // "developer" for o-series reasoning models
     temperature: 0,                // omit for models that reject temperature
   }
   ```
2. The first entry is the default (`DEFAULT_APPROVED_MODEL_ID = APPROVED_MODELS[0].id`). Reorder to change it.
3. Removing a model is safe: developers who had it selected fall back to the default automatically.
4. Check: `bun run build:webview && bun run ui:preview` (Settings screenshot), `cd apps/vscode && bun test src/enterprise/enterprise.test.ts`, then a real task against the sandbox (F5) for each new model — especially tool calling.

> Getting `contextWindow` wrong causes either wasted context or "context length exceeded" errors; use the values from the Azure AI Foundry model card / deployment.

---

## 14. Show or hide usage costs

Costs are hidden by default (central billing, prices are 0).

1. `config.ts` → `ENTERPRISE_SHOW_USAGE_COSTS = true` to show them.
2. If you show them, also set real prices: they come from model info (`inputPrice` / `outputPrice` per million tokens) in `apps/vscode/src/shared/enterprise/models.ts` → `toOpenAiCompatibleModelInfo` (currently `0`). Add price fields to `ApprovedModel` in `config.ts` and use them there.
3. Check: `cd apps/vscode/webview-ui && bunx vitest run src/hooks`.

---

## 15. Allow an internal host (MCP server, docs site, collector)

Everything not on the allowlist is blocked by the egress guard.

**Per machine / org-wide without rebuild (recommended):** setting `launchline.network.allowedHosts`:
```json
{ "launchline.network.allowedHosts": ["mcp.internal.example.com", "*.docs.internal.example.com"] }
```
- `host` matches exactly; `*.suffix` matches any subdomain (not the bare suffix).
- Loopback (`localhost`, `127.0.0.1`) is always allowed — local MCP servers need no entry.

**Compiled into the build:** add hosts to `ENTERPRISE_IDENTITY_HOSTS` in `config.ts` only if they are identity endpoints; for others prefer the setting. (To hard-code extra hosts, extend `getAllowedHosts()` in `apps/vscode/src/enterprise/egress-guard.ts` and add a test in `enterprise.test.ts`.)

**Check:** **Show Network Diagnostics** lists allowed hosts; blocked attempts appear in the *Launchline* output channel as `[EgressGuard] Blocked outbound request to …`.

---

## 16. Connect an internal MCP registry

The **Customize → MCP** catalog is empty because the public Cline catalog is disabled.

1. Host a JSON catalog on an internal HTTPS host. Format (same as upstream):
   ```json
   { "entries": [ { "id": "jira", "name": "Jira", "description": "…", "type": "mcp",
                    "install": { "command": "npx", "args": ["-y", "@acme/jira-mcp"], "env": [] } } ] }
   ```
   Accepted fields (see `sanitizeEntry()` in `apps/vscode/src/core/controller/marketplace/marketplace-helpers.ts`): `id`, `type` (`mcp` | `skill` | `plugin`), `name`, `tagline`, `description`, `tags`, `author`, `repo`/`sourceUrl`, `homepage`/`homepageUrl`, and `install` (`command`, `args`, `env[]` with `name`/`required`/`description`/`url`, `notes`). Skill and plugin entries are installed from their source repository, so host those repositories internally and allow their host too (recipe 15).
2. Edit `fetchMarketplaceCatalog()` in the same file:
   ```ts
   const INTERNAL_CATALOG_URL = "https://mcp-catalog.internal.example.com/catalog.json"
   export async function fetchMarketplaceCatalog(): Promise<MarketplaceCatalog> {
   	const response = await fetch(INTERNAL_CATALOG_URL, { headers: { Accept: "application/json" } })
   	if (!response.ok) throw new Error(`Failed to fetch MCP catalog: ${response.status}`)
   	const json = (await response.json()) as Record<string, unknown>
   	const entries = Array.isArray(json.entries)
   		? json.entries.map(sanitizeEntry).filter((e): e is MarketplaceEntry => e !== undefined)
   		: []
   	return MarketplaceCatalog.create({ entries })
   }
   ```
   (Put the URL in `config.ts` if you want it next to the other company values.)
3. Allow the catalog host (recipe 15), either via the setting or by adding it to the build.
4. Update/extend tests in `apps/vscode/src/core/controller/marketplace/__tests__/`.
5. Check with F5 → Customize → MCP.

---

## 17. Send telemetry to an internal OpenTelemetry collector

No code change is needed.

1. Set environment variables for VS Code (e.g. system environment, or the DevContainer `remoteEnv`):
   ```bash
   CLINE_OTEL_TELEMETRY_ENABLED=1
   CLINE_OTEL_METRICS_EXPORTER=otlp
   CLINE_OTEL_LOGS_EXPORTER=otlp
   CLINE_OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
   CLINE_OTEL_EXPORTER_OTLP_ENDPOINT=https://otel.internal.example.com:4318
   CLINE_OTEL_EXPORTER_OTLP_HEADERS=authorization=Bearer <token>
   ```
2. Allow the collector host: `launchline.network.allowedHosts` (recipe 15).
3. The full list of variables is parsed in `apps/vscode/src/shared/services/config/otel-config.ts`.

---

## 18. Add a backend API the UI can call (new RPC)

Example: a button in the UI that asks the extension for the current gateway status.

1. **Define the RPC** in the right service file under `apps/vscode/proto/cline/` (e.g. `web.proto` → `service WebService`):
   ```proto
   service WebService {
     // …existing rpcs…
     rpc getGatewayStatus(EmptyRequest) returns (GatewayStatus);
   }

   message GatewayStatus {
     string base_url = 1;
     bool token_ok = 2;
   }
   ```
   Rules: RPC names in lowerCamelCase without repeated capitals (`getGatewayStatus`, not `getAPIStatus`); field names in snake_case; reuse `EmptyRequest`, `StringRequest`, `Empty` from `common.proto`.
2. **Generate code**:
   ```bash
   cd apps/vscode && bun run protos
   ```
3. **Write the handler** — file name and function name must equal the RPC name, in the folder named after the service (`WebService` → `src/core/controller/web/`):
   ```ts
   // apps/vscode/src/core/controller/web/getGatewayStatus.ts
   import type { EmptyRequest } from "@shared/proto/cline/common"
   import { GatewayStatus } from "@shared/proto/cline/web"
   import { getEntraAccessToken } from "@/enterprise/entra-auth"
   import { getEnterpriseNetworkConfig } from "@/enterprise/settings"
   import type { Controller } from ".."

   export async function getGatewayStatus(_controller: Controller, _request: EmptyRequest): Promise<GatewayStatus> {
   	const { apimBaseUrl } = getEnterpriseNetworkConfig()
   	const tokenOk = await getEntraAccessToken().then(() => true, () => false)
   	return GatewayStatus.create({ baseUrl: apimBaseUrl, tokenOk })
   }
   ```
4. **Regenerate** so the handler is registered: `bun run protos` (the registry `src/generated/hosts/vscode/protobus-services.ts` picks up the new file).
5. **Call it from the webview**:
   ```tsx
   import { EmptyRequest } from "@shared/proto/cline/common"
   import { WebServiceClient } from "@/services/grpc-client"

   const status = await WebServiceClient.getGatewayStatus(EmptyRequest.create({}))
   ```
6. **Test**: add `src/core/controller/web/__tests__/getGatewayStatus.test.ts` (vitest; see neighbouring tests for mocking patterns).
7. **Check**: `bun run check-types && bun run lint && bun run test:unit && bunx vitest run --config vitest.config.ts`.

**If the handler calls a network service:** use `fetch` (it is automatically guarded) and make sure the host is allowed (recipe 15). Model calls must go through the SDK / `buildApiHandler` so they use the APIM fetch — never call a model endpoint directly.

**Streaming RPCs** (server pushes updates): declare `returns (stream X)` and follow an existing example such as `UiService.subscribeToSettingsButtonClicked` (`src/core/controller/ui/subscribeToSettingsButtonClicked.ts`).

---

## 19. Add a user setting shown in the Settings page

Follow an existing setting end to end; `showFeatureTips` is a good template:

1. **Storage key + default**: `apps/vscode/src/shared/storage/state-keys.ts` (e.g. `myFeatureEnabled: { default: false as boolean }`).
2. **Update message**: `apps/vscode/proto/cline/state.proto` → add `optional bool my_feature_enabled = <next free number>;` to `UpdateSettingsRequest` (search `show_feature_tips` to find it), then `bun run protos`.
3. **Save it**: `apps/vscode/src/core/controller/state/updateSettings.ts` → `if (request.myFeatureEnabled !== undefined) controller.stateManager.setGlobalState("myFeatureEnabled", request.myFeatureEnabled)`.
4. **Send it to the UI**: `src/core/controller/state/getStateToPostToWebview.ts` (read with `stateManager.getGlobalSettingsKey(...)`, add to the returned object) and the `ExtensionState` type in `src/shared/ExtensionMessage.ts`.
5. **Default in the UI**: initial state in `webview-ui/src/context/ExtensionStateContext.tsx`.
6. **Show the toggle**: e.g. `webview-ui/src/components/settings/sections/FeatureSettingsSection.tsx`, saving with `updateSetting("myFeatureEnabled", value)`.
7. **Use it** in the extension via `StateManager.get().getGlobalSettingsKey("myFeatureEnabled")`.
8. Check types, tests, and the UI (`ui:preview` needs the field in its sample state only if a component crashes without it).

---

## 20. Add an admin (machine-scoped) VS Code setting

For values IT should control (not the developer), like the gateway settings.

1. Declare it in `apps/vscode/package.json` → `contributes.configuration.properties`:
   ```json
   "launchline.policy.maxAutoApproveRequests": {
     "type": "number", "default": 20, "scope": "machine",
     "markdownDescription": "Upper limit for auto-approved requests (set by IT)."
   }
   ```
   `"scope": "machine"` prevents workspace overrides.
2. Read it in extension code. Simple case:
   ```ts
   const value = vscode.workspace.getConfiguration().get<number>("launchline.policy.maxAutoApproveRequests")
   ```
   (Code using `vscode` must live under `apps/vscode/src/hosts/vscode/`, or use the lazy `require("vscode")` pattern from `src/enterprise/settings.ts`.)
3. For network-related values, add the key to `ENTERPRISE_SETTING_KEYS` in `config.ts` and read it in `getEnterpriseNetworkConfig()`.
4. Document it in `docs/enterprise/README.md` and ARCHITECTURE §8.2.

---

## 21. Add a Command Palette command

1. `apps/vscode/package.json` → `contributes.commands`: `{ "command": "launchline.myCommand", "title": "My Command", "category": "Launchline" }`. Optional: `menus`, `keybindings`.
2. Add the id to `apps/vscode/src/registry.ts` (`ClineCommands`): `MyCommand: prefix + ".myCommand"`.
3. Register the handler in `apps/vscode/src/extension.ts` (VS Code-specific) — or, for enterprise commands, in `src/hosts/vscode/enterprise-commands.ts` (add the id to the `commands` parameter type):
   ```ts
   context.subscriptions.push(vscode.commands.registerCommand(commands.MyCommand, async () => { /* … */ }))
   ```
4. F5 → Command Palette → **Launchline: My Command**.

---

## 22. Change the rules folder or ignore file name

Current: `.launchlinerules/` (fallback `.clinerules/`), `.launchlineignore` (fallback `.clineignore`).

1. `apps/vscode/src/shared/enterprise/config.ts` → `ENTERPRISE_RULES_DIR_NAME`, `ENTERPRISE_IGNORE_FILE_NAME`.
2. `sdk/packages/shared/src/storage/paths.ts` → `ENTERPRISE_RULES_DIR_NAME` (same value).
3. `sdk/packages/core/src/extensions/config/user-instruction-config-loader.ts` → the single-file name check (`fileName === ".launchlinerules"`).
4. `apps/vscode/src/core/storage/disk.ts` → `GlobalFileNames.launchlineRules`, `workflows`, `hooksDir`, `launchlineRuleSkillsDir`; `src/core/storage/skill-directories.ts`.
5. Texts: `src/core/prompts/responses.ts`, `webview-ui/src/components/chat/FeatureTip.tsx`, `ErrorRow.tsx`, `cline-rules/ClineRulesToggleModal.tsx`, `walkthrough/step2.md`.
6. Tests that mention the folder: search `launchlinerules` in `*.test.ts`.
7. `bun run build:sdk`, then the SDK core + shared tests and the extension tests.

To **drop** the legacy fallback, remove `LEGACY_*` entries from `WORKSPACE_RULES_DIR_NAMES` / `IGNORE_FILE_NAMES` and the `.clinerules` entries in `paths.ts` — but existing repos with `.clinerules/` would stop working.

---

## 23. Hide a settings tab or feature toggle

- **Settings tab**: `webview-ui/src/components/settings/SettingsView.tsx` → `SETTINGS_TABS`; add `hidden: () => true` or remove the entry and its `TAB_CONTENT_MAP` line.
- **Feature toggle**: `webview-ui/src/components/settings/sections/FeatureSettingsSection.tsx` → remove the `FeatureRow` (or the entry in its feature list). If the feature must also be **off**, change its default in `apps/vscode/src/shared/storage/state-keys.ts`.
- **Auto-approve options**: `webview-ui/src/components/chat/auto-approve-menu/`.
- Update the matching `*.spec.tsx` test, then `cd webview-ui && bunx vitest run`.

---

## 24. Change SDK code (`sdk/packages/*`)

1. Edit the source in `sdk/packages/<pkg>/src`.
2. Build: `bun run build:sdk` (required — the extension and tests use `dist/`).
3. Test the package: `cd sdk/packages/core && bun run test:unit`, or `bunx vitest run` in `shared` / `llms` / `agents`; typecheck with `bun run typecheck` in the package.
4. Rebuild the extension (`cd apps/vscode && bun run check-types`) and run its tests.

Do **not** re-enable other vendors in `sdk/packages/llms/src/providers/ai-sdk.ts` / `builtins-runtime.ts` (see the appendix).

---

## 25. Release a new version

1. **Bump the version** in `apps/vscode/package.json` → `"version"` (e.g. `4.2.0`). Developers see it in Settings → About and the Extensions view.
2. Add release notes to `CHANGELOG.md` (optional but recommended).
3. Run the checks (recipe 27).
4. Package:
   ```bash
   bun run package:vsix
   # optional subscription key baked in:
   # LAUNCHLINE_APIM_SUBSCRIPTION_KEY=<key> bun run package:vsix
   ```
   Output: `dist/launchline-coder.vsix`; the egress audit must print `Egress audit passed`.
5. Smoke test: `code --install-extension dist/launchline-coder.vsix`, reload, run a task against the sandbox, check **Show Network Diagnostics**.
6. Commit, tag (`git tag v4.2.0`), and publish the `.vsix` through your channel (internal portal, Azure Artifacts, internal Open VSX, MDM).
7. Developers update with **Extensions → … → Install from VSIX** (or automatically via MDM).

---

## 26. Distribute settings to developers' machines

Machine-scoped settings can be placed in each developer's **user** `settings.json`:

| OS | User settings file |
| --- | --- |
| Windows | `%APPDATA%\Code\User\settings.json` |
| macOS | `~/Library/Application Support/Code/User/settings.json` |
| Linux | `~/.config/Code/User/settings.json` |

Ways to deliver them:
- **MDM / Intune / config management script** that merges keys like `launchline.apim.baseUrl`, `launchline.entra.tenantId`, `launchline.network.allowedHosts` into that file.
- **DevContainers**: `devcontainer.json` → `customizations.vscode.settings` (and `customizations.vscode.extensions` / a pre-installed `.vsix`).
- **Compiled defaults** in `config.ts` — the simplest when all developers share the same values.

---

## 27. Pre-release checklist

```bash
bun install
bun run build:sdk
cd apps/vscode
bun run check-types
bun run lint
bun run test:unit
bunx vitest run --config vitest.config.ts
(cd webview-ui && bunx vitest run)
(cd ../../sdk/packages/core && bun run test:unit)
(cd ../../sdk/packages/shared && bunx vitest run)
(cd ../../sdk/packages/llms && bunx vitest run)
cd ../.. && bun run package:vsix
```

- [ ] All `TODO(enterprise)` values in `config.ts` are real (`grep -rn "TODO(enterprise)" apps sdk`).
- [ ] Final icons/logo in place; `ui:preview` screenshots reviewed (dark + light).
- [ ] Version bumped.
- [ ] `Egress audit passed`.
- [ ] Proxy acceptance test passed (README §5): traffic only to Entra ID + APIM.
- [ ] Sign-in works after `az login`; error shown after `az logout`.
- [ ] A real task streams, edits a file, runs a command, creates and restores a checkpoint.

Known environment-only test failures (root containers, no IPv6, git `insteadOf`) are listed in `AGENTS.md`.

---

## 28. Troubleshooting

| Symptom | Likely cause / fix |
| --- | --- |
| Chat: "could not get a Microsoft Entra ID token" | Run `az login` (correct tenant: `az login --tenant <id>`), or **Sign in with Microsoft**; check `launchline.entra.scope`/`tenantId`; run **Show Network Diagnostics** |
| Chat: "rejected your Microsoft Entra ID token (HTTP 401)" | Wrong scope/audience for APIM's `validate-azure-ad-token`, or token expired — re-login; compare `entraScope` with the APIM policy |
| Chat: "access to this model was denied (HTTP 403)" | APIM product/subscription or model entitlement; check subscription key requirement (recipe 12) |
| Chat: "model or endpoint was not found" | Deployment name in `APPROVED_MODELS` doesn't exist, or wrong `endpointStyle` / base path |
| Output: `[EgressGuard] Blocked outbound request to https://x` | Expected for non-approved hosts; if `x` is an approved internal service, add it to `launchline.network.allowedHosts` |
| "blocked a request … model traffic may only go to the company Azure API Management gateway" | Something tried to call a model at a URL outside `apimBaseUrl` — check base URL / path style settings |
| `bun install` fails on `grpc-tools` | Blocked download — see recipe 0 (option B step 5 / option C step 3) |
| Windows: "path too long" / `ENAMETOOLONG` during install | Enable long paths (recipe 0, option B step 2) and clone to a short folder like `C:\src` |
| Windows: `bun` / `node` not recognized | Reopen PowerShell after installing; check `$env:Path` |
| No local tools at all | Use the GitHub build (recipe 0, option A) |
| `Cannot find module '@launchline/…'` / missing `dist` | Run `bun run build:sdk` |
| Commit blocked: "gitleaks is required" or `unknown command "git"` | Install gitleaks v8.19+ |
| `ui:preview`: "Executable doesn't exist" | `bunx playwright install chromium` or `UI_PREVIEW_CHROMIUM=/path/to/chrome bun run ui:preview` |
| `ui:preview` prints page errors | A component needs a field the sample state in `scripts/ui-preview/ui-preview.ts` doesn't provide — add it there |
| Old settings/tasks missing after rename | Data folder or setting prefix changed (recipe 4) |

---

## Appendix: rules you must not break

1. **No other model providers.** Don't re-add vendors or provider ids in `sdk/packages/llms` (`ai-sdk.ts` → `createProviderModule`, `builtins-runtime.ts` → `ENTERPRISE_ALLOWED_PROVIDER_IDS`).
2. **Model traffic only via the APIM fetch.** Session and standalone handlers get `fetch` from `resolveProviderFetch()`; never pass a different fetch or call a model URL yourself.
3. **No static API keys** for the gateway; the Entra ID token is the credential.
4. **No public telemetry, marketplaces, remote banners/config, or remote images** (webview CSP stays `connect-src 'none'`).
5. **Network-affecting settings stay machine-scoped.**
6. **Keep `LICENSE` unchanged and `NOTICE` accurate** (Apache-2.0).
7. **Run `bun run package:vsix`** (with the egress audit) for every release, and the proxy test before rolling out.
