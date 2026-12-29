# Security Policy

Warden is automated circuit-breaker infrastructure for Stellar Soroban protocols. Security and transparency are core to the design.

## Security Model

Warden is built around one invariant: **the guardian never trusts an off-chain watcher.**

1. **On-chain re-check**: When a watcher calls `guardian.report(watcher, ward, tripwire_id)`, the guardian re-derives the tripwire condition directly from live on-chain state (the Ward contract or SEP-40 oracle). If the condition does not hold, the guardian rejects the report (`guard.rejected`) and leaves the Ward open.
2. **Strict role separation**:
   - Only the configured guardian contract can call `ward.pause(caller, hold_until)`.
   - Only the Ward's registered admin can call `guardian.all_clear(ward)` and `ward.unpause(caller)`.
   - The Ward cannot be unpaused before `hold_until` elapses, and duplicate reports during an active hold are ignored (`guard.dup_ign`).
3. **Read-only browser app**: The Warden web app (`warden.cefo.dev/app`) holds no private keys and performs no browser wallet signing. Demo drills run server-side against isolated testnet accounts only.
4. **No secret keys in source**: All testnet keys and bot tokens live strictly in environment secrets, never in the repository.

## Access Control Summary

| Contract | Entrypoint | Authorization |
| --- | --- | --- |
| `guardian` | `init(owner)` | `owner.require_auth()`, single initialization |
| `guardian` | `add_watcher` / `remove_watcher` | Guardian `owner` only |
| `guardian` | `register_ward(ward, admin)` | `admin.require_auth()` and `ward.admin() == admin` (Active Lockdown) |
| `guardian` | `register_monitor(ward, admin)` | `admin.require_auth()` (Monitor-only, never calls `pause()` or `unpause()`) |
| `guardian` | `add_tripwire` / `add_oracle_tripwire` | Ward's `registered_admin` only |
| `guardian` | `report(watcher, ward, tripwire_id)` | Allowlisted `watcher.require_auth()` + on-chain re-check |
| `guardian` | `all_clear(ward)` | Ward's `registered_admin` only, after `hold_until` |
| `ward` | `pause(caller, hold_until)` | Configured `guardian` contract only |
| `ward` | `unpause(caller)` | Ward `admin` only, after `hold_until` |
| `ward` | `set_guardian(new_guardian)` | Ward `admin` only, while not paused (optional detach/rotate) |

## Internal Security Review and Test Coverage

All smart contracts (`contracts/guardian`, `contracts/ward`, `contracts/oracle`) are tested with `cargo test --workspace` (12/12 passing), covering:

- Fake report rejection across `VaultDrain`, `AdminChange`, `OracleDeviation`, and `OracleStale`
- Full vault drain to zero TVL still triggering `VaultDrain`
- Unauthorized watcher rejection (`WatcherNotAllowed`)
- Registration front-running rejection (`register_ward` verifies `ward.admin() == admin` on-chain)
- Monitor-only registration (`register_monitor`) re-checking on-chain without calling `pause()` or `unpause()`
- Duplicate report suppression during active hold (`IgnoredHoldActive`)
- Premature unpause blocking during hold (`HoldActive`)
- Pause authorization restricted to the guardian contract (`NotGuardian`)

## Testnet MVP Scope and Mainnet Hardening

Warden is currently deployed on **Stellar Testnet** (`CDGDVDU4LGMBETANA4ASOAST5HNQZCOEEQTXEH6WTVA2MU62USD47AD5`), including on-chain `ward.admin()` verification on `register_ward`, automatic persistent storage TTL extension, and `register_monitor` for non-upgradeable contracts. Before any mainnet deployment:

- **Watcher set**: Testnet MVP uses an owner-managed watcher allowlist (`add_watcher`). Mainnet roadmap replaces this with staked watchers, slashing, and multi-watcher quorum.
- **Oracle asset types**: `add_oracle_tripwire` currently supports SEP-40 `Asset::Other(Symbol)` feeds (compatible with Reflector symbol feeds). `Asset::Stellar(Address)` support is planned before mainnet.
- **External audit**: Warden has not yet undergone an independent third-party audit. An external Soroban security review is required prior to mainnet launch.

## Reporting a Vulnerability

If you find a security issue in Warden's contracts, watcher, alert worker, or web app, please do not open a public issue.

Report it privately through GitHub Security Advisories:
https://github.com/mayorXBT/warden/security/advisories/new

Please include:
- A clear description of the vulnerability and affected file or contract
- Steps to reproduce or a minimal proof of concept
- Any suggested fix if you have one

We aim to acknowledge reports within 24 hours and coordinate a fix before public disclosure.
