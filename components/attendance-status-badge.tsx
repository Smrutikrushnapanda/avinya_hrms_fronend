type AttendanceStatusProps = {
  status: string;
  completionStatus?: string | null;
  punctualityStatus?: string | null;
  tripType?: string | null;
};

const green = "bg-gradient-to-r from-green-200 to-green-100 text-green-800";
const amber = "bg-gradient-to-r from-amber-200 to-amber-100 text-amber-900";
const orange = "bg-gradient-to-r from-orange-200 to-orange-100 text-orange-800";
const gray = "bg-gradient-to-r from-gray-200 to-gray-100 text-gray-800";

const statusStyles: Record<string, { label: string; className: string }> = {
  present: { label: "Present", className: green },
  absent: { label: "Absent", className: "bg-gradient-to-r from-red-200 to-red-100 text-red-800" },
  "incomplete-hours": { label: "Incomplete Hours", className: amber },
  "half-day": { label: "Half Day", className: "bg-gradient-to-r from-yellow-200 to-yellow-100 text-yellow-800" },
  late: { label: "Late", className: orange },
  "on-leave": { label: "On Leave", className: "bg-gradient-to-r from-blue-200 to-blue-100 text-blue-800" },
  holiday: { label: "Holiday", className: "bg-gradient-to-r from-purple-200 to-purple-100 text-purple-800" },
  weekend: { label: "Weekend", className: gray },
  "work-from-home": { label: "Work From Home", className: "bg-gradient-to-r from-cyan-200 to-cyan-100 text-cyan-800" },
  pending: { label: "Pending", className: gray },
  "present-complete": { label: "Present — Complete", className: green },
  "present-not-complete": { label: "Present — Not Complete", className: amber },
  "present-incomplete-hours": { label: "Present — Incomplete Hours", className: amber },
  "present-complete-late": { label: "Present — Complete, Late", className: orange },
  "present-not-complete-late": { label: "Present — Not Complete, Late", className: orange },
  "present-incomplete-hours-late": { label: "Present — Incomplete Hours, Late", className: orange },
  "present-late": { label: "Present — Late", className: orange },
};

const tripTypeLabelMap: Record<string, string> = {
  OFFICE_TRIP: "Office Trip",
  CLIENT_VISIT: "Client Visit",
  OTHER: "Trip",
};

export function getAttendanceStatusPresentation({
  status, completionStatus, punctualityStatus,
}: AttendanceStatusProps) {
  const raw = (status || "").trim().toLowerCase().replaceAll("_", "-");
  const canonical = raw === "halfday" ? "half-day"
    : raw === "leave" ? "on-leave"
    : raw === "wfh" ? "work-from-home" : raw;
  let key = canonical;
  if (canonical === "present") {
    if (completionStatus) key += `-${completionStatus}`;
    if (punctualityStatus === "late") key += "-late";
  }
  return statusStyles[key] ?? statusStyles[canonical] ?? {
    label: status || "Unknown",
    className: gray,
  };
}

export function AttendanceStatusBadge(props: AttendanceStatusProps) {
  const { label, className } = getAttendanceStatusPresentation(props);
  return (
    <div className="flex flex-wrap items-center gap-1">
      <span className={`text-xs px-3 py-1 rounded-full font-semibold shadow-sm ${className}`}>
        {label}
      </span>
      {props.tripType && (
        <span
          className="text-xs px-3 py-1 rounded-full font-semibold shadow-sm bg-gradient-to-r from-sky-200 to-sky-100 text-sky-800"
          title="Attendance validation was bypassed due to an approved/pending office trip request"
        >
          {tripTypeLabelMap[props.tripType] || "Trip"}
        </span>
      )}
    </div>
  );
}