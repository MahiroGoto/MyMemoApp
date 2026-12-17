# A3 pages (portrait / landscape, endless) + compact memo bars — design

Date: 17 Dec 2026. Status: waiting for the user's approval.

## Why
On a wide PC window the space beside the shared 400-unit page is wasted: you can't type or draw there.
The user wants a real paper format: an **A3 page, portrait or landscape, at true size**, which grows
downwards **in A3 steps with no seam** ("no limit on height"). On the PC the green bars at the top
take too much height (~175 px) and should be smaller.

## Goals
- Every memo has a page shape: **A3 portrait** or **A3 landscape**, chosen per memo, synced.
- **True size**: the page is A3 at CSS 96 px/inch, so text is the same size on every device as today
  (17 px). Portrait = **1123 × 1587** units per sheet, landscape = **1587 × 1123**.
- **Endless height in A3 steps**: the page is always a whole number of sheets tall (at least 1). When the
  content or the scroll reaches the last sheet's bottom, one more sheet is added below. Sheets join with no
  line, gap or shadow between them. Empty sheets at the end are trimmed when the memo is closed.
- **Shape switch** at the bottom left of the memo window: portrait ⇄ landscape, any time.
- **Zoom** (needed because A3 is wider than every screen): default 100 % = true size.
  - PC: Ctrl + mouse wheel, Ctrl + / Ctrl −, and a small "− 100 % +" control next to the shape switch;
    clicking the percentage toggles 100 % ⇄ fit width.
  - iPad / phone: two-finger pinch on the paper (not on a selected picture, which keeps its own pinch).
  - Range 25 %–200 %. Remembered **per device** (not synced), one value for all memos.
  - Scrolling: both directions (one finger in Type mode / mouse wheel + Shift-wheel / scroll bars);
    in Draw mode one finger or the pen draws, two fingers scroll and pinch (as today).
- **Compact bars on wide screens** (window ≥ 900 px wide):
  - One green bar: back · title · Type / Draw / Layers as compact buttons · sync · undo · redo · save · delete.
  - One thin tool row under it: sizes and colours on one line.
  - About 90 px in total instead of ~175. Phones and narrow windows keep today's layout.

- **Swipe to delete on the memo list** (added by the user, same release):
  - Swipe a memo card left: a red **Delete** button slides out from the right. Tap it to delete.
    Swiping further than half the card deletes straight away. Swiping back or tapping elsewhere closes it.
  - Works with a finger and with a mouse drag (PC). A vertical move scrolls the list as now.
  - After deleting, a toast "Memo deleted · Undo" stays 5 s; Undo brings the memo back.
  - It deletes exactly like the trash button inside a memo: a synced memo is removed from Drive and
    the other devices (if Undo is tapped, it is uploaded again).

## Non-goals
- No other paper sizes (A4, custom). No page numbers, no printing per sheet.
- No per-memo zoom. No infinite width.
- No change to sync, layers, pictures, eraser or PNG export behaviour beyond using the new page size.

## Constraints / decisions
- **Ink stays one bitmap per layer covering the whole page (user's choice, option 1).** The existing rule
  that lowers the bitmap's sharpness as the page grows (`scaleFor`, 16 M px per canvas, 48 M px for all)
  is kept. Expected effect at 100 % on an iPad (2× screen), 1 visible ink layer: sharp for 1–2 sheets,
  normal-screen sharpness up to ~9 sheets, visibly soft beyond that, floor at ~36 sheets (resolution 0.5).
  Strokes are stored as vectors, so nothing is lost: a memo that gets shorter becomes sharp again.
- **Existing memos** (no shape field) open as **A3 portrait**. Their text re-wraps to the wider page
  (lines get longer); drawings and pictures keep their positions (top-left part of the page). Nothing is
  deleted. The 400-unit page is retired.
- **Switching shape** re-wraps text to the new width. Drawings or pictures that end up beyond the page's
  right edge are kept (not deleted, not moved), just outside the visible page; they come back when
  switching back. Height recalculates in whole sheets.
- The memo's shape is a field on the memo (`page: 'p' | 'l'`), synced like the title. A shape change is a
  real edit (it updates the memo's date and syncs).
- PNG export: the whole page (all sheets), as today, at a resolution that stays under the canvas limits.
- Paper (plain / dots / grid) fills the sheets and the space around them, lined up, as now.

## Approaches considered (ink display)
1. **One bitmap per layer (chosen).** Least work; lines get softer on long memos; very long memos may
   hit iPad memory limits.
2. One bitmap per A3 sheet, only near the screen. Sharp at any length; moderate rewrite. Not chosen.
3. One screen-sized bitmap redrawn on scroll/zoom. Sharpest, most rework, may stutter. Not chosen.

## Left to the builder
- Exact markup/CSS of the compact bar and the shape/zoom control (match the current style).
- Where the "add a sheet" trigger fires (content bottom within one screen of the page end, or scroll
  within 200 px of the end).
- Keeping zoom anchored at the pointer / pinch centre.
