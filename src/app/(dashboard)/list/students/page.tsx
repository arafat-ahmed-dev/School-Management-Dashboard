import FormModel from "@/components/FormModal";
import Pagination from "@/components/Pagination";
import Table from "@/components/Table";
import TableSearch from "@/components/TableSearch";
import { requireServerRole } from "@/lib/access-control";
import { notFound } from "next/navigation";
import { Class, Grade, Prisma, Student } from "@prisma/client";
import Image from "next/image";
import Link from "next/link";
import prisma from "../../../../../prisma";
import { ITEM_PER_PAGE } from "@/lib/setting";
import { formatBloodType } from "@/lib/blood-types";
import { FilterPopover } from "@/components/filter";
import SortButton from "@/components/SortButton";

type StudentList = Pick<
  Student,
  | "id"
  | "name"
  | "username"
  | "email"
  | "parentId"
  | "classId"
  | "phone"
  | "address"
  | "bloodType"
  | "sex"
  | "birthDate"
  | "img"
> & {
  class: Pick<Class, "id" | "name" | "classId"> | null;
  grade: Pick<Grade, "id" | "level"> | null;
  Parent: { name: string; phone: string | null } | null;
};

const StudentListPage = async ({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | undefined }>;
}) => {
  const resolvedSearchParams = await searchParams;
  const auth = await requireServerRole(["admin", "teacher"]);
  if (!auth.authorized) notFound();
  const role = auth.role;
  const userId = auth.userId;

  // Define columns based on user role
  const columns = [
    {
      header: "Info",
      accessor: "info",
      className: "p-2",
    },
    {
      header: "Student ID",
      accessor: "teacherId",
      className: "hidden md:table-cell p-2",
    },
    {
      header: "Grade",
      accessor: "subjects",
      className: "hidden md:table-cell p-2",
    },
    {
      header: "Sex",
      accessor: "sex",
      className: "hidden md:table-cell p-2",
    },
    {
      header: "Parent",
      accessor: "parent",
      className: "hidden lg:table-cell p-2",
    },
    {
      header: "Phone",
      accessor: "phone",
      className: "hidden lg:table-cell",
    },
    {
      header: "Blood Type",
      accessor: "bloodType",
      className: "hidden lg:table-cell p-2",
    },
    {
      header: "Address",
      accessor: "address",
      className: "hidden xl:table-cell p-2",
    },
    ...(role === "admin" || role === "teacher"
      ? [
        {
          header: "Actions",
          accessor: "action",
          className: "flex justify-center table-cell ",
        },
      ]
      : []),
  ];

  const renderRow = (item: StudentList) => (
    <tr
      key={item.id}
      className="border-b border-gray-200 text-sm even:bg-slate-50 hover:bg-aamPurpleLight"
    >
      <td className="flex items-center gap-4 p-4 px-2">
        <Image
          src="/noAvatar.png"
          alt=""
          width={40}
          height={40}
          className="size-10 rounded-full object-cover md:hidden xl:block"
        />
        <div className="flex flex-col">
          <h3 className="font-semibold">{item.name}</h3>
          <p className="text-xs text-gray-500">{item.email}</p>
        </div>
      </td>
      <td className="hidden p-2 md:table-cell">{item.id}</td>
      <td className="hidden p-2 md:table-cell">
        <span className="rounded-full bg-aamSkyLight px-2 py-1 text-xs">
          {item.grade?.level ?? "N/A"}
        </span>
      </td>
      <td className="hidden p-2 md:table-cell">
        <span
          className={`rounded-full px-2 py-1 text-xs ${item.sex === 'MALE' ? 'bg-blue-100 text-blue-800' : 'bg-pink-100 text-pink-800'
            }`}
        >
          {item.sex || 'N/A'}
        </span>
      </td>
      <td className="hidden p-2 lg:table-cell">
        {item.Parent ? (
          <div>
            <div className="text-xs font-medium">{item.Parent.name}</div>
            <div className="text-xs text-gray-500">{item.Parent.phone}</div>
          </div>
        ) : (
          <span className="text-xs text-gray-500">No parent</span>
        )}
      </td>
      <td className="hidden p-2 lg:table-cell">{item.phone || 'N/A'}</td>
      <td className="hidden p-2 lg:table-cell">
        <span className={`rounded-full px-2 py-1 text-xs ${item.bloodType ? 'bg-red-100 text-red-800' : 'bg-gray-100 text-gray-800'
          }`}>
          {formatBloodType(item.bloodType)}
        </span>
      </td>
      <td className="hidden p-2 xl:table-cell">
        <div className="max-w-32 truncate" title={item.address || 'No address'}>
          {item.address || 'No address'}
        </div>
      </td>
      <td>
        <div className="flex items-center justify-center  gap-2">
          <Link href={`/list/students/${item.id}`}>
            <button className="flex size-7 items-center justify-center rounded-full bg-aamSky">
              <Image src="/view.png" alt="" width={16} height={16} />
            </button>
          </Link>
          {role === "admin" && (
            <>
              <FormModel table="student" type="update" data={item} id={item.id.toString()} />
              <FormModel table="student" type="delete" id={item.id.toString()} />
            </>
          )}
        </div>
      </td>
    </tr>
  );

  const { page, ...queryParams } = resolvedSearchParams;
  const p = page ? parseInt(page) : 1;
  const query: Prisma.StudentWhereInput = {
    approved: "ACCEPTED", // Only show approved students
  };
<<<<<<< HEAD
  const andFilters: Prisma.StudentWhereInput[] = [];
  query.AND = andFilters;
  if (role === "teacher") {
    andFilters.push({
      class: {
        OR: [
          { supervisorId: userId },
          { lessons: { some: { teacherId: userId } } },
        ],
      },
    });
  }
=======
>>>>>>> 95b0d953a37b45b1a96d6ad1670510fbcfb72fed
  const filterGroups = [
    {
      title: "Sex",
      key: "sex",
      options: [
        { label: "Male", value: "MALE" },
        { label: "Female", value: "FEMALE" },
      ],
    },
  ];

  for (const [key, value] of Object.entries(queryParams)) {
    if (value !== undefined) {
      switch (key) {
        case "teacherId":
          andFilters.push({
            class: {
              lessons: {
                some: { teacherId: value },
              },
            },
          });
          break;
        case "search":
          andFilters.push({
            OR: [
              { name: { contains: value, mode: "insensitive" } },
              { email: { contains: value, mode: "insensitive" } },
            ],
          });
          break;
        case "sex":
          if (value === "MALE" || value === "FEMALE") {
            query.sex = value;
          }
          break;
        case "sex":
          if (value === "MALE" || value === "FEMALE") {
            query.sex = value;
          }
          break;
        default:
          break;
      }
    }
  }

  const sortDirection = queryParams.sortOrder === "desc" ? "desc" : "asc";
  const orderBy: Prisma.StudentOrderByWithRelationInput = {
    name: sortDirection,
  };

  const [data, count] = await Promise.all([
    prisma.student.findMany({
      where: query,
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        parentId: true,
        classId: true,
        phone: true,
        address: true,
        bloodType: true,
        sex: true,
        birthDate: true,
        img: true,
        class: { select: { id: true, name: true, classId: true } },
        grade: { select: { id: true, level: true } },
        Parent: {
          select: {
            name: true,
            phone: true,
          },
        },
      },
      take: ITEM_PER_PAGE,
      skip: (p - 1) * ITEM_PER_PAGE,
      orderBy,
    }),
    prisma.student.count({ where: query }),
  ]);

  return (
    <div className="m-4 mt-0 flex-1 rounded-md bg-white p-4">
      {/* TOP */}
      <div className="flex items-center justify-between">
        <h1 className="hidden text-lg font-semibold md:block">All Students</h1>
        <div className="flex w-full flex-col items-center gap-4 md:w-auto md:flex-row">
          <TableSearch />
          <div className="flex w-full items-center justify-between gap-4 md:self-end">
            <h1 className="block text-sm font-semibold md:hidden">
              All Students
            </h1>
            <div className="flex items-center gap-4 self-end">
              <FilterPopover filterGroups={filterGroups} />
              <SortButton sortLabel="student names" />
              {role === "admin" && <FormModel table="student" type="create" />}
            </div>
          </div>
        </div>
      </div>
      {/* LIST */}
      <Table
        columns={columns}
        renderRow={renderRow}
        data={data}
        teacher={true}
      />
      {/* PAGINATION */}
      <Pagination page={p} count={count} />
    </div>
  );
};

export default StudentListPage;