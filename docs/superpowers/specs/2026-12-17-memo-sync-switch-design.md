# Per-memo sync switch — short design (17 Dec 2026, approved by the user)

**Why:** the user wants only chosen memos in Google Drive and on the other devices, not every memo.

**Approaches considered** (for what "switch off" does to a memo that already reached other devices):
- A. It leaves Drive and is deleted on the other devices; it stays on this device. **Chosen by the user.**
- B. It leaves Drive; other devices keep their last copy as an unsynced memo (Claude's first pick).
- C. It stays in Drive, frozen. Dropped: stale copies everywhere.

**Design**
- Memo field `sync` (true/false). New memos start with `false`. A memo that arrives from Drive gets `true`.
- Memos from before this change: `true` if this device already has a sync record for them, else `false` (done once at sync start).
- The main switch (cloud-icon dialog) stays: it connects this device to Drive. Turning it off keeps the per-memo choices.
- In a memo: a small cloud button beside the title, only while the main switch is on. Outline = off, filled green = on;
  the status dot sits on it when the memo is on. Tap toggles, with a toast.
- Memo list: a small cloud mark on synced memos (main switch on only).
- Switch off = the existing delete path: a tombstone goes to Drive, other devices delete their copy; this device keeps it.
- Switch on = the memo uploads like a new/changed memo; a pending tombstone that was not sent yet is cancelled.
- The sync engine only sees memos with `sync` on (the page filters getMemo / allMemos).
- `sync` is ignored when comparing two copies (like `updated`), so old Drive files without the field never look like conflicts.

**Left to the builder:** icon drawing, toast wording.
**Known edge (accepted):** if another device edits the memo before the tombstone reaches Drive, "edits beat deletes"
applies and the memo comes back here with its switch on.
