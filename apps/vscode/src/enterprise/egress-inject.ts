/**
 * esbuild `inject` shim (see esbuild.mjs): every free reference to `fetch` in
 * the extension bundle — our code and bundled dependencies alike — resolves to
 * this guarded implementation, so no request can reach a host outside the
 * enterprise allowlist. Other extensions are unaffected because the global
 * `fetch` itself is never patched.
 */
export { guardedFetch as fetch } from "./egress-guard"
