import FormModel from "@/components/FormModal";
import Pagination from "@/components/Pagination";
import Table from "@/components/Table";
import TableSearch from "@/components/TableSearch";
import { requireServerRole } from "@/lib/access-control";
import { notFound } from "next/navigation";
import { ITEM_PER_PAGE } from "@/lib/setting";
import prisma from "../../../../../prisma";
import { Prisma, Parent, ParentType, Student } from "@prisma/client";
import { FilterPopover } from "@/components/filter";
import SortButton from "@/components/SortButton";

type ParentList = Pick<
  Parent,
  "id" | "name" | "username" | "email" | "phone" | "address" | "img" | "type"
> & { students: Pick<Student, "id" | "name">[] };

const ParentListPage = async ({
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
      className: " p-2",
    },
    {
      header: "Student Names",
      accessor: "students",
      className: "p-2",
    },
    {
      header: "Type",
      accessor: "type",
      className: "hidden md:table-cell p-2",
    },
    {
      header: "Phone",
      accessor: "phone",
      className: "hidden md:table-cell",
    },
    {
      header: "Address",
      accessor: "address",
      className: "hidden lg:table-cell p-2",
    },
    ...(role === "admin"
      ? [
        {
          header: "Actions",
          accessor: "action",
          className: "flex justify-center table-cell p-2",
        },
      ]
      : []),
  ];

  const renderRow = (item: ParentList) => (
    <tr
      key={item.id}
      className="border-b border-gray-200 text-sm even:bg-slate-50 hover:bg-aamPurpleLight"
    >
      <td className="flex items-center gap-4 p-4 px-2">
        <div className="flex flex-col">
          <h3 className="font-semibold">{item.name}</h3>
          <p className="text-xs text-gray-500">{item?.email}</p>
        </div>
      </td>
      <td className="p-2">{item.students.map((student) => student.name).join(", ")}</td>
      <td className="hidden p-2 md:table-cell">
        <span className={`rounded-full px-2 py-1 text-xs ${item.type === 'FATHER' ? 'bg-blue-100 text-blue-800' :
          item.type === 'MOTHER' ? 'bg-pink-100 text-pink-800' :
            'bg-gray-100 text-gray-800'
          }`}>
          {item.type || 'N/A'}
        </span>
      </td>
      <td className="hidden p-2 md:table-cell">{item.phone || 'N/A'}</td>
      <td className="hidden p-2 lg:table-cell">
        <div className="max-w-32 truncate" title={item.address || 'No address'}>
          {item.address || 'No address'}
        </div>
      </td>
      <td>
        <div className="flex items-center justify-center  gap-2">
          {role === "admin" && (
            <>
              <FormModel table="parent" type="update" data={item} id={item.id.toString()} />
              <FormModel table="parent" type="delete" id={item.id.toString()} />
            </>
          )}
        </div>
      </td>
    </tr>
  );

  const { page, ...queryParams } = resolvedSearchParams;
  const p = page ? parseInt(page) : 1;
  const query: Prisma.ParentWhereInput = {
    approved: "ACCEPTED", // Only show approved parents
  };
<<<<<<< HEAD
  const andFilters: Prisma.ParentWhereInput[] = [];
  query.AND = andFilters;
  if (role === "teacher") {
    andFilters.push({
      students: {
        some: {
          class: {
            OR: [
              { supervisorId: userId },
              { lessons: { some: { teacherId: userId } } },
            ],
          },
        },
      },
    });
  }
=======
>>>>>>> 95b0d953a37b45b1a96d6ad1670510fbcfb72fed
  const filterGroups = [
    {
      title: "Parent type",
      key: "type",
      options: [
        { label: "Father", value: ParentType.FATHER },
        { label: "Mother", value: ParentType.MOTHER },
        { label: "Other", value: ParentType.OTHER },
        { label: "Not specified", value: "none" },
      ],
    },
  ];

  for (const [key, value] of Object.entries(queryParams)) {
    if (value !== undefined) {
      switch (key) {
        case "search":
          andFilters.push({
            OR: [
              { name: { contains: value, mode: "insensitive" } },
              { email: { contains: value, mode: "insensitive" } },
            ],
          });
          break;
        case "type":
          if (value === "none") {
            query.type = null;
          } else if (Object.values(ParentType).includes(value as ParentType)) {
            query.type = value as ParentType;
          }
          break;
        case "type":
          if (value === "none") {
            query.type = null;
          } else if (Object.values(ParentType).includes(value as ParentType)) {
            query.type = value as ParentType;
          }
          break;
        default:
          break;
      }
    }
  }

  const sortDirection = queryParams.sortOrder === "desc" ? "desc" : "asc";
  const orderBy: Prisma.ParentOrderByWithRelationInput = {
    name: sortDirection,
  };

  const [data, count] = await Promise.all([
    prisma.parent.findMany({
      where: query,
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        phone: true,
        address: true,
        img: true,
        type: true,
        students: {
          select: { id: true, name: true },
        },
      },
      take: ITEM_PER_PAGE,
      skip: (p - 1) * ITEM_PER_PAGE,
      orderBy,
    }),
    prisma.parent.count({ where: query }),
  ]);

  return (
    <div className="m-4 mt-0 flex-1 rounded-md bg-white p-4">
      {/* TOP */}
      <div className="flex items-center justify-between">
        <h1 className="hidden text-lg font-semibold md:block">All Parents</h1>
        <div className="flex w-full flex-col items-center gap-4 md:w-auto md:flex-row">
          <TableSearch />
          <div className="flex w-full items-center justify-between gap-4 md:self-end">
            <h1 className="block text-sm font-semibold md:hidden">
              All Parents
            </h1>
            <div className="flex items-center gap-4 self-end">
              <FilterPopover filterGroups={filterGroups} />
              <SortButton sortLabel="parent names" />
              {role === "admin" && <FormModel table="parent" type="create" />}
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

export default ParentListPage;