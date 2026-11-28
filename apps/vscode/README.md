# Launchline

Internal AI coding assistant for VS Code. Launchline plans, edits files and runs terminal commands step by step — always with your approval — using **company-approved Azure AI Foundry models** served through the **company Azure API Management (APIM) gateway**.

## Getting started

1. Sign in with your Microsoft work account — either:
   - run `az login` in a terminal (Azure CLI), or
   - run **Launchline: Sign in with Microsoft** from the Command Palette.
2. Open the Launchline view in the Activity Bar and describe what you want to build or change.
3. Optional: pick a different approved model in **Settings → API Configuration**.

No API keys are needed. The extension requests a Microsoft Entra ID token silently (Azure CLI, Azure Developer CLI, Azure PowerShell, managed identity, or your VS Code Microsoft account) and sends it only to the company gateway.

## Privacy and network

- Model traffic goes **only** to the company APIM gateway.
- Authentication traffic goes only to Microsoft Entra ID (`login.microsoftonline.com`).
- No telemetry is sent to Cline, PostHog or any other third party. There are no third-party LLM providers, no Cline account, and no public MCP marketplace.
- Every other outbound request from the extension is blocked unless an administrator allow-lists the host.

Troubleshooting: run **Launchline: Show Network Diagnostics**.

---

Based on the open-source [Cline](https://github.com/cline/cline) project (Apache License 2.0). See `LICENSE` and `NOTICE`.
