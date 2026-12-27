# UI and motion rules (dashboard)

The owner's standing rules for every UI change (agreed 2026-11-29). Read before any dashboard UI work.

## Process
- Any UI change needs the owner's approval of a prototype first; previews go to the owner's Slack DM.
- Match Figma exactly (file `iWzibvxDTbtJlnWZMLYRbk`, clean sections). Add nothing that isn't in Figma.
- It must feel like a real product, not a static demo: real micro-animations.

## Interaction
- **Tap highlight on every tappable element:** a highlight spreads from the tapped point, covers the element's tappable area and fades out within 1s (like Slack's section toggle).
- **Generous tap areas:** a section's collapse control covers the whole header row, not just the icon.
- **Open and close (owner, 26/12):** every part that opens and closes on the phone moves in one go: one direction, no step at the start, at a divider or at the end, and a second tap mid-way carries on from where it stands. Always use `dashboard/src/components/motion/Collapse.jsx`, with `aria-expanded` and `aria-controls` on the header; never animate a height in a screen. The outer box has height only. Every gap and padding that belongs to the open part goes in `innerClass`, because a gap or padding that switches with the state jumps, and a flex box that is still short squeezes its dividers and buttons flat. Layout is read once per tap, never during the motion (slow phones). If the content changes size while it opens, the height follows it, so nothing jumps at the end. `collapse.test.js` checks every toggle by itself; `checkToggles()` in `toggleCheck.js` records the real positions in a browser.
- **Collapse chevron:** points up when the section is open, down when collapsed.
- **Sticky headers on the phone (owner, 27/12):** the header stays still and the content scrolls under it, as on Notifications: Home's top row, the striped header of every "Chọn …" screen (`SelectScreen`) and of the booking and group booking view. A full screen keeps the header outside its scroll area, and the scroll area is the white sheet with the round corners. Home scrolls with the page, so its header is `position: sticky` and draws the sheet's two corners itself. On a low screen (phone sideways, under 480px without the keyboard) the booking header becomes one 72px row (`data-low`, set by `useKeyboardView`). A scroll area is always 1px longer than its frame, so a drag on a short list never scrolls Home behind it. The header has a solid background up to the top of the phone; sheets and notices stay on top of it.
- **Pull down to refresh on the phone (owner, 27/12):** on Home, Notifications, every "Chọn …" screen and the list pages (`PullPage`). At the very top the header and the content follow the finger down with resistance, a round icon shows in the gap, and past about 130px of finger the screen reloads. On release it springs back at once, without waiting. A thin teal line runs along the header's bottom edge, reaches full width only when the load worked, then fades. If it fails the line shrinks back and the usual notice shows. The old content, the search text and everything picked stay; a picked time or therapist that is no longer free stays picked and says so. One shared hook: `usePullRefresh`, numbers in `utils/pullRefresh.js`. Not on "Chọn ngày" (pulling down closes that sheet, and it loads nothing), the new customer form or the booking view.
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
- **Notifications swipe on phone (owner, 25/12):** left deletes, right marks read or unread, past 32% of the width or a quick flick. The message is the app's one B2 toast (`phoneToast`, 5 s, never a copy drawn by the screen); "Hoàn tác" restores every card deleted while it shows; the delete is sent only when it closes (time out, a clear flick up, or leaving the screen). Because it covers the first card, a sideways swipe or a slow drag up on it only springs back (`firm`). All numbers live in `dashboard/src/components/sidebar/notifMotion.js`; don't tune them without the owner.
- **Notifications, kept different from Figma on purpose (owner, 26/12):** the grey loading bars pulse, and the guest-count badge gets wider from 10 guests. Don't "fix" them to match Figma.
- Respect `prefers-reduced-motion`.

Reference: the approved multi-service prototype (2026-11-29, version 5), https://claude.ai/artifact/S7fpiysxTWkgRx1rs3kqv8
