import assert from "node:assert/strict";
import { test } from "node:test";
import { Day } from "@prisma/client";
import {
  parseCalendarDay,
  parseCalendarTime,
  recurringLessonOverlapsEvent,
  validateLessonDuration,
} from "./calendar-validation";

test("calendar day and time inputs are strictly validated", () => {
  assert.equal(parseCalendarDay(1), Day.MONDAY);
  assert.equal(parseCalendarDay("Monday"), Day.MONDAY);
  assert.throws(() => parseCalendarDay(7), /valid day/);
  assert.throws(() => parseCalendarDay("Funday"), /valid day/);
  assert.throws(() => parseCalendarTime("24:00", "Start time"), /valid time/);
  assert.throws(() => parseCalendarTime("9:00", "Start time"), /valid time/);
});

test("lesson duration is constrained to 30 minutes through 3 hours", () => {
  const start = parseCalendarTime("09:00", "Start time");
  assert.doesNotThrow(() =>
    validateLessonDuration(start, parseCalendarTime("09:30", "End time"))
  );
  assert.throws(
    () => validateLessonDuration(start, parseCalendarTime("09:29", "End time")),
    /at least 30 minutes/
  );
  assert.throws(
    () => validateLessonDuration(start, parseCalendarTime("12:01", "End time")),
    /cannot exceed 3 hours/
  );
});

test("event conflicts use half-open intervals and the recurring lesson weekday", () => {
  const monday = new Date(2025, 0, 6);
  const eventAt = (dayOffset: number, start: string, end: string) => {
    const date = new Date(monday);
    date.setDate(date.getDate() + dayOffset);
    const [startHour, startMinute] = start.split(":").map(Number);
    const [endHour, endMinute] = end.split(":").map(Number);
    const eventStart = new Date(date);
    eventStart.setHours(startHour, startMinute, 0, 0);
    const eventEnd = new Date(date);
    eventEnd.setHours(endHour, endMinute, 0, 0);
    return { eventStart, eventEnd };
  };
  const lessonStart = parseCalendarTime("09:00", "Start time");
  const lessonEnd = parseCalendarTime("10:00", "End time");

  const adjacent = eventAt(0, "10:00", "11:00");
  assert.equal(
    recurringLessonOverlapsEvent(
      adjacent.eventStart,
      adjacent.eventEnd,
      Day.MONDAY,
      lessonStart,
      lessonEnd
    ),
    false
  );

  const overlapping = eventAt(0, "09:30", "10:30");
  assert.equal(
    recurringLessonOverlapsEvent(
      overlapping.eventStart,
      overlapping.eventEnd,
      Day.MONDAY,
      lessonStart,
      lessonEnd
    ),
    true
  );

  const otherWeekday = eventAt(1, "09:30", "10:30");
  assert.equal(
    recurringLessonOverlapsEvent(
      otherWeekday.eventStart,
      otherWeekday.eventEnd,
      Day.MONDAY,
      lessonStart,
      lessonEnd
    ),
    false
  );
});
