# Calendar Validation

Calendar writes are validated on the server so that form-level checks cannot be
bypassed.

## Recurring lessons

- Days must be valid values from the `Day` enum.
- Times must use valid 24-hour `HH:MM` values.
- Lessons must last from 30 minutes to 3 hours and cannot cross midnight.
- A teacher and a class cannot have overlapping lessons on the same weekday.
- A lesson cannot overlap an upcoming event for its class or an all-school event.
- Updating a lesson validates its final combined values and excludes the lesson
  being edited from conflict checks.

## Dated events

- Titles and descriptions are required; dates must be valid and the end must be
  after the start.
- An event cannot overlap another event that applies to the same class. An
  all-school event conflicts with every class-specific or all-school event.
- An event cannot overlap a recurring lesson for an affected class. An
  all-school event checks lessons for every class.
- Updating an event validates the final combined values and excludes the event
  being edited from conflict checks. The class can be changed to or from
  “All Classes”.

Intervals use half-open boundaries: an item ending at 10:00 does not conflict
with one starting at 10:00.

The server checks cover the schedule modal, lesson create/update actions, and
event create/update actions. Client-side checks provide earlier feedback, but
the server remains authoritative. Writes are serialized by a shared MongoDB
transaction lock, so concurrent submissions are checked against committed
calendar changes. This requires MongoDB to run as a replica set.
