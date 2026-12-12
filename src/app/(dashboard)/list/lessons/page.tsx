import FormModel from "@/components/FormModal";
import Pagination from "@/components/Pagination";
import Table from "@/components/Table";
import TableSearch from "@/components/TableSearch";
<<<<<<< HEAD
import { requireServerRole } from "@/lib/access-control";
import { notFound } from "next/navigation";
=======
import { getSessionData } from "@/lib/session-utils";
>>>>>>> 95b0d953a37b45b1a96d6ad1670510fbcfb72fed
import prisma from "../../../../../prisma";
import { ITEM_PER_PAGE } from "@/lib/setting";
import { Prisma, Lesson, Subject, Class, Teacher, Day } from "@prisma/client";
import { FilterPopover } from "@/components/filter";
import SortButton from "@/components/SortButton";

type LessonList = Lesson & { subject: Subject | null } & { class: Class } & {
  teacher: Teacher;
};

const LessonListPage = async ({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | undefined }>;
}) => {
  const resolvedSearchParams = await searchParams;
  const auth = await requireServerRole(["admin", "teacher", "student", "parent"]);
  if (!auth.authorized) notFound();
  const role = auth.role;
  const userId = auth.userId;

  // Define columns based on user role
  const columns = [
    {
      header: "Lesson Info",
      accessor: "info",
    },
    {
      header: "Subject",
      accessor: "subject",
      className: "hidden md:table-cell",
    },
    {
      header: "Class",
      accessor: "class",
      className: "hidden lg:table-cell",
    },
    {
      header: "Teacher",
      accessor: "teacher",
      className: "hidden lg:table-cell",
    },
    {
      header: "Schedule",
      accessor: "schedule",
      className: "hidden xl:table-cell",
    },
    ...(role === "admin"
      ? [
        {
          header: "Actions",
          accessor: "action",
        },
      ]
      : []),
  ];

  const renderRow = (item: LessonList) => (
    <tr
      key={item.id}
      className="border-b border-gray-200 text-sm even:bg-slate-50 hover:bg-aamPurpleLight"
    >
      <td className="flex items-center gap-4 p-4">
        <div className="flex flex-col">
          <h3 className="font-semibold">{item.name}</h3>
          <p className="text-xs text-gray-500 md:hidden">
            {item.subject?.name} • {item.class.name}
          </p>
          <p className="text-xs text-gray-500 lg:hidden">
            Teacher: {item.teacher.name}
          </p>
          <p className="text-xs text-gray-500 xl:hidden">
            {item.day} •{" "}
            {new Date(item.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} -{" "}
            {new Date(item.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </p>
        </div>
      </td>
      <td className="hidden md:table-cell">
        <div className="flex flex-col">
          <span className="font-medium">{item.subject?.name}</span>
        </div>
      </td>
      <td className="hidden lg:table-cell">
        <div className="flex flex-col">
          <span className="font-medium">{item.class.name}</span>
        </div>
      </td>
      <td className="hidden lg:table-cell">
        <div className="flex flex-col">
          <span className="font-medium">{item.teacher.name}</span>
        </div>
      </td>
      <td className="hidden xl:table-cell">
        <div className="flex flex-col text-xs">
          <span className="font-medium">
            {item.day}
          </span>
          <span className="text-gray-500">
            {new Date(item.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} -{" "}
            {new Date(item.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
        </div>
      </td>
      <td>
        <div className="flex items-center gap-2">
          {role === "admin" && (
            <>
              <FormModel table="lesson" type="update" data={item} />
              <FormModel table="lesson" type="delete" id={item.id.toString()} />
            </>
          )}
        </div>
      </td>
    </tr>
  );

  const { page, ...queryParams } = resolvedSearchParams;
  const p = page ? parseInt(page) : 1;
<<<<<<< HEAD
  const andFilters: Prisma.LessonWhereInput[] = [];
  const query: Prisma.LessonWhereInput = { AND: andFilters };
=======
  const query: Prisma.LessonWhereInput = {};
>>>>>>> 95b0d953a37b45b1a96d6ad1670510fbcfb72fed
  const filterGroups = [
    {
      title: "Day",
      key: "day",
      options: Object.values(Day).map((day) => ({
        label: day.charAt(0) + day.slice(1).toLowerCase(),
        value: day,
      })),
    },
  ];

  // Apply role-based filtering
  if (role === "student") {
    // Students should only see lessons for their class
    const student = await prisma.student.findUnique({
      where: { id: userId || "" },
      select: { classId: true },
    });
    if (student?.classId) {
      andFilters.push({ classId: student.classId });
    } else {
      andFilters.push({ id: { equals: "__NO_ACCESS__" } });
    }
  } else if (role === "parent") {
    // Parents should only see lessons for their children's classes
    const parent = await prisma.parent.findUnique({
      where: { id: userId || "" },
      include: { students: { select: { classId: true } } },
    });
    if (parent?.students.length) {
      const classIds = parent.students.map(s => s.classId).filter(Boolean) as string[];
      if (classIds.length > 0) {
        andFilters.push({ classId: { in: classIds } });
      } else {
        andFilters.push({ id: { equals: "__NO_ACCESS__" } });
      }
    } else {
      andFilters.push({ id: { equals: "__NO_ACCESS__" } });
    }
  }

  for (const [key, value] of Object.entries(queryParams)) {
    if (value !== undefined) {
      switch (key) {
        case "classId":
          andFilters.push({ classId: { equals: value } });
          break;
        case "teacherId":
          andFilters.push({ teacherId: { equals: value } });
          break;
        case "day":
          if (Object.values(Day).includes(value as Day)) {
            andFilters.push({ day: value as Day });
          }
          break;
        case "day":
          if (Object.values(Day).includes(value as Day)) {
            query.day = value as Day;
          }
          break;
        case "search":
          andFilters.push({
            OR: [
              { name: { contains: value, mode: "insensitive" } },
              { class: { name: { contains: value, mode: "insensitive" } } },
            ],
          });
          break;
        default:
          break;
      }
    }
  }

  const sortDirection = queryParams.sortOrder === "desc" ? "desc" : "asc";
  const orderBy: Prisma.LessonOrderByWithRelationInput = {
    name: sortDirection,
  };

  const [data, count] = await prisma.$transaction([
    prisma.lesson.findMany({
      where: query,
      include: {
        class: true,
        subject: true,
        teacher: true,
      },
      take: ITEM_PER_PAGE,
      skip: (p - 1) * ITEM_PER_PAGE,
      orderBy,
    }),
    prisma.lesson.count({ where: query }),
  ]);
  return (
    <div className="m-4 mt-0 flex-1 rounded-md bg-white p-4">
      {/* TOP */}
      <div className="flex items-center justify-between">
        <h1 className="hidden text-lg font-semibold md:block">
          {role === "student" || role === "parent" ? "My Lessons" : "All Lessons"}
        </h1>
        <div className="flex w-full flex-col items-center gap-4 md:w-auto md:flex-row">
          <TableSearch />
          <div className="flex w-full items-center justify-between gap-4 md:self-end">
            <h1 className="block text-sm font-semibold md:hidden">
              {role === "student" || role === "parent" ? "My Lessons" : "All Lessons"}
            </h1>
            <div className="flex items-center gap-4 self-end">
              <FilterPopover filterGroups={filterGroups} />
              <SortButton sortLabel="lesson names" />
              {role === "admin" && <FormModel table="lesson" type="create" />}
            </div>
          </div>
        </div>
      </div>
      {/* LIST */}
      <Table columns={columns} renderRow={renderRow} data={data} />
      {/* PAGINATION */}
      <Pagination page={p} count={count} />
    </div>
  );
};

export default LessonListPage;
