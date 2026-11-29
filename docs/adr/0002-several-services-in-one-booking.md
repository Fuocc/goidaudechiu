# Several Services live inside one Booking, done back to back by one therapist

A guest who picks two or more Services gets one Booking that holds the Services in order, done back to back by the same therapist on the same bed. The Booking's length is the sum of its Services, and the booking engine checks it as one block, so the "never double-book" guard stays one check per Booking. We chose this because it is how the spa works today (one therapist looks after one guest for the whole visit) and how the AI already books several services, and it keeps every existing Booking and Group rule unchanged (agreed 29/11).

## Considered Options

- **One Booking per Service, linked together** (each with its own therapist and bed): rejected. It would let a guest switch therapists between Services, but every move, check-in, cancel and Group rule would have to keep the linked Bookings together, and the engine would need to place several Bookings in one transaction.
- **Several therapists on one guest at once ("4 Tay")**: out of scope; the service is discontinued.
