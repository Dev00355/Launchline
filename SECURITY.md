# Security Policy

Launchline is an internal tool, distributed only inside the company. It is not a public product and does not take external vulnerability reports.

## Supported versions

Only the latest internally released `.vsix` is supported. Older builds should be replaced through the normal internal distribution channel.

## Reporting a security issue

<!-- TODO(enterprise): replace the placeholders below with the company's real contacts. -->

Report suspected vulnerabilities, data exposure or policy bypasses (for example, any network request from the extension that does not go to the company Azure API Management gateway or Microsoft Entra ID) to:

- **Security team:** `security@<your-company>.example` (placeholder)
- **Internal ticket queue:** `<link to the security / developer-platform queue>` (placeholder)

Please include:

- A short summary of the issue and its impact
- The Launchline version (Settings → About) and your OS / VS Code version
- Steps to reproduce, and any logs from the *Launchline* output channel or the output of **Launchline: Show Network Diagnostics**

Do not post vulnerability details in public channels or upstream (Cline) issue trackers.

## Upstream

Launchline is based on the open-source Cline project (Apache License 2.0). Security fixes from upstream are not merged automatically; the owning team evaluates and ports them as needed.
