# Chunk 12: Licensing and free/Pro limits

Read `CLAUDE.md`, then only: `app/electron/creators.ts`, `app/shared/types.ts`, `app/electron/preload.ts`, `app/src/components/SettingsTab.tsx`, `app/src/components/CreatorsTab.tsx`, `.gitignore`.

## Goal
Ship a working Pro tier without depending on a payment provider yet. The payment provider is still undecided (see "Open decisions" in ROADMAP).

## Do
- Offline license keys:
  - The key is `base64url(payload JSON).base64url(Ed25519 signature)`
  - Payload: `{ id, name, email, plan: 'pro', issuedAt }`
  - Verify with `node:crypto` against a public key embedded in the app
- `tools/license/`:
  - `keygen.mjs` writes the key pair to a path outside the repo given as an argument
  - `sign.mjs` issues a key from a payload
  - Add ignore rules so no private key can be committed
- `app/electron/license.ts`:
  - `getLicense()`, `activate(key)`, `deactivate()`, `isPro()`
  - The key is stored in userData
  - Put verification behind a small `LicenseVerifier` interface so an online check can be added later
- Free tier limits, enforced in `CreatorService` (the backend, not just the UI):
  - Max 3 followed creators
  - Backfill limit max 20
  - Sync interval at least 12 hours

  Manual downloads stay unlimited. Hitting a limit returns a typed error the UI turns into an upgrade prompt.
- UI:
  - License section in Settings: enter key, show plan and name, remove
  - Upgrade prompt in the Creators tab when a limit is hit, linking to a placeholder purchase URL constant

## Done when
Unit tests: a valid key verifies, a tampered payload fails, a key signed with another key fails, and limits apply to free users but not Pro.

Then follow `docs/chunks/_finish.md`.
