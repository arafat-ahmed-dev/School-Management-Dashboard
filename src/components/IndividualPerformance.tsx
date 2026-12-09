"use client";

import { Cell, Pie, PieChart, ResponsiveContainer } from "recharts";

type SubjectPerformance = {
  subject: string;
  average: number;
  count: number;
};

type StudentPerformanceProps = {
  type: "student";
  averageScore: number | null;
  resultCount: number;
  subjects: SubjectPerformance[];
  attendancePercentage: number;
  attendanceRecordCount: number;
};

type TeacherPerformanceProps = {
  type: "teacher";
  attendancePercentage: number;
  attendanceRecordCount: number;
  totalLessons: number;
};

type IndividualPerformanceProps =
  | StudentPerformanceProps
  | TeacherPerformanceProps;

const IndividualPerformance = (props: IndividualPerformanceProps) => {
  const isStudent = props.type === "student";
  const metricValue = isStudent ? props.averageScore : props.attendancePercentage;
  const recordCount = isStudent ? props.resultCount : props.attendanceRecordCount;
  const hasMetric = metricValue !== null && recordCount > 0;
  const chartValue = hasMetric
    ? Math.min(100, Math.max(0, metricValue ?? 0))
    : 0;

  const chartData = [
    { name: "Recorded", value: chartValue, fill: "#C3EBFA" },
    { name: "Remaining", value: 100 - chartValue, fill: "#FAE27C" },
  ];

  return (
    <section className="rounded-md bg-white p-4">
      <h2 className="mb-3 text-lg font-semibold">
        {isStudent ? "Academic Performance" : "Teaching Attendance"}
      </h2>

      {hasMetric ? (
        <div className="relative h-36">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={chartData}
                dataKey="value"
                startAngle={180}
                endAngle={0}
                cx="50%"
                cy="75%"
                innerRadius={45}
                outerRadius={65}
                stroke="none"
              >
                {chartData.map((item) => (
                  <Cell key={item.name} fill={item.fill} />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <div className="absolute inset-0 flex flex-col items-center justify-center pt-6">
            <span className="text-2xl font-bold">{Math.round(metricValue ?? 0)}%</span>
            <span className="text-xs text-gray-500">
              {isStudent ? "Average score" : "Attendance"}
            </span>
          </div>
        </div>
      ) : (
        <p className="py-8 text-center text-sm text-gray-500">
          {isStudent ? "No graded results recorded yet." : "No attendance records yet."}
        </p>
      )}

      {isStudent ? (
        <>
          {props.attendanceRecordCount > 0 && (
            <p className="mt-2 text-sm text-gray-500">
              Attendance: {props.attendancePercentage}% across{" "}
              {props.attendanceRecordCount} records
            </p>
          )}
          {props.resultCount > 0 && (
            <p className="mt-1 text-xs text-gray-400">
              Average is based on the latest {props.resultCount} graded results.
            </p>
          )}
          {props.subjects.length > 0 && (
            <div className="mt-4 space-y-3">
              <h3 className="text-sm font-semibold">Subject averages</h3>
              {props.subjects.map(({ subject, average, count }) => (
                <div key={subject} className="space-y-1">
                  <div className="flex justify-between gap-2 text-xs">
                    <span className="truncate">{subject}</span>
                    <span>{average}% · {count}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded bg-gray-100">
                    <div
                      className="h-full rounded bg-sky-300"
                      style={{ width: `${Math.min(100, Math.max(0, average))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="mt-2 flex justify-between text-sm text-gray-500">
          <span>{props.attendanceRecordCount} attendance records</span>
          <span>{props.totalLessons} lessons</span>
        </div>
      )}
    </section>
  );
};

export default IndividualPerformance;
