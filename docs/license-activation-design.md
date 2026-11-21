# Organization license activation

Status: desktop activation client and offline verifier are connected to the website's Cloudflare Pages Functions contract. The site includes organization requests, protected manual issuance, D1-backed code/seat records and Ed25519 signing. Payment checkout and feature enforcement remain intentionally unimplemented.

## User flow

- Personal use remains available without a license.
- During first-run setup or later from Settings → License, an organization can enter a license code or open `https://lymora.in/license/` to request one.
- The desktop main process sends the code and a per-install random identifier to `POST https://lymora.in/api/license/activate` over HTTPS.
- The service returns a signed license. The app verifies its Ed25519 signature, product, device binding, issue/expiry time, and organization fields before storing it.
- The app stores the signed token encrypted using Electron `safeStorage`. Renderer code never receives the token or verification key. On later launches, the app verifies the saved license locally; messaging remains offline-capable.

## Signed token format

`base64url(UTF8(JSON claims)) + "." + base64url(Ed25519 signature over the exact decoded claims bytes)`.

The version-1 payload is exactly the following shape:

```json
{
  "version": 1,
  "product": "lymora-lan",
  "licenseId": "opaque-id",
  "organizationId": "opaque-org-id",
  "organizationName": "Organization name",
  "deviceId": "per-install-random-uuid",
  "issuedAt": 1798761600000,
  "expiresAt": null
}
```

Times are Unix milliseconds; `expiresAt: null` means perpetual. A term license must expire after issuance. The website Pages Function holds the Ed25519 private signing key in a Cloudflare secret. The app ships only the corresponding public key in trusted application configuration. Private keys, payment provider secrets, and admin credentials must never be shipped to the renderer or installer.

Activation request body: `{ "code": "...", "deviceId": "..." }`. Success response: `{ "license": "<signed-token>" }`. The Pages Function normalizes and hashes license codes at rest, enforces seat limits using a conditional D1 insert, binds the returned token to the requested device ID, rate-limits attempts, and returns 409/410 for rejected, exhausted, or expired codes. The desktop currently treats 404 as an unavailable issuer, not as an invalid license.

## Current limits and rollout requirements

- The website functions cannot activate codes until a Cloudflare Pages project packages the repository-root `functions/` directory, a D1 database is bound as `LICENSE_DB`, the migration is applied, and the two Pages secrets are configured.
- The matching public key is configured in `backend-go/app-config.json` and that config is packaged as an Electron resource. The private key remains gitignored in the website workspace until the owner transfers it to Cloudflare Pages Secrets.
- The setup panel remains optional and does not block personal use or enforce organization plans. Before using licenses to gate features, decide plan entitlements, migration/grandfathering rules and offline expiry behavior.
- An offline app cannot receive revocations or detect that an organization has disabled a license. It can enforce a signed expiry offline, subject to the device clock. Reconnection is needed for revocation and seat release.
- No payment gateway or live charges are configured. The local Ed25519 private key must be set as a Cloudflare secret and backed up securely; no production deployment occurred. Existing profiles, trust state, and chat history were not touched.

## Test procedure

Use generated ephemeral Ed25519 keys and temporary files in `electron/tests/license.test.cjs`. Never use production keys or installed profiles. Once the website service is added, verify test-mode issuance, invalid/replayed code rejection, seat-limit races, wrong-device tokens, signature tampering, expiry, offline restart, secure-storage failure, and upgrade of existing personal profiles before enabling enforcement.
