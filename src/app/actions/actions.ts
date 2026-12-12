"use server";

import { revalidatePath } from "next/cache";
import prisma from "../../../prisma";
import { hashPassword, verifyPassword } from "@/lib/hash";
import { writeFile } from "fs/promises";
import { randomUUID } from "crypto";
import { join } from "path";
import sharp from "sharp";
import { Prisma } from "@prisma/client";
import {
  assertEventScheduleAvailable,
  assertLessonReferences,
  assertLessonScheduleAvailable,
  CalendarValidationError,
  parseCalendarDay,
  parseCalendarDateTime,
  parseCalendarTime,
  validateLessonDuration,
  withCalendarWriteLock,
} from "@/lib/calendar-validation";
import { requireServerRole, type AuthResult, type UserRole } from "@/lib/access-control";
import type {
  MessageCursor,
  MessageItem,
  MessagePage,
  MessageRecipient,
  MessageRole,
} from "@/lib/messages";
import { z } from "zod";
import {
  bloodTypeSchema,
  type BloodType,
} from "@/lib/blood-types";

type AuthorizedUser = Extract<AuthResult, { authorized: true }>;

const messageRoleMap: Record<UserRole, MessageRole> = {
  admin: "ADMIN",
  teacher: "TEACHER",
  student: "STUDENT",
  parent: "PARENT",
};

const messageRecipientRoleSchema = z.enum(["admin", "teacher", "student", "parent"]);
const sendMessageSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, "Invalid submission ID."),
  recipientId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid recipient."),
  recipientRole: messageRecipientRoleSchema,
  subject: z.string().trim().min(1).max(120),
  content: z.string().trim().min(1).max(5000),
});

type MessageSubmissionMatch = {
  senderId: string;
  senderRole: MessageRole;
  recipientId: string;
  recipientRole: MessageRole;
  subject: string;
  content: string;
};

function isMessageSubmissionRetry(
  existing: MessageSubmissionMatch | null,
  expected: MessageSubmissionMatch
): boolean {
  return Boolean(
    existing &&
      existing.senderId === expected.senderId &&
      existing.senderRole === expected.senderRole &&
      existing.recipientId === expected.recipientId &&
      existing.recipientRole === expected.recipientRole &&
      existing.subject === expected.subject &&
      existing.content === expected.content
  );
}

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8),
});

async function getApprovedMessageUser(role: UserRole, id: string) {
  switch (role) {
    case "admin":
      return prisma.admin.findFirst({
        where: { id, approved: "ACCEPTED" },
        select: { id: true, name: true, email: true },
      });
    case "teacher":
      return prisma.teacher.findFirst({
        where: { id, approved: "ACCEPTED" },
        select: { id: true, name: true, email: true },
      });
    case "student":
      return prisma.student.findFirst({
        where: { id, approved: "ACCEPTED" },
        select: { id: true, name: true, email: true },
      });
    case "parent":
      return prisma.parent.findFirst({
        where: { id, approved: "ACCEPTED" },
        select: { id: true, name: true, email: true },
      });
  }
}

async function getAccessibleClassIds(
  auth: AuthorizedUser
): Promise<string[] | null> {
  if (auth.role === "admin") return null;

  if (auth.role === "teacher") {
    const classes = await prisma.class.findMany({
      where: {
        OR: [
          { supervisorId: auth.userId },
          { lessons: { some: { teacherId: auth.userId } } },
        ],
      },
      select: { id: true },
    });
    return classes.map(({ id }) => id);
  }

  if (auth.role === "student") {
    const student = await prisma.student.findUnique({
      where: { id: auth.userId },
      select: { classId: true },
    });
    return student?.classId ? [student.classId] : [];
  }

  const children = await prisma.student.findMany({
    where: { parentId: auth.userId },
    select: { classId: true },
  });
  return Array.from(
    new Set(children.flatMap(({ classId }) => classId ? [classId] : []))
  );
}

async function getAccessibleStudentIds(
  auth: AuthorizedUser
): Promise<string[] | null> {
  if (auth.role === "admin") return null;
  if (auth.role === "student") return [auth.userId];

  if (auth.role === "parent") {
    const children = await prisma.student.findMany({
      where: { parentId: auth.userId },
      select: { id: true },
    });
    return children.map(({ id }) => id);
  }

  const classIds = await getAccessibleClassIds(auth);
  const students = await prisma.student.findMany({
    where: { classId: { in: classIds ?? [] } },
    select: { id: true },
  });
  return students.map(({ id }) => id);
}

async function getAccessibleLessonIds(
  auth: AuthorizedUser
): Promise<string[] | null> {
  if (auth.role === "admin") return null;

  const where: Prisma.LessonWhereInput =
    auth.role === "teacher"
      ? { teacherId: auth.userId }
      : { classId: { in: (await getAccessibleClassIds(auth)) ?? [] } };

  const lessons = await prisma.lesson.findMany({
    where,
    select: { id: true },
  });
  return lessons.map(({ id }) => id);
}

function isLessonOwner(auth: AuthorizedUser, teacherId: string): boolean {
  return auth.role === "admin" || teacherId === auth.userId;
}

function accessibleClassWhere(
  classIds: string[] | null
): Prisma.ClassWhereInput {
  return classIds === null ? {} : { id: { in: classIds } };
}

// --- Get ALL Data Actions ---
export async function getAllGrades() {
  const auth = await requireServerRole(["admin", "teacher", "student", "parent"]);
  if (!auth.authorized) return [];

  return await prisma.grade.findMany({
    select: { id: true, level: true },
    orderBy: { level: "asc" },
  });
}

export async function getAllTeachers(options?: { includeEmail?: boolean }) {
  const auth = await requireServerRole(["admin", "teacher", "student", "parent"]);
  if (!auth.authorized) return [];

  return await prisma.teacher.findMany({
    where: auth.role === "teacher" ? { id: auth.userId } : undefined,
    select: {
      id: true,
      name: true,
      ...(auth.role === "admin" && options?.includeEmail ? { email: true } : {}),
    },
    orderBy: { name: "asc" },
  });
}

export async function getAllSubjects(options?: {
  includeCode?: boolean;
  includeSubjectId?: boolean;
  includeClasses?: boolean;
}) {
  const auth = await requireServerRole(["admin", "teacher", "student", "parent"]);
  if (!auth.authorized) return [];

  const classIds = await getAccessibleClassIds(auth);

  return await prisma.subject.findMany({
    where:
      auth.role === "admin"
        ? undefined
        : auth.role === "teacher"
          ? { teachers: { some: { id: auth.userId } } }
          : { classes: { some: { id: { in: classIds ?? [] } } } },
    select: {
      id: true,
      name: true,
      ...(options?.includeCode ? { code: true } : {}),
      ...(options?.includeSubjectId ? { subjectId: true } : {}),
      ...(options?.includeClasses
        ? { classes: { select: { id: true } } }
        : {}),
    },
    orderBy: { name: "asc" },
  });
}

export async function getAllClasses() {
  const auth = await requireServerRole(["admin", "teacher", "student", "parent"]);
  if (!auth.authorized) return [];

  const classIds = await getAccessibleClassIds(auth);
  return await prisma.class.findMany({
    where: accessibleClassWhere(classIds),
    select: {
      id: true,
      name: true,
      classId: true,
      gradeId: true,
    },
    orderBy: { name: "asc" },
  });
}

export async function getAllStudents() {
  const auth = await requireServerRole(["admin", "teacher", "student", "parent"]);
  if (!auth.authorized) return [];

  const studentIds = await getAccessibleStudentIds(auth);
  return await prisma.student.findMany({
    where: studentIds === null ? undefined : { id: { in: studentIds } },
    select: {
      id: true,
      name: true,
      ...(auth.role !== "teacher" ? { email: true } : {}),
      class: {
        select: {
          id: true,
          name: true,
        },
      },
    },
    orderBy: { name: "asc" },
  });
}

export async function getAllParentsForStudentForm() {
  const auth = await requireServerRole(["admin"]);
  if (!auth.authorized) return [];

  return prisma.parent.findMany({
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

export async function getAllLessons() {
    const auth = await requireServerRole(["admin", "teacher", "student", "parent"]);
    if (!auth.authorized) return { lessons: [], error: auth.error };

  try {
    const lessonIds = await getAccessibleLessonIds(auth);
    const lessons = await prisma.lesson.findMany({
      where: lessonIds === null ? undefined : { id: { in: lessonIds } },
      include: {
        subject: { select: { id: true, name: true } },
        class: { select: { id: true, name: true, classId: true } },
        teacher: { select: { id: true, name: true } },
      },
      orderBy: {
        startTime: "asc",
      },
    });
    return { lessons, error: null };
  } catch (error) {
    console.error("Failed to fetch lessons:", error);
    return { lessons: [], error: "Failed to fetch lessons. Please try again." };
  }
}

export async function getAllExams() {
    const auth = await requireServerRole(["admin", "teacher", "student", "parent"]);
    if (!auth.authorized) return { exams: [], error: auth.error };

  try {
    const lessonIds = await getAccessibleLessonIds(auth);
    const exams = await prisma.exam.findMany({
      where: lessonIds === null ? undefined : { lessonId: { in: lessonIds } },
      include: {
        lesson: {
          include: {
            subject: { select: { id: true, name: true } },
            class: { select: { id: true, name: true, classId: true } },
            teacher: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: {
        startTime: "asc",
      },
    });
    return { exams, error: null };
  } catch (error) {
    console.error("Failed to fetch exams:", error);
    return { exams: [], error: "Failed to fetch exams. Please try again." };
  }
}

/* export async function getClasses(props?: Record<string, boolean>) {
  try {
    const classes = await prisma.class.findMany({
      select: { id: true, name: true, ...(props ?? {}) },
      orderBy: {
        name: "asc",
      },
    });
    return { classes, error: null };
  } catch (error) {
    console.error("Failed to fetch classes:", error);
    return { classes: [], error: "Failed to fetch classes. Please try again." };
  }
}

export async function getTeachers(props?: Record<string, boolean>) {
  try {
    const teachers = await prisma.teacher.findMany({
      select: { id: true, name: true, ...(props ?? {}) },
      orderBy: {
        name: "asc",
      },
    });
    return { teachers, error: null };
  } catch (error) {
    console.error("Failed to fetch teachers:", error);
    return {
      teachers: [],
      error: "Failed to fetch teachers. Please try again.",
    };
  }
}

export async function getSubjects(props?: Record<string, boolean>) {
  try {
    const subjects = await prisma.subject.findMany({
      select: { id: true, name: true, ...(props ?? {}) },
      orderBy: {
        name: "asc",
      },
    });
    return { subjects, error: null };
  } catch (error) {
    console.error("Failed to fetch subjects:", error);
    return {
      subjects: [],
      error: "Failed to fetch subjects. Please try again.",
    };
  }
} */

// --- Lesson Actions ---
type CreateLessonInput = {
  name: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  subjectId: string;
  classId: string;
  teacherId: string;
};

export async function createLesson(input: CreateLessonInput) {
    const auth = await requireServerRole(["admin", "teacher"]);
    if (!auth.authorized) return { lesson: null, error: auth.error };

  try {
    const {
      name,
      dayOfWeek,
      startTime,
      endTime,
      subjectId,
      classId,
      teacherId,
    } = input;

    if (typeof name !== "string" || !name.trim()) {
      throw new CalendarValidationError("Lesson name is required.");
    }

    if (auth.role === "teacher") {
      if (teacherId !== auth.userId) {
        return { lesson: null, error: "You can only create lessons for yourself." };
      }
      const assignedSubject = await prisma.subject.findFirst({
        where: {
          id: subjectId,
          teachers: { some: { id: auth.userId } },
          classes: { some: { id: classId } },
        },
        select: { id: true },
      });
      if (!assignedSubject) {
        return {
          lesson: null,
          error: "You can only create lessons for your assigned subjects and classes.",
        };
      }
    }

    const day = parseCalendarDay(dayOfWeek);
    const startDate = parseCalendarTime(startTime, "Start time");
    const endDate = parseCalendarTime(endTime, "End time");
    validateLessonDuration(startDate, endDate);
    const lesson = await withCalendarWriteLock(async (transaction) => {
      await assertLessonReferences(transaction, classId, subjectId, teacherId);
      await assertLessonScheduleAvailable({
        transaction,
        day,
        startTime: startDate,
        endTime: endDate,
        classId,
        teacherId,
      });

      return transaction.lesson.create({
        data: {
          name: name.trim(),
          day,
          startTime: startDate,
          endTime: endDate,
          subjectId,
          classId,
          teacherId,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      });
    });
    revalidatePath("/schedule");
    return { lesson, error: null };
  } catch (error) {
    if (error instanceof CalendarValidationError) {
      return { lesson: null, error: error.message };
    }
    console.error("Failed to create lesson:", error);
    return {
      lesson: null,
      error: "Failed to create lesson. Please try again.",
    };
  }
}

export async function deleteLesson(id: string) {
    const auth = await requireServerRole(["admin", "teacher"]);
    if (!auth.authorized) return { success: false, error: auth.error };

  try {
    // Validate the ID format
    if (!id || id.trim() === "") {
      return {
        success: false,
        error: "Invalid lesson ID provided.",
      };
    }

    // First check if the lesson exists
    const existingLesson = await prisma.lesson.findUnique({
      where: { id },
      include: {
        exams: true,
        assignments: true,
        attendances: true,
      },
    });

    if (!existingLesson) {
      return {
        success: false,
        error: "Lesson not found.",
      };
    }
    if (!isLessonOwner(auth, existingLesson.teacherId)) {
      return { success: false, error: "You can only manage your own lessons." };
    }

    await prisma.exam.deleteMany({ where: { lessonId: id } });
    await prisma.assignment.deleteMany({ where: { lessonId: id } });
    await prisma.attendance.deleteMany({ where: { lessonId: id } });

    // If no related records, proceed with deletion
    await prisma.lesson.delete({
      where: { id },
    });

    revalidatePath("/schedule");
    return { success: true, error: null };
  } catch (error: any) {
    console.error("Failed to delete lesson:", error);

    if (error.code === "P2025") {
      return {
        success: false,
        error: "Lesson not found.",
      };
    }

    if (error.code === "P2023") {
      return {
        success: false,
        error: "Invalid lesson ID format.",
      };
    }

    if (error.code === "P2014") {
      return {
        success: false,
        error:
          "Cannot delete lesson. It has related records that must be deleted first.",
      };
    }

    return {
      success: false,
      error: "Failed to delete lesson. Please try again.",
    };
  }
}

export async function updateLesson(
  id: string,
  input: Partial<CreateLessonInput>
) {
    const auth = await requireServerRole(["admin", "teacher"]);
    if (!auth.authorized) return { lesson: null, error: auth.error };

  try {
    const {
      name,
      dayOfWeek,
      startTime,
      endTime,
      subjectId,
      classId,
      teacherId,
    } = input;

    const result = await withCalendarWriteLock(async (transaction) => {
      const existingLesson = await transaction.lesson.findUnique({
        where: { id },
        select: {
          teacherId: true,
          subjectId: true,
          classId: true,
          day: true,
          startTime: true,
          endTime: true,
        },
      });
      if (!existingLesson) {
        return { lesson: null, error: "Lesson not found." };
      }
      if (!isLessonOwner(auth, existingLesson.teacherId)) {
        return { lesson: null, error: "You can only manage your own lessons." };
      }
      if (auth.role === "teacher") {
        if (teacherId && teacherId !== auth.userId) {
          return {
            lesson: null,
            error: "You cannot reassign your lesson to another teacher.",
          };
        }
        const targetSubjectId = subjectId ?? existingLesson.subjectId;
        const targetClassId = classId ?? existingLesson.classId;
        if (subjectId || classId) {
          const assignedSubject = targetSubjectId
            ? await transaction.subject.findFirst({
                where: {
                  id: targetSubjectId,
                  teachers: { some: { id: auth.userId } },
                  classes: { some: { id: targetClassId } },
                },
                select: { id: true },
              })
            : null;
          if (!assignedSubject) {
            return {
              lesson: null,
              error: "You can only assign your lesson to your assigned subjects and classes.",
            };
          }
        }
      }

      const finalDay = dayOfWeek !== undefined
        ? parseCalendarDay(dayOfWeek)
        : existingLesson.day;
      const finalStartTime = startTime !== undefined
        ? parseCalendarTime(startTime, "Start time")
        : existingLesson.startTime;
      const finalEndTime = endTime !== undefined
        ? parseCalendarTime(endTime, "End time")
        : existingLesson.endTime;
      const finalClassId = classId ?? existingLesson.classId;
      const finalSubjectId = subjectId ?? existingLesson.subjectId;
      const finalTeacherId = teacherId ?? existingLesson.teacherId;

      if (!finalSubjectId) {
        throw new CalendarValidationError("Subject is required.");
      }

      validateLessonDuration(finalStartTime, finalEndTime);
      await assertLessonReferences(
        transaction,
        finalClassId,
        finalSubjectId,
        finalTeacherId
      );
      await assertLessonScheduleAvailable({
        transaction,
        day: finalDay,
        startTime: finalStartTime,
        endTime: finalEndTime,
        classId: finalClassId,
        teacherId: finalTeacherId,
        excludeLessonId: id,
      });

      const updateData: Prisma.LessonUncheckedUpdateInput = {
        day: finalDay,
        startTime: finalStartTime,
        endTime: finalEndTime,
        classId: finalClassId,
        subjectId: finalSubjectId,
        teacherId: finalTeacherId,
        updatedAt: new Date(),
      };
      if (name !== undefined) {
        if (typeof name !== "string" || !name.trim()) {
          throw new CalendarValidationError("Lesson name is required.");
        }
        updateData.name = name.trim();
      }

      const lesson = await transaction.lesson.update({
        where: auth.role === "teacher" ? { id, teacherId: auth.userId } : { id },
        data: updateData,
      });
      return { lesson, error: null };
    });

    if (result.lesson) revalidatePath("/schedule");
    return result;
  } catch (error) {
    if (error instanceof CalendarValidationError) {
      return { lesson: null, error: error.message };
    }
    console.error("Failed to update lesson:", error);
    if (getDatabaseErrorCode(error) === "P2025") {
      return {
        lesson: null,
        error: "Lesson ownership changed or the lesson no longer exists. Refresh and retry.",
      };
    }
    return {
      lesson: null,
      error: "Failed to update lesson. Please try again.",
    };
  }
}

// --- Teacher Actions ---
export type TeacherFormData = {
  username: string;
  email: string;
  password?: string;
  firstName: string;
  lastName: string;
  phone?: string;
  address?: string;
  bloodType: BloodType;
  birthday: string; // ISO date string
  sex: "male" | "female";
  img?: string; // Only string paths for images
};

async function handleImageUpload(file: File): Promise<string> {
  const bytes = Buffer.from(await file.arrayBuffer());
  const metadata = await sharp(bytes, { failOn: "error" }).metadata();
  if (!metadata.format || !["jpeg", "png", "webp"].includes(metadata.format)) {
    throw new Error("Unsupported image format");
  }

  const buffer = await sharp(bytes)
    .rotate()
    .resize({
      width: 2048,
      height: 2048,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 82 })
    .toBuffer();

  const fileName = `${randomUUID()}.webp`;
  const uploadsDir = join(process.cwd(), "public", "uploads");
  const path = join(uploadsDir, fileName);
  const fs = require("fs");
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  await writeFile(path, buffer);
  return `/uploads/${fileName}`;
}

async function uploadProfileImage(
  formData: FormData
): Promise<{ success: boolean; imagePath?: string; error?: string }> {
  const auth = await requireServerRole(["admin"]);
  if (!auth.authorized) return { success: false, error: auth.error };

  try {
    const file = formData.get("img") as File;
    if (!file || !(file instanceof File)) {
      return { success: false, error: "No file provided" };
    }
    if (!file.type.startsWith("image/")) {
      return { success: false, error: "Only image files are allowed" };
    }
    if (file.size > 5 * 1024 * 1024) {
      return {
        success: false,
        error: "File size too large. Maximum 5MB allowed",
      };
    }
    const imagePath = await handleImageUpload(file);
    return { success: true, imagePath };
  } catch (error) {
    console.error("Image upload error:", error);
    return { success: false, error: "Failed to upload image" };
  }
}

export async function uploadTeacherImage(formData: FormData) {
  return uploadProfileImage(formData);
}

export async function uploadStudentImage(formData: FormData) {
  return uploadProfileImage(formData);
}

export async function uploadParentImage(formData: FormData) {
  return uploadProfileImage(formData);
}

export async function createTeacher(formData: TeacherFormData) {
    const auth = await requireServerRole(["admin"]);
    if (!auth.authorized) return { success: false, error: auth.error };

  if (!bloodTypeSchema.safeParse(formData.bloodType).success) {
    return { success: false, error: "Select a valid blood type." };
  }

  try {
    const hashedPassword = await hashPassword(formData.password!);
    const fullName = `${formData.firstName} ${formData.lastName}`;
    const birthday = new Date(formData.birthday);
    const teacher = await prisma.teacher.create({
      data: {
        username: formData.username,
        password: hashedPassword,
        name: fullName,
        email: formData.email,
        phone: formData.phone,
        address: formData.address,
        img: formData.img,
        bloodType: formData.bloodType,
        birthday,
        sex: formData.sex.toUpperCase() as "MALE" | "FEMALE",
        approved: "PENDING",
      },
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        phone: true,
        address: true,
        img: true,
        birthday: true,
        sex: true,
        approved: true,
      },
    });
    revalidatePath("/list/teachers");
    return { success: true, data: teacher };
  } catch (error) {
    console.error("Error creating teacher:", error);
    if (error instanceof Error) {
      if (error.message.includes("username")) {
        return { success: false, error: "Username already exists" };
      }
      if (error.message.includes("email")) {
        return { success: false, error: "Email already exists" };
      }
      if (error.message.includes("phone")) {
        return { success: false, error: "Phone number already exists" };
      }
    }
    return { success: false, error: "Failed to create teacher" };
  }
}

export async function updateTeacher(id: string, formData: TeacherFormData) {
    const auth = await requireServerRole(["admin"]);
    if (!auth.authorized) return { success: false, error: auth.error };

  if (!bloodTypeSchema.safeParse(formData.bloodType).success) {
    return { success: false, error: "Select a valid blood type." };
  }

  try {
    const updateData: any = {
      username: formData.username,
      name: `${formData.firstName} ${formData.lastName}`,
      email: formData.email,
      phone: formData.phone,
      address: formData.address,
      bloodType: formData.bloodType,
      birthday: new Date(formData.birthday),
      sex: formData.sex.toUpperCase() as "MALE" | "FEMALE",
    };
    if (formData.img) {
      updateData.img = formData.img;
    }
    if (formData.password && formData.password.trim() !== "") {
      updateData.password = await hashPassword(formData.password);
    }
    const teacher = await prisma.teacher.update({
      where: { id },
      data: updateData,
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        phone: true,
        address: true,
        img: true,
        birthday: true,
        sex: true,
        approved: true,
      },
    });
    revalidatePath("/list/teachers");
    return { success: true, data: teacher };
  } catch (error) {
    console.error("Error updating teacher:", error);
    if (error instanceof Error) {
      if (error.message.includes("username")) {
        return { success: false, error: "Username already exists" };
      }
      if (error.message.includes("email")) {
        return { success: false, error: "Email already exists" };
      }
      if (error.message.includes("phone")) {
        return { success: false, error: "Phone number already exists" };
      }
    }
    return { success: false, error: "Failed to update teacher" };
  }
}

export async function getTeacherById(id: string) {
    const auth = await requireServerRole(["admin"]);
    if (!auth.authorized) return { success: false, error: auth.error };

  try {
    const teacher = await prisma.teacher.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        phone: true,
        address: true,
        img: true,
        bloodType: true,
        birthday: true,
        sex: true,
        subjects: {
          select: { id: true, name: true, code: true, subjectId: true },
        },
      },
    });
    if (!teacher) {
      return { success: false, error: "Teacher not found" };
    }
    const [firstName, ...lastNameParts] = teacher.name.split(" ");
    const formData = {
      ...teacher,
      firstName,
      lastName: lastNameParts.join(" "),
      birthday: teacher.birthday?.toISOString().split("T")[0] || "",
      sex: teacher.sex?.toLowerCase() as "male" | "female",
    };
    return { success: true, data: formData };
  } catch (error) {
    console.error("Error fetching teacher:", error);
    return { success: false, error: "Failed to fetch teacher" };
  }
}

export async function deleteTeacher(id: string) {
    const auth = await requireServerRole(["admin"]);
    if (!auth.authorized) return { success: false, error: auth.error };

  try {
    await prisma.teacher.delete({
      where: { id },
    });
    revalidatePath("/list/teachers");
    return { success: true };
  } catch (error) {
    console.error("Error deleting teacher:", error);
    return { success: false, error: "Failed to delete teacher" };
  }
}

// --- Subject Actions ---
export async function createSubject(
  name: string,
  code: string,
  subjectId: string,
  classIds: string[] | string,
  teacherIds: string[]
) {
    const auth = await requireServerRole(["admin"]);
    if (!auth.authorized) return { success: false, error: auth.error };

  try {
    const subject = await prisma.subject.create({
      data: {
        name,
        code,
        subjectId,
        teachers: {
          connect: teacherIds.map((id) => ({ id })),
        },
        classes: {
          connect: (Array.isArray(classIds) ? classIds : [classIds]).map(
            (id) => ({ id })
          ),
        },
      },
      include: {
        teachers: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        classes: {
          select: {
            id: true,
            name: true,
            classId: true,
            _count: {
              select: {
                students: true,
              },
            },
          },
        },
      },
    });

    revalidatePath("/list/subjects");
    return { success: true, data: subject };
  } catch (error) {
    console.error("Error creating subject:", error);
    if (error instanceof Error) {
      if (error.message.includes("code")) {
        return { success: false, error: "Subject code already exists" };
      }
      if (error.message.includes("subjectId")) {
        return { success: false, error: "Subject ID already exists" };
      }
    }
    return { success: false, error: "Failed to create subject" };
  }
}

export async function updateSubject(
  id: string,
  name: string,
  code: string,
  classIds: string[],
  teacherIds: string[]
) {
    const auth = await requireServerRole(["admin"]);
    if (!auth.authorized) return { success: false, error: auth.error };

  try {
    const subject = await prisma.subject.update({
      where: { id },
      data: {
        name,
        code,
        teachers: {
          set: teacherIds.map((id) => ({ id })),
        },
        classes: {
          set: classIds.map((id) => ({ id })),
        },
      },
      include: {
        teachers: true,
        classes: {
          include: {
            _count: {
              select: {
                students: true,
              },
            },
          },
        },
      },
    });

    revalidatePath("/list/subjects");
    return { success: true, data: subject };
  } catch (error) {
    console.error("Error updating subject:", error);
    return { success: false, error: "Failed to update subject" };
  }
}

export async function deleteSubject(id: string) {
    const auth = await requireServerRole(["admin"]);
    if (!auth.authorized) return { success: false, error: auth.error };

  try {
    await prisma.exam.deleteMany({
      where: { lesson: { subjectId: id } },
    });
    await prisma.assignment.deleteMany({
      where: { lesson: { subjectId: id } },
    });

    await prisma.attendance.deleteMany({
      where: { lesson: { subjectId: id } },
    });

    await prisma.lesson.deleteMany({
      where: { subjectId: id },
    });

    await prisma.subject.delete({
      where: { id },
    });
    revalidatePath("/list/subjects");
    return { success: true };
  } catch (error) {
    console.error("Error deleting subject:", error);
    return { success: false, error: "Failed to delete subject" };
  }
}

// --- Class Actions ---
export type CreateClassInput = {
  id?: string;
  name: string;
  gradeId: string;
  supervisorId: string;
  capacity: string | number;
  classId: string;
};
export async function createClass({
  name,
  gradeId,
  supervisorId,
  capacity,
  classId,
}: CreateClassInput) {
  try {
    const auth = await requireServerRole(["admin"]);
    if (!auth.authorized) return { success: false, error: auth.error };
    await prisma.class.create({
      data: {
        name,
        grade: { connect: { id: gradeId } },
        supervisor: { connect: { id: supervisorId } },
        capacity: Number(capacity),
        classId,
      },
    });
    revalidatePath("/list/classes");
    return { success: true };
  } catch (error) {
    console.error("Error creating class:", error);
    return { success: false, error: "Failed to create class" };
  }
}
export async function updateClass(
  id: string,
  name: string,
  gradeId: string,
  supervisorId: string,
  capacity: string,
  classId: string
) {
    const auth = await requireServerRole(["admin"]);
    if (!auth.authorized) return { success: false, error: auth.error };

  try {
    await prisma.class.update({
      where: { id },
      data: {
        name,
        grade: { connect: { id: gradeId } },
        supervisor: { connect: { id: supervisorId } },
        capacity: Number(capacity),
        classId,
      },
    });
    revalidatePath("/list/classes");
    return { success: true };
  } catch (error: any) {
    console.error("Error updating class:", error);
    return {
      success: false,
      error: error?.message || "Failed to update class",
    };
  }
}
export async function deleteClass(id: string) {
    const auth = await requireServerRole(["admin"]);
    if (!auth.authorized) return { success: false, error: auth.error };

  try {
    await prisma.exam.deleteMany({
      where: { lesson: { classId: id } },
    });
    await prisma.assignment.deleteMany({
      where: { lesson: { classId: id } },
    });
    await prisma.attendance.deleteMany({
      where: { lesson: { classId: id } },
    });
    await prisma.lesson.deleteMany({
      where: { classId: id },
    });
    await prisma.class.delete({
      where: { id },
    });
    revalidatePath("/list/classes");
    return { success: true };
  } catch (error) {
    console.error("Error deleting class:", error);
    return { success: false, error: "Failed to delete class" };
  }
}

// make all the deleted functions above available for import from this file
export type StudentFormData = {
  username: string;
  email: string;
  password?: string;
  firstName: string;
  lastName: string;
  phone: string;
  address: string;
  bloodType: BloodType;
  birthday: string;
  sex: "male" | "female";
  img?: string;
  classId: string;
  parentId: string;
};

export type ParentFormData = {
  username: string;
  email: string;
  password?: string;
  firstName: string;
  lastName: string;
  phone: string;
  address: string;
  img?: string;
};

function getDatabaseErrorCode(error: unknown): string | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    return error.code;
  }
  return undefined;
}

function getPersonName(firstName: string, lastName: string): string {
  return [firstName.trim(), lastName.trim()].filter(Boolean).join(" ");
}

async function getStudentRelations(classId: string, parentId: string) {
  const [selectedClass, selectedParent] = await Promise.all([
    classId
      ? prisma.class.findUnique({
          where: { id: classId },
          select: { id: true, gradeId: true },
        })
      : null,
    parentId
      ? prisma.parent.findUnique({
          where: { id: parentId },
          select: { id: true },
        })
      : null,
  ]);

  if (classId && !selectedClass) {
    return { error: "Selected class not found.", relations: null };
  }
  if (parentId && !selectedParent) {
    return { error: "Selected parent not found.", relations: null };
  }

  return {
    error: null,
    relations: {
      classId: selectedClass?.id ?? null,
      gradeId: selectedClass?.gradeId ?? null,
      parentId: selectedParent?.id ?? null,
    },
  };
}

async function loadStudentRelations(classId: string, parentId: string) {
  try {
    return await getStudentRelations(classId, parentId);
  } catch (error) {
    console.error("Error validating student relations:", error);
    return {
      error: "Could not verify the selected class and parent. Please try again.",
      relations: null,
    };
  }
}

export async function createStudent(formData: StudentFormData) {
  const auth = await requireServerRole(["admin"]);
  if (!auth.authorized) return { success: false, error: auth.error };

  if (!bloodTypeSchema.safeParse(formData.bloodType).success) {
    return { success: false, error: "Select a valid blood type." };
  }

  if (!formData.password || formData.password.length < 8) {
    return { success: false, error: "Password must be at least 8 characters." };
  }
  const birthDate = new Date(formData.birthday);
  if (Number.isNaN(birthDate.getTime())) {
    return { success: false, error: "A valid birthday is required." };
  }
  const studentRelations = await loadStudentRelations(
    formData.classId,
    formData.parentId
  );
  if (!studentRelations.relations) {
    return { success: false, error: studentRelations.error };
  }

  try {
    const student = await prisma.student.create({
      data: {
        username: formData.username.trim(),
        email: formData.email.trim(),
        password: await hashPassword(formData.password),
        name: getPersonName(formData.firstName, formData.lastName),
        phone: formData.phone || null,
        address: formData.address || null,
        bloodType: formData.bloodType || null,
        birthDate,
        sex: formData.sex.toUpperCase() as "MALE" | "FEMALE",
        img: formData.img || null,
        ...studentRelations.relations,
        approved: "PENDING",
      },
      select: { id: true, name: true, username: true, email: true },
    });
    revalidatePath("/list/students");
    return { success: true, data: student };
  } catch (error) {
    console.error("Error creating student:", error);
    if (getDatabaseErrorCode(error) === "P2002") {
      return { success: false, error: "Username or email is already in use." };
    }
    return { success: false, error: "Failed to create student." };
  }
}

export async function updateStudent(id: string, formData: StudentFormData) {
  const auth = await requireServerRole(["admin"]);
  if (!auth.authorized) return { success: false, error: auth.error };

  if (!bloodTypeSchema.safeParse(formData.bloodType).success) {
    return { success: false, error: "Select a valid blood type." };
  }

  const birthDate = new Date(formData.birthday);
  if (Number.isNaN(birthDate.getTime())) {
    return { success: false, error: "A valid birthday is required." };
  }
  if (formData.password && formData.password.length < 8) {
    return { success: false, error: "Password must be at least 8 characters." };
  }
  const studentRelations = await loadStudentRelations(
    formData.classId,
    formData.parentId
  );
  if (!studentRelations.relations) {
    return { success: false, error: studentRelations.error };
  }

  try {
    const student = await prisma.student.update({
      where: { id },
      data: {
        username: formData.username.trim(),
        email: formData.email.trim(),
        name: getPersonName(formData.firstName, formData.lastName),
        phone: formData.phone || null,
        address: formData.address || null,
        bloodType: formData.bloodType || null,
        birthDate,
        sex: formData.sex.toUpperCase() as "MALE" | "FEMALE",
        ...(formData.img ? { img: formData.img } : {}),
        ...studentRelations.relations,
        ...(formData.password ? { password: await hashPassword(formData.password) } : {}),
      },
      select: { id: true, name: true, username: true, email: true },
    });
    revalidatePath("/list/students");
    return { success: true, data: student };
  } catch (error) {
    console.error("Error updating student:", error);
    const code = getDatabaseErrorCode(error);
    if (code === "P2002") {
      return { success: false, error: "Username or email is already in use." };
    }
    if (code === "P2025") {
      return { success: false, error: "Student not found." };
    }
    return { success: false, error: "Failed to update student." };
  }
}

export async function createParent(formData: ParentFormData) {
  const auth = await requireServerRole(["admin"]);
  if (!auth.authorized) return { success: false, error: auth.error };

  if (!formData.password || formData.password.length < 8) {
    return { success: false, error: "Password must be at least 8 characters." };
  }

  try {
    const parent = await prisma.parent.create({
      data: {
        username: formData.username.trim(),
        email: formData.email.trim(),
        password: await hashPassword(formData.password),
        name: getPersonName(formData.firstName, formData.lastName),
        phone: formData.phone || null,
        address: formData.address || null,
        img: formData.img || null,
        approved: "PENDING",
      },
      select: { id: true, name: true, username: true, email: true },
    });
    revalidatePath("/list/parents");
    return { success: true, data: parent };
  } catch (error) {
    console.error("Error creating parent:", error);
    if (getDatabaseErrorCode(error) === "P2002") {
      return { success: false, error: "Username, email, or phone is already in use." };
    }
    return { success: false, error: "Failed to create parent." };
  }
}

export async function updateParent(id: string, formData: ParentFormData) {
  const auth = await requireServerRole(["admin"]);
  if (!auth.authorized) return { success: false, error: auth.error };

  if (formData.password && formData.password.length < 8) {
    return { success: false, error: "Password must be at least 8 characters." };
  }

  try {
    const parent = await prisma.parent.update({
      where: { id },
      data: {
        username: formData.username.trim(),
        email: formData.email.trim(),
        name: getPersonName(formData.firstName, formData.lastName),
        phone: formData.phone || null,
        address: formData.address || null,
        ...(formData.img ? { img: formData.img } : {}),
        ...(formData.password ? { password: await hashPassword(formData.password) } : {}),
      },
      select: { id: true, name: true, username: true, email: true },
    });
    revalidatePath("/list/parents");
    return { success: true, data: parent };
  } catch (error) {
    console.error("Error updating parent:", error);
    const code = getDatabaseErrorCode(error);
    if (code === "P2002") {
      return { success: false, error: "Username, email, or phone is already in use." };
    }
    if (code === "P2025") {
      return { success: false, error: "Parent not found." };
    }
    return { success: false, error: "Failed to update parent." };
  }
}

export async function deleteStudent(id: string) {
  try {
    const auth = await requireServerRole(["admin"]);
    if (!auth.authorized) return { success: false, error: auth.error };
    await prisma.student.delete({ where: { id } });
    revalidatePath("/list/students");
    return { success: true };
  } catch (error) {
    console.error("Error deleting student:", error);
    return { success: false, error: "Failed to delete student" };
  }
}
export async function deleteParent(id: string) {
  try {
    const auth = await requireServerRole(["admin"]);
    if (!auth.authorized) return { success: false, error: auth.error };
    await prisma.parent.delete({ where: { id } });
    revalidatePath("/list/parents");
    return { success: true };
  } catch (error) {
    console.error("Error deleting parent:", error);
    return { success: false, error: "Failed to delete parent" };
  }
}
export async function deleteMessage(id: string, folder: "inbox" | "sent") {
  const auth = await requireServerRole(["admin", "teacher", "student", "parent"]);
  if (!auth.authorized) return { success: false, error: auth.error };
  if (typeof id !== "string" || !id.trim()) {
    return { success: false, error: "Message ID is required." };
  }
  if (folder !== "inbox" && folder !== "sent") {
    return { success: false, error: "Invalid message folder." };
  }

  const role = messageRoleMap[auth.role];
  const updated = await prisma.message.updateMany({
    where: {
      id,
      ...(folder === "sent"
        ? {
            senderId: auth.userId,
            senderRole: role,
            senderDeleted: false,
          }
        : {
            recipientId: auth.userId,
            recipientRole: role,
            recipientDeleted: false,
          }),
    },
    data: folder === "sent" ? { senderDeleted: true } : { recipientDeleted: true },
  });
  if (updated.count === 0) {
    return { success: false, error: "Message not found or no longer available." };
  }

  revalidatePath("/list/messages");
  return { success: true };
}

export async function getMessageRecipients(): Promise<MessageRecipient[]> {
  const auth = await requireServerRole(["admin", "teacher"]);
  if (!auth.authorized) return [];

  const [admins, teachers, students, parents] = await Promise.all([
    prisma.admin.findMany({
      where: { id: { not: auth.userId }, approved: "ACCEPTED" },
      select: { id: true, name: true, email: true },
    }),
    prisma.teacher.findMany({
      where: { id: { not: auth.userId }, approved: "ACCEPTED" },
      select: { id: true, name: true, email: true },
    }),
    prisma.student.findMany({
      where: { id: { not: auth.userId }, approved: "ACCEPTED" },
      select: { id: true, name: true },
    }),
    prisma.parent.findMany({
      where: { id: { not: auth.userId }, approved: "ACCEPTED" },
      select: { id: true, name: true, email: true },
    }),
  ]);

  return [
    ...admins.map((user) => ({ ...user, role: "admin" as const })),
    ...teachers.map((user) => ({ ...user, role: "teacher" as const })),
    ...students.map((user) => ({ ...user, role: "student" as const })),
    ...parents.map((user) => ({ ...user, role: "parent" as const })),
  ].sort((a, b) => a.name.localeCompare(b.name) || a.role.localeCompare(b.role));
}

export async function sendMessage(input: {
  id: string;
  recipientId: string;
  recipientRole: string;
  subject: string;
  content: string;
}) {
  const auth = await requireServerRole(["admin", "teacher"]);
  if (!auth.authorized) return { success: false, error: auth.error };

  const parsed = sendMessageSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Enter a valid recipient, subject, and message." };
  }

  const expectedSubmission: MessageSubmissionMatch = {
    senderId: auth.userId,
    senderRole: messageRoleMap[auth.role],
    recipientId: parsed.data.recipientId,
    recipientRole: messageRoleMap[parsed.data.recipientRole],
    subject: parsed.data.subject,
    content: parsed.data.content,
  };
  const existingSubmission = await prisma.message.findUnique({
    where: { id: parsed.data.id },
    select: {
      senderId: true,
      senderRole: true,
      recipientId: true,
      recipientRole: true,
      subject: true,
      content: true,
    },
  });
  if (existingSubmission) {
    if (isMessageSubmissionRetry(existingSubmission, expectedSubmission)) {
      revalidatePath("/list/messages");
      return { success: true };
    }
    return { success: false, error: "Message submission ID is already in use." };
  }

  const sender = await getApprovedMessageUser(auth.role, auth.userId);
  if (!sender) {
    return { success: false, error: "Your account must be approved to send messages." };
  }

  const recipient = await getApprovedMessageUser(
    parsed.data.recipientRole,
    parsed.data.recipientId
  );
  if (!recipient) {
    return { success: false, error: "Recipient is not an approved account." };
  }

  try {
    await prisma.message.create({
      data: {
        id: parsed.data.id,
        senderId: expectedSubmission.senderId,
        senderRole: expectedSubmission.senderRole,
        senderName: sender.name,
        recipientId: expectedSubmission.recipientId,
        recipientRole: expectedSubmission.recipientRole,
        recipientName: recipient.name,
        subject: expectedSubmission.subject,
        content: expectedSubmission.content,
        readAt: null,
      },
    });
  } catch (error) {
    if (getDatabaseErrorCode(error) !== "P2002") throw error;

    const existing = await prisma.message.findUnique({
      where: { id: parsed.data.id },
      select: {
        senderId: true,
        senderRole: true,
        recipientId: true,
        recipientRole: true,
        subject: true,
        content: true,
      },
    });
    if (!isMessageSubmissionRetry(existing, expectedSubmission)) {
      return { success: false, error: "Message submission ID is already in use." };
    }
  }

  revalidatePath("/list/messages");
  return { success: true };
}

const MESSAGE_PAGE_SIZE = 100;

function messageCursorFilter(cursor?: MessageCursor): Prisma.MessageWhereInput {
  if (!cursor) return {};
  const createdAt = new Date(cursor.createdAt);
  if (
    !/^[a-f\d]{24}$/i.test(cursor.id) ||
    Number.isNaN(createdAt.getTime())
  ) {
    throw new Error("Invalid message pagination cursor.");
  }

  return {
    OR: [
      { createdAt: { lt: createdAt } },
      { createdAt, id: { lt: cursor.id } },
    ],
  };
}

function createMessagePage(messages: MessageItem[]): MessagePage {
  const hasMore = messages.length > MESSAGE_PAGE_SIZE;
  const currentPage = messages.slice(0, MESSAGE_PAGE_SIZE);
  const lastMessage = currentPage[currentPage.length - 1];
  return {
    messages: currentPage,
    hasMore,
    nextCursor: hasMore && lastMessage
      ? { id: lastMessage.id, createdAt: lastMessage.createdAt.toISOString() }
      : null,
  };
}

export async function getInboxMessages(cursor?: MessageCursor): Promise<MessagePage> {
  const auth = await requireServerRole(["admin", "teacher", "student", "parent"]);
  if (!auth.authorized) return { messages: [], nextCursor: null, hasMore: false };

  const messages = await prisma.message.findMany({
    where: {
      recipientId: auth.userId,
      recipientRole: messageRoleMap[auth.role],
      recipientDeleted: false,
      ...messageCursorFilter(cursor),
    },
    select: {
      id: true,
      senderId: true,
      senderRole: true,
      senderName: true,
      recipientId: true,
      recipientRole: true,
      recipientName: true,
      subject: true,
      content: true,
      createdAt: true,
      readAt: true,
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: MESSAGE_PAGE_SIZE + 1,
  });
  return createMessagePage(messages);
}

export async function getSentMessages(cursor?: MessageCursor): Promise<MessagePage> {
  const auth = await requireServerRole(["admin", "teacher", "student", "parent"]);
  if (!auth.authorized) return { messages: [], nextCursor: null, hasMore: false };

  const messages = await prisma.message.findMany({
    where: {
      senderId: auth.userId,
      senderRole: messageRoleMap[auth.role],
      senderDeleted: false,
      ...messageCursorFilter(cursor),
    },
    select: {
      id: true,
      senderId: true,
      senderRole: true,
      senderName: true,
      recipientId: true,
      recipientRole: true,
      recipientName: true,
      subject: true,
      content: true,
      createdAt: true,
      readAt: true,
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: MESSAGE_PAGE_SIZE + 1,
  });
  return createMessagePage(messages);
}

export async function markMessageAsRead(id: string) {
  const auth = await requireServerRole(["admin", "teacher", "student", "parent"]);
  if (!auth.authorized) return { success: false, error: auth.error };
  if (typeof id !== "string" || !id.trim()) {
    return { success: false, error: "Message ID is required." };
  }

  const where = {
    id,
    recipientId: auth.userId,
    recipientRole: messageRoleMap[auth.role],
    recipientDeleted: false,
  };
  const updated = await prisma.message.updateMany({
    where: {
      ...where,
      OR: [{ readAt: null }, { readAt: { isSet: false } }],
    },
    data: { readAt: new Date() },
  });

  if (updated.count === 0) {
    const existing = await prisma.message.findFirst({ where, select: { id: true } });
    if (!existing) {
      return { success: false, error: "Message not found or no longer available." };
    }
  }

  revalidatePath("/list/messages");
  return { success: true };
}

// --- Result Actions ---
type CreateResultInput = {
  score: number;
  maxScore: number;
  examId: string; // Made required since we focus on exams for Bangladesh system
  studentId: string;
};

export async function getAllResults() {
    const auth = await requireServerRole(["admin", "teacher", "student", "parent"]);
    if (!auth.authorized) return [];

  try {
    let where: Prisma.ResultWhereInput | undefined;
    if (auth.role !== "admin") {
      const studentIds = await getAccessibleStudentIds(auth);
      if (auth.role === "teacher") {
        const lessonIds = await getAccessibleLessonIds(auth);
        const [exams, assignments] = await Promise.all([
          prisma.exam.findMany({
            where: { lessonId: { in: lessonIds ?? [] } },
            select: { id: true },
          }),
          prisma.assignment.findMany({
            where: { lessonId: { in: lessonIds ?? [] } },
            select: { id: true },
          }),
        ]);
        where = {
          OR: [
            {
              studentId: { in: studentIds ?? [] },
              examId: { in: exams.map(({ id }) => id) },
            },
            {
              studentId: { in: studentIds ?? [] },
              assignmentId: { in: assignments.map(({ id }) => id) },
            },
          ],
        };
      } else {
        where = { studentId: { in: studentIds ?? [] } };
      }
    }

    const results = await prisma.result.findMany({
      where,
      include: {
        student: {
          select: {
            id: true,
            name: true,
            class: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
        exam: {
          include: {
            lesson: {
              include: {
                subject: { select: { id: true, name: true } },
                class: { select: { id: true, name: true, classId: true } },
              },
            },
          },
        },
        assignment: {
          include: {
            lesson: {
              include: {
                subject: { select: { id: true, name: true } },
                class: { select: { id: true, name: true, classId: true } },
              },
            },
          },
        },
      },
      orderBy: {
        id: "desc",
      },
    });
    return results;
  } catch (error) {
    console.error("Failed to fetch results:", error);
    return [];
  }
}

export async function createResult(input: CreateResultInput) {
    const auth = await requireServerRole(["admin", "teacher"]);
    if (!auth.authorized) return { result: null, error: auth.error };

  try {
    // Validate that examId is provided
    if (!input.examId) {
      return {
        result: null,
        error: "Exam must be selected.",
      };
    }

    // Validate score
    if (input.score < 0) {
      return {
        result: null,
        error: "Score cannot be negative.",
      };
    }

    if (input.score > input.maxScore) {
      return {
        result: null,
        error: "Score cannot exceed maximum score.",
      };
    }

    const outcome = await prisma.$transaction(async (tx) => {
      const student = await tx.student.findUnique({
        where: { id: input.studentId },
        select: { id: true, classId: true },
      });
      if (!student) {
        return { result: null, error: "Selected student not found." };
      }

      const exam = await tx.exam.findUnique({
        where: { id: input.examId },
        include: { lesson: { select: { teacherId: true, classId: true } } },
      });
      if (!exam) {
        return { result: null, error: "Selected exam not found." };
      }
      if (!isLessonOwner(auth, exam.lesson.teacherId)) {
        return {
          result: null,
          error: "You can only manage results for your own lessons.",
        };
      }
      if (!student.classId || student.classId !== exam.lesson.classId) {
        return {
          result: null,
          error: "The student must belong to the exam's class.",
        };
      }

      const existingResult = await tx.result.findFirst({
        where: { studentId: input.studentId, examId: input.examId },
        select: { id: true },
      });
      if (existingResult) {
        return {
          result: null,
          error: "Result already exists for this student and exam.",
        };
      }

      const lockedExam = await tx.exam.updateMany({
        where: { id: exam.id, lessonId: exam.lessonId },
        data: { resultVersion: { increment: 1 } },
      });
      if (lockedExam.count !== 1) {
        return {
          result: null,
          error: "The exam changed while saving. Refresh and retry.",
        };
      }

      const result = await tx.result.create({
        data: {
          score: input.score,
          maxScore: input.maxScore,
          studentId: input.studentId,
          examId: input.examId,
        },
        include: {
          student: {
            select: {
              id: true,
              name: true,
              class: {
                select: {
                  id: true,
                  name: true,
                },
              },
            },
          },
          exam: {
            include: {
              lesson: {
                include: {
                  subject: true,
                  class: true,
                },
              },
            },
          },
        },
      });
      return { result, error: null };
    });

    if (outcome.error) return outcome;
    revalidatePath("/list/results");
    return outcome;
  } catch (error) {
    console.error("Failed to create result:", error);
    if (getDatabaseErrorCode(error) === "P2034") {
      return {
        result: null,
        error: "The exam changed while saving. Refresh and retry.",
      };
    }
    return {
      result: null,
      error: "Failed to create result. Please try again.",
    };
  }
}

export async function updateResult(
  id: string,
  input: Partial<CreateResultInput>
) {
    const auth = await requireServerRole(["admin", "teacher"]);
    if (!auth.authorized) return { result: null, error: auth.error };

  try {
    // Validate the ID format
    if (!id || id.trim() === "") {
      return {
        result: null,
        error: "Invalid result ID provided.",
      };
    }

    // First check if the result exists
    const existingResult = await prisma.result.findUnique({
      where: { id },
      include: {
        student: { select: { classId: true } },
        exam: { include: { lesson: { select: { teacherId: true, classId: true } } } },
        assignment: {
          include: { lesson: { select: { teacherId: true, classId: true } } },
        },
      },
    });

    if (!existingResult) {
      return {
        result: null,
        error: "Result not found.",
      };
    }
    const existingLesson =
      existingResult.exam?.lesson ?? existingResult.assignment?.lesson;
    if (
      auth.role === "teacher" &&
      (!existingLesson ||
        (existingResult.exam &&
          !isLessonOwner(auth, existingResult.exam.lesson.teacherId)) ||
        (existingResult.assignment &&
          !isLessonOwner(auth, existingResult.assignment.lesson.teacherId)))
    ) {
      return {
        result: null,
        error: "You can only manage results for your own lessons.",
      };
    }

    const updateData: any = {};
    let targetLesson = existingLesson;
    let targetStudentClassId = existingResult.student?.classId ?? null;

    // Validate score if provided
    if (input.score !== undefined) {
      if (input.score < 0) {
        return {
          result: null,
          error: "Score cannot be negative.",
        };
      }
      updateData.score = input.score;
    }

    // Validate maxScore if provided
    if (input.maxScore !== undefined) {
      if (input.maxScore <= 0) {
        return {
          result: null,
          error: "Maximum score must be greater than zero.",
        };
      }
      updateData.maxScore = input.maxScore;
    }

    // Validate that score doesn't exceed maxScore
    const finalScore =
      input.score !== undefined ? input.score : existingResult.score;
    const finalMaxScore =
      input.maxScore !== undefined ? input.maxScore : existingResult.maxScore;

    if (finalScore > finalMaxScore) {
      return {
        result: null,
        error: "Score cannot exceed maximum score.",
      };
    }

    // Validate student if provided
    if (input.studentId) {
      const student = await prisma.student.findUnique({
        where: { id: input.studentId },
        select: { id: true, classId: true },
      });

      if (!student) {
        return {
          result: null,
          error: "Selected student not found.",
        };
      }
      updateData.studentId = input.studentId;
      targetStudentClassId = student.classId;
    }

    // Validate exam if provided
    if (input.examId) {
      const exam = await prisma.exam.findUnique({
        where: { id: input.examId },
        include: { lesson: { select: { teacherId: true, classId: true } } },
      });

      if (!exam) {
        return {
          result: null,
          error: "Selected exam not found.",
        };
      }
      if (!isLessonOwner(auth, exam.lesson.teacherId)) {
        return {
          result: null,
          error: "You can only move results to your own lessons.",
        };
      }
      updateData.examId = input.examId;
      targetLesson = exam.lesson;
    }
    const associationsUnchanged =
      (input.studentId === undefined ||
        input.studentId === existingResult.studentId) &&
      (input.examId === undefined || input.examId === existingResult.examId);
    if (
      targetLesson &&
      targetStudentClassId !== targetLesson.classId &&
      !associationsUnchanged
    ) {
      return {
        result: null,
        error: "The student must belong to the exam's class.",
      };
    }

    const result = await prisma.result.update({
      where: { id },
      data: updateData,
      include: {
        student: {
          select: {
            id: true,
            name: true,
            class: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
        exam: {
          include: {
            lesson: {
              include: {
                subject: true,
                class: true,
              },
            },
          },
        },
        assignment: {
          include: {
            lesson: {
              include: {
                subject: true,
                class: true,
              },
            },
          },
        },
      },
    });

    revalidatePath("/list/results");
    return {
      result,
      error: null,
    };
  } catch (error: any) {
    if (error.code === "P2025") {
      return {
        result: null,
        error: "Result not found.",
      };
    }

    if (error.code === "P2023") {
      return {
        result: null,
        error: "Invalid result ID format.",
      };
    }

    console.error("Failed to update result:", error);
    return {
      result: null,
      error: "Failed to update result. Please try again.",
    };
  }
}

export async function deleteResult(id: string) {
    const auth = await requireServerRole(["admin", "teacher"]);
    if (!auth.authorized) return { success: false, error: auth.error };

  try {
    // Validate the ID format
    if (!id || id.trim() === "") {
      return {
        success: false,
        error: "Invalid result ID provided.",
      };
    }

    // First check if the result exists
    const existingResult = await prisma.result.findUnique({
      where: { id },
      include: {
        exam: { include: { lesson: { select: { teacherId: true } } } },
        assignment: {
          include: { lesson: { select: { teacherId: true } } },
        },
      },
    });

    if (!existingResult) {
      return {
        success: false,
        error: "Result not found.",
      };
    }
    const ownsAllRelatedLessons =
      (!existingResult.exam ||
        isLessonOwner(auth, existingResult.exam.lesson.teacherId)) &&
      (!existingResult.assignment ||
        isLessonOwner(auth, existingResult.assignment.lesson.teacherId));
    if (
      auth.role === "teacher" &&
      (!ownsAllRelatedLessons ||
        (!existingResult.exam && !existingResult.assignment))
    ) {
      return {
        success: false,
        error: "You can only manage results for your own lessons.",
      };
    }

    // Delete the result
    await prisma.result.delete({
      where: { id },
    });

    revalidatePath("/list/results");
    return {
      success: true,
      error: null,
    };
  } catch (error: any) {
    if (error.code === "P2025") {
      return {
        success: false,
        error: "Result not found.",
      };
    }

    if (error.code === "P2023") {
      return {
        success: false,
        error: "Invalid result ID format.",
      };
    }

    console.error("Failed to delete result:", error);
    return {
      success: false,
      error: "Failed to delete result. Please try again.",
    };
  }
}

// --- Event Actions ---
type CreateEventInput = {
  title: string;
  description: string;
  startTime: string;
  endTime: string;
  classId?: string | null;
};

export async function getAllEvents() {
    const auth = await requireServerRole(["admin", "teacher", "student", "parent"]);
    if (!auth.authorized) return [];

  try {
    const classIds = await getAccessibleClassIds(auth);
    const events = await prisma.event.findMany({
      where:
        classIds === null
          ? undefined
          : { OR: [{ classId: null }, { classId: { in: classIds } }] },
      include: {
        class: {
          select: {
            id: true,
            name: true,
          },
        },
      },
      orderBy: {
        startTime: "asc",
      },
    });
    return events;
  } catch (error) {
    console.error("Failed to fetch events:", error);
    return [];
  }
}

export async function createEvent(input: CreateEventInput) {
    const auth = await requireServerRole(["admin"]);
    if (!auth.authorized) return { event: null, error: auth.error };

  try {
    const title = typeof input.title === "string" ? input.title.trim() : "";
    const description =
      typeof input.description === "string" ? input.description.trim() : "";
    if (!title) throw new CalendarValidationError("Event title is required.");
    if (!description) throw new CalendarValidationError("Event description is required.");
    if (
      input.classId !== undefined &&
      input.classId !== null &&
      (typeof input.classId !== "string" || !input.classId.trim())
    ) {
      throw new CalendarValidationError("Select a valid class.");
    }

    const startTime = parseCalendarDateTime(input.startTime, "Start time");
    const endTime = parseCalendarDateTime(input.endTime, "End time");
    if (startTime >= endTime) {
      throw new CalendarValidationError("Start time must be before end time.");
    }

    const event = await withCalendarWriteLock(async (transaction) => {
      if (input.classId) {
        const classExists = await transaction.class.findUnique({
          where: { id: input.classId },
        });
        if (!classExists) {
          throw new CalendarValidationError("Selected class not found.");
        }
      }

      await assertEventScheduleAvailable({
        transaction,
        classId: input.classId ?? null,
        startTime,
        endTime,
      });

      return transaction.event.create({
        data: {
          title,
          description,
          startTime,
          endTime,
          ...(input.classId && { classId: input.classId }),
        },
        include: {
          class: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      });
    });

    revalidatePath("/list/events");
    return {
      event,
      error: null,
    };
  } catch (error) {
    if (error instanceof CalendarValidationError) {
      return { event: null, error: error.message };
    }
    console.error("Failed to create event:", error);
    return {
      event: null,
      error: "Failed to create event. Please try again.",
    };
  }
}

export async function updateEvent(
  id: string,
  input: Partial<CreateEventInput>
) {
    const auth = await requireServerRole(["admin"]);
    if (!auth.authorized) return { event: null, error: auth.error };

  try {
    // Validate the ID format
    if (!id || id.trim() === "") {
      return {
        event: null,
        error: "Invalid event ID provided.",
      };
    }

    const result = await withCalendarWriteLock(async (transaction) => {
      const existingEvent = await transaction.event.findUnique({
        where: { id },
      });
      if (!existingEvent) {
        return { event: null, error: "Event not found." };
      }

      const updateData: Prisma.EventUncheckedUpdateInput = {};
      const finalStartTime = input.startTime !== undefined
        ? parseCalendarDateTime(input.startTime, "Start time")
        : existingEvent.startTime;
      const finalEndTime = input.endTime !== undefined
        ? parseCalendarDateTime(input.endTime, "End time")
        : existingEvent.endTime;

      if (finalStartTime >= finalEndTime) {
        throw new CalendarValidationError("Start time must be before end time.");
      }

      if (input.startTime !== undefined) updateData.startTime = finalStartTime;
      if (input.endTime !== undefined) updateData.endTime = finalEndTime;

      if (input.title !== undefined) {
        if (typeof input.title !== "string") {
          throw new CalendarValidationError("Event title is required.");
        }
        const title = input.title.trim();
        if (!title) {
          throw new CalendarValidationError("Event title is required.");
        }
        updateData.title = title;
      }
      if (input.description !== undefined) {
        if (typeof input.description !== "string") {
          throw new CalendarValidationError("Event description is required.");
        }
        const description = input.description.trim();
        if (!description) {
          throw new CalendarValidationError("Event description is required.");
        }
        updateData.description = description;
      }

      const finalClassId = input.classId !== undefined
        ? input.classId
        : existingEvent.classId;

      if (
        finalClassId !== null &&
        (typeof finalClassId !== "string" || !finalClassId.trim())
      ) {
        throw new CalendarValidationError("Select a valid class.");
      }

      if (finalClassId) {
        const classExists = await transaction.class.findUnique({
          where: { id: finalClassId },
        });
        if (!classExists) {
          throw new CalendarValidationError("Selected class not found.");
        }
      }

      if (input.classId !== undefined) updateData.classId = input.classId;

      await assertEventScheduleAvailable({
        transaction,
        eventId: id,
        classId: finalClassId,
        startTime: finalStartTime,
        endTime: finalEndTime,
      });

      const event = await transaction.event.update({
        where: { id },
        data: updateData,
        include: {
          class: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      });
      return { event, error: null };
    });

    if (result.event) revalidatePath("/list/events");
    return result;
  } catch (error: any) {
    if (error instanceof CalendarValidationError) {
      return { event: null, error: error.message };
    }
    if (error.code === "P2025") {
      return {
        event: null,
        error: "Event not found.",
      };
    }

    if (error.code === "P2023") {
      return {
        event: null,
        error: "Invalid event ID format.",
      };
    }

    console.error("Failed to update event:", error);
    return {
      event: null,
      error: "Failed to update event. Please try again.",
    };
  }
}

export async function deleteEvent(id: string) {
    const auth = await requireServerRole(["admin"]);
    if (!auth.authorized) return { success: false, error: auth.error };

  try {
    // Validate the ID format
    if (!id || id.trim() === "") {
      return {
        success: false,
        error: "Invalid event ID provided.",
      };
    }

    // First check if the event exists
    const existingEvent = await prisma.event.findUnique({
      where: { id },
    });

    if (!existingEvent) {
      return {
        success: false,
        error: "Event not found.",
      };
    }

    // Delete the event
    await prisma.event.delete({
      where: { id },
    });

    revalidatePath("/list/events");
    return {
      success: true,
      error: null,
    };
  } catch (error: any) {
    if (error.code === "P2025") {
      return {
        success: false,
        error: "Event not found.",
      };
    }

    if (error.code === "P2023") {
      return {
        success: false,
        error: "Invalid event ID format.",
      };
    }

    console.error("Failed to delete event:", error);
    return {
      success: false,
      error: "Failed to delete event. Please try again.",
    };
  }
}

// --- Announcement Actions ---
type CreateAnnouncementInput = {
  title: string;
  description: string;
  date: string;
  classId?: string;
};

export async function getAllAnnouncements() {
    const auth = await requireServerRole(["admin", "teacher", "student", "parent"]);
    if (!auth.authorized) return [];

  try {
    const classIds = await getAccessibleClassIds(auth);
    const announcements = await prisma.announcement.findMany({
      where:
        classIds === null
          ? undefined
          : { OR: [{ classId: null }, { classId: { in: classIds } }] },
      include: {
        class: {
          select: {
            id: true,
            name: true,
          },
        },
      },
      orderBy: {
        date: "desc",
      },
    });
    return announcements;
  } catch (error) {
    console.error("Failed to fetch announcements:", error);
    return [];
  }
}

export async function createAnnouncement(input: CreateAnnouncementInput) {
    const auth = await requireServerRole(["admin"]);
    if (!auth.authorized) return { announcement: null, error: auth.error };

  try {
    // Validate date
    const date = new Date(input.date);
    if (isNaN(date.getTime())) {
      return {
        announcement: null,
        error: "Invalid date format provided.",
      };
    }

    // Validate class if provided
    if (input.classId) {
      const classExists = await prisma.class.findUnique({
        where: { id: input.classId },
      });

      if (!classExists) {
        return {
          announcement: null,
          error: "Selected class not found.",
        };
      }
    }

    const announcement = await prisma.announcement.create({
      data: {
        title: input.title,
        description: input.description,
        date,
        ...(input.classId && { classId: input.classId }),
      },
      include: {
        class: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    revalidatePath("/list/announcements");
    return {
      announcement,
      error: null,
    };
  } catch (error) {
    console.error("Failed to create announcement:", error);
    return {
      announcement: null,
      error: "Failed to create announcement. Please try again.",
    };
  }
}

export async function updateAnnouncement(
  id: string,
  input: Partial<CreateAnnouncementInput>
) {
    const auth = await requireServerRole(["admin"]);
    if (!auth.authorized) return { announcement: null, error: auth.error };

  try {
    // Validate the ID format
    if (!id || id.trim() === "") {
      return {
        announcement: null,
        error: "Invalid announcement ID provided.",
      };
    }

    // First check if the announcement exists
    const existingAnnouncement = await prisma.announcement.findUnique({
      where: { id },
    });

    if (!existingAnnouncement) {
      return {
        announcement: null,
        error: "Announcement not found.",
      };
    }

    const updateData: any = {};

    // Validate and update date if provided
    if (input.date) {
      const date = new Date(input.date);
      if (isNaN(date.getTime())) {
        return {
          announcement: null,
          error: "Invalid date format.",
        };
      }
      updateData.date = date;
    }

    // Update other fields
    if (input.title) updateData.title = input.title;
    if (input.description !== undefined)
      updateData.description = input.description;

    // Validate class if provided
    if (input.classId) {
      const classExists = await prisma.class.findUnique({
        where: { id: input.classId },
      });

      if (!classExists) {
        return {
          announcement: null,
          error: "Selected class not found.",
        };
      }
      updateData.classId = input.classId;
    }

    const announcement = await prisma.announcement.update({
      where: { id },
      data: updateData,
      include: {
        class: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    revalidatePath("/list/announcements");
    return {
      announcement,
      error: null,
    };
  } catch (error: any) {
    if (error.code === "P2025") {
      return {
        announcement: null,
        error: "Announcement not found.",
      };
    }

    if (error.code === "P2023") {
      return {
        announcement: null,
        error: "Invalid announcement ID format.",
      };
    }

    console.error("Failed to update announcement:", error);
    return {
      announcement: null,
      error: "Failed to update announcement. Please try again.",
    };
  }
}

export async function deleteAnnouncement(id: string) {
    const auth = await requireServerRole(["admin"]);
    if (!auth.authorized) return { success: false, error: auth.error };

  try {
    // Validate the ID format
    if (!id || id.trim() === "") {
      return {
        success: false,
        error: "Invalid announcement ID provided.",
      };
    }

    // First check if the announcement exists
    const existingAnnouncement = await prisma.announcement.findUnique({
      where: { id },
    });

    if (!existingAnnouncement) {
      return {
        success: false,
        error: "Announcement not found.",
      };
    }

    // Delete the announcement
    await prisma.announcement.delete({
      where: { id },
    });

    revalidatePath("/list/announcements");
    return {
      success: true,
      error: null,
    };
  } catch (error: any) {
    if (error.code === "P2025") {
      return {
        success: false,
        error: "Announcement not found.",
      };
    }

    if (error.code === "P2023") {
      return {
        success: false,
        error: "Invalid announcement ID format.",
      };
    }

    console.error("Failed to delete announcement:", error);
    return {
      success: false,
      error: "Failed to delete announcement. Please try again.",
    };
  }
}

export async function getNotificationCounts() {
  const auth = await requireServerRole(["admin", "teacher", "student", "parent"]);
  if (!auth.authorized) return { announcements: 0, messages: 0 };

  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
  const classIds = await getAccessibleClassIds(auth);

  const [announcements, messages] = await Promise.all([
    prisma.announcement.count({
      where: {
        date: { gte: sevenDaysAgo },
        ...(classIds === null
          ? {}
          : { OR: [{ classId: null }, { classId: { in: classIds } }] }),
      },
    }),
    prisma.message.count({
      where: {
        recipientId: auth.userId,
        recipientRole: messageRoleMap[auth.role],
        recipientDeleted: false,
        OR: [{ readAt: null }, { readAt: { isSet: false } }],
      },
    }),
  ]);

  return { announcements, messages };
}

// --- Exam Actions ---
type CreateExamInput = {
  title: string;
  startTime: string;
  endTime: string;
  lessonId: string;
  examType: "MONTHLY" | "MIDTERM" | "FINAL" | "ASSIGNMENT";
};

export async function createExam(input: CreateExamInput) {
    const auth = await requireServerRole(["admin", "teacher"]);
    if (!auth.authorized) return { exam: null, error: auth.error };

  try {
    // Validate the lessonId exists
    if (!input.lessonId || input.lessonId.trim() === "") {
      return {
        exam: null,
        error: "Lesson selection is required.",
      };
    }

    const lesson = await prisma.lesson.findUnique({
      where: { id: input.lessonId },
      select: { id: true, teacherId: true },
    });

    if (!lesson) {
      return {
        exam: null,
        error: "The selected lesson does not exist.",
      };
    }
    if (!isLessonOwner(auth, lesson.teacherId)) {
      return {
        exam: null,
        error: "You can only manage exams for your own lessons.",
      };
    }

    const exam = await prisma.exam.create({
      data: {
        title: input.title,
        startTime: new Date(input.startTime),
        endTime: new Date(input.endTime),
        lessonId: input.lessonId,
        examType: input.examType,
      },
    });
    return { exam, error: null };
  } catch (error: any) {
    console.error("Failed to create exam:", error);

    // Handle foreign key constraint errors
    if (error.code === "P2003") {
      return {
        exam: null,
        error: "The selected lesson does not exist.",
      };
    }

    // Handle invalid ObjectId format
    if (error.code === "P2023") {
      return {
        exam: null,
        error: "Invalid lesson ID format.",
      };
    }

    return {
      exam: null,
      error: "Failed to create exam. Please try again.",
    };
  }
}

export async function updateExam(id: string, input: CreateExamInput) {
    const auth = await requireServerRole(["admin", "teacher"]);
    if (!auth.authorized) return { exam: null, error: auth.error };

  try {
    // Validate the ID format
    if (!id || id.trim() === "") {
      return {
        exam: null,
        error: "Invalid exam ID provided.",
      };
    }

    return await prisma.$transaction(async (tx) => {
      const existingExam = await tx.exam.findUnique({
        where: { id },
        include: { lesson: { select: { teacherId: true } } },
      });
      if (!existingExam) {
        return {
          exam: null,
          error: "Exam not found. It may have been deleted.",
        };
      }
      if (!isLessonOwner(auth, existingExam.lesson.teacherId)) {
        return {
          exam: null,
          error: "You can only manage exams for your own lessons.",
        };
      }

      const targetLesson = await tx.lesson.findUnique({
        where: { id: input.lessonId },
        select: { id: true, teacherId: true },
      });
      if (!targetLesson) {
        return { exam: null, error: "The selected lesson does not exist." };
      }
      if (!isLessonOwner(auth, targetLesson.teacherId)) {
        return { exam: null, error: "You can only move exams to your own lessons." };
      }
      if (input.lessonId !== existingExam.lessonId) {
        const resultCount = await tx.result.count({ where: { examId: id } });
        if (resultCount > 0) {
          return {
            exam: null,
            error: "An exam with recorded results cannot be moved to another lesson.",
          };
        }
      }

      const exam = await tx.exam.update({
        where: { id },
        data: {
          title: input.title,
          startTime: new Date(input.startTime),
          endTime: new Date(input.endTime),
          lessonId: input.lessonId,
          examType: input.examType,
        },
      });
      return { exam, error: null };
    });
  } catch (error: any) {
    console.error("Failed to update exam:", error);

    if (error.code === "P2034") {
      return {
        exam: null,
        error: "The exam changed while updating. Refresh and retry.",
      };
    }

    // Handle specific Prisma errors
    if (error.code === "P2025") {
      return {
        exam: null,
        error: "Exam not found. It may have been deleted.",
      };
    }

    // Handle invalid ObjectId format
    if (error.code === "P2023") {
      return {
        exam: null,
        error: "Invalid exam ID format.",
      };
    }

    // Handle foreign key constraint errors (invalid lessonId)
    if (error.code === "P2003") {
      return {
        exam: null,
        error: "The selected lesson does not exist.",
      };
    }

    return {
      exam: null,
      error: "Failed to update exam. Please try again.",
    };
  }
}

export async function deleteExam(id: string) {
    const auth = await requireServerRole(["admin", "teacher"]);
    if (!auth.authorized) return { success: false, error: auth.error };

  try {
    // Validate the ID format
    if (!id || id.trim() === "") {
      return {
        success: false,
        error: "Invalid exam ID provided.",
      };
    }

    // First check if the exam exists and has related records
    const existingExam = await prisma.exam.findUnique({
      where: { id },
      include: {
        results: true,
        lesson: { select: { teacherId: true } },
      },
    });

    if (!existingExam) {
      return {
        success: false,
        error: "Exam not found.",
      };
    }
    if (!isLessonOwner(auth, existingExam.lesson.teacherId)) {
      return {
        success: false,
        error: "You can only manage exams for your own lessons.",
      };
    }

    // Check for related results that would prevent deletion
    if (existingExam.results.length > 0) {
      return {
        success: false,
        error: `Cannot delete exam. It has ${existingExam.results.length} result record(s). Please delete these results first.`,
      };
    }

    // If no related records, proceed with deletion
    await prisma.exam.delete({
      where: { id },
    });

    // Revalidate the exam list page to update the UI
    revalidatePath("/list/exams");

    return { success: true, error: null };
  } catch (error: any) {
    console.error("Failed to delete exam:", error);

    // Handle specific Prisma errors
    if (error.code === "P2025") {
      return {
        success: false,
        error: "Exam not found. It may have already been deleted.",
      };
    }

    // Handle invalid ObjectId format (common with MongoDB)
    if (error.code === "P2023") {
      return {
        success: false,
        error: "Invalid exam ID format.",
      };
    }

    // Handle foreign key constraint violations
    if (error.code === "P2014") {
      return {
        success: false,
        error:
          "Cannot delete exam. It has related records that must be deleted first.",
      };
    }

    return {
      success: false,
      error: "Failed to delete exam. Please try again.",
    };
  }
}

// --- Assignment Actions ---
type CreateAssignmentInput = {
  title: string;
  startDate: string;
  dueDate: string;
  lessonId: string;
};

export async function getAllAssignments() {
    const auth = await requireServerRole(["admin", "teacher", "student", "parent"]);
    if (!auth.authorized) return [];

  try {
    const lessonIds = await getAccessibleLessonIds(auth);
    const assignments = await prisma.assignment.findMany({
      where: lessonIds === null ? undefined : { lessonId: { in: lessonIds } },
      include: {
        lesson: {
          include: {
            subject: { select: { id: true, name: true } },
            class: { select: { id: true, name: true, classId: true } },
            teacher: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: {
        dueDate: "asc",
      },
    });
    return assignments;
  } catch (error) {
    console.error("Failed to fetch assignments:", error);
    return [];
  }
}

export async function createAssignment(input: CreateAssignmentInput) {
    const auth = await requireServerRole(["admin", "teacher"]);
    if (!auth.authorized) return { assignment: null, error: auth.error };

  try {
    const startDate = new Date(input.startDate);
    const dueDate = new Date(input.dueDate);

    // Validate dates
    if (isNaN(startDate.getTime()) || isNaN(dueDate.getTime())) {
      return {
        assignment: null,
        error: "Invalid date format provided.",
      };
    }

    if (dueDate <= startDate) {
      return {
        assignment: null,
        error: "Due date must be after start date.",
      };
    }

    // Check if lesson exists
    const lesson = await prisma.lesson.findUnique({
      where: { id: input.lessonId },
      select: { id: true, teacherId: true },
    });

    if (!lesson) {
      return {
        assignment: null,
        error: "Selected lesson not found.",
      };
    }
    if (!isLessonOwner(auth, lesson.teacherId)) {
      return {
        assignment: null,
        error: "You can only manage assignments for your own lessons.",
      };
    }

    const assignment = await prisma.assignment.create({
      data: {
        title: input.title,
        startDate,
        dueDate,
        lessonId: input.lessonId,
      },
      include: {
        lesson: {
          include: {
            subject: { select: { id: true, name: true } },
            class: { select: { id: true, name: true, classId: true } },
            teacher: { select: { id: true, name: true } },
          },
        },
      },
    });

    return {
      assignment,
      error: null,
    };
  } catch (error) {
    console.error("Failed to create assignment:", error);
    return {
      assignment: null,
      error: "Failed to create assignment. Please try again.",
    };
  }
}

export async function updateAssignment(
  id: string,
  input: Partial<CreateAssignmentInput>
) {
    const auth = await requireServerRole(["admin", "teacher"]);
    if (!auth.authorized) return { assignment: null, error: auth.error };

  try {
    // Validate the ID format
    if (!id || id.trim() === "") {
      return {
        assignment: null,
        error: "Invalid assignment ID provided.",
      };
    }

    // First check if the assignment exists
    const existingAssignment = await prisma.assignment.findUnique({
      where: { id },
      include: { lesson: { select: { teacherId: true } } },
    });

    if (!existingAssignment) {
      return {
        assignment: null,
        error: "Assignment not found.",
      };
    }
    if (!isLessonOwner(auth, existingAssignment.lesson.teacherId)) {
      return {
        assignment: null,
        error: "You can only manage assignments for your own lessons.",
      };
    }

    const updateData: any = {};

    if (input.title) updateData.title = input.title;
    if (input.startDate) {
      const startDate = new Date(input.startDate);
      if (isNaN(startDate.getTime())) {
        return {
          assignment: null,
          error: "Invalid start date format.",
        };
      }
      updateData.startDate = startDate;
    }
    if (input.dueDate) {
      const dueDate = new Date(input.dueDate);
      if (isNaN(dueDate.getTime())) {
        return {
          assignment: null,
          error: "Invalid due date format.",
        };
      }
      updateData.dueDate = dueDate;
    }
    if (input.lessonId) {
      // Check if lesson exists
      const lesson = await prisma.lesson.findUnique({
        where: { id: input.lessonId },
        select: { id: true, teacherId: true },
      });

      if (!lesson) {
        return {
          assignment: null,
          error: "Selected lesson not found.",
        };
      }
      if (!isLessonOwner(auth, lesson.teacherId)) {
        return {
          assignment: null,
          error: "You can only move assignments to your own lessons.",
        };
      }
      updateData.lessonId = input.lessonId;
    }

    // Validate dates if both are provided
    if (updateData.startDate && updateData.dueDate) {
      if (updateData.dueDate <= updateData.startDate) {
        return {
          assignment: null,
          error: "Due date must be after start date.",
        };
      }
    }

    const assignment = await prisma.assignment.update({
      where: { id },
      data: updateData,
      include: {
        lesson: {
          include: {
            subject: { select: { id: true, name: true } },
            class: { select: { id: true, name: true, classId: true } },
            teacher: { select: { id: true, name: true } },
          },
        },
      },
    });

    return {
      assignment,
      error: null,
    };
  } catch (error: any) {
    if (error.code === "P2025") {
      return {
        assignment: null,
        error: "Assignment not found.",
      };
    }

    if (error.code === "P2023") {
      return {
        assignment: null,
        error: "Invalid assignment ID format.",
      };
    }

    console.error("Failed to update assignment:", error);
    return {
      assignment: null,
      error: "Failed to update assignment. Please try again.",
    };
  }
}

export async function deleteAssignment(id: string) {
    const auth = await requireServerRole(["admin", "teacher"]);
    if (!auth.authorized) return { success: false, error: auth.error };

  try {
    // Validate the ID format
    if (!id || id.trim() === "") {
      return {
        success: false,
        error: "Invalid assignment ID provided.",
      };
    }

    // First check if the assignment exists and has related records
    const existingAssignment = await prisma.assignment.findUnique({
      where: { id },
      include: {
        results: true,
        lesson: { select: { teacherId: true } },
      },
    });

    if (!existingAssignment) {
      return {
        success: false,
        error: "Assignment not found.",
      };
    }
    if (!isLessonOwner(auth, existingAssignment.lesson.teacherId)) {
      return {
        success: false,
        error: "You can only manage assignments for your own lessons.",
      };
    }

    // Check for related results that would prevent deletion
    if (existingAssignment.results.length > 0) {
      return {
        success: false,
        error: `Cannot delete assignment. It has ${existingAssignment.results.length} result record(s). Please delete these results first.`,
      };
    }

    // If no related records, proceed with deletion
    await prisma.assignment.delete({
      where: { id },
    });

    return {
      success: true,
      error: null,
    };
  } catch (error: any) {
    if (error.code === "P2025") {
      return {
        success: false,
        error: "Assignment not found.",
      };
    }

    if (error.code === "P2023") {
      return {
        success: false,
        error: "Invalid assignment ID format.",
      };
    }

    if (error.code === "P2014") {
      return {
        success: false,
        error:
          "Cannot delete assignment. It has related records that must be deleted first.",
      };
    }

    return {
      success: false,
      error: "Failed to delete assignment. Please try again.",
    };
  }
}

// --- Attendance Actions ---
type CreateAttendanceInput = {
  date: string;
  present: boolean;
  studentId: string;
  lessonId: string;
};

export async function getAllAttendances() {
    const auth = await requireServerRole(["admin", "teacher", "student", "parent"]);
    if (!auth.authorized) return [];

  try {
    let where: Prisma.AttendanceWhereInput | undefined;
    if (auth.role !== "admin") {
      const [studentIds, lessonIds] = await Promise.all([
        getAccessibleStudentIds(auth),
        getAccessibleLessonIds(auth),
      ]);
      where = {
        studentId: { in: studentIds ?? [] },
        ...(auth.role === "teacher"
          ? { lessonId: { in: lessonIds ?? [] } }
          : {}),
      };
    }

    const attendances = await prisma.attendance.findMany({
      where,
      include: {
        student: {
          select: {
            id: true,
            name: true,
            class: { select: { id: true, name: true } },
          },
        },
        lesson: {
          include: {
            subject: { select: { id: true, name: true } },
            class: { select: { id: true, name: true, classId: true } },
            teacher: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: {
        date: "desc",
      },
    });
    return attendances;
  } catch (error) {
    console.error("Failed to fetch attendances:", error);
    return [];
  }
}

export async function createAttendance(input: CreateAttendanceInput) {
    const auth = await requireServerRole(["admin", "teacher"]);
    if (!auth.authorized) return { attendance: null, error: auth.error };

  try {
    const date = new Date(input.date);

    // Validate date
    if (isNaN(date.getTime())) {
      return {
        attendance: null,
        error: "Invalid date format provided.",
      };
    }

    // Check if student exists
    const student = await prisma.student.findUnique({
      where: { id: input.studentId },
      select: { id: true, classId: true },
    });

    if (!student) {
      return {
        attendance: null,
        error: "Selected student not found.",
      };
    }

    if (!student.classId) {
      return {
        attendance: null,
        error: "Selected student is not assigned to any class.",
      };
    }

    // Check if lesson exists
    const lesson = await prisma.lesson.findUnique({
      where: { id: input.lessonId },
      select: { id: true, teacherId: true, classId: true },
    });

    if (!lesson) {
      return {
        attendance: null,
        error: "Selected lesson not found.",
      };
    }
    if (!isLessonOwner(auth, lesson.teacherId)) {
      return {
        attendance: null,
        error: "You can only manage attendance for your own lessons.",
      };
    }
    if (student.classId !== lesson.classId) {
      return {
        attendance: null,
        error: "The student must belong to the lesson's class.",
      };
    }

    // Check if attendance already exists for this student and lesson on this date
    const existingAttendance = await prisma.attendance.findFirst({
      where: {
        studentId: input.studentId,
        lessonId: input.lessonId,
        date: {
          gte: new Date(date.getFullYear(), date.getMonth(), date.getDate()),
          lt: new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1),
        },
      },
    });

    if (existingAttendance) {
      return {
        attendance: null,
        error:
          "Attendance already recorded for this student and lesson on this date.",
      };
    }

    const attendance = await prisma.attendance.create({
      data: {
        date,
        present: input.present,
        studentId: input.studentId,
        lessonId: input.lessonId,
      },
      include: {
        student: {
          select: {
            id: true,
            name: true,
            class: { select: { id: true, name: true } },
          },
        },
        lesson: {
          include: {
            subject: { select: { id: true, name: true } },
            class: { select: { id: true, name: true, classId: true } },
            teacher: { select: { id: true, name: true } },
          },
        },
      },
    });

    revalidatePath("/list/attendance");
    return {
      attendance,
      error: null,
    };
  } catch (error) {
    console.error("Failed to create attendance:", error);
    return {
      attendance: null,
      error: "Failed to create attendance. Please try again.",
    };
  }
}

export async function updateAttendance(
  id: string,
  input: Partial<CreateAttendanceInput>
) {
    const auth = await requireServerRole(["admin", "teacher"]);
    if (!auth.authorized) return { attendance: null, error: auth.error };

  try {
    // Validate the ID format
    if (!id || id.trim() === "") {
      return {
        attendance: null,
        error: "Invalid attendance ID provided.",
      };
    }

    // First check if the attendance exists
    const existingAttendance = await prisma.attendance.findUnique({
      where: { id },
      include: {
        lesson: { select: { teacherId: true, classId: true } },
      },
    });

    if (!existingAttendance) {
      return {
        attendance: null,
        error: "Attendance record not found.",
      };
    }
    if (!isLessonOwner(auth, existingAttendance.lesson.teacherId)) {
      return {
        attendance: null,
        error: "You can only manage attendance for your own lessons.",
      };
    }

    const updateData: any = {};
    let targetLesson = existingAttendance.lesson;
    let targetStudent: { classId: string | null } | null = null;

    if (input.date) {
      const date = new Date(input.date);
      if (isNaN(date.getTime())) {
        return {
          attendance: null,
          error: "Invalid date format.",
        };
      }
      updateData.date = date;
    }
    if (input.present !== undefined) updateData.present = input.present;
    if (input.studentId) {
      // Check if student exists
      targetStudent = await prisma.student.findUnique({
        where: { id: input.studentId },
        select: { id: true, classId: true },
      });

      if (!targetStudent) {
        return {
          attendance: null,
          error: "Selected student not found.",
        };
      }

      if (!targetStudent.classId) {
        return {
          attendance: null,
          error: "Selected student is not assigned to any class.",
        };
      }
      updateData.studentId = input.studentId;
    }
    if (input.lessonId) {
      // Check if lesson exists
      const lesson = await prisma.lesson.findUnique({
        where: { id: input.lessonId },
        select: { id: true, teacherId: true, classId: true },
      });

      if (!lesson) {
        return {
          attendance: null,
          error: "Selected lesson not found.",
        };
      }
      if (!isLessonOwner(auth, lesson.teacherId)) {
        return {
          attendance: null,
          error: "You can only move attendance to your own lessons.",
        };
      }
      updateData.lessonId = input.lessonId;
      targetLesson = lesson;
    }
    if (!input.studentId) {
      targetStudent = await prisma.student.findUnique({
        where: { id: existingAttendance.studentId },
        select: { classId: true },
      });
    }
    const attendanceAssociationChanged =
      Boolean(input.studentId && input.studentId !== existingAttendance.studentId) ||
      Boolean(input.lessonId && input.lessonId !== existingAttendance.lessonId);
    if (
      attendanceAssociationChanged &&
      (!targetStudent?.classId || targetStudent.classId !== targetLesson.classId)
    ) {
      return {
        attendance: null,
        error: "The student must belong to the lesson's class.",
      };
    }

    const attendance = await prisma.attendance.update({
      where: { id },
      data: updateData,
      include: {
        student: {
          select: {
            id: true,
            name: true,
            class: { select: { id: true, name: true } },
          },
        },
        lesson: {
          include: {
            subject: { select: { id: true, name: true } },
            class: { select: { id: true, name: true, classId: true } },
            teacher: { select: { id: true, name: true } },
          },
        },
      },
    });

    revalidatePath("/list/attendance");
    return {
      attendance,
      error: null,
    };
  } catch (error: any) {
    if (error.code === "P2025") {
      return {
        attendance: null,
        error: "Attendance record not found.",
      };
    }

    if (error.code === "P2023") {
      return {
        attendance: null,
        error: "Invalid attendance ID format.",
      };
    }

    console.error("Failed to update attendance:", error);
    return {
      attendance: null,
      error: "Failed to update attendance. Please try again.",
    };
  }
}

export async function deleteAttendance(id: string) {
    const auth = await requireServerRole(["admin", "teacher"]);
    if (!auth.authorized) return { success: false, error: auth.error };

  try {
    // Validate the ID format
    if (!id || id.trim() === "") {
      return {
        success: false,
        error: "Invalid attendance ID provided.",
      };
    }

    // First check if the attendance exists
    const existingAttendance = await prisma.attendance.findUnique({
      where: { id },
      include: { lesson: { select: { teacherId: true } } },
    });

    if (!existingAttendance) {
      return {
        success: false,
        error: "Attendance record not found.",
      };
    }
    if (!isLessonOwner(auth, existingAttendance.lesson.teacherId)) {
      return {
        success: false,
        error: "You can only manage attendance for your own lessons.",
      };
    }

    // Delete the attendance
    await prisma.attendance.delete({
      where: { id },
    });

    revalidatePath("/list/attendance");
    return {
      success: true,
      error: null,
    };
  } catch (error: any) {
    if (error.code === "P2025") {
      return {
        success: false,
        error: "Attendance record not found.",
      };
    }

    if (error.code === "P2023") {
      return {
        success: false,
        error: "Invalid attendance ID format.",
      };
    }

    return {
      success: false,
      error: "Failed to delete attendance. Please try again.",
    };
  }
}

// --- User Settings Actions ---
export async function updateUserProfile(data: {
  userId: string;
  role: string;
  name: string;
  username: string;
  email: string;
  phone?: string;
  address?: string;
  img?: string;
}) {
  try {
    const auth = await requireServerRole(["admin", "teacher", "student", "parent"]);
    if (!auth.authorized) return { success: false, error: auth.error };
    if (auth.role !== "admin" && auth.userId !== data.userId) {
      return { success: false, error: "Forbidden: You can only update your own profile." };
    }
    const { userId, role, name, username, email, phone, address, img } = data;
    let updatedUser: any = null;

    if (role === "admin") {
      updatedUser = await prisma.admin.update({
        where: { id: userId },
        data: { name, username, email, phone: phone || null },
      });
    } else if (role === "teacher") {
      updatedUser = await prisma.teacher.update({
        where: { id: userId },
        data: { name, username, email, phone: phone || null, address: address || null, ...(img ? { img } : {}) },
      });
    } else if (role === "student") {
      updatedUser = await prisma.student.update({
        where: { id: userId },
        data: { name, username, email, phone: phone || null, address: address || null, ...(img ? { img } : {}) },
      });
    } else if (role === "parent") {
      updatedUser = await prisma.parent.update({
        where: { id: userId },
        data: { name, username, email, phone: phone || null, address: address || null, ...(img ? { img } : {}) },
      });
    } else {
      return { success: false, error: "Unknown user role" };
    }

    revalidatePath("/list/settings");
    return { success: true, data: updatedUser };
  } catch (error: any) {
    console.error("Error updating user profile:", error);
    if (error?.code === "P2002") {
      return { success: false, error: "Username or Email already in use." };
    }
    return { success: false, error: error?.message || "Failed to update profile" };
  }
}

export async function changeUserPassword(data: {
  currentPassword: string;
  newPassword: string;
}) {
  try {
    const auth = await requireServerRole(["admin", "teacher", "student", "parent"]);
    if (!auth.authorized) return { success: false, error: auth.error };

    const parsed = changePasswordSchema.safeParse(data);
    if (!parsed.success) {
      return {
        success: false,
        error: "Enter your current password and a new password of at least 8 characters.",
      };
    }

    let storedPassword: string | null = null;
    switch (auth.role) {
      case "admin":
        storedPassword = (await prisma.admin.findUnique({
          where: { id: auth.userId },
          select: { password: true },
        }))?.password ?? null;
        break;
      case "teacher":
        storedPassword = (await prisma.teacher.findUnique({
          where: { id: auth.userId },
          select: { password: true },
        }))?.password ?? null;
        break;
      case "student":
        storedPassword = (await prisma.student.findUnique({
          where: { id: auth.userId },
          select: { password: true },
        }))?.password ?? null;
        break;
      case "parent":
        storedPassword = (await prisma.parent.findUnique({
          where: { id: auth.userId },
          select: { password: true },
        }))?.password ?? null;
        break;
    }

    if (!storedPassword) {
      return { success: false, error: "Account not found." };
    }
    if (!(await verifyPassword(parsed.data.currentPassword, storedPassword))) {
      return { success: false, error: "Current password is incorrect." };
    }
    if (parsed.data.currentPassword === parsed.data.newPassword) {
      return {
        success: false,
        error: "New password must be different from your current password.",
      };
    }

    const password = await hashPassword(parsed.data.newPassword);
    let updated = false;
    switch (auth.role) {
      case "admin": {
        const result = await prisma.admin.updateMany({
          where: { id: auth.userId, password: storedPassword },
          data: { password },
        });
        updated = result.count === 1;
        break;
      }
      case "teacher": {
        const result = await prisma.teacher.updateMany({
          where: { id: auth.userId, password: storedPassword },
          data: { password },
        });
        updated = result.count === 1;
        break;
      }
      case "student": {
        const result = await prisma.student.updateMany({
          where: { id: auth.userId, password: storedPassword },
          data: { password },
        });
        updated = result.count === 1;
        break;
      }
      case "parent": {
        const result = await prisma.parent.updateMany({
          where: { id: auth.userId, password: storedPassword },
          data: { password },
        });
        updated = result.count === 1;
        break;
      }
    }

    if (!updated) {
      return {
        success: false,
        error: "Your password changed during this request. Enter your current password again.",
      };
    }

    revalidatePath("/list/settings");
    return { success: true };
  } catch (error) {
    console.error("Error changing password:", error);
    return { success: false, error: "Failed to change password. Please try again." };
  }
}

