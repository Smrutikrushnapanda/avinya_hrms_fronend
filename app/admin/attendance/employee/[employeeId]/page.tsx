"use client";

import { useEffect, useState, useMemo } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  User,
  Calendar,
  Clock,
  CheckCircle,
  XCircle,
  AlertTriangle,
  MapPin,
  Camera,
  ArrowLeft,
  Briefcase,
  Download,
  ChevronDown,
} from "lucide-react";
import { format, startOfMonth, endOfMonth, eachDayOfInterval, getDay, isSameDay, parseISO } from "date-fns";
import Link from "next/link";
import Image from "next/image";
import * as XLSX from "xlsx";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { getMonthlyAttendance, getEmployee, getEmployeeByUserId } from "@/app/api/api";
import { getFullName } from "@/lib/utils";
import {
  formatFallbackReasonLabel,
  formatVerificationMethodLabel,
  formatVerificationStatusLabel,
  verificationStatusBadgeClass,
} from "@/lib/attendance-verification-labels";

type MonthlyRecord = {
  date: string;
  status: string;
  completionStatus?: string | null;
  punctualityStatus?: string | null;
  isSunday: boolean;
  isHoliday: boolean;
  holidayName?: string;
  inTime?: string;
  outTime?: string;
  inPhotoUrl?: string;
  outPhotoUrl?: string;
  workingMinutes?: number;
  anomalyFlag?: boolean;
  anomalyReason?: string;
  inLocationAddress?: string;
  outLocationAddress?: string;
  inVerificationMethod?: string | null;
  inVerificationStatus?: string | null;
  inFallbackReason?: string | null;
  outVerificationMethod?: string | null;
  outVerificationStatus?: string | null;
  outFallbackReason?: string | null;
};

const statusColors: Record<string, string> = {
  present: "bg-green-100 text-green-800 border-green-200",
  absent: "bg-red-100 text-red-800 border-red-200",
  "half-day": "bg-yellow-100 text-yellow-800 border-yellow-200",
  late: "bg-orange-100 text-orange-800 border-orange-200",
  "on-leave": "bg-blue-100 text-blue-800 border-blue-200",
  holiday: "bg-purple-100 text-purple-800 border-purple-200",
  weekend: "bg-gray-100 text-gray-800 border-gray-200",
  "work-from-home": "bg-cyan-100 text-cyan-800 border-cyan-200",
  pending: "bg-gray-100 text-gray-600 border-gray-200",
  "present-complete": "bg-green-100 text-green-800 border-green-200",
  "present-not-complete": "bg-amber-100 text-amber-800 border-amber-200",
  "present-incomplete-hours": "bg-amber-100 text-amber-800 border-amber-200",
  "present-complete-late": "bg-orange-100 text-orange-800 border-orange-200",
  "present-not-complete-late": "bg-orange-100 text-orange-800 border-orange-200",
  "present-incomplete-hours-late": "bg-orange-100 text-orange-800 border-orange-200",
  "present-late": "bg-orange-100 text-orange-800 border-orange-200",
};

const statusLabels: Record<string, string> = {
  present: "Present",
  absent: "Absent",
  "half-day": "Half Day",
  late: "Late",
  "on-leave": "On Leave",
  holiday: "Holiday",
  weekend: "Weekend",
  "work-from-home": "WFH",
  pending: "Pending",
  "present-complete": "Present — Complete",
  "present-not-complete": "Present — Not Complete",
  "present-incomplete-hours": "Present — Incomplete Hours",
  "present-complete-late": "Present — Complete, Late",
  "present-not-complete-late": "Present — Not Complete, Late",
  "present-incomplete-hours-late": "Present — Incomplete Hours, Late",
  "present-late": "Present — Late",
};

function resolveCompoundStatusKey(
  status: string,
  completionStatus?: string | null,
  punctualityStatus?: string | null
): string {
  if (status === "present" && completionStatus) {
    const parts = [`present-${completionStatus}`];
    if (punctualityStatus === "late") parts.push("late");
    return parts.join("-");
  }
  if (status === "present" && punctualityStatus === "late") {
    return "present-late";
  }
  return status;
}

/**
 * Compact single-cell label per the application's attendance statuses so the
 * monthly calendar clearly shows each day's state (P / A / Lv / Off / etc.).
 */
function calendarStatusCode(
  status: string,
  completionStatus?: string | null,
  punctualityStatus?: string | null
): string {
  if (status === "present") {
    if (punctualityStatus === "late") return "Late";
    if (completionStatus === "incomplete-hours") return "Inc";
    return "P";
  }
  switch (status) {
    case "absent":
      return "A";
    case "half-day":
      return "HD";
    case "late":
      return "Late";
    case "on-leave":
      return "Lv";
    case "holiday":
      return "Hol";
    case "weekend":
      return "Off";
    case "work-from-home":
      return "WFH";
    case "pending":
      return "Pnd";
    default:
      return status;
  }
}

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];

type ResolvedEmployee = {
  id: string;
  userId?: string;
  organizationId?: string;
  employeeCode?: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  photoUrl?: string;
  department?: { name?: string } | null;
  designation?: { name?: string } | null;
  [key: string]: unknown;
};

/**
 * The page can be reached with either a route identifier:
 *  - `employees.id`  (from the Employees table -> "Attendance Monthly")
 *  - `users.user_id` (from the main Admin Attendance table row names)
 *
 * `GET /employees/:id` only accepts an `employees.id`, so a `userId` 404s.
 * Resolve the employee by trying the employee-id lookup first, then falling
 * back to the by-user lookup so both entry points load the same record.
 */
async function resolveEmployee(id: string): Promise<ResolvedEmployee | null> {
  try {
    const res = await getEmployee(id);
    return res?.data ?? null;
  } catch (err) {
    const status = (err as { response?: { status?: number } })?.response?.status;
    if (status === 404) {
      const byUser = await getEmployeeByUserId(id);
      return byUser?.data ?? null;
    }
    throw err;
  }
}

export default function EmployeeAttendanceDetailPage() {
  const params = useParams();
  const router = useRouter();
  const employeeId = params.employeeId as string;

  const [currentDate, setCurrentDate] = useState(new Date());
  const [records, setRecords] = useState<MonthlyRecord[]>([]);
  const [employee, setEmployee] = useState<ResolvedEmployee | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [organizationId, setOrganizationId] = useState<string>("");

  // Pagination state
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const month = currentDate.getMonth() + 1;
  const year = currentDate.getFullYear();

  // Bump to trigger a refetch after an error (Retry button).
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const fetchData = async () => {
      setLoading(true);
      setError(null);
      setRecords([]); // never show the previous month's data while loading the new one

      try {
        const emp = await resolveEmployee(employeeId);
        if (cancelled) return;

        if (!emp) {
          setEmployee(null);
          setError("Employee not found for the given ID.");
          return;
        }

        setEmployee(emp);
        setOrganizationId(emp.organizationId ?? "");

        if (!emp.userId) {
          setError(
            "This employee has no linked user account, so attendance cannot be loaded."
          );
          return;
        }

        const attRes = await getMonthlyAttendance({
          userId: emp.userId,
          month,
          year,
          organizationId: emp.organizationId,
        });
        if (cancelled) return;

        const data = attRes?.data;
        // The monthly endpoint returns one record per calendar day. Any real
        // array of records (including synthesized absent/weekend/holiday rows)
        // is applied verbatim so the summary and calendar mirror the backend.
        setRecords(Array.isArray(data) ? data : []);
        setPage(1);
      } catch (err) {
        if (cancelled) return;
        console.error("Failed to fetch employee attendance:", err);
        setError("Failed to load attendance data. Please try again.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    if (employeeId) {
      fetchData();
    }

    return () => {
      cancelled = true;
    };
  }, [employeeId, month, year, retryKey]);

  const stats = useMemo(() => {
    const workingDays = records.filter(
      (r) => !r.isSunday && !r.isHoliday && r.status !== "on-leave"
    );
    const present = records.filter((r) => r.status === "present");
    const absent = records.filter((r) => r.status === "absent");
    const halfDays = records.filter((r) => r.status === "half-day");
    const late = records.filter((r) => r.status === "late");
    const onLeave = records.filter((r) => r.status === "on-leave");
    const totalMinutes = records.reduce((sum, r) => sum + (r.workingMinutes || 0), 0);
    const presentWithHours = present.filter((r) => r.workingMinutes && r.workingMinutes > 0);

    return {
      totalDays: records.length,
      workingDays: workingDays.length,
      present: present.length,
      absent: absent.length,
      halfDays: halfDays.length,
      late: late.length,
      onLeave: onLeave.length,
      totalHours: Math.floor(totalMinutes / 60),
      totalMinutesRemainder: totalMinutes % 60,
      averageHours:
        presentWithHours.length > 0
          ? (presentWithHours.reduce((sum, r) => sum + (r.workingMinutes || 0), 0) /
              presentWithHours.length /
              60).toFixed(1)
          : "0.0",
      attendancePercentage:
        workingDays.length > 0
          ? Math.round((present.length / workingDays.length) * 100)
          : 0,
    };
  }, [records]);

  const calendarDays = useMemo(() => {
    const start = startOfMonth(currentDate);
    const end = endOfMonth(currentDate);
    const days = eachDayOfInterval({ start, end });
    const startDayOfWeek = getDay(start);

    const padding: (null | Date)[] = Array(startDayOfWeek).fill(null);
    return [...padding, ...days];
  }, [currentDate]);

  // Paginated records
  const paginatedRecords = useMemo(() => {
    const start = (page - 1) * pageSize;
    return records.slice(start, start + pageSize);
  }, [records, page, pageSize]);

  const totalPages = Math.ceil(records.length / pageSize);

  const handlePrevMonth = () => {
    setCurrentDate(new Date(year, month - 2, 1));
  };

  const handleNextMonth = () => {
    setCurrentDate(new Date(year, month, 1));
  };

  const getRecordForDate = (date: Date) => {
    const dateStr = format(date, "yyyy-MM-dd");
    return records.find((r) => r.date === dateStr);
  };

  const formatTime = (timeStr?: string) => {
    if (!timeStr) return "-";
    return timeStr;
  };

  const formatWorkingTime = (minutes?: number) => {
    if (!minutes) return "-";
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `${h}h ${m}m`;
  };

  const exportToExcel = () => {
    const data = records.map((rec) => ({
      Date: format(parseISO(rec.date), "dd MMM yyyy"),
      Day: format(parseISO(rec.date), "EEE"),
      Status: statusLabels[resolveCompoundStatusKey(rec.status, rec.completionStatus, rec.punctualityStatus)] || statusLabels[rec.status] || rec.status,
      "Clock In": rec.inTime || "-",
      "Clock Out": rec.outTime || "-",
      "Working Hours": rec.workingMinutes ? formatWorkingTime(rec.workingMinutes) : "-",
      "In Location": rec.inLocationAddress || "-",
      "Out Location": rec.outLocationAddress || "-",
      "In Verification": rec.inVerificationMethod
        ? `${formatVerificationMethodLabel(rec.inVerificationMethod)} (${formatVerificationStatusLabel(rec.inVerificationStatus)})`
        : "-",
      "Out Verification": rec.outVerificationMethod
        ? `${formatVerificationMethodLabel(rec.outVerificationMethod)} (${formatVerificationStatusLabel(rec.outVerificationStatus)})`
        : "-",
      Anomaly: rec.anomalyFlag ? "Yes" : "No",
      "Anomaly Reason": rec.anomalyReason || "-",
    }));

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Attendance");

    // Auto-size columns
    const colWidths = Object.keys(data[0] || {}).map((key) => ({
      wch: Math.max(key.length, ...data.map((row) => String(row[key as keyof typeof row] || "").length)) + 2,
    }));
    ws["!cols"] = colWidths;

    const namePart = [employee?.firstName, employee?.middleName, employee?.lastName].filter(Boolean).join("_") || "Employee";
    const fileName = `Attendance_${namePart}_${format(currentDate, "MMM_yyyy")}.xlsx`;
    XLSX.writeFile(wb, fileName);
  };

  if (loading && !employee) {
    return (
      <div className="p-6">
        <div className="animate-pulse space-y-6">
          <div className="h-8 bg-gray-200 rounded w-1/3"></div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-24 bg-gray-100 rounded"></div>
            ))}
          </div>
          <div className="h-64 bg-gray-100 rounded"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      {/* Back button + header */}
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="sm" className="gap-1" onClick={() => router.back()}>
          <ArrowLeft className="w-4 h-4" />
          Back
        </Button>
        <div className="flex-1">
          <h1 className="text-2xl font-bold">Employee Attendance Detail</h1>
          {employee && (
            <p className="text-muted-foreground">
              {getFullName(employee)} ({employee.employeeCode})
            </p>
          )}
        </div>
      </div>

      {/* Error state — never silently render zeros when the fetch fails */}
      {error && (
        <Card className="border-destructive">
          <CardContent className="flex flex-col sm:flex-row items-center justify-between gap-4 p-6">
            <div className="flex items-center gap-3">
              <AlertTriangle className="w-6 h-6 text-destructive shrink-0" />
              <div>
                <p className="font-semibold text-destructive">Unable to load attendance data</p>
                <p className="text-sm text-muted-foreground">{error}</p>
              </div>
            </div>
            <Button variant="outline" onClick={() => setRetryKey((k) => k + 1)}>
              Retry
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Employee info card */}
      {employee && (
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center gap-6">
              {employee.photoUrl ? (
                <img
                  src={employee.photoUrl}
                  alt={getFullName(employee)}
                  className="w-16 h-16 rounded-full object-cover ring-2 ring-muted"
                />
              ) : (
                <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center ring-2 ring-muted">
                  <User className="w-8 h-8 text-muted-foreground" />
                </div>
              )}
              <div className="flex-1 grid grid-cols-2 md:grid-cols-4 gap-4">
                <div>
                  <p className="text-xs text-muted-foreground">Employee</p>
                  <p className="font-semibold">
                    {getFullName(employee)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Code</p>
                  <p className="font-semibold">{employee.employeeCode || "-"}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Department</p>
                  <p className="font-semibold">{employee.department?.name || "-"}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Designation</p>
                  <p className="font-semibold">{employee.designation?.name || "-"}</p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Month navigation + stats */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handlePrevMonth}>
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <span className="text-lg font-semibold min-w-[160px] text-center">
            {format(currentDate, "MMMM yyyy")}
          </span>
          <Button variant="outline" size="sm" onClick={handleNextMonth}>
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-blue-100 rounded-lg">
                <Calendar className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.totalDays}</p>
                <p className="text-xs text-muted-foreground">Total Days</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-green-100 rounded-lg">
                <CheckCircle className="w-5 h-5 text-green-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.present}</p>
                <p className="text-xs text-muted-foreground">Present</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-red-100 rounded-lg">
                <XCircle className="w-5 h-5 text-red-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.absent}</p>
                <p className="text-xs text-muted-foreground">Absent</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-yellow-100 rounded-lg">
                <AlertTriangle className="w-5 h-5 text-yellow-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.halfDays}</p>
                <p className="text-xs text-muted-foreground">Half Days</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-blue-100 rounded-lg">
                <Briefcase className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.onLeave}</p>
                <p className="text-xs text-muted-foreground">On Leave</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-purple-100 rounded-lg">
                <Clock className="w-5 h-5 text-purple-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">
                  {stats.totalHours}h {stats.totalMinutesRemainder}m
                </p>
                <p className="text-xs text-muted-foreground">
                  Avg: {stats.averageHours}h/day | {stats.attendancePercentage}%
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Calendar view */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Monthly Calendar</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-7 gap-1">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
              <div key={day} className="text-center text-xs font-medium text-muted-foreground py-2">
                {day}
              </div>
            ))}
            {calendarDays.map((day, idx) => {
              if (!day) {
                return <div key={`pad-${idx}`} className="h-16" />;
              }

              const record = getRecordForDate(day);
              const isToday = isSameDay(day, new Date());
              const compoundKey = record ? resolveCompoundStatusKey(record.status, record.completionStatus, record.punctualityStatus) : "";
              const statusClass = record ? statusColors[compoundKey] || statusColors[record.status] || "" : "";

              return (
                <div
                  key={format(day, "yyyy-MM-dd")}
                  className={`h-16 border rounded-md p-1 flex flex-col text-xs ${statusClass} ${
                    isToday ? "ring-2 ring-blue-500" : ""
                  }`}
                >
                  <span className={`font-medium ${isToday ? "text-blue-600" : ""}`}>
                    {format(day, "d")}
                  </span>
                  {record && (
                    <>
                      <span className="text-[10px] mt-auto truncate font-semibold">
                        {calendarStatusCode(record.status, record.completionStatus, record.punctualityStatus)}
                      </span>
                      {(record.inTime || record.outTime) && (
                        <span className="text-[10px] truncate">
                          {record.inTime || record.outTime}
                        </span>
                      )}
                      {record.workingMinutes ? (
                        <span className="text-[10px] truncate">
                          {Math.floor(record.workingMinutes / 60)}h {record.workingMinutes % 60}m
                        </span>
                      ) : null}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Daily records table */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-lg">Daily Attendance Records</CardTitle>
          <Button variant="outline" size="sm" onClick={exportToExcel} disabled={records.length === 0}>
            <Download className="w-4 h-4 mr-2" />
            Export Excel
          </Button>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-2">
              {[...Array(5)].map((_, i) => (
                <div key={i} className="h-12 bg-gray-100 rounded animate-pulse" />
              ))}
            </div>
          ) : error ? (
            <p className="text-center text-destructive py-8">
              {error}
            </p>
          ) : records.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">
              No attendance records found for this month. The employee has no
              punches, leaves, or holiday/weekly-off data in {format(currentDate, "MMMM yyyy")}.
            </p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left py-3 px-2 font-medium">Date</th>
                      <th className="text-left py-3 px-2 font-medium">Day</th>
                      <th className="text-left py-3 px-2 font-medium">Status</th>
                      <th className="text-left py-3 px-2 font-medium">Clock In</th>
                      <th className="text-left py-3 px-2 font-medium">Clock Out</th>
                      <th className="text-left py-3 px-2 font-medium">Working Hours</th>
                      <th className="text-left py-3 px-2 font-medium">In Photo</th>
                      <th className="text-left py-3 px-2 font-medium">Out Photo</th>
                      <th className="text-left py-3 px-2 font-medium">Verification</th>
                      <th className="text-left py-3 px-2 font-medium">Location</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedRecords.map((rec) => (
                      <tr key={rec.date} className="border-b hover:bg-muted/50">
                        <td className="py-3 px-2 font-medium">{format(parseISO(rec.date), "dd MMM yyyy")}</td>
                        <td className="py-3 px-2">{format(parseISO(rec.date), "EEE")}</td>
                        <td className="py-3 px-2">
                          <Badge variant="outline" className={statusColors[resolveCompoundStatusKey(rec.status, rec.completionStatus, rec.punctualityStatus)] || statusColors[rec.status]}>
                            {statusLabels[resolveCompoundStatusKey(rec.status, rec.completionStatus, rec.punctualityStatus)] || statusLabels[rec.status] || rec.status}
                          </Badge>
                          {rec.anomalyFlag && (
                            <Badge variant="destructive" className="ml-1 text-[10px]">
                              Anomaly
                            </Badge>
                          )}
                        </td>
                        <td className="py-3 px-2 font-mono">{formatTime(rec.inTime)}</td>
                        <td className="py-3 px-2 font-mono">{formatTime(rec.outTime)}</td>
                        <td className="py-3 px-2">{formatWorkingTime(rec.workingMinutes)}</td>
                        <td className="py-3 px-2">
                          {rec.inPhotoUrl ? (
                            <Dialog>
                              <DialogTrigger asChild>
                                <div className="w-8 h-10 overflow-hidden rounded cursor-pointer hover:opacity-80">
                                  <Image
                                    src={rec.inPhotoUrl}
                                    alt="In"
                                    width={32}
                                    height={40}
                                    className="object-cover w-full h-full"
                                  />
                                </div>
                              </DialogTrigger>
                              <DialogContent className="max-w-lg p-2">
                                <Image
                                  src={rec.inPhotoUrl}
                                  alt="In Full"
                                  width={400}
                                  height={500}
                                  className="w-full h-auto object-contain rounded"
                                />
                              </DialogContent>
                            </Dialog>
                          ) : (
                            "-"
                          )}
                        </td>
                        <td className="py-3 px-2">
                          {rec.outPhotoUrl ? (
                            <Dialog>
                              <DialogTrigger asChild>
                                <div className="w-8 h-10 overflow-hidden rounded cursor-pointer hover:opacity-80">
                                  <Image
                                    src={rec.outPhotoUrl}
                                    alt="Out"
                                    width={32}
                                    height={40}
                                    className="object-cover w-full h-full"
                                  />
                                </div>
                              </DialogTrigger>
                              <DialogContent className="max-w-lg p-2">
                                <Image
                                  src={rec.outPhotoUrl}
                                  alt="Out Full"
                                  width={400}
                                  height={500}
                                  className="w-full h-auto object-contain rounded"
                                />
                              </DialogContent>
                            </Dialog>
                          ) : (
                            "-"
                          )}
                        </td>
                        <td className="py-3 px-2">
                          {rec.inVerificationMethod || rec.outVerificationMethod ? (
                            <div className="flex flex-col gap-1 text-xs min-w-[140px]">
                              {rec.inVerificationMethod && (
                                <div
                                  className="flex items-center gap-1 flex-wrap"
                                  title={formatFallbackReasonLabel(rec.inFallbackReason)}
                                >
                                  <span className="text-muted-foreground">In:</span>
                                  <span>{formatVerificationMethodLabel(rec.inVerificationMethod)}</span>
                                  {rec.inVerificationStatus && (
                                    <Badge
                                      variant="outline"
                                      className={`text-[10px] px-1.5 py-0 ${verificationStatusBadgeClass(rec.inVerificationStatus)}`}
                                    >
                                      {formatVerificationStatusLabel(rec.inVerificationStatus)}
                                    </Badge>
                                  )}
                                </div>
                              )}
                              {rec.outVerificationMethod && (
                                <div
                                  className="flex items-center gap-1 flex-wrap"
                                  title={formatFallbackReasonLabel(rec.outFallbackReason)}
                                >
                                  <span className="text-muted-foreground">Out:</span>
                                  <span>{formatVerificationMethodLabel(rec.outVerificationMethod)}</span>
                                  {rec.outVerificationStatus && (
                                    <Badge
                                      variant="outline"
                                      className={`text-[10px] px-1.5 py-0 ${verificationStatusBadgeClass(rec.outVerificationStatus)}`}
                                    >
                                      {formatVerificationStatusLabel(rec.outVerificationStatus)}
                                    </Badge>
                                  )}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">-</span>
                          )}
                        </td>
                        <td className="py-3 px-2 text-xs max-w-[200px] truncate">
                          {rec.inLocationAddress || rec.outLocationAddress || "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Pagination controls */}
              <div className="flex items-center justify-between mt-4">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <span>Showing</span>
                  <select
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setPage(1);
                    }}
                    className="border rounded px-2 py-1 text-sm bg-background"
                  >
                    {PAGE_SIZE_OPTIONS.map((size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ))}
                  </select>
                  <span>
                    of {records.length} records
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage(1)}
                    disabled={page === 1}
                  >
                    First
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page === 1}
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </Button>
                  <span className="px-3 text-sm font-medium">
                    Page {page} of {totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={page === totalPages}
                  >
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage(totalPages)}
                    disabled={page === totalPages}
                  >
                    Last
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
