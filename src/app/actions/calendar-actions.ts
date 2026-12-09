"use server";

import { Day } from "@prisma/client";
import { CalendarEvent } from "@/lib/data";
import { requireServerRole } from "@/lib/access-control";
import {
  assertLessonReferences,
  assertLessonScheduleAvailable,
  CalendarValidationError,
  parseCalendarDay,
  parseCalendarTime,
  validateLessonDuration,
  withCalendarWriteLock,
} from "@/lib/calendar-validation";

// Helper function to convert Day enum to dayOfWeek number
function getDayOfWeekNumber(day: Day): number {
  const dayMap: Record<Day, number> = {
    [Day.SUNDAY]: 0,
    [Day.MONDAY]: 1,
    [Day.TUESDAY]: 2,
    [Day.WEDNESDAY]: 3,
    [Day.THURSDAY]: 4,
    [Day.FRIDAY]: 5,
    [Day.SATURDAY]: 6,
  };
  return dayMap[day];
}

export async function createLessonAction(
  lessonData: Omit<CalendarEvent, "dayOfWeek"> & { dayOfWeek: string }
) {
  try {
    const auth = await requireServerRole(["admin", "teacher"]);
    if (!auth.authorized) {
      return { success: false, error: auth.error };
    }

    const dayEnum = parseCalendarDay(lessonData.dayOfWeek);
    const startTime = parseCalendarTime(lessonData.startTime, "Start time");
    const endTime = parseCalendarTime(lessonData.endTime, "End time");
    validateLessonDuration(startTime, endTime);

    const calendarEvent = await withCalendarWriteLock(async (transaction) => {
      const classData = await transaction.class.findFirst({
        where: { name: lessonData.class },
      });
      if (!classData) throw new CalendarValidationError("Class not found.");

      const subjectData = await transaction.subject.findFirst({
        where: { name: lessonData.title },
      });
      if (!subjectData) throw new CalendarValidationError("Subject not found.");

      const teacherData = await transaction.teacher.findFirst({
        where: { name: lessonData.teacher },
      });
      if (!teacherData) throw new CalendarValidationError("Teacher not found.");

      await assertLessonReferences(
        transaction,
        classData.id,
        subjectData.id,
        teacherData.id
      );
      await assertLessonScheduleAvailable({
        transaction,
        day: dayEnum,
        startTime,
        endTime,
        classId: classData.id,
        teacherId: teacherData.id,
      });

      const lesson = await transaction.lesson.create({
        data: {
          name: `${lessonData.title} - ${lessonData.class}`,
          day: dayEnum,
          startTime,
          endTime,
          classId: classData.id,
          teacherId: teacherData.id,
          subjectId: subjectData.id,
        },
        include: {
          subject: { select: { name: true } },
          teacher: { select: { name: true } },
          class: { select: { name: true } },
        },
      });

      return {
        title: lesson.subject?.name || lesson.name,
        startTime: lesson.startTime.toLocaleTimeString("en-US", {
          hour12: false,
          hour: "2-digit",
          minute: "2-digit",
        }),
        endTime: lesson.endTime.toLocaleTimeString("en-US", {
          hour12: false,
          hour: "2-digit",
          minute: "2-digit",
        }),
        dayOfWeek: getDayOfWeekNumber(lesson.day),
        class: lesson.class?.name || "",
        teacher: lesson.teacher?.name || "",
      } satisfies CalendarEvent;
    });

    return { success: true, data: calendarEvent };
  } catch (error) {
    if (error instanceof CalendarValidationError) {
      return { success: false, error: error.message };
    }
    console.error("Error creating lesson:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to create lesson",
    };
  }
}
