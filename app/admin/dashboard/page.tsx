"use client";

export const dynamic = "force-dynamic";

import { getFullName } from "@/lib/utils";
import { useEffect, useState, useMemo, useRef } from "react";
import { useVisiblePolling } from "@/hooks/useVisiblePolling";
import { useSocketRefresh } from "@/hooks/useSocketRefresh";
import { orgToday } from "@/utils/timezone";
import Link from "next/link";
import api, {
  getDashboardSummary,
  getUserActivities,
  getTodayAnomalies,
  getPolls,
  getNotices,
  getProfile,
  getHolidays,
  getLatestPosts,
  getLiveBreakOverview,
} from "@/app/api/api";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { format } from "date-fns";
import {
  Users, UserCheck, Calendar, AlertTriangle, Clock, Bell, Settings,
  Eye, EyeOff, Vote, Plus, UserPlus, PieChart, BarChart3, Heart, MessageCircle, Coffee
} from "lucide-react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend,
  PieChart as RechartsPieChart, Pie, Cell
} from "recharts";

import { DEFAULT_WIDGETS, Widget } from "./components/types";
import { DashboardLoadingSkeleton } from "./components/DashboardSkeleton";
import { StatCard, WidgetCard } from "./components/StatCard";
import { usePlanAccess } from "@/components/plan-access-provider";
import {
  PollWidget, NoticeWidget, BirthdayWidget, UserActivitiesWidget, HolidayWidget
} from "./components/DashboardWidgets";
import EmployeeAwardWidget from "./components/EmployeeAwardWidget";

const DEPARTMENT_COLORS = [
  "#93c5fd",
  "#86efac",
  "#fdba74",
  "#c4b5fd",
  "#7dd3fc",
  "#fca5a5",
  "#5eead4",
  "#fcd34d",
  "#f9a8d4",
  "#a5b4fc",
];

// AttendanceChart Component
function AttendanceChart({
  attendanceChartData,
  breakEmployees,
}: {
  attendanceChartData: any[];
  breakEmployees: any[];
}) {
  return (
    <WidgetCard>
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PieChart className="h-5 w-5" />
            Today's Attendance
          </div>
          <Link href="/admin/attendance">
            <Button variant="ghost" size="sm" className="text-xs">
              View Details →
            </Button>
          </Link>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {attendanceChartData.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-gray-500 dark:text-gray-400">
            <PieChart className="h-16 w-16 mb-4 opacity-30" />
            <p className="text-sm font-medium">No attendance data</p>
            <p className="text-xs opacity-70">Data will appear once employees check in</p>
          </div>
        ) : (
          <>
            <ResponsiveContainer width="100%" height={200}>
              <RechartsPieChart>
                <Pie data={attendanceChartData} cx="50%" cy="50%" innerRadius={40} outerRadius={80} dataKey="value">
                  {attendanceChartData.map((entry, index) => (
                    <Cell key={index} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip /><Legend />
              </RechartsPieChart>
            </ResponsiveContainer>

            <div className="mt-3 pt-3 border-t border-border/60">
              <div className="flex items-center gap-2 mb-2">
                <Coffee className="h-4 w-4 text-amber-600" />
                <p className="text-xs font-semibold text-muted-foreground">
                  Employees Currently on Break ({breakEmployees.length})
                </p>
              </div>
              {breakEmployees.length === 0 ? (
                <p className="text-xs text-muted-foreground">No one is on break right now.</p>
              ) : (
                <div className="space-y-1 max-h-24 overflow-y-auto pr-1">
                  {breakEmployees.slice(0, 5).map((emp, idx) => (
                    <div key={`${emp.userId}-${idx}`} className="flex items-center justify-between text-xs">
                      <span className="truncate pr-2">{emp.employeeName || "Employee"}</span>
                      <span className="text-amber-600 font-medium">{emp.breakMinutes} min</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </CardContent>
    </WidgetCard>
  );
}

// DepartmentChart Component
function DepartmentChart({ departmentData }: { departmentData: any[] }) {
  return (
    <WidgetCard>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5" />
          Department Distribution
        </CardTitle>
      </CardHeader>
      <CardContent>
        {departmentData.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-gray-500 dark:text-gray-400">
            <BarChart3 className="h-16 w-16 mb-4 opacity-30" />
            <p className="text-sm font-medium">No department data</p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={departmentData}>
              <XAxis dataKey="name" fontSize={12} angle={-45} textAnchor="end" height={60} />
              <YAxis allowDecimals={false} fontSize={12} />
              <Tooltip formatter={(value) => [value, 'Active Employees']} labelFormatter={(label) => `Department: ${String(label ?? "")}`} />
              <Bar dataKey="employees" radius={[4, 4, 0, 0]} name="Active Employees">
                {departmentData.map((entry, index) => (
                  <Cell
                    key={`dept-color-${entry.name}-${index}`}
                    fill={DEPARTMENT_COLORS[index % DEPARTMENT_COLORS.length]}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </WidgetCard>
  );
}

// AttendanceAnomaliesWidget Component
function AttendanceAnomaliesWidget({ anomalies }: { anomalies: any[] }) {
  return (
    <WidgetCard>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <AlertTriangle className="h-5 w-5 text-red-500" />
          Anomalies
          {anomalies.length > 0 && <Badge variant="destructive" className="ml-2">{anomalies.length}</Badge>}
        </CardTitle>
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="ghost" size="sm" className="text-xs">
              View All
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-3xl max-h-[85vh] overflow-hidden w-[95vw] flex flex-col">
            <DialogHeader className="pb-3 border-b">
              <DialogTitle className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-red-500" />
                All Attendance Anomalies
                <Badge variant="destructive" className="ml-1 text-xs">{anomalies.length}</Badge>
              </DialogTitle>
            </DialogHeader>
            <div className="flex-1 overflow-y-auto space-y-3 py-2">
              {anomalies.length > 0 ? anomalies.map((anomaly, index) => (
                <div key={index} className="border rounded-lg overflow-hidden hover:shadow-sm transition-shadow">
                  {/* Header row: employee + timestamp */}
                  <div className="flex items-center justify-between px-4 py-3 bg-muted/30">
                    <div className="flex items-center gap-3 min-w-0">
                      {anomaly.photoUrl ? (
                        <img src={anomaly.photoUrl} alt="" className="w-9 h-9 rounded-full object-cover ring-2 ring-background" />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center flex-shrink-0">
                          <AlertTriangle className="h-4 w-4 text-red-500" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">
                          {anomaly.user ? getFullName(anomaly.user) : 'Unknown Employee'}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">{anomaly.user?.email || ''}</p>
                      </div>
                    </div>
                    <div className="text-right flex-shrink-0 ml-4">
                      <p className="text-xs font-medium">{format(new Date(anomaly.timestamp), 'dd MMM yyyy')}</p>
                      <p className="text-xs text-muted-foreground">{format(new Date(anomaly.timestamp), 'HH:mm')}</p>
                    </div>
                  </div>

                  {/* Body */}
                  <div className="px-4 py-3 space-y-3">
                    {/* Reason + badges */}
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm font-medium text-red-600 dark:text-red-400">
                        {anomaly.anomalyReason || 'Attendance Anomaly'}
                      </p>
                      <div className="flex gap-1.5 flex-shrink-0">
                        {anomaly.type && (
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0">{anomaly.type}</Badge>
                        )}
                        {anomaly.source && (
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0">{anomaly.source}</Badge>
                        )}
                      </div>
                    </div>

                    {/* Info grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2 text-xs">
                      {anomaly.locationAddress && (
                        <div className="col-span-2">
                          <span className="text-muted-foreground">Location</span>
                          <p className="font-medium truncate mt-0.5">{anomaly.locationAddress}</p>
                        </div>
                      )}
                      {anomaly.deviceInfo && (
                        <div className={anomaly.locationAddress ? '' : 'col-span-2'}>
                          <span className="text-muted-foreground">Device</span>
                          <p className="font-medium truncate mt-0.5">{anomaly.deviceInfo}</p>
                        </div>
                      )}
                      {anomaly.wifiSsid && (
                        <div>
                          <span className="text-muted-foreground">SSID</span>
                          <p className="font-mono font-medium mt-0.5 truncate">{anomaly.wifiSsid}</p>
                        </div>
                      )}
                      {anomaly.wifiBssid && (
                        <div>
                          <span className="text-muted-foreground">BSSID</span>
                          <p className="font-mono font-medium mt-0.5 truncate">{anomaly.wifiBssid}</p>
                        </div>
                      )}
                    </div>

                    {/* Face match row */}
                    {(anomaly.faceMatchScore !== undefined || anomaly.faceVerified !== undefined) && (
                      <div className="flex items-center gap-3 pt-1 border-t">
                        <span className="text-xs text-muted-foreground">Face Match:</span>
                        <Badge variant={anomaly.faceVerified ? "default" : "destructive"} className="text-[10px]">
                          {anomaly.faceVerified ? "Verified" : "Failed"}
                        </Badge>
                        {anomaly.faceMatchScore !== undefined && (
                          <span className="text-xs font-medium">{(anomaly.faceMatchScore * 100).toFixed(1)}%</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )) : (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mb-3">
                    <AlertTriangle className="h-6 w-6 text-muted-foreground" />
                  </div>
                  <p className="text-sm font-medium">No Anomalies</p>
                  <p className="text-xs text-muted-foreground mt-1">All clear today</p>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      </CardHeader>
      <CardContent className="px-4 pb-4 pt-0">
        <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
          {anomalies.length > 0 ? anomalies.slice(0, 5).map((anomaly, index) => (
            <div key={index} className="flex items-center gap-3 p-3 rounded-lg border bg-red-50/30 dark:bg-red-900/10">
              <div className="flex-shrink-0">
                {anomaly.photoUrl ? (
                  <img src={anomaly.photoUrl} alt="" className="w-8 h-8 rounded-full object-cover" />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center">
                    <AlertTriangle className="h-3.5 w-3.5 text-red-500" />
                  </div>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">
                  {anomaly.user ? getFullName(anomaly.user) : 'Unknown'}
                </p>
                <p className="text-xs text-red-600 dark:text-red-400 truncate">
                  {anomaly.anomalyReason || 'Attendance Anomaly'}
                </p>
              </div>
              <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                {format(new Date(anomaly.timestamp), 'HH:mm')}
              </span>
            </div>
          )) : (
            <div className="flex flex-col items-center justify-center h-full text-center space-y-3">
              <div className="w-12 h-12 bg-gray-50 dark:bg-gray-800 rounded-full flex items-center justify-center">
                <AlertTriangle className="h-6 w-6 text-gray-400" />
              </div>
              <div>
                <p className="text-sm font-medium text-gray-900 dark:text-white">No Anomalies</p>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">All clear today</p>
              </div>
            </div>
          )}
        </div>
      </CardContent>
    </WidgetCard>
  );
}

// Quick Actions
const quickActions = [
  { icon: <UserPlus className="h-4 w-4" />, label: "Add Employee", color: "text-blue-600" },
  { icon: <Calendar className="h-4 w-4" />, label: "Leave Request", color: "text-green-600" },
  { icon: <Clock className="h-4 w-4" />, label: "Attendance", color: "text-orange-600" },
  { icon: <Bell className="h-4 w-4" />, label: "Send Notice", color: "text-purple-600" },
  { icon: <Vote className="h-4 w-4" />, label: "Create Poll", color: "text-pink-600" },
];

// Live Clock
function LiveClock() {
  const [currentTime, setCurrentTime] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <div className="text-xs md:text-sm font-medium">{format(currentTime, 'MMM dd, yyyy HH:mm:ss')}</div>;
}

export default function HRDashboardPage() {
  const { isBasicPlan } = usePlanAccess();
  const [widgets, setWidgets] = useState<Widget[]>(DEFAULT_WIDGETS);
  const [showWidgetSettings, setShowWidgetSettings] = useState(false);
  const [dashboardData, setDashboardData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activities, setActivities] = useState<any[]>([]);
  const [anomalies, setAnomalies] = useState<any[]>([]);
  const [notices, setNotices] = useState<any[]>([]);
  const [polls, setPolls] = useState<any[]>([]);
  const [dailyStats, setDailyStats] = useState<any>(null);
  const [currentUser, setCurrentUser] = useState<any>(null);
const [holidays, setHolidays] = useState<any[]>([]);
  const [latestPosts, setLatestPosts] = useState<any[]>([]);
  const [organizationId, setOrganizationId] = useState<string | null>(null);
  const [liveBreakData, setLiveBreakData] = useState<any>(null);
  const [breakClock, setBreakClock] = useState(() => Date.now());
  const basicAllowedWidgetIds = useMemo(
    () =>
      new Set([
        "dashboard-stats",
        "attendance-today",
        "department-breakdown",
        "attendance-anomalies",
      ]),
    []
  );

  const isWidgetVisibleForPlan = (widgetId: string) =>
    !isBasicPlan || basicAllowedWidgetIds.has(widgetId);

  const dashboardLoaded = useRef(false);
  useVisiblePolling(() => loadDashboardData(), 5 * 60 * 1000);

  useEffect(() => {
    if (!isBasicPlan) {
      return;
    }

    setWidgets((prev) =>
      prev.map((widget) =>
        basicAllowedWidgetIds.has(widget.id)
          ? widget
          : { ...widget, isEnabled: false }
      )
    );
  }, [basicAllowedWidgetIds, isBasicPlan]);

  const liveBreakEnabled = Boolean(organizationId) && widgets.some(widget => widget.id === "attendance-today" && widget.isEnabled);
  useEffect(() => {
    if (!liveBreakEnabled) return;
    const updateClock = () => { if (!document.hidden) setBreakClock(Date.now()); };
    const timer = setInterval(updateClock, 30_000);
    document.addEventListener("visibilitychange", updateClock);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", updateClock);
    };
  }, [liveBreakEnabled]);
  const breakBusinessDate = orgToday(currentUser?.organizationTimezone);
  useSocketRefresh("attendance:changed", async (isCurrent) => {
    if (!organizationId) return;
    try {
      const res = await getLiveBreakOverview(organizationId);
      if (isCurrent()) setLiveBreakData(res.data);
    } catch {
      // keep previous live break state on transient failures
    }
  }, { enabled: liveBreakEnabled, organizationId, resetKey: `${organizationId}:${breakBusinessDate}` });

  const loadDashboardData = async () => {
    if (!dashboardLoaded.current) setLoading(true);
    try {
      const profileRes = await getProfile();
      const orgId = profileRes?.data?.organizationId;
      if (!orgId) throw new Error("No authenticated organization");
      setOrganizationId(orgId);

      const formattedDate = format(new Date(), "yyyy-MM-dd");
      const results = await Promise.allSettled([
        getDashboardSummary(),
        getUserActivities({ limit: 100, organizationId: orgId }),
        getTodayAnomalies(),
        getNotices(),
        getPolls(),
        api.get("/attendance/daily-stats", { params: { organizationId: orgId, date: formattedDate } }),
getHolidays({ organizationId: orgId }),
        getLatestPosts({ limit: 5 }),
      ]);
      const [dashboardRes, activitiesRes, anomaliesRes, noticesRes, pollsRes, dailyStatsRes, holidaysRes, postsRes] = results;

      setDashboardData(dashboardRes.status === 'fulfilled' && dashboardRes.value.data.success ? dashboardRes.value.data.data : null);
      setActivities(activitiesRes.status === 'fulfilled' ? activitiesRes.value.data?.data || [] : []);
      setAnomalies(anomaliesRes.status === 'fulfilled' ? anomaliesRes.value.data || [] : []);
      setNotices(noticesRes.status === 'fulfilled' ? noticesRes.value.data || [] : []);
      setPolls(pollsRes.status === 'fulfilled' ? pollsRes.value.data || [] : []);
      setDailyStats(dailyStatsRes.status === 'fulfilled' ? dailyStatsRes.value.data : null);
      setCurrentUser(profileRes?.data || null);
// Handle holidays data
      if (holidaysRes.status === 'fulfilled') {
        const holidaysData = holidaysRes.value.data;
        if (holidaysData?.holidays) {
          setHolidays(holidaysData.holidays);
        } else if (Array.isArray(holidaysData)) {
          setHolidays(holidaysData);
        }
      }

      // Handle posts data
      if (postsRes.status === 'fulfilled') {
        setLatestPosts(postsRes.value.data || []);
      }
    } catch (error) {
      if (!dashboardLoaded.current) setDashboardData(null);
    } finally {
      dashboardLoaded.current = true;
      setLoading(false);
    }
  };

  const toggleWidget = (widgetId: string) => {
    if (!isWidgetVisibleForPlan(widgetId)) {
      return;
    }

    setWidgets(prev => prev.map(widget =>
      widget.id === widgetId ? { ...widget, isEnabled: !widget.isEnabled } : widget
    ));
  };

  const isWidgetEnabled = (widgetId: string) => widgets.find(w => w.id === widgetId)?.isEnabled || false;
  const handlePollUpdate = () => { getPolls().then(response => setPolls(response.data || [])); };
  const stats = dashboardData?.dashboardStats;
  const employees = dashboardData?.employees || [];
  const departments = dashboardData?.departments || [];
  const departmentStats = dashboardData?.departmentStats || [];
  const upcomingBirthdays = dashboardData?.upcomingBirthdays || [];

  const departmentData = useMemo(() => {
    if (Array.isArray(departmentStats) && departmentStats.length > 0) {
      return departmentStats
        .filter(dept => dept.activeEmployeeCount > 0)
        .map(dept => ({ name: dept.departmentName, employees: dept.activeEmployeeCount, code: dept.departmentCode }));
    }
    if (Array.isArray(departments) && departments.length > 0) {
      return departments.map(dept => ({
        name: dept.name,
        employees: Array.isArray(employees) ? employees.filter(emp => emp.departmentId === dept.id).length : 0,
      }));
    }
    return [];
  }, [departmentStats, departments, employees]);

  const attendanceChartData = useMemo(() => {
    if (dailyStats) {
      const presentCount = dailyStats.presentSummary?.total_present || 0;
      const absentCount = dailyStats.notPresentSummary?.absent || 0;
      const onBreakCount = liveBreakData?.totalOnBreak || 0;
      return [
        { name: 'Present', value: presentCount, color: '#10b981' },
        { name: 'On Break', value: onBreakCount, color: '#f59e0b' },
        { name: 'Half Day', value: dailyStats.notPresentSummary?.halfDay || 0, color: '#3b82f6' },
        { name: 'Absent', value: absentCount, color: '#ef4444' },
      ].filter(item => item.value > 0);
    }
    return [];
  }, [dailyStats, liveBreakData]);

  const widgetsByCategory = useMemo(() => {
    return widgets
      .filter((widget) => isWidgetVisibleForPlan(widget.id))
      .reduce((acc, widget) => {
      if (!acc[widget.category]) acc[widget.category] = [];
      acc[widget.category].push(widget);
      return acc;
    }, {} as Record<string, Widget[]>);
  }, [isBasicPlan, widgets]);

  if (loading) return <DashboardLoadingSkeleton />;

  return (
    <div className="px-2 py-2 md:px-6 md:py-6 max-w-[1700px] mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between mb-6 gap-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
          <h1 className="text-xl sm:text-2xl font-bold bg-gradient-to-r from-accent-brand-from to-accent-brand-to bg-clip-text text-transparent">Dashboard</h1>
          <LiveClock />
        </div>
        {!isBasicPlan && (
          <Button variant="outline" size="sm" onClick={() => setShowWidgetSettings(!showWidgetSettings)} className="flex items-center gap-2 rounded-md border-accent-brand-from/30 hover:bg-gradient-to-r hover:from-accent-brand-from/10 hover:to-accent-brand-to/10">
            <Settings className="h-4 w-4" />
            <span className="hidden sm:inline">Manage Widgets</span>
          </Button>
        )}
      </div>

      {/* Quick Actions */}
      {/* <div className="mb-6">
        <Card className="border-gray-200 dark:border-gray-800">
          <div className="px-2 py-3 md:px-6 md:py-4 flex flex-col md:flex-row md:flex-wrap items-start md:items-center gap-4 w-full">
            <div className="flex items-center mb-2 md:mb-0">
              <Plus className="h-6 w-5 mr-2 text-blue-600" />
              <span className="font-semibold text-gray-800 dark:text-gray-200">Quick Actions</span>
            </div>
            <div className="flex flex-wrap flex-1 gap-2 justify-start sm:justify-between w-full">
              {quickActions.map((action, index) => (
                <Button key={index} variant="ghost" size="sm" className="flex items-center gap-2 px-3 h-auto rounded-md min-w-fit sm:min-w-[120px] whitespace-normal transition-colors hover:bg-gray-50 dark:hover:bg-gray-800">
                  <span className={action.color}>{action.icon}</span>
                  <span className="text-xs sm:text-sm font-medium text-gray-700 dark:text-gray-300 whitespace-normal">{action.label}</span>
                </Button>
              ))}
            </div>
          </div>
        </Card>
      </div> */}

      {/* Widget Settings */}
      {showWidgetSettings && !isBasicPlan && (
        <Card className="mb-6 border-2 border-accent-brand-from/30 bg-gradient-to-r from-accent-brand-from/5 to-accent-brand-to/5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Settings className="h-5 w-5" />
              Widget Management
            </CardTitle>
            <CardDescription>Enable/disable widgets to customize your dashboard view.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-6">
              {Object.entries(widgetsByCategory).map(([category, categoryWidgets]) => (
                <div key={category}>
                  <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3 capitalize">
                    {category === 'stats' ? 'Statistics' : category}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {categoryWidgets.map((widget) => (
                      <div key={widget.id} className="flex items-center justify-between p-3 border rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">
                        <div className="flex items-center gap-3">
                          <Switch checked={widget.isEnabled} onCheckedChange={() => toggleWidget(widget.id)} />
                          <div>
                            <div className="font-medium text-sm">{widget.title}</div>
                            <div className="text-xs text-gray-500 dark:text-gray-400 capitalize">{widget.category}</div>
                          </div>
                        </div>
                        {widget.isEnabled ? <Eye className="h-4 w-4 text-green-600" /> : <EyeOff className="h-4 w-4 opacity-40" />}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Statistics Cards */}
      {isWidgetEnabled('dashboard-stats') && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-6">
          <StatCard title="Total Employees" value={employees.filter((e: any) => e.status !== 'inactive').length || 0} subtitle="Active workforce" icon={Users} trend={stats?.totalEmployees?.change} color="blue" />
          <StatCard title="Present Today" value={stats?.presentToday?.value || dailyStats?.presentSummary?.total_present || 0} subtitle="Currently in office" icon={UserCheck} trend={stats?.presentToday?.change || dailyStats?.presentSummary?.total_presentDiff} color="green" />
          <StatCard title="On Leave Today" value={stats?.onLeaveToday?.value || 0} subtitle="Taking leave" icon={Calendar} trend={stats?.onLeaveToday?.change} color="orange" />
          <StatCard title="Pending Requests" value={stats?.pendingLeaveRequests?.value || 0} subtitle="Leave requests" icon={Clock} trend={stats?.pendingLeaveRequests?.change} color="red" />
        </div>
      )}

      {/* Charts & Widgets (Combined to enable auto-fill space when disabled) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6 mb-6">
        {isWidgetVisibleForPlan('attendance-today') && isWidgetEnabled('attendance-today') && (
          <AttendanceChart
            attendanceChartData={attendanceChartData}
            breakEmployees={(liveBreakData?.employees || []).map((employee: any) => ({
              ...employee,
              breakMinutes: Number.isFinite(Date.parse(employee.activeBreakSince))
                ? Math.max(0, Math.floor((breakClock - Date.parse(employee.activeBreakSince)) / 60_000))
                : employee.breakMinutes,
            }))}
          />
        )}
        {isWidgetVisibleForPlan('department-breakdown') && isWidgetEnabled('department-breakdown') && <DepartmentChart departmentData={departmentData} />}
        {isWidgetVisibleForPlan('user-activities') && isWidgetEnabled('user-activities') && <UserActivitiesWidget activities={activities} />}
        {!isBasicPlan && isWidgetEnabled('active-polls') && <PollWidget polls={polls} currentUser={currentUser} onPollUpdate={handlePollUpdate} />}
        {isWidgetVisibleForPlan('company-notices') && isWidgetEnabled('company-notices') && <NoticeWidget notices={notices} />}
        {isWidgetVisibleForPlan('birthday-tracker') && isWidgetEnabled('birthday-tracker') && <BirthdayWidget upcomingBirthdays={upcomingBirthdays} />}
        {isWidgetVisibleForPlan('holiday-tracker') && isWidgetEnabled('holiday-tracker') && <HolidayWidget holidays={holidays} />}
        {!isBasicPlan && <EmployeeAwardWidget organizationId={organizationId} viewerId={currentUser?.userId || currentUser?.id} />}
        {isWidgetVisibleForPlan('attendance-anomalies') && isWidgetEnabled('attendance-anomalies') && <AttendanceAnomaliesWidget anomalies={anomalies} />}
      </div>

      {!isBasicPlan && (
        <div className="grid grid-cols-1 gap-6 mb-6">
          <Card className="border-2 border-indigo-500/20 bg-gradient-to-br from-indigo-50/50 to-purple-50/50 dark:from-indigo-900/10 dark:to-purple-900/10">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                Latest Posts
              </CardTitle>
              <CardDescription>Corporate community updates and announcements</CardDescription>
            </CardHeader>
            <CardContent>
              {latestPosts.length > 0 ? (
                <div className="space-y-4">
                  {latestPosts.slice(0, 3).map((post: any) => (
                    <div key={post.id} className="p-4 bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 hover:shadow-md transition-shadow">
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 bg-gradient-to-r from-accent-brand-from to-accent-brand-to rounded-full flex items-center justify-center text-white font-semibold">
                            {post.author?.firstName?.[0] || 'A'}
                          </div>
                          <div>
                            <div className="font-medium">
                              {[post.author?.firstName, post.author?.middleName, post.author?.lastName].filter(Boolean).join(" ")}
                            </div>
                            <div className="text-xs text-gray-500 dark:text-gray-400">{format(new Date(post.createdAt), 'MMM dd, yyyy HH:mm')}</div>
                          </div>
                        </div>
                        <Link href={`/admin/posts/${post.id}`}>
                          <Button variant="ghost" size="sm">View →</Button>
                        </Link>
                      </div>
                      <p className="mt-3 text-gray-700 dark:text-gray-300 line-clamp-2">{post.content}</p>
                      {post.imageUrl && (
                        <div className="mt-3">
                          <img src={post.imageUrl} alt="Post" className="h-32 w-auto rounded-lg object-cover" />
                        </div>
                      )}
                      <div className="flex items-center gap-4 mt-3 text-sm text-gray-500 dark:text-gray-400">
                        <div className="flex items-center gap-1">
                          <Heart className="h-4 w-4" />
                          <span>{post.likeCount || 0}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <MessageCircle className="h-4 w-4" />
                          <span>{post.commentCount || 0}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                  <div className="flex justify-center pt-2">
                    <Link href="/admin/posts">
                      <Button variant="outline">View All Posts →</Button>
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="min-h-[200px] flex items-center justify-center text-gray-500 dark:text-gray-400 border-2 border-dashed border-gray-200 dark:border-gray-800 rounded-lg p-6">
                  <div className="text-center">
                    <p className="text-lg font-medium opacity-50">No posts yet</p>
                    <p className="text-sm opacity-70 mt-1">Create your first post to get started!</p>
                    <Link href="/admin/posts">
                      <Button className="mt-4 bg-accent-brand-from hover:bg-accent-brand-from/90">Go to Posts →</Button>
                    </Link>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
