# UI and motion rules (dashboard)

The owner's standing rules for every UI change (agreed 2026-11-29). Read before any dashboard UI work.

## Process
- Any UI change needs the owner's approval of a prototype first; previews go to the owner's Slack DM.
- Match Figma exactly (file `iWzibvxDTbtJlnWZMLYRbk`, clean sections). Add nothing that isn't in Figma.
- It must feel like a real product, not a static demo: real micro-animations.

## Interaction
- **Tap highlight on every tappable element:** a highlight spreads from the tapped point, covers the element's tappable area and fades out within 1s (like Slack's section toggle).
- **Generous tap areas:** a section's collapse control covers the whole header row, not just the icon.
- **Collapse chevron:** points up when the section is open, down when collapsed.
- **Gaps:** 4px between list items (services etc.) so selected items never merge.
- **Drag:** the drag handle shows only after tap and hold (~400ms); the held item lifts. Holding never selects text on the screen. While dragging, the item follows the finger and the screen stays still; it scrolls only when the dragged item is near the top or bottom edge (owner, 30/11).
- **A sheet opened by tap and hold** ignores the finger lifting: it takes a tap only if the press began after the sheet opened. Call `guardRelease()` (`dashboard/src/utils/holdGuard.js`) when the hold fires.
- **Tapping a service** opens the service list and scrolls that service into clear view.
- **Search:** category counts show only what was found; search matches service short codes as well as names; Enter / Go / OK on the phone keyboard closes the keyboard.

## Motion (from Benji Taylor's Stageshow, benji.org)
- App curve `cubic-bezier(.3,.75,.1,1)`, about 0.5s.
- Nothing pops; content changes move. Numbers roll digit by digit (last digit first, ~45ms stagger, ~650ms). Changing text rolls up and out. State fades ~150ms.
- A held card lifts (scale ~1.02 plus shadow). A tray changes height in place. Sheets are anchored and drag to dismiss.
- **Loading on phone Home (owner, 25/12):** grey bars sit where the real rows will be and turn into rows in place, top to bottom, 45ms apart, 400ms at most in all. Change of day or branch uses the same motion but tighter: the last row is readable within 350ms. A row takes taps only once it starts to show. Plays on app open, change of day and change of branch; never on a background refresh. On a change of day or branch the old rows first fade out in 120ms. Data in under 150ms: no bars, the rows just fade in.
- **Notifications swipe on phone (owner, 25/12):** left deletes, right marks read or unread, past 32% of the width or a quick flick. "Hoàn tác" restores every card deleted while the message shows; the delete is sent only when it closes. All numbers live in `dashboard/src/components/sidebar/notifMotion.js`; don't tune them without the owner.
- Respect `prefers-reduced-motion`.

Reference: the approved multi-service prototype (2026-11-29, version 5), https://claude.ai/artifact/S7fpiysxTWkgRx1rs3kqv8
