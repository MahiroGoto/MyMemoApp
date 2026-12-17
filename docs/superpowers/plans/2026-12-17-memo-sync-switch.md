# Per-memo sync switch — plan

Spec: `docs/superpowers/specs/2026-12-17-memo-sync-switch-design.md`. Tests: `node --test tests/`.

### Task 1: rules + engine (TDD)
- core test `sameContent ignores the sync flag` → `canon` skips keys `updated` and `sync`.
- engine tests (fake device's getMemo/allMemos hide memos with `sync===false`):
  `a memo switched off leaves Drive and the other device, and stays here`;
  `a memo switched back on returns to the other device`;
  `off then on before a sync sends no delete` → new `SyncEngine` method `shared(id)`: clears `pendingDelete`, schedules a push.
### Task 2: page
- New memos `sync:false`; `cleanMemo` keeps `sync` only when `true`; io.putMemo sets `sync=true`; io.getMemo/allMemos filter.
- One-time migration at `startSync` (undefined → has sync record).
- `#msync` button beside the title (replaces `#sdotM`), list cloud mark, toggle handler (save without new date,
  `sync.removed` / `sync.shared`).
### Task 3: live check (two browsers) — on, off (gone on the other), on again; docs; merge; publish.
