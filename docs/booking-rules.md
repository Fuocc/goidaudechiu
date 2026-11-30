# Booking rules

Agreed rules for placing bookings. The booking guard tests (`backend/integration/bookingGuard.spec.js`) are written from this file: if a rule changes, update it here first, then the test.

| Who books | Buffer time | Shifts / beds | Overlap allowed? |
|---|---|---|---|
| Online customer (website) | ✅ yes (setting) | ✅ (bed always required) | ❌ never |
| AI assistant | ❌ no | ✅ (bed always required) | ❌ by default · ✅ after staff confirm in chat (setting) |
| Staff / admin (create, edit, drag, check-in) | ❌ no | warn only (same confirmation) | ✅ after a confirmation (setting) |

- Online and AI bookings always need a free bed: if no bed is free (or the branch has no active beds), the booking is refused.
- Buffer is added **after** the existing booking (current behaviour), as one global setting.
- Buffer setting `buffer_time`: 0 = no buffer; not set = 0.
- Staff overlap needs a simple confirmation ("Vẫn lưu"), no reason required. Confirmation can be turned on/off in Settings (`confirm_staff_overlap`, on when not set).
- Staff "warn only" = the same "Vẫn lưu" confirmation, listing every reason: therapist busy, therapist off shift, no free bed.
- Moving a booking (staff or AI): it keeps its bed if that bed is free at the new time; otherwise it silently gets another free bed. Only when no bed is free → warning.
- Confirmation turned off in Settings → staff (and the AI for staff) skip **all** warnings: overlap, off shift, no bed, nobody free (saved unassigned). Online bookings are never affected.
- Staff create (dashboard): a new Booking's branch is always the branch the calendar is showing; staff never have to pick it. Changing the branch in the new-booking form switches the calendar to that branch. A therapist already picked there is cleared, because they belong to the old branch's list, and is auto-picked at the new branch (agreed 30/11).
- Staff create with no therapist chosen and nobody free → warn; "Vẫn lưu" saves it **unassigned** (shown in a "Chưa xếp NV" column).
- AI overlap (create, move, edit, late check-in): the AI refuses and asks "Vẫn lưu?" in chat. Saving needs a one-time server token tied to that exact change (valid 5 min), so the model can't skip the question. Logged-in staff only. If confirmation is turned off in Settings, the AI saves like the calendar does.
- AI moves a booking to another branch: keep the therapist if they work at the new branch that day and are free; otherwise pick a free, on-shift therapist + free bed there (tour order, no buffer). Nobody free → blocked (`no_employee`), booking unchanged; "Vẫn lưu" with the confirm token saves it unassigned, like staff (spec #8, agreed 28/10). The bed is always re-picked for the new branch.
- Undo restores the previous state without an overlap question. Time, therapist, bed and branch go back through the booking engine: the old therapist is restored exactly (overlap accepted); the old bed is kept if free, otherwise another free bed is picked, so a bed is never double-booked (agreed 28/10). Undo of an AI create still deletes the rows it created.
- AI reassign (therapist off sick, moved branch): moves that therapist's `pending` / `confirmed` Bookings of the day and online holds to the chosen therapist if free, otherwise the first free on-shift therapist (tour order), keeping each start time. `arrived` and `completed` Bookings keep their therapist (history / treatment in progress; staff change those by hand). Nobody free → that Booking stays and is reported (agreed 28/10).

## Group rules (agreed 23/10)

Words as in `GLOSSARY.md`: **Booking** = one guest, **Group** = Bookings of guests booked together, **Contact** = the person the Group is booked under. Decision record: `docs/adr/0001-group-moves-share-one-start-time.md`.

| Change | Scope |
|---|---|
| Date / start time, branch, service, notes + internal note, status (check-in, cancel, completed…), Contact | Group-wide ("Cả nhóm" or "Chỉ khách này") |
| Therapist, a guest's own name | Always this guest only |

- **Who picks the scope:** every change states it (one guest / whole Group); the backend never guesses.
  - Staff: asked "Cả nhóm / Chỉ khách này" whenever a group-wide field changes; **Cả nhóm is the default button**. Changing only per-guest fields → no question.
  - Staff on the phone edit screen (agreed 30/11): edits auto-save, so there is no scope question. The Group screen (G1) saves for the whole Group, except a guest's services or staff picked there, which save for that guest only; one guest's screen (E3) saves for that guest only ("Chỉ khách này"). Cancel still asks. Each save shows a toast with "Hoàn tác" (Undo), which puts back the fields that save changed; a clash still asks "Vẫn lưu?" first, and a refused or failed save puts the screen back to the saved Booking.
  - AI: whole Group unless the command singles out one guest. If it does but doesn't say which (all guests carry "Miss Mia"), the AI asks, listing therapist / time / service.
    - AI tools (`update_booking`, `check_in_booking`, `delete_booking`; agreed 28/10): "one guest" on a Booking whose name matches another active guest in the Group → nothing is saved, the tool returns every guest (therapist / time / service). The AI resends with the chosen guest's id and `guest_confirmed: true` (also when the user replied to that guest's card). A missing scope counts as `group`, also for the confirm token.
    - AI `update_booking` takes only: date, start time, service, branch, therapist (this guest), notes, Contact (name + a few phone digits), scope. Anything else from the model is dropped. One Booking (+ its Group) per call. Several services per Booking: later, its own ticket.
    - AI Contact (agreed 28/10): name + phone digits matching exactly 1 customer → linked; 2+ → nothing saved, the AI asks (name + phone); none → the name is kept as the guests' own name. Name only: exactly 1 customer by that name → linked; otherwise own name. Never written to notes. "Chỉ khách này" on a guest in a Group → that guest's own name, never linked to another customer.
      - Titles (Chị / Anh / Cô / Em): same title → same name; different titles → different people. One side without a title → only matches when exactly one customer has that name (any title), e.g. "Cô Mai" ↔ "Mai" only if there is a single Mai.
    - AI start time (agreed 28/10): a start time is only taken when the user's message (or their previous one) mentions a time; otherwise it's dropped, the Booking keeps its start, and the tool result says why so the AI can ask for the time. A digit string like "4050" is a phone fragment, never a time. "Vẫn lưu" resends are checked the same way.
    - AI create: "2 kl" / "3 khách" → one `create_booking` with the guest count, so the guests form a Group.
- **Times:** "Cả nhóm" → every guest gets the **same new start time**, each keeps their own service length. Date-only change → each keeps their own start time. "Chỉ khách này" → the others don't move. Check-in → "now" for whoever is checked in.
- **Drag or edit that changes therapist and time together:** therapist applies to this guest only; the question is only about the time.
- **All-or-nothing:** one "Vẫn lưu?" lists every guest's conflicts; confirming saves all, otherwise nothing is saved.
- **Notes always replace** with the full new text. The AI is shown the current note, must send the complete updated note, and its reply shows before → after. "Cả nhóm" writes the same text to every guest.
- **Branch change (every Source, one guest or Group):** keep the therapist if they work at the new branch that day and are free; otherwise pick a free on-shift therapist there; nobody free → "Vẫn lưu?" (saves unassigned). Bed always re-picked. A therapist chosen in the edit applies to this guest only and must work at the new branch (otherwise refused); leaving it empty auto-picks (agreed 24/10). "Works at the new branch that day" = it is their **Home branch** and their shift that day covers the treatment. A chosen therapist who is busy or off shift there → "Vẫn lưu?", never swapped silently; only a kept therapist is swapped (agreed 28/10).
- **Contact (agreed 24/10):** "Cả nhóm" fixing the Contact's phone / email / habits only updates the Contact's profile; guests who have their own name keep it. Picking another Contact or renaming it with "Cả nhóm" links every guest to it again, including those with their own name. "Chỉ khách này" + a name change gives that guest their own name (unlinked from the Contact; the profile is unchanged); "Chỉ khách này" + a phone / email / habits change is refused (those belong to the whole Group).
- **Membership:** a Booking leaves its Group only through "Tách khỏi nhóm" (below). Cancelled guests stay in it but are skipped by later Group changes. Group size = number of non-cancelled Bookings.
- **Tách khỏi nhóm** (staff, guest ⋮ menu in "Lịch nhóm", owner 30/11): takes that one guest out of the Group and shows a toast with Hoàn tác. Only the Group link changes: the guest keeps their name, Contact link, Services, time, therapist, bed and status, so nothing is re-placed (no booking engine check, no "Vẫn lưu?"). The guest becomes a normal Booking (`num_guests` 1). If the Group's size (non-cancelled guests) left behind is 1 or 0, the Group ends: every Booking left in it becomes a normal Booking too. Otherwise the rest stay a Group (`num_guests` = guests left). Online holds can't be taken out. Hoàn tác puts every touched Booking back in the Group as it was.
- **Cancel** = `status: cancelled` (no hard delete) for staff and AI, with the same scope question. Only expired holds are deleted. "Cả nhóm" cancel skips guests who already arrived or completed (agreed 24/10), including the guest it was started from, and says who was skipped (agreed 26/10); they don't count toward asking the question either. Nothing left to cancel → refused. A customer with any Booking (cancelled included) can't be deleted: their history is kept.
- **Leaving cancelled** (staff, e.g. cancel pressed by mistake; agreed 24/10): a cancelled Booking can be set to confirmed / pending / completed, with the same scope question (asked only if other guests in the Group are cancelled too; Cả nhóm = every cancelled guest). Each goes back to their own time and therapist through the booking engine, all-or-nothing, one "Vẫn lưu?" (bed re-picked if taken). No Last booking time check. `arrived` only comes from check-in.
- **Undo** of a Group change restores every Booking it touched, in one step.
- **Phone "Chỉnh lịch" status (agreed 29/11):** "Đã đặt" = pending or confirmed (moving back sets confirmed). "Đã tới" only from "Đã đặt", through check-in (start becomes now), so it can't be picked from "Đã hoàn thành" or "Đã hủy". "Thanh toán {total}" on an arrived Booking sets it completed and records no payment method yet (the payment sheet is not built).

## Time limits (agreed 23/10)

- **Last booking time** = latest start. For now it is the branch's per-weekday `close`; later its own per-branch, per-weekday setting.
- Branch with no hours set for that day → **08:00–20:00** everywhere (same as the dashboard default; agreed 24/10). A day marked closed keeps today's behaviour (no online slots, no extra reason).
- The limit applies only where a start is set (create, move, branch / date change). Re-placing a Booking at its own start (therapist change, longer service, AI reassign) doesn't ask again. Check-in uses Last booking time + Late arrival grace instead (reason `late_check_in`, checked against the rounded check-in time).
- **Late arrival grace** (global setting `late_arrival_grace`, default 15 min when unset or invalid, 0 = no grace, check-in only; edited in Settings): a guest booked at the Last booking time can be checked in up to that many minutes later without a warning. A day marked closed adds no reason.
- Start after Last booking time (or check-in later than the grace): online refused; staff "Vẫn lưu?" reason; AI blocked + confirm token.
- **Closing time** (future setting): fixed time → a treatment ending after it is refused online and gets a "Vẫn lưu?" reason for staff / AI; "after last service" (YOi, and every branch until the setting exists) → no check.
- A treatment never crosses midnight (hard refusal). Therapist shifts must still cover the whole treatment.

## Several Services in one Booking (spec #36, ADR 0002, agreed 29/11)

- A Booking holds an ordered list of **one or more** Services, done back to back by the same therapist on the same bed. Its length is the sum of the Services' lengths; its price is the sum of their prices.
- Each Service's price and length are **fixed when it was picked**. Reordering, or adding / removing another Service, keeps the price and length of the Services already on the Booking; a newly added Service takes the menu's current price and length.
- `bookings.service_id` always equals the first Service, so the website and older code keep working.
- An empty list is refused ("Lịch phải có ít nhất 1 dịch vụ"). Picking any real Service drops the "Giữ chỗ" placeholder; a list of only "Giữ chỗ" stays as it is.
- Staff unticking every Service in the phone picker and closing it (Lưu or ‹) saves "Giữ chỗ" (75 phút) instead; the end time is recalculated from the start (agreed 30/11).
- Staff edit sends `service_ids` (ordered); `service_id` alone still means a list of one. It works after check-in too.
- A changed list re-places the Booking from its own start through the booking engine (its end is the start plus the new summed length, whatever end time was sent): a longer Booking that now clashes gets the usual conflict and "Vẫn lưu".
- Moves, drags, branch changes and check-in keep the whole list and its summed length. Undo restores the list that was there before.
- Groups: the Service list is group-wide (scope question). "Cả nhóm" with more than one Service is refused and staff are asked to use "Chỉ khách này"; a single Service for the whole Group works as before. Each guest's own list is set in "Lịch nhóm" (picker or drag, below).
- "Lịch nhóm" drag (staff phone, #39, owner 30/11): hold a guest's Service (400 ms) and drag it to reorder that guest's own list, with the same drag as the booking screen (owner 30/11: one drag, no second copy); it saves at once with Hoàn tác, like the picker. Tapping a guest's Service opens the picker scrolled to that Service, as in the booking screen. Services can't be dragged to another guest (tried, then taken out 30/11); copying between guests is "Sao chép dịch vụ" / "Dán dịch vụ" in the guest's ⋮ menu, and pasting replaces the target guest's list (owner 30/11). The menu is Figma B4: the copy tile reads "Sao chép N dịch vụ" with N that guest's real Services (owner 30/11; "Sao chép dịch vụ" when there is nothing to copy) and copies them in order ("Giữ chỗ" is not copied, so a guest with only "Giữ chỗ" has nothing to copy); the paste tile reads "Dán N dịch vụ để thay đổi" with N the number copied (owner 30/11; "Dán dịch vụ để thay đổi" before anything is copied) and is greyed out until something is copied, and also for the guest it was copied from, a guest who already has exactly that list, and a cancelled guest. Pasting saves at once for that guest only (scope "Chỉ khách này"), re-placed through the booking engine like the picker, with Hoàn tác. What was copied lasts while "Lịch nhóm" stays open. "Tách khỏi nhóm" is the rule above.
