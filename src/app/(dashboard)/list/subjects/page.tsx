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
import { Prisma, Subject, Teacher } from "@prisma/client";
import { FilterPopover } from "@/components/filter";
import SortButton from "@/components/SortButton";

type SubjectList = Subject & {
  teachers: Teacher[];
  classes: { name: string }[];
};

const SubjectListPage = async ({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | undefined }>;
}) => {
  const resolvedSearchParams = await searchParams;
  const auth = await requireServerRole(["admin", "teacher", "student", "parent"]);
  if (!auth.authorized) notFound();
  const role = auth.role;
  const userId = auth.userId;

  const columns = [
    {
      header: "Subject Info",
      accessor: "subjectName",
      className: "p-2",
    },
    {
      header: "Teachers",
      accessor: "teachers",
      className: "hidden md:table-cell p-2",
    },
    {
      header: "Classes",
      accessor: "classes",
      className: "hidden lg:table-cell p-2",
    },
    ...(role === "admin"
      ? [
        {
          header: "Actions",
          accessor: "action",
          className: "table-cell",
        },
      ]
      : []),
  ];

  const renderRow = (item: SubjectList) => (
    <tr
      key={item.id}
      className="border-b border-gray-200 text-sm even:bg-slate-50 hover:bg-aamPurpleLight"
    >
      <td className="flex items-center gap-4 p-4">
        <div className="flex flex-col">
          <h3 className="font-semibold">{item.name}</h3>
          <p className="text-xs text-gray-500">Subject</p>
        </div>
      </td>
      <td className="hidden p-2 md:table-cell">
        <div className="flex flex-wrap gap-1">
          {item.teachers.map((teacher) => (
            <span
              key={teacher.id}
              className="rounded-full bg-aamSkyLight px-2 py-1 text-xs"
            >
              {teacher.name}
            </span>
          ))}
        </div>
      </td>
      <td className="hidden p-2 lg:table-cell">
        <div className="flex flex-wrap gap-1">
          {item.classes.map((cls, index) => (
            <span
              key={index}
              className="rounded-full bg-aamYellowLight px-2 py-1 text-xs"
            >
              {cls.name}
            </span>
          ))}
        </div>
      </td>
      <td>
        <div className="flex items-center justify-center gap-2">
          {role === "admin" && (
            <>
              <FormModel table="subject" type="update" data={item} id={item.id} />
              <FormModel table="subject" type="delete" id={item.id} />
            </>
          )}
        </div>
      </td>
    </tr>
  );

  const { page, ...queryParams } = resolvedSearchParams;
  const p = page ? parseInt(page) : 1;
<<<<<<< HEAD
  const andFilters: Prisma.SubjectWhereInput[] = [];
  const query: Prisma.SubjectWhereInput = { AND: andFilters };
=======
  const query: Prisma.SubjectWhereInput = {};
>>>>>>> 95b0d953a37b45b1a96d6ad1670510fbcfb72fed
  const filterGroups = [
    {
      title: "Teacher assignment",
      key: "teacherAssignment",
      options: [
        { label: "Has teachers", value: "assigned" },
        { label: "No teachers", value: "unassigned" },
      ],
    },
  ];

  // Apply role-based filtering
  if (role === "student") {
    // Students should only see subjects taught in their class
    const student = await prisma.student.findUnique({
      where: { id: userId || "" },
      select: { classId: true },
    });
    if (student?.classId) {
      andFilters.push({ classes: { some: { id: student.classId } } });
    } else {
      andFilters.push({ id: { in: [] } });
    }
  } else if (role === "parent") {
    // Parents should only see subjects taught in their children's classes
    const parent = await prisma.parent.findUnique({
      where: { id: userId || "" },
      include: { students: { select: { classId: true } } },
    });
    if (parent?.students.length) {
      const classIds = parent.students.map(s => s.classId).filter(Boolean) as string[];
      if (classIds.length > 0) {
        andFilters.push({ classes: { some: { id: { in: classIds } } } });
      } else {
        andFilters.push({ id: { in: [] } });
      }
    } else {
      andFilters.push({ id: { in: [] } });
    }
  } else if (role === "teacher") {
    // Teachers should only see subjects they teach
    andFilters.push({ teachers: { some: { id: userId } } });
  }

  for (const [key, value] of Object.entries(queryParams)) {
    if (value !== undefined) {
      switch (key) {
        case "search":
          andFilters.push({ name: { contains: value, mode: "insensitive" } });
          break;
        case "teacherAssignment":
          if (value === "assigned" || value === "unassigned") {
            andFilters.push({
              teachers: value === "assigned" ? { some: {} } : { none: {} },
            });
          }
          break;
        case "teacherAssignment":
          if (value === "assigned" || value === "unassigned") {
            query.AND = [
              {
                teachers:
                  value === "assigned" ? { some: {} } : { none: {} },
              },
            ];
          }
          break;
        default:
          break;
      }
    }
  }

  const sortDirection = queryParams.sortOrder === "desc" ? "desc" : "asc";
  const orderBy: Prisma.SubjectOrderByWithRelationInput = {
    name: sortDirection,
  };

  const [data, count] = await Promise.all([
    prisma.subject.findMany({
      where: query,
      include: {
        teachers: true,
        classes: {
          select: {
            name: true,
          },
        },
      },
      take: ITEM_PER_PAGE,
      skip: (p - 1) * ITEM_PER_PAGE,
      orderBy,
    }),
    prisma.subject.count({ where: query }),
  ]);

  return (
    <div className="m-4 mt-0 flex-1 rounded-md bg-white p-4">
      {/* TOP */}
      <div className="flex items-center justify-between">
        <h1 className="hidden text-lg font-semibold md:block">
          {role === "student" || role === "parent" || role === "teacher" ? "My Subjects" : "All Subjects"}
        </h1>
        <div className="flex w-full flex-col items-center gap-4 md:w-auto md:flex-row">
          <TableSearch />
          <div className="flex w-full items-center justify-between gap-4 md:self-end">
            <h1 className="block text-sm font-semibold md:hidden">
              {role === "student" || role === "parent" || role === "teacher" ? "My Subjects" : "All Subjects"}
            </h1>
            <div className="flex items-center gap-4 self-end">
              <FilterPopover filterGroups={filterGroups} />
              <SortButton sortLabel="subject names" />
              {role === "admin" && <FormModel table="subject" type="create" />}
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

export default SubjectListPage;