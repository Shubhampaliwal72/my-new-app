# Lymora access and update flows

This document describes the current implementation shared by the Lymora Desktop repository and the `lymora.in` website. It distinguishes the working flow from organization-management features that are not implemented yet.

## Personal use: Start free

1. Download and install Lymora Desktop from the website's Downloads page.
2. On first launch, choose **Start free**, enter a display name, choose whether to allow LAN messaging, and finish the existing setup.
3. Lymora creates the local profile and starts the Go messaging backend only after the existing setup consent is complete. No account, internet connection, organization code, payment, or cloud service is required for personal LAN messaging.
4. The user's device identity, trust state, messages, and attachments continue to use the existing local storage and LAN protocol. License activation does not replace those records.

Start free is a local personal profile, not an online free-organization account. Self-serve accounts, email verification, and organization-owner accounts are intentionally not implied by this UI. They require an account/authentication design and email provider that have not been selected.

## Organization access: request, approve, activate

### Request and manual approval

1. A requester opens `https://lymora.in/license/`, submits an organization name and contact email, and gives consent for the request to be reviewed.
2. The Cloudflare Pages Function validates the request and writes it to the bound D1 database. It does not send email or create an account.
3. An authorized Lymora administrator lists pending requests with the website repository's `node scripts/license-admin.mjs requests` command. The admin token is supplied in the local shell as `LYMORA_LICENSE_ADMIN_TOKEN`; never place it in a website bundle, desktop app, or committed file.
4. After manual review, the administrator issues a code with `node scripts/license-admin.mjs issue "Organization" <device-seats> <days|never> <request-id>`. The server creates a random code, stores only its SHA-256 hash, and returns the plaintext code once to the administrator. The current schema assigns seat count and expiry; it has no plan catalog or feature-entitlement enforcement, so administrators must not promise paid-plan feature unlocks.
5. The administrator contacts the requester manually using the submitted email and an agreed channel. No automatic email delivery is configured. Requests can be deleted after handling with `node scripts/license-admin.mjs delete-request <request-id>`.

### Activation on a PC

1. During first-run setup, choose **Join an organization** and enter the approved code. Users without a code can open the website request page; they can return to **Start free** without activating.
2. The desktop main process sends the code and a random per-installation identifier to `https://lymora.in/api/license/activate` over HTTPS. The identifier is separate from the cryptographic device identity and does not expose a private identity key.
3. The Pages Function checks the code hash, active state, expiry, rate limit, and device-seat capacity in D1. It returns a license signed with the server-side Ed25519 private key.
4. Desktop verifies the signature, product, dates, and installation binding using the public key packaged with the app. It encrypts the signed token with Electron `safeStorage` and writes it under the app's user-data `licenses` directory. A failed activation does not overwrite an existing token.
5. The signed token can be checked locally without internet. LAN messaging remains available without a license or if the licensing service is unreachable.

The code is a bearer credential shared for the licensed device seats; it is not a per-person login or a member invitation. Current admin issuance supports a device-seat count and expiry, not organization owners, member roles, individual invitations, or a self-service member/device dashboard. The website admin CLI can list licenses, inspect activation IDs, enable/disable a license, release a server-side seat, and delete a request. Disabling prevents future activations but cannot invalidate a signed token already stored on an offline PC. Releasing a device frees its server-side seat and does not erase its local token. Treat this as manually administered access, not instant remote access control.

## Current service setup

The website is a Next.js static export deployed on Cloudflare Pages, with Pages Functions for `/api/license/*` and D1 for request/license records. Before enabling requests or activation in a Cloudflare environment:

1. Bind its D1 database as `LICENSE_DB` in the Pages project.
2. Apply `migrations/0001_organization_licenses.sql` to that database.
3. Configure the Pages secrets `LICENSE_SIGNING_PRIVATE_KEY` and `LICENSE_ADMIN_TOKEN`. The first is the Ed25519 PKCS#8 signing key; the second protects administrator APIs. Keep both server-side and back them up in a protected secret store.
4. Keep only the corresponding public key in `backend-go/app-config.json`, then build and distribute a desktop version containing that key. Do not rotate the private key without a coordinated desktop verifier update.
5. Use `docs/organization-licenses.md` in the website repository for the existing local key setup and admin command reference. Do not issue real customer codes until retention, recovery, support ownership, and deactivation policy are established.

No payment provider is connected. Future billing can trigger the existing server-side issuance path after a verified provider webhook, but no payment or plan-entitlement enforcement is implemented today. Do not describe the current activation as a paid subscription.

## Automatic updates

Windows packaged NSIS release builds already use `electron-updater` and the GitHub release feed configured in `electron/package.json`. The app checks after startup, exposes manual checks in Settings / About, and requires the user to download and explicitly restart to install. Development, portable, and non-Windows builds do not use this feed. Release artifacts and `latest.yml` must be published together following `docs/UPDATES.md`; no release is published automatically by this documentation or test workflow.

Existing installations without updater support need one manual installation of an updater-enabled release. A two-PC release check must verify that one PC updates, retains local data, and can still message the other PC over LAN.

## Verification

Run focused checks from the desktop repository:

```powershell
npm.cmd run test:desktop
npm.cmd run test:electron-renderer
npm.cmd run test:installer
```

Run website license-function checks from the website repository:

```powershell
npm.cmd run test:licenses
npm.cmd run typecheck
npm.cmd run verify:export
```

These automated checks do not replace configuring Cloudflare secrets/D1, manually issuing a test code in a non-production environment, or a two-PC Windows LAN/update test.

## Not included in this implementation

- Account creation, email verification/delivery, free organization creation, and owner/admin membership.
- Organization invitation links, per-member identity, self-service member/device management, and live license refresh/revocation for offline clients.
- Defined plan catalog, feature gates, checkout, or payment processing.
- Cross-platform automatic updates or a published release.

Those features need product, authentication, provider, and offline-revocation policy decisions. Until then, the free local profile and manually approved organization code remain the supported flows.
