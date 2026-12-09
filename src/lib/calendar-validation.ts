import { Day, Prisma } from "@prisma/client";
import prisma from "../../prisma";

export class CalendarValidationError extends Error {}
export class CalendarWriteConflictError extends CalendarValidationError {
  constructor() {
    super("Another calendar change is being saved. Please try again.");
  }
}

const calendarWriteLockId = "000000000000000000000001";

function isRetryableWriteConflict(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;

  const code = "code" in error ? error.code : undefined;
  if (code === "P2034" || code === "P2002") return true;

  const message = error instanceof Error ? error.message : "";
  return /write conflict|transienttransactionerror/i.test(message);
}

export async function withCalendarWriteLock<T>(
  operation: (transaction: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  const maxAttempts = 5;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      await prisma.calendarWriteLock.upsert({
        where: { id: calendarWriteLockId },
        create: { id: calendarWriteLockId, version: 0 },
        update: { version: { increment: 0 } },
      });

      return await prisma.$transaction(async (transaction) => {
        // Updating the same lock document makes MongoDB serialize calendar transactions.
        await transaction.calendarWriteLock.upsert({
          where: { id: calendarWriteLockId },
          create: { id: calendarWriteLockId, version: 1 },
          update: { version: { increment: 1 } },
        });
        return operation(transaction);
      });
    } catch (error) {
      if (!isRetryableWriteConflict(error)) throw error;

      if (attempt === maxAttempts - 1) {
        throw new CalendarWriteConflictError();
      }

      await new Promise((resolve) =>
        setTimeout(resolve, 25 * (attempt + 1) + Math.floor(Math.random() * 25))
      );
    }
  }

  throw new CalendarWriteConflictError();
}

const daysByIndex = [
  Day.SUNDAY,
  Day.MONDAY,
  Day.TUESDAY,
  Day.WEDNESDAY,
  Day.THURSDAY,
  Day.FRIDAY,
  Day.SATURDAY,
];

const dayLabels: Record<string, Day> = {
  SUNDAY: Day.SUNDAY,
  MONDAY: Day.MONDAY,
  TUESDAY: Day.TUESDAY,
  WEDNESDAY: Day.WEDNESDAY,
  THURSDAY: Day.THURSDAY,
  FRIDAY: Day.FRIDAY,
  SATURDAY: Day.SATURDAY,
};

function minuteOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

function intervalsOverlap(
  firstStart: number,
  firstEnd: number,
  secondStart: number,
  secondEnd: number
): boolean {
  return firstStart < secondEnd && firstEnd > secondStart;
}

export function parseCalendarDay(value: unknown): Day {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 6) {
    return daysByIndex[value];
  }

  if (typeof value === "string") {
    const normalized = value.trim().toUpperCase();
    if (dayLabels[normalized]) return dayLabels[normalized];
  }

  throw new CalendarValidationError("Select a valid day of the week.");
}

export function parseCalendarTime(value: unknown, label: string): Date {
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new CalendarValidationError(`${label} must be a valid time in HH:MM format.`);
  }

  const [hours, minutes] = value.split(":").map(Number);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return date;
}

export function parseCalendarDateTime(value: unknown, label: string): Date {
  if (typeof value !== "string" || !value.trim()) {
    throw new CalendarValidationError(`${label} is required.`);
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new CalendarValidationError(`${label} must be a valid date and time.`);
  }

  return date;
}

export function validateLessonDuration(startTime: Date, endTime: Date): void {
  const duration = minuteOfDay(endTime) - minuteOfDay(startTime);
  if (duration <= 0) {
    throw new CalendarValidationError("End time must be after start time.");
  }
  if (duration < 30) {
    throw new CalendarValidationError("Lesson duration must be at least 30 minutes.");
  }
  if (duration > 180) {
    throw new CalendarValidationError("Lesson duration cannot exceed 3 hours.");
  }
}

export function recurringLessonOverlapsEvent(
  eventStart: Date,
  eventEnd: Date,
  lessonDay: Day,
  lessonStart: Date,
  lessonEnd: Date,
  notBefore?: Date
): boolean {
  const firstDate = new Date(eventStart);
  if (notBefore && notBefore > firstDate) {
    firstDate.setTime(notBefore.getTime());
  }
  firstDate.setHours(0, 0, 0, 0);

  const lastDate = new Date(eventEnd);
  lastDate.setHours(0, 0, 0, 0);

  const lessonDayIndex = daysByIndex.indexOf(lessonDay);
  const startMinute = minuteOfDay(lessonStart);
  const endMinute = minuteOfDay(lessonEnd);
  let matchingDaysChecked = 0;
  let date = firstDate;

  while (date <= lastDate && matchingDaysChecked < 3) {
    if (date.getDay() === lessonDayIndex) {
      matchingDaysChecked += 1;
      const occurrenceStart = new Date(date);
      occurrenceStart.setHours(Math.floor(startMinute / 60), startMinute % 60, 0, 0);
      const occurrenceEnd = new Date(date);
      occurrenceEnd.setHours(Math.floor(endMinute / 60), endMinute % 60, 0, 0);

      if (
        (!notBefore || occurrenceEnd > notBefore) &&
        eventStart < occurrenceEnd &&
        eventEnd > occurrenceStart
      ) {
        return true;
      }
    }

    date = new Date(date);
    date.setDate(date.getDate() + 1);
  }

  return false;
}

export async function assertLessonReferences(
  transaction: Prisma.TransactionClient,
  classId: string,
  subjectId: string,
  teacherId: string
): Promise<void> {
  const [classData, subjectData, teacherData] = await Promise.all([
    transaction.class.findUnique({ where: { id: classId }, select: { id: true } }),
    transaction.subject.findUnique({
      where: { id: subjectId },
      select: {
        id: true,
        name: true,
        teachers: { select: { id: true } },
      },
    }),
    transaction.teacher.findUnique({
      where: { id: teacherId },
      select: { id: true, name: true },
    }),
  ]);

  if (!classData) throw new CalendarValidationError("Class not found.");
  if (!subjectData) throw new CalendarValidationError("Subject not found.");
  if (!teacherData) throw new CalendarValidationError("Teacher not found.");

  if (!subjectData.teachers.some((teacher) => teacher.id === teacherId)) {
    throw new CalendarValidationError(
      `${teacherData.name} is not qualified to teach ${subjectData.name}.`
    );
  }
}

export async function assertLessonScheduleAvailable({
  transaction,
  day,
  startTime,
  endTime,
  classId,
  teacherId,
  excludeLessonId,
}: {
  transaction: Prisma.TransactionClient;
  day: Day;
  startTime: Date;
  endTime: Date;
  classId: string;
  teacherId: string;
  excludeLessonId?: string;
}): Promise<void> {
  const lessons = await transaction.lesson.findMany({
    where: {
      day,
      id: excludeLessonId ? { not: excludeLessonId } : undefined,
      OR: [{ teacherId }, { classId }],
    },
    select: {
      name: true,
      day: true,
      startTime: true,
      endTime: true,
      classId: true,
      teacherId: true,
    },
  });

  const proposedStart = minuteOfDay(startTime);
  const proposedEnd = minuteOfDay(endTime);
  const conflicts = lessons.filter((lesson) =>
    intervalsOverlap(
      minuteOfDay(lesson.startTime),
      minuteOfDay(lesson.endTime),
      proposedStart,
      proposedEnd
    )
  );
  const teacherConflict = conflicts.find((lesson) => lesson.teacherId === teacherId);
  if (teacherConflict) {
    throw new CalendarValidationError(
      `This teacher is already scheduled for ${teacherConflict.name} at this time.`
    );
  }

  const classConflict = conflicts.find((lesson) => lesson.classId === classId);
  if (classConflict) {
    throw new CalendarValidationError(
      `This class already has ${classConflict.name} scheduled at this time.`
    );
  }

  const now = new Date();
  const events = await transaction.event.findMany({
    where: {
      endTime: { gte: now },
      OR: [{ classId }, { classId: null }],
    },
    select: { title: true, startTime: true, endTime: true },
  });

  const eventConflict = events.find((event) =>
    recurringLessonOverlapsEvent(
      event.startTime,
      event.endTime,
      day,
      startTime,
      endTime,
      now
    )
  );
  if (eventConflict) {
    throw new CalendarValidationError(
      `This lesson overlaps with the event "${eventConflict.title}".`
    );
  }
}

export async function assertEventScheduleAvailable({
  transaction,
  eventId,
  classId,
  startTime,
  endTime,
}: {
  transaction: Prisma.TransactionClient;
  eventId?: string;
  classId: string | null;
  startTime: Date;
  endTime: Date;
}): Promise<void> {
  const overlappingEvents = await transaction.event.findMany({
    where: {
      id: eventId ? { not: eventId } : undefined,
      startTime: { lt: endTime },
      endTime: { gt: startTime },
      ...(classId ? { OR: [{ classId }, { classId: null }] } : {}),
    },
    select: { title: true },
  });

  if (overlappingEvents.length > 0) {
    throw new CalendarValidationError(
      `This event overlaps with "${overlappingEvents[0].title}" for the same class or all classes.`
    );
  }

  const lessons = await transaction.lesson.findMany({
    where: classId ? { classId } : undefined,
    select: { name: true, day: true, startTime: true, endTime: true },
  });

  const lessonConflict = lessons.find((lesson) =>
    recurringLessonOverlapsEvent(
      startTime,
      endTime,
      lesson.day,
      lesson.startTime,
      lesson.endTime
    )
  );
  if (lessonConflict) {
    throw new CalendarValidationError(
      `This event overlaps with the scheduled lesson "${lessonConflict.name}".`
    );
  }
}
