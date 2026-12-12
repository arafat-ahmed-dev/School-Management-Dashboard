import FormModel from "@/components/FormModal";
import Pagination from "@/components/Pagination";
import Table from "@/components/Table";
import TableSearch from "@/components/TableSearch";
import { requireServerRole } from "@/lib/access-control";
import { notFound } from "next/navigation";
import { ITEM_PER_PAGE } from "@/lib/setting";
import prisma from "../../../../../prisma";
import { Prisma, Class, Grade, Teacher } from "@prisma/client";
import { FilterPopover } from "@/components/filter";
import SortButton from "@/components/SortButton";

type ClassList = Class & {
  grade: Grade;
  supervisor: Teacher;
  _count: { students: number };
};

const ClassListPage = async ({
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
      header: "Class Name",
      accessor: "name",
      className: "p-2",
    },
    {
      header: "Capacity",
      accessor: "capacity",
      className: "hidden md:table-cell p-2",
    },
    {
      header: "Grade",
      accessor: "grade",
      className: "hidden md:table-cell p-2",
    },
    {
      header: "Students",
      accessor: "students",
      className: "hidden md:table-cell p-2",
    },
    {
      header: "Supervisor",
      accessor: "supervisor",
      className: "p-2",
    },
    ...(role === "admin"
      ? [
        {
          header: "Actions",
          accessor: "action",
          className: "table-cell p-2",
        },
      ]
      : []),
  ];

  const renderRow = (item: ClassList) => (
    <tr
      key={item.id}
      className="border-b border-gray-200 text-sm even:bg-slate-50 hover:bg-aamPurpleLight"
    >
      <td className="flex items-center gap-4 p-4 px-2">{item.name}</td>
      <td className="hidden p-2 md:table-cell">{item.capacity}</td>
      <td className="hidden p-2 md:table-cell">{item.grade.level}</td>
      <td className="hidden p-2 md:table-cell">
        <span className="rounded-full bg-blue-100 px-2 py-1 text-xs text-blue-800">
          {item._count.students} students
        </span>
      </td>
      <td className="p-2">{item.supervisor?.name || 'No supervisor'}</td>
      <td>
        <div className="flex w-fit items-center justify-center gap-2">
          {role === "admin" && (
            <>
              <FormModel table="class" type="update" data={item} id={item.id} />
              <FormModel table="class" type="delete" id={item.id.toString()} />
            </>
          )}
        </div>
      </td>
    </tr>
  );

  const { page, ...queryParams } = resolvedSearchParams;
  const p = page ? parseInt(page) : 1;
<<<<<<< HEAD
  const andFilters: Prisma.ClassWhereInput[] = [];
  const query: Prisma.ClassWhereInput = { AND: andFilters };
=======
  const query: Prisma.ClassWhereInput = {};
>>>>>>> 95b0d953a37b45b1a96d6ad1670510fbcfb72fed
  const grades = await prisma.grade.findMany({
    select: { id: true, level: true },
    orderBy: { level: "asc" },
  });
  const filterGroups = [
    {
      title: "Grade",
      key: "gradeId",
      options: grades.map((grade) => ({
        label: `Grade ${grade.level}`,
        value: grade.id,
      })),
    },
  ];

  // Apply role-based filtering
  if (role === "student") {
    // Students should only see their own class
    const student = await prisma.student.findUnique({
      where: { id: userId || "" },
      select: { classId: true },
    });
    if (student?.classId) {
      andFilters.push({ id: student.classId });
    } else {
      andFilters.push({ id: { in: [] } });
    }
  } else if (role === "parent") {
    // Parents should only see classes where their children are enrolled
    const parent = await prisma.parent.findUnique({
      where: { id: userId || "" },
      include: { students: { select: { classId: true } } },
    });
    if (parent?.students.length) {
      const classIds = parent.students.map(s => s.classId).filter(Boolean) as string[];
      if (classIds.length > 0) {
        andFilters.push({ id: { in: classIds } });
      } else {
        andFilters.push({ id: { in: [] } });
      }
    } else {
      andFilters.push({ id: { in: [] } });
    }
  }

  for (const [key, value] of Object.entries(queryParams)) {
    if (value !== undefined) {
      switch (key) {
        case "teacherId":
          andFilters.push({ supervisorId: { equals: value } });
          break;
        case "search":
          query.OR = [
            { name: { contains: value, mode: "insensitive" } },
            {
              supervisor: {
                name: { contains: value, mode: "insensitive" },
              },
            },
          ];
          break;
        case "gradeId":
          if (grades.some((grade) => grade.id === value)) {
            query.gradeId = value;
          }
          break;
        default:
          break;
      }
    }
  }

  const sortDirection = queryParams.sortOrder === "desc" ? "desc" : "asc";
  const orderBy: Prisma.ClassOrderByWithRelationInput = {
    name: sortDirection,
  };

  const [data, count] = await prisma.$transaction([
    prisma.class.findMany({
      where: query,
      include: {
        grade: {
          select: { id: true, level: true },
        },
        supervisor: {
          select: { id: true, name: true },
        },
        _count: {
          select: { students: true },
        },
      },
      take: ITEM_PER_PAGE,
      skip: (p - 1) * ITEM_PER_PAGE,
      orderBy,
    }),
    prisma.class.count({ where: query }),
  ]);
  return (
    <div className="m-4 mt-0 flex-1 rounded-md bg-white p-4">
      {/* TOP */}
      <div className="flex items-center justify-between">
        <h1 className="hidden text-lg font-semibold md:block">
          {role === "student" || role === "parent" ? "My Classes" : "All Classes"}
        </h1>
        <div className="flex w-full flex-col items-center gap-4 md:w-auto md:flex-row">
          <TableSearch />
          <div className="flex w-full items-center justify-between gap-4 md:self-end">
            <h1 className="block text-sm font-semibold md:hidden">
              {role === "student" || role === "parent" ? "My Classes" : "All Classes"}
            </h1>
            <div className="flex items-center gap-4 self-end">
              <FilterPopover filterGroups={filterGroups} />
              <SortButton sortLabel="class names" />
              {role === "admin" && <FormModel table="class" type="create" />}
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

export default ClassListPage;
