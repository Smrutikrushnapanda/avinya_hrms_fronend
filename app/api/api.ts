import axios from "axios";
import { isActiveEmployee } from "@/lib/active-employees";
import { toast } from "sonner";

const cloudFallbackURL = "https://avinyahrms.duckdns.org";
const envOverrideURL =
  process.env.NEXT_PUBLIC_API_BASE_URL || process.env.NEXT_PUBLIC_LOCAL_API_BASE_URL;

const apiBaseURL = envOverrideURL || cloudFallbackURL;
const DEFAULT_API_TIMEOUT_MS = Number(process.env.NEXT_PUBLIC_API_TIMEOUT_MS || 30000);
const LOGIN_API_TIMEOUT_MS = Number(process.env.NEXT_PUBLIC_LOGIN_TIMEOUT_MS || 90000);

// Fail loudly in development: silently talking to the production backend masks
// local bugs and can mutate real data. Explicitness beats convenience here.
if (
  process.env.NODE_ENV !== "production" &&
  !envOverrideURL &&
  typeof window !== "undefined"
) {
  console.warn(
    "[api] WARNING: using the production backend (https://avinyahrms.duckdns.org) in dev. " +
      "Set NEXT_PUBLIC_API_BASE_URL (e.g. http://localhost:8080) to develop against a local backend."
  );
}

const api = axios.create({
  baseURL: apiBaseURL,
  timeout: DEFAULT_API_TIMEOUT_MS,
  withCredentials: false,
});

api.interceptors.request.use((config) => {
  if (typeof window !== "undefined") {
    const token = localStorage.getItem("access_token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    
    const userCookie = document.cookie.split('; ').find(row => row.startsWith('user='));
    if (userCookie) {
      config.headers['x-user-cookie'] = userCookie.split('=')[1];
    }
  }
  return config;
}, (error) => {
  return Promise.reject(error);
});

let isRedirectingToLogin = false;

function clearAuthData() {
  localStorage.removeItem("access_token");
  localStorage.removeItem("user");
  localStorage.removeItem("user_role");
  document.cookie = "user=; path=/; max-age=0";
  document.cookie = "user_role=; path=/; max-age=0";
  document.cookie = "auth_token=; path=/; max-age=0";
  document.cookie = "must_change_password=; path=/; max-age=0";
}

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const requestUrl = error.config?.url || "";
    const isAuthRoute = requestUrl.includes("/auth/login");
    const message = error.response?.data?.message;
    // Older deployments returned 401 for a bad recovery password or an
    // invalid passkey assertion. Those are not necessarily expired JWTs.
    const isLegacyPasskeyRejection = typeof message === "string" && (
      (requestUrl.endsWith("/attendance/verification/webauthn/recover") && message === "Incorrect account password") ||
      (requestUrl.endsWith("/attendance/verification/webauthn/authentication/verify") && (
        message.startsWith("WebAuthn verification failed:") ||
        message === "Registered WebAuthn credential not found for this domain or has been revoked" ||
        message === "WebAuthn user verification did not succeed" ||
        message === "WebAuthn replay detected (authenticator counter did not advance)"
      )) ||
      (requestUrl.endsWith("/attendance/verification/webauthn/register/verify") && (
        message === "WebAuthn registration was not verified" ||
        message === "Device user verification (biometric or screen lock) is required"
      ))
    );

    if (error.response?.status === 401 && typeof window !== "undefined" && !isAuthRoute && !isLegacyPasskeyRejection) {
      if (!isRedirectingToLogin) {
        isRedirectingToLogin = true;
        clearAuthData();
        toast.error("Session expired. Please sign in again.");
        window.location.href = "/signin";
      }
    }
    return Promise.reject(error);
  }
);

// 🏢 Organization APIs
export const getOrganizations = () => api.get("/organizations");
export const createOrganization = (data: any) => api.post("/organizations", data);
export const startTrialSignup = (data: {
  name: string;
  email: string;
  company: string;
  teamSize: string;
  phone?: string;
  source?: string;
  submittedAt?: string;
  pricingTypeId?: number;
}) => api.post("/organizations/start-trial", data);
export const updateOrganization = (id: string, data: any) => api.put(`/organizations/${id}`, data);
export const getOrganization = (id: string) => api.get(`/organizations/${id}`);
export const getOrganizationPlan = (organizationId: string) =>
  api.get(`/api/pricing/organizations/${organizationId}/plan`);
export const deleteOrganization = (id: string) => api.delete(`/organizations/${id}`);
export const changeOrgAdminCredentials = (id: string, data: { newUserName?: string; newPassword?: string }) =>
  api.put(`/organizations/${id}/credentials`, data);

// 📅 Holiday APIs
export const getHolidays = (params: { organizationId: string; fromYear?: number }) => {
  const now = new Date();
  const defaultFromYear =
    now.getMonth() < 3 ? now.getFullYear() - 1 : now.getFullYear();
  const finalParams = {
    organizationId: params.organizationId,
    fromYear: params.fromYear ?? defaultFromYear,
  };
  return api.get("/attendance/holidays/financial-year", { params: finalParams });
};
export const createHoliday = (data: any) => api.post("/attendance/holidays", data);
export const updateHoliday = (id: number, data: any) => api.put(`/attendance/holidays/${id}`, data);
export const deleteHoliday = (id: number) => api.delete(`/attendance/holidays/${id}`);

// 🔑 Authentication APIs
export const login = (data: any) =>
  api.post("/auth/login", data, { timeout: LOGIN_API_TIMEOUT_MS });
export const requestPasswordResetOtp = (data: { identifier: string }) =>
  api.post("/auth/forgot-password", data);
export const resetPassword = (data: {
  identifier: string;
  otp: string;
  newPassword: string;
}) => api.post("/auth/reset-password", data);
export const logout = () => api.post("/auth/logout");
export const getProfile = () => api.get("/auth/profile");
export const requestSuperadminOtp = (email: string) =>
  api.post("/auth/superadmin/login/request-otp", { email }, { timeout: LOGIN_API_TIMEOUT_MS });
export const verifySuperadminOtp = (email: string, otp: string) =>
  api.post("/auth/superadmin/login/verify-otp", { email, otp }, { timeout: LOGIN_API_TIMEOUT_MS });

// 👥 User Management APIs
export const register = (data: any) => api.post('/users/register', data);
export const createUser = (data: any) => api.post("/users", data);
export const getUsers = (params?: any) => api.get("/users", { params });
export const getUser = (userId: string) => api.get(`/users/${userId}`);
export const updateUser = (userId: string, data: any) => api.patch(`/users/${userId}`, data);
export const deleteUser = (userId: string) => api.delete(`/users/${userId}`);
export const findUserByDob = (data: any) => api.post("/users/useridbydob", data);

// 📜 Role Management APIs
export const createRole = (data: any) => api.post("/roles", data);
export const getRoles = () => api.get("/roles");
export const getRole = (id: string) => api.get(`/roles/${id}`);
export const updateRole = (id: string, data: any) => api.put(`/roles/${id}`, data);
export const deleteRole = (id: string) => api.delete(`/roles/${id}`);
export const assignRole = (data: any) => api.post("/roles/assign", data);
export const assignDefaultRole = (data: any) => api.post("/roles/assign-default", data);
export const getOrgRoles = (orgId: string) => api.get(`/roles/organization/${orgId}`);

// 👥 Employee Management APIs
export const getDashboardStats = (organizationId?: string) => {
  if (organizationId) {
    return api.get("/employees/dashboard-stats", { 
      params: { organizationId } 
    });
  }
  return api.get("/employees/dashboard-stats");
};

export const createEmployee = (data: any) => api.post("/employees", data);
export const getEmployees = (organizationId: string, status?: string) =>
  api.get("/employees", { params: { organizationId, ...(status ? { status } : {}), _fresh: Date.now() } }).then((response) => {
    if (!status || ["active", "all"].includes(status.toLowerCase())) {
      response.data = Array.isArray(response.data) ? response.data.filter(isActiveEmployee) : [];
    }
    return response;
  });
export const getEmployeeSelector = (params: { organizationId: string; search?: string; departmentId?: string; designationId?: string; limit?: number }) =>
  api.get("/employees/selector", { params }).then((response) => ({ ...response, data: Array.isArray(response.data) ? response.data.filter(isActiveEmployee) : [] }));
export const getEmployee = (id: string) => api.get(`/employees/${id}`);
export const updateEmployee = (id: string, data: any) => api.put(`/employees/${id}`, data);
export const deleteEmployee = (id: string) => api.delete(`/employees/${id}`);
export const getEmployeeByUserId = (userId: string) => api.get(`/employees/by-user/${userId}`);
export const updateMyEmployeeProfile = (data: { contactNumber?: string; panNumber?: string; aadhaarNumber?: string }) =>
  api.put("/employees/me", data);
export const getEmployeeProjects = (id: string) => api.get(`/employees/${id}/projects`);
export const assignEmployeeProject = (id: string, data: { projectId: string; projectSource?: 'internal' | 'client'; managerId?: string; managerType?: 'PRIMARY' | 'SECONDARY'; role?: string }) =>
  api.post(`/employees/${id}/projects`, data);
export const updateEmployeeProject = (id: string, assignmentId: string, data: { projectId?: string; projectSource?: 'internal' | 'client'; managerId?: string | null; managerType?: 'PRIMARY' | 'SECONDARY'; role?: string }) =>
  api.put(`/employees/${id}/projects/${assignmentId}`, data);
export const removeEmployeeProject = (id: string, assignmentId: string) =>
  api.delete(`/employees/${id}/projects/${assignmentId}`);

// 👥 Multi-Manager APIs
export const getEmployeeManagers = (employeeId: string) =>
  api.get(`/employees/${employeeId}/managers`);
export const assignEmployeeManager = (
  employeeId: string,
  data: {
    managerId: string;
    projectId?: string;
    projectSource?: 'internal' | 'client';
    role?: string;
    managerType?: 'PRIMARY' | 'SECONDARY';
  },
) => api.post(`/employees/${employeeId}/managers`, data);
export const removeEmployeeManager = (employeeId: string, managerId: string) =>
  api.delete(`/employees/${employeeId}/managers/${managerId}`);
export const setPrimaryEmployeeManager = (employeeId: string, managerId: string) =>
  api.patch(`/employees/${employeeId}/primary-manager/${managerId}`);

// 💻 Company Assets & Clearance APIs
export const getEmployeeAssets = (employeeId: string) =>
  api.get(`/employees/${employeeId}/assets`);
export const createEmployeeAsset = (employeeId: string, data: any) =>
  api.post(`/employees/${employeeId}/assets`, data);
export const updateEmployeeAsset = (employeeId: string, assetId: string, data: any) =>
  api.patch(`/employees/${employeeId}/assets/${assetId}`, data);
export const returnEmployeeAsset = (employeeId: string, assetId: string, data: any) =>
  api.post(`/employees/${employeeId}/assets/${assetId}/return`, data);
export const deleteEmployeeAsset = (employeeId: string, assetId: string) =>
  api.delete(`/employees/${employeeId}/assets/${assetId}`);
export const getMyPendingAssets = () => api.get("/employees/me/assets/pending");
export const acknowledgeAsset = (assetId: string) =>
  api.post(`/employees/me/assets/${assetId}/acknowledge`);
export const getEmployeeClearance = (employeeId: string) =>
  api.get(`/employees/${employeeId}/clearance`);

export const getEmployeeAssignedProjects = (employeeId: string) =>
  api.get(`/employees/${employeeId}/assigned-projects`);

// 📁 Real Employee Documents APIs
export const getEmployeeDocuments = (employeeId: string, category?: string) =>
  api.get(`/employees/${employeeId}/documents`, {
    params: category ? { category } : {},
  });
export const createEmployeeDocument = (employeeId: string, data: any) =>
  api.post(`/employees/${employeeId}/documents`, data);
export const deleteEmployeeDocument = (employeeId: string, documentId: string) =>
  api.delete(`/employees/${employeeId}/documents/${documentId}`);

// 📄 Full & Final Settlement APIs
export const getEmployeeSettlement = (employeeId: string) =>
  api.get(`/employees/${employeeId}/final-settlement`);
export const saveEmployeeSettlement = (employeeId: string, data: any) =>
  api.post(`/employees/${employeeId}/final-settlement`, data);
export const downloadSettlementPdf = (employeeId: string) =>
  api.get(`/employees/${employeeId}/final-settlement/pdf`, {
    responseType: 'blob',
  });

// 📝 Document Templates & Letters APIs
export const getDocumentTemplates = () =>
  api.get('/employees/document-templates');
export const getDocumentTemplateByType = (type: string) =>
  api.get(`/employees/document-templates/${type}`);
export const saveDocumentTemplate = (data: { templateType: string; templateName: string; content: string; isActive?: boolean }) =>
  api.post('/employees/document-templates', data);
export const updateDocumentTemplate = (id: string, data: { templateName?: string; content?: string; isActive?: boolean }) =>
  api.put(`/employees/document-templates/${id}`, data);
export const resetDocumentTemplate = (templateType: string) =>
  api.post('/employees/document-templates/reset-default', { templateType });
export const previewEmployeeLetter = (employeeId: string, data: { templateType: string; templateId?: string; customContent?: string }) =>
  api.post(`/employees/${employeeId}/letters/preview`, data);
export const downloadEmployeeLetterPdf = (employeeId: string, type: string, customContent?: string) =>
  api.get(`/employees/${employeeId}/letters/${type}/pdf`, {
    params: customContent ? { customContent } : {},
    responseType: 'blob',
  });

export const updateMyPassword = (userId: string, data: { password: string; currentPassword: string }) =>
  api.patch(`/users/${userId}`, data);
export const getEmployeeHierarchy = (organizationId: string, employeeId?: string) =>
  api.get("/employees/hierarchy", { params: { organizationId, employeeId } });
export const validateEmployee = (data: { organizationId: string; employeeId?: string; reportingTo: string }) =>
  api.post("/employees/validate", data);

// 🎂 Birthday APIs (Updated - Real API)
export const getEmployeeBirthdays = (organizationId: string, days: number = 30) => 
  api.get("/employees/birthdays/upcoming", { 
    params: { organizationId, days } 
  });

// 🏢 Department & Designation APIs (Updated - Real APIs)
export const getDepartments = (organizationId: string) => 
  api.get("/departments", { params: { organizationId } });

export const getDesignations = (organizationId: string, departmentId?: string) =>
  api.get("/designations", { params: { organizationId, departmentId } });

export const createDepartment = (data: any) => api.post("/departments", data);
export const updateDepartment = (id: string, data: any) => api.put(`/departments/${id}`, data);
export const deleteDepartment = (id: string) => api.delete(`/departments/${id}`);

export const createDesignation = (data: any) => api.post("/designations", data);
export const updateDesignation = (id: string, data: any) => api.put(`/designations/${id}`, data);
export const deleteDesignation = (id: string) => api.delete(`/designations/${id}`);

// 📊 Department Statistics API
export const getDepartmentStatistics = (organizationId: string) => 
  api.get("/departments/statistics", { params: { organizationId } });

// 🚀 NEW: Single Dashboard Summary API
export const getDashboardSummary = () => api.get("/dashboard/summary");

// 🕒 Attendance APIs
export const getAttendanceSettings = (organizationId: string) =>
  api.get("/attendance/settings", { params: { organizationId } });
export const updateAttendanceSettings = (organizationId: string, data: any) =>
  api.put("/attendance/settings", data, { params: { organizationId } });
export const createWifiLocation = (data: any) => api.post("/attendance/wifi-locations", data);
export const getWifiLocations = (organizationId: string) => api.get("/attendance/wifi-locations", { params: { organizationId } });
export const updateWifiLocation = (id: string, data: any) => api.put(`/attendance/wifi-locations/${id}`, data);
export const deleteWifiLocation = (id: string) => api.delete(`/attendance/wifi-locations/${id}`);
export const getBranches = (organizationId: string) => api.get("/attendance/branches", { params: { organizationId } });
export const createBranch = (data: any) => api.post("/attendance/branches", data);
export const updateBranch = (id: string, data: any) => api.put(`/attendance/branches/${id}`, data);
export const deleteBranch = (id: string) => api.delete(`/attendance/branches/${id}`);
export const getShifts = (organizationId: string) => api.get("/attendance/shifts", { params: { organizationId } });
export const createShift = (data: any) => api.post("/attendance/shifts", data);
export const updateShift = (id: string, data: any) => api.put(`/attendance/shifts/${id}`, data);
export const deleteShift = (id: string) => api.delete(`/attendance/shifts/${id}`);
export const registerDevice = (data: any) => api.post("/attendance/devices", data);
export const logAttendance = (data: any) => api.post("/attendance/log", data);
export const logAttendanceBypass = (data: FormData) => api.post("/attendance/bypass", data, {
  headers: { 'Content-Type': 'multipart/form-data' },
});
export const getTodayLogs = (params: any) => api.get("/attendance/today-logs", { params });
export const toggleBreakStatus = (data: any) => api.post("/attendance/break/toggle", data);
export const getBreakStatus = (params: { organizationId: string; userId: string }) =>
  api.get("/attendance/break/status", { params });
export const getLiveBreakOverview = (organizationId: string) =>
  api.get("/attendance/break/live", { params: { organizationId } });
export const getAttendanceSummary = (userId: string, params: any) => api.get(`/attendance/summary/${userId}`, { params });
export const getMonthlyAttendance = (params: any) => api.get("/attendance/monthly", { params });
export const getDailyStats = (params: any) => api.get("/attendance/daily-stats", { params });
export const getAttendanceByDate = (params: any) => api.get("/attendance/by-date", { params });
export const processDailySummary = (params?: any) => api.post("/attendance/process-daily-summary", {}, { params });
export const getTodayAnomalies = () => api.get("/attendance/anomalies/today");

// 🔐 Attendance Biometric / WebAuthn Verification APIs
export const getAttendanceVerificationStatus = () =>
  api.get("/attendance/verification/status");
export const getWebAuthnRegisterOptions = (enrollmentRequestId: string, deviceLabel?: string) =>
  api.post("/attendance/verification/webauthn/register/options", { enrollmentRequestId, deviceLabel });
export const verifyWebAuthnRegister = (data: {
  challengeId: string;
  response: unknown;
  deviceLabel?: string;
}) => api.post("/attendance/verification/webauthn/register/verify", data);
export const getWebAuthnAuthOptions = (action: "check-in" | "check-out") =>
  api.post("/attendance/verification/webauthn/authentication/options", { action });
export const verifyWebAuthnAuth = (data: {
  challengeId: string;
  response: unknown;
}) => api.post("/attendance/verification/webauthn/authentication/verify", data);
export const revokeWebAuthnCredential = (credentialRecordId: string) =>
  api.post(`/attendance/verification/webauthn/credentials/${credentialRecordId}/revoke`);
export const recoverWebAuthnCredentials = (data: {
  currentPassword: string;
  deviceLabel?: string;
  reason?: string;
}) => api.post("/attendance/verification/webauthn/recover", data);

export interface PasskeyEnrollmentRequest {
  id: string; userId: string; rpId: string; deviceLabel: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "COMPLETED" | "EXPIRED";
  isCurrentSession: boolean; expiresAt: string; createdAt: string;
  employeeName?: string;
}
export interface AdminPasskeyCredential {
  id: string; userId: string; employeeName?: string; deviceLabel: string;
  rpId: string; backedUp: boolean; createdAt: string; lastUsedAt?: string;
}
export const listMyPasskeyEnrollmentRequests = () =>
  api.get<PasskeyEnrollmentRequest[]>("/attendance/verification/webauthn/enrollment-requests");
export const getPasskeyApprovalOptions = (id: string) =>
  api.post(`/attendance/verification/webauthn/enrollment-requests/${id}/approval/options`, {});
export const verifyPasskeyApproval = (id: string, data: { challengeId: string; response: unknown }) =>
  api.post(`/attendance/verification/webauthn/enrollment-requests/${id}/approval/verify`, data);
export const listAdminPasskeyEnrollmentRequests = () =>
  api.get<PasskeyEnrollmentRequest[]>("/attendance/verification/webauthn/admin/enrollment-requests");
export const reviewAdminPasskeyEnrollmentRequest = (id: string, action: "approve" | "reject") =>
  api.post(`/attendance/verification/webauthn/admin/enrollment-requests/${id}/${action}`, {});
export const listAdminPasskeyCredentials = (page: number) =>
  api.get<{ total: number; page: number; credentials: AdminPasskeyCredential[] }>("/attendance/verification/webauthn/admin/credentials", { params: { page } });

export const authorizeAttendanceFallback = (data: {
  action: "check-in" | "check-out";
  source: "PWA" | "ANDROID";
  reason: string;
  capabilitySnapshot?: Record<string, any>;
}) => api.post("/attendance/verification/fallback/authorize", data);

// 📝 Timesheet APIs
export const createTimesheet = (data: any) => api.post("/timesheets", data);
export const createTimesheetBatch = (data: any) => api.post("/timesheets/batch", data);
export const getTimesheets = (params: any) => api.get("/timesheets", { params });
export const getCurrentTimesheetWeek = () => api.get("/timesheets/current-week");
export const getManagerTimesheets = (params: any) => api.get("/timesheets/manager", { params });
export const updateTimesheetEntry = (id: string, data: any) => api.patch(`/timesheets/${id}`, data);
export const deleteTimesheetEntry = (id: string) => api.delete(`/timesheets/${id}`);
export const approveTimesheetDay = (data: any) => api.post("/timesheets/day-approval", data);

// 🧑‍💼 Client & Project APIs
export const getClients = (params: any) => api.get("/clients", { params });
export const createClient = (data: any) => api.post("/clients", data);
export const updateClient = (id: string, data: any) => api.put(`/clients/${id}`, data);
export const deleteClient = (id: string) => api.delete(`/clients/${id}`);

// Client-linked projects (under /client-projects)
export const getClientProjects = (params: any) => api.get("/client-projects", { params });
export const getClientProject = (id: string) => api.get(`/client-projects/${id}`);
export const createClientProject = (data: any) => api.post("/client-projects", data);
export const updateClientProject = (id: string, data: any) => api.put(`/client-projects/${id}`, data);
export const deleteClientProject = (id: string) => api.delete(`/client-projects/${id}`);
export const getMyClientProjects = () => api.get("/client-projects/my");
export const updateClientProjectCompletion = (id: string, completionPercent: number) =>
  api.put(`/client-projects/${id}/completion`, { completionPercent });
export const getClientProjectTimesheetsSummary = (id: string) =>
  api.get(`/client-projects/${id}/timesheets-summary`);

// PM Projects (under /projects)
export const getProjects = (params?: any) => api.get("/projects", { params });
export const createProject = (data: any) => api.post("/projects", data);
export const updateProject = (id: string, data: any) => api.patch(`/projects/${id}`, data);
export const deleteProject = (id: string) => api.delete(`/projects/${id}`);
export const getMyProjects = () => api.get('/projects/my');
export const getProject = (id: string) => api.get(`/projects/${id}`);
export const getProjectTimesheets = (
  id: string,
  params?: {
    organizationId?: string;
    fromDate?: string;
    toDate?: string;
    page?: number;
    limit?: number;
  },
) => api.get(`/projects/${id}/timesheets`, { params });
export const assignProjectMembers = (id: string, userIds: string[]) =>
  api.post(`/projects/${id}/members`, { userIds });
export const removeProjectMember = (id: string, userId: string) =>
  api.delete(`/projects/${id}/members/${userId}`);

// Employee Assignment APIs (for managers to assign employees to projects)
export const getProjectEmployees = (id: string) => api.get(`/projects/${id}/employees`);
export const assignProjectEmployees = (
  id: string,
  userIdsOrAssignments: string[] | Array<{ userId: string; role?: string }>,
) =>
  api.post(
    `/projects/${id}/employees`,
    Array.isArray(userIdsOrAssignments) &&
      typeof userIdsOrAssignments[0] === "object"
      ? { assignments: userIdsOrAssignments }
      : { userIds: userIdsOrAssignments as string[] },
  );
export const removeProjectEmployee = (id: string, userId: string) =>
  api.delete(`/projects/${id}/employees/${userId}`);
export const updateProjectMemberRole = (
  id: string,
  userId: string,
  role: string,
) => api.patch(`/projects/${id}/members/${userId}/role`, { role });
export const getProjectDocuments = (id: string) => api.get(`/projects/${id}/documents`);
export const createProjectDocument = (
  id: string,
  data: {
    title: string;
    fileUrl: string;
    fileName?: string;
    mimeType?: string;
    fileSize?: number;
    description?: string;
  },
) => api.post(`/projects/${id}/documents`, data);
export const updateProjectDocument = (
  id: string,
  documentId: string,
  data: Partial<{
    title: string;
    fileUrl: string;
    fileName: string;
    mimeType: string;
    fileSize: number;
    description: string;
  }>,
) => api.patch(`/projects/${id}/documents/${documentId}`, data);
export const deleteProjectDocument = (id: string, documentId: string) =>
  api.delete(`/projects/${id}/documents/${documentId}`);
export const getProjectIssues = (id: string) => api.get(`/projects/${id}/issues`);
export const createProjectIssue = (
  id: string,
  data: {
    pageName: string;
    issueTitle: string;
    description?: string;
    imageUrl?: string;
    status?: "pending" | "resolved";
    assigneeUserId?: string | null;
  },
) => api.post(`/projects/${id}/issues`, data);
export const updateProjectIssue = (
  id: string,
  issueId: string,
  data: Partial<{
    pageName: string;
    issueTitle: string;
    description: string | null;
    imageUrl: string | null;
    status: "pending" | "resolved";
    assigneeUserId: string | null;
  }>,
) => api.patch(`/projects/${id}/issues/${issueId}`, data);
export const getProjectTestSheet = (id: string) => api.get(`/projects/${id}/test-sheet`);
export const updateProjectTestSheetColumns = (
  id: string,
  data: { columnHeaders: Record<string, string> },
) => api.patch(`/projects/${id}/test-sheet/columns`, data);
export const createProjectTestSheetTab = (
  id: string,
  data: { name: string },
) => api.post(`/projects/${id}/test-sheet/tabs`, data);
export const updateProjectTestSheetTab = (
  id: string,
  tabId: string,
  data: Partial<{ name: string; orderIndex: number }>,
) => api.patch(`/projects/${id}/test-sheet/tabs/${tabId}`, data);
export const createProjectTestCase = (
  id: string,
  tabId: string,
  data: {
    caseCode?: string;
    title: string;
    steps?: string;
    expectedResult?: string;
    actualResult?: string;
    qaUserId?: string | null;
    developerUserId?: string | null;
    status?: "pending" | "resolved";
  },
) => api.post(`/projects/${id}/test-sheet/tabs/${tabId}/cases`, data);
export const updateProjectTestCase = (
  id: string,
  testCaseId: string,
  data: Partial<{
    caseCode: string | null;
    title: string;
    steps: string | null;
    expectedResult: string | null;
    actualResult: string | null;
    qaUserId: string | null;
    developerUserId: string | null;
    status: "pending" | "resolved";
  }>,
) => api.patch(`/projects/${id}/test-sheet/cases/${testCaseId}`, data);
export const deleteProjectTestCase = (id: string, testCaseId: string) =>
  api.delete(`/projects/${id}/test-sheet/cases/${testCaseId}`);
export const getMyTeamEmployees = () => api.get('/projects/managers/team');
export const getAllOrgEmployees = (params?: {
  search?: string;
  departmentId?: string;
  designationId?: string;
  limit?: number;
}) => api.get('/projects/org-employees', { params });

// Client Project Employee Assignment APIs
export const getClientProjectEmployees = (id: string) => api.get(`/client-projects/${id}/employees`);
export const assignClientProjectEmployees = (
  id: string,
  userIdsOrAssignments: string[] | Array<{ userId: string; role?: string }>,
) =>
  api.post(
    `/client-projects/${id}/employees`,
    Array.isArray(userIdsOrAssignments) &&
      typeof userIdsOrAssignments[0] === "object"
      ? { assignments: userIdsOrAssignments }
      : { userIds: userIdsOrAssignments as string[] },
  );
export const removeClientProjectEmployee = (id: string, userId: string) =>
  api.delete(`/client-projects/${id}/employees/${userId}`);
export const getClientProjectDocuments = (id: string) =>
  api.get(`/client-projects/${id}/documents`);
export const createClientProjectDocument = (
  id: string,
  data: {
    title: string;
    fileUrl: string;
    fileName?: string;
    mimeType?: string;
    fileSize?: number;
    description?: string;
  },
) => api.post(`/client-projects/${id}/documents`, data);
export const updateClientProjectDocument = (
  id: string,
  documentId: string,
  data: Partial<{
    title: string;
    fileUrl: string;
    fileName: string;
    mimeType: string;
    fileSize: number;
    description: string;
  }>,
) => api.patch(`/client-projects/${id}/documents/${documentId}`, data);
export const deleteClientProjectDocument = (id: string, documentId: string) =>
  api.delete(`/client-projects/${id}/documents/${documentId}`);
export const getClientProjectLinks = (id: string) =>
  api.get(`/client-projects/${id}/links`);
export const createClientProjectLink = (id: string, data: { title: string; url: string }) =>
  api.post(`/client-projects/${id}/links`, data);
export const deleteClientProjectLink = (id: string, linkId: string) =>
  api.delete(`/client-projects/${id}/links/${linkId}`);
export const getClientProjectTestSheet = (id: string) => api.get(`/client-projects/${id}/test-sheet`);
export const updateClientProjectTestSheetColumns = (
  id: string,
  data: { columnHeaders: Record<string, string> },
) => api.patch(`/client-projects/${id}/test-sheet/columns`, data);
export const createClientProjectTestSheetTab = (
  id: string,
  data: { name: string },
) => api.post(`/client-projects/${id}/test-sheet/tabs`, data);
export const updateClientProjectTestSheetTab = (
  id: string,
  tabId: string,
  data: Partial<{ name: string; orderIndex: number }>,
) => api.patch(`/client-projects/${id}/test-sheet/tabs/${tabId}`, data);
export const createClientProjectTestCase = (
  id: string,
  tabId: string,
  data: {
    caseCode?: string;
    title: string;
    steps?: string;
    expectedResult?: string;
    actualResult?: string;
    qaUserId?: string | null;
    developerUserId?: string | null;
    status?: "pending" | "resolved";
  },
) => api.post(`/client-projects/${id}/test-sheet/tabs/${tabId}/cases`, data);
export const updateClientProjectTestCase = (
  id: string,
  testCaseId: string,
  data: Partial<{
    caseCode: string | null;
    title: string;
    steps: string | null;
    expectedResult: string | null;
    actualResult: string | null;
    qaUserId: string | null;
    developerUserId: string | null;
    status: "pending" | "resolved";
  }>,
) => api.patch(`/client-projects/${id}/test-sheet/cases/${testCaseId}`, data);
export const deleteClientProjectTestCase = (id: string, testCaseId: string) =>
  api.delete(`/client-projects/${id}/test-sheet/cases/${testCaseId}`);

// Project Task APIs
export const createProjectTask = (projectId: string, data: {
  title: string;
  description?: string;
  assignedToUserId?: string;
  dueDate?: string;
  priority?: 'low' | 'medium' | 'high' | 'urgent';
}) => api.post(`/client-projects/${projectId}/tasks`, data);

export const getProjectTasks = (projectId: string) => api.get(`/client-projects/${projectId}/tasks`);

export const getMyAssignedTasks = () => api.get('/client-projects/tasks/my');

export const updateTaskStatus = (
  projectId: string,
  taskId: string,
  status: 'pending' | 'in_progress' | 'issue' | 'completed' | 'cancelled',
) =>
  api.put(`/client-projects/${projectId}/tasks/${taskId}/status`, { status });

export const deleteProjectTask = (projectId: string, taskId: string) =>
  api.delete(`/client-projects/${projectId}/tasks/${taskId}`);

// ─── Assign Work (standalone menu, syncs with project tasks/issues) ────────
export interface WorkAssignment {
  id: string;
  type: "client" | "internal";
  projectId: string | null;
  projectName: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  progressPercent: number;
  completedPointIndexes?: number[] | null;
  workReport: string | null;
  imageUrl: string | null;
  dueDate: string | null;
  assignedToUserId: string | null;
  assignedByUserId: string;
  assignedToUser: { id: string; firstName: string; lastName: string } | null;
  assignedByUser: { id: string; firstName: string; lastName: string } | null;
  completedAt: string | null;
  assignedAt: string | null;
  createdAt: string;
  updatedAt: string | null;
  assignmentKind?: "regular" | "external";
  externalAssignerName?: string | null;
  assignmentDate?: string | null;
  assignmentRemarks?: string | null;
  canEdit?: boolean;
  canDelete?: boolean;
}

export interface AssignWorkOptions {
  currentUserId?: string;
  canViewAllAssignments?: boolean;
  projects: Array<{ id: string; name: string; source: "client" | "internal" }>;
  employees: Array<{ userId: string; firstName: string; lastName: string; employeeCode?: string; workEmail?: string; departmentId?: string | null; designationId?: string | null; department?: { id: string; name: string } | null; designation?: { id: string; name: string } | null; status?: string; isActive?: boolean }>;
}

export const getAssignWorkOptions = async () => {
  const response = await api.get<AssignWorkOptions>("/assign-work/options", { params: { _fresh: Date.now() } });
  const employees = Array.isArray(response.data.employees) ? response.data.employees : [];
  let currentUserId = response.data.currentUserId;
  let verifiedEmployees = employees.filter(isActiveEmployee);
  if (!currentUserId || employees.some((employee) => typeof employee.status !== "string" || typeof employee.isActive !== "boolean")) {
    const { data: profile } = await getProfile();
    if (!profile.organizationId) throw new Error("Employee organization is unavailable");
    const { data: activeEmployees } = await getEmployees(profile.organizationId, "active");
    const activeUserIds = new Set((activeEmployees as Array<{ userId: string }>).map((employee) => employee.userId));
    currentUserId = currentUserId || profile.userId || profile.id;
    verifiedEmployees = employees.filter((employee) => activeUserIds.has(employee.userId) &&
      (employee.status == null || (typeof employee.status === "string" && employee.status.trim().toLowerCase() === "active")) && employee.isActive !== false);
  }
  if (!currentUserId) throw new Error("Current employee is unavailable");
  return { ...response, data: { ...response.data, currentUserId, employees: verifiedEmployees } };
};
export const createAssignWork = (data: {
  assignmentKind?: "regular" | "external";
  externalAssignerName?: string;
  assignmentDate?: string;
  assignmentRemarks?: string;
  status?: string;
  projectId?: string;
  source?: "client" | "internal";
  otherProjectName?: string;
  title: string;
  description: string;
  assignedToUserId?: string;
  assignedToUserIds?: string[];
  dueDate?: string;
  priority?: "low" | "medium" | "high" | "urgent";
  imageUrl?: string;
}) => api.post("/assign-work", data);
export const getAllAssignments = (params?: {
  month?: number; year?: number; search?: string; assignmentKind?: string;
  status?: string; priority?: string; assignedToUserId?: string;
}) =>
  api.get<WorkAssignment[]>("/assign-work", { params: params });

export const getMyAssignments = (params?: { month?: number; year?: number }) =>
  api.get<WorkAssignment[]>("/assign-work/my", { params: params });

export const getAssignmentsByMe = (params?: { month?: number; year?: number }) =>
  api.get<WorkAssignment[]>("/assign-work/assigned-by-me", { params: params });
export const updateAssignmentProgress = (
  id: string,
  data: {
    status?: string;
    progressPercent?: number;
    completedPointIndexes?: number[];
    workReport?: string;
    source?: "client" | "internal";
  },
) => api.put(`/assign-work/${id}/progress`, data);
export const deleteAssignment = (id: string, source: "client" | "internal") =>
  api.delete(`/assign-work/${id}`, { params: { source } });

export const updateAssignment = (id: string, data: {
  source: "client" | "internal";
  title: string;
  description: string;
  assignedToUserId?: string;
  dueDate?: string | null;
  priority?: "low" | "medium" | "high" | "urgent";
  imageUrl?: string;
  externalAssignerName?: string;
  assignmentDate?: string;
  assignmentRemarks?: string;
}) => api.put(`/assign-work/${id}`, data);

// 🕒 Enhanced attendance report fetcher
export const getAttendanceReport = async (params: {
  organizationId: string;
  fromDate: string;
  toDate: string;
  search?: string;
  status?: string;
}) => {
  const endpoints = [
    '/attendance/by-date',
    '/attendance/monthly',
    '/attendance/today-logs',
    '/attendance/summary'
  ];

  for (const endpoint of endpoints) {
    try {
      console.log(`Trying attendance endpoint: ${endpoint}`);
      
      let apiParams: any = { ...params };
      
      if (endpoint === '/attendance/by-date') {
        apiParams = {
          organizationId: params.organizationId,
          date: params.fromDate,
          search: params.search,
          status: params.status,
          page: 1,
          limit: 100,
        };
      } else if (endpoint === '/attendance/monthly') {
        const date = new Date(params.fromDate);
        apiParams = {
          organizationId: params.organizationId,
          month: date.getMonth() + 1,
          year: date.getFullYear(),
        };
      } else if (endpoint === '/attendance/today-logs') {
        apiParams = {
          organizationId: params.organizationId,
          userId: 'all',
        };
      }

      const response = await api.get(endpoint, { params: apiParams });
      
      if (response.data && 
          ((Array.isArray(response.data) && response.data.length > 0) ||
           (response.data.results && response.data.results.length > 0) ||
           (response.data.data && response.data.data.length > 0))) {
        console.log(`Success with endpoint: ${endpoint}`, response.data);
        return response;
      }
    } catch (error: any) {
      console.log(`Failed endpoint ${endpoint}:`, error.message);
      continue;
    }
  }

  console.log('All attendance endpoints failed, returning empty data');
  return { data: { results: [], data: [] } };
};

// ✈️ Leave Management APIs
export const getLeaveTypes = (orgId: string, gender?: string) =>
  api.get(`/leave/types/${orgId}`, gender ? { params: { gender } } : undefined);
export const createLeaveType = (data: any) => api.post(`/leave/types`, data);
export const updateLeaveType = (id: string, data: any) => api.put(`/leave/types/${id}`, data);
export const deleteLeaveType = (id: string) => api.delete(`/leave/types/${id}`);
export const getLeaveBalance = (userId: string) => api.get(`/leave/balance/${userId}`);
export const applyLeave = (userId: string, data: any) => api.post(`/leave/apply/${userId}`, data);
export const approveLeave = (requestId: string, approverId: string, data: any) => api.post(`/leave/approve/${requestId}/${approverId}`, data);
export const getPendingLeaves = (approverId: string) => api.get(`/leave/pending/${approverId}`);
export const getAllLeaveApprovals = (approverId: string) => api.get(`/leave/my-approvals/${approverId}`);
export const getLeaveRequests = (userId: string) => api.get(`/leave/requests/${userId}`);
export const deleteLeaveRequest = (requestId: string, userId: string) =>
  api.delete(`/leave/requests/${requestId}/${userId}`);
export const getAllLeaveRequests = (orgId: string) => api.get(`/leave/all/${orgId}`);
export const createApprovalAssignment = (data: any) => api.post('/leave/approval-assignments', data);
export const getApprovalAssignments = (userId: string) => api.get(`/leave/approval-assignments/${userId}`);
export const getApprovalAssignmentsByOrg = (orgId: string) => api.get(`/leave/approval-assignments/org/${orgId}`);
export const deleteApprovalAssignment = (id: string) => api.delete(`/leave/approval-assignments/${id}`);
export const initializeLeaveBalance = (data: any) => api.post('/leave/balance/initialize', data);
export const setLeaveBalanceTemplates = (data: any) => api.post('/leave/balance-templates', data);
export const getLeaveBalanceTemplates = (orgId: string, employmentType?: string) =>
  api.get(`/leave/balance-templates/${orgId}`, { params: { employmentType } });
export const setEmployeeLeaveLimit = (data: any) => api.post('/leave/employee-limits', data);
export const getEmployeeLeaveLimits = (userId: string, orgId: string) =>
  api.get(`/leave/employee-limits/${userId}/${orgId}`);
export const updateEmployeeLeaveLimit = (userId: string, leaveTypeId: string, data: any) =>
  api.put(`/leave/employee-limits/${userId}/${leaveTypeId}`, data);
export const deleteEmployeeLeaveLimit = (userId: string, leaveTypeId: string) =>
  api.delete(`/leave/employee-limits/${userId}/${leaveTypeId}`);

// 🔄 Leave Reconciliation APIs
export const reconcileLeaveRequest = (requestId: string) =>
  api.post(`/leave/reconcile/${requestId}`);
export const reconcileAllLeaves = (orgId: string) =>
  api.post(`/leave/reconcile-all/${orgId}`);

// 🏠 WFH Management APIs
export const applyWfh = (userId: string, data: any) => api.post(`/wfh/apply/${userId}`, data);
export const approveWfh = (requestId: string, approverId: string, data: any) => api.post(`/wfh/approve/${requestId}/${approverId}`, data);
export const getPendingWfh = (approverId: string) => api.get(`/wfh/pending/${approverId}`);
export const getWfhRequests = (userId: string) => api.get(`/wfh/requests/${userId}`);
export const deleteWfhRequest = (requestId: string, userId: string) =>
  api.delete(`/wfh/requests/${requestId}/${userId}`);
export const getAllWfhRequests = (orgId: string) => api.get(`/wfh/all/${orgId}`);
export const getAllWfhApprovals = (approverId: string) => api.get(`/wfh/my-approvals/${approverId}`);
export const createWfhAssignment = (data: any) => api.post('/wfh/approval-assignments', data);
export const getWfhAssignments = (userId: string) => api.get(`/wfh/approval-assignments/${userId}`);
export const getWfhAssignmentsByOrg = (orgId: string) => api.get(`/wfh/approval-assignments/org/${orgId}`);
export const deleteWfhAssignment = (id: string) => api.delete(`/wfh/approval-assignments/${id}`);
export const getWfhBalance = (userId: string) => api.get(`/wfh/balance/${userId}`);
export const initializeWfhBalance = (data: any) => api.post('/wfh/balance/initialize', data);
export const setWfhBalanceTemplates = (data: any) => api.post('/wfh/balance-templates', data);
export const getWfhBalanceTemplates = (orgId: string, employmentType?: string) =>
  api.get(`/wfh/balance-templates/${orgId}`, { params: { employmentType } });
export const setEmployeeWfhLimit = (data: any) => api.post('/wfh/employee-limits', data);
export const getEmployeeWfhLimit = (userId: string, orgId: string) =>
  api.get(`/wfh/employee-limits/${userId}/${orgId}`);
export const updateEmployeeWfhLimit = (userId: string, data: any) =>
  api.put(`/wfh/employee-limits/${userId}`, data);
export const deleteEmployeeWfhLimit = (userId: string) =>
  api.delete(`/wfh/employee-limits/${userId}`);

// 🏢 Employee Work Arrangement APIs (Office / Hybrid / Permanent Remote)
export const getMyWorkArrangement = () => api.get('/wfh/work-arrangement/me');
export const getMyWorkArrangementStatus = () =>
  api.get('/wfh/work-arrangement/me/status');
export const getWorkArrangementsByOrg = (organizationId: string) =>
  api.get(`/wfh/work-arrangement/org/${organizationId}`);
export const getEmployeeWorkArrangement = (userId: string) =>
  api.get(`/wfh/work-arrangement/${userId}`);
export const setEmployeeWorkArrangement = (data: any) =>
  api.post('/wfh/work-arrangement', data);
export const updateEmployeeWorkArrangement = (userId: string, data: any) =>
  api.put(`/wfh/work-arrangement/${userId}`, data);
export const deleteEmployeeWorkArrangement = (userId: string) =>
  api.delete(`/wfh/work-arrangement/${userId}`);

// ✈️ Enhanced leave report fetcher
export const getLeaveReport = async (params: {
  organizationId: string;
  fromDate: string;
  toDate: string;
}) => {
  const endpoints = [
    '/leave/reports',
    '/leave/requests', 
    '/leave/history',
    '/leave/pending'
  ];

  for (const endpoint of endpoints) {
    try {
      console.log(`Trying leave endpoint: ${endpoint}`);
      const response = await api.get(endpoint, { params });
      
      if (response.data && 
          ((Array.isArray(response.data) && response.data.length > 0) ||
           (response.data.results && response.data.results.length > 0) ||
           (response.data.data && response.data.data.length > 0))) {
        console.log(`Success with leave endpoint: ${endpoint}`);
        return response;
      }
    } catch (error: any) {
      console.log(`Failed leave endpoint ${endpoint}:`, error.message);
      continue;
    }
  }

  console.log('All leave endpoints failed, returning empty data');
  return { data: [] };
};

// 📝 User Activities APIs
export const createUserActivity = (data: any) => api.post("/user-activities", data);
export const getUserActivities = (params?: any) => api.get("/user-activities", { params });

// 📊 Polls APIs
export const saveResponse = (data: any) => api.post("/polls/save-response", data);
export const createPoll = (data: any, organizationId?: string) => {
  const params = organizationId ? { params: { organizationId } } : {};
  return api.post("/polls", data, params);
};
export const deletePoll = (id: string, organizationId?: string) => {
  const params = organizationId ? { params: { organizationId } } : {};
  return api.delete(`/polls/${id}`, params);
};
export const updatePoll = (id: string, data: any, organizationId?: string) => {
  const params = organizationId ? { params: { organizationId } } : {};
  return api.patch(`/polls/${id}`, data, params);
};
export const getPolls = (organizationId?: string) => {
  const params = organizationId ? { params: { organizationId } } : {};
  return api.get("/polls", params);
};
export const getActivePoll = (userId?: string, organizationId?: string) => {
  const params: any = { params: { userId } };
  if (organizationId) {
    params.params.organizationId = organizationId;
  }
  return api.get("/polls/active", params);
};
export const getPoll = (id: string, organizationId?: string) => {
  const params = organizationId ? { params: { organizationId } } : {};
  return api.get(`/polls/${id}`, params);
};
export const addQuestion = (id: string, data: any, organizationId?: string) => {
  const params = organizationId ? { params: { organizationId } } : {};
  return api.post(`/polls/${id}/questions`, data, params);
};
export const getQuestions = (id: string, organizationId?: string) => {
  const params = organizationId ? { params: { organizationId } } : {};
  return api.get(`/polls/${id}/questions`, params);
};
export const getPollAnalytics = (pollId: string, organizationId?: string) => {
  const params = organizationId ? { params: { organizationId } } : {};
  return api.get(`/polls/${pollId}/analytics`, params);
};
export const getPollsSummary = (organizationId?: string) => {
  const params = organizationId ? { params: { organizationId } } : {};
  return api.get("/polls/summary", params);
};
export const getActivePollsWithAnalytics = (organizationId?: string) => {
  const params = organizationId ? { params: { organizationId } } : {};
  return api.get("/polls/active-with-analytics", params);
};




// 📢 Notice APIs
export const getActiveNotices = () => api.get("/notices/active");
export const createNotice = (data: any) => api.post("/notices", data);
export const getNotices = () => api.get("/notices");

// 📝 Posts/Community APIs
export const getPosts = (organizationId: string) => api.get("/posts", { params: { organizationId } });
export const getLatestPosts = (params: { organizationId?: string; limit?: number }) => api.get("/posts/latest", { params });
export const getPost = (id: string) => api.get(`/posts/${id}`);
export const createPost = (data: {
  content: string;
  imageUrl?: string;
  postType?: string;
  authorId: string;
  organizationId: string;
  isPinned?: boolean;
}) => api.post("/posts", data);
export const updatePost = (id: string, data: {
  content?: string;
  imageUrl?: string;
  postType?: string;
  isPinned?: boolean;
}) => api.put(`/posts/${id}`, data);
export const deletePost = (id: string) => api.delete(`/posts/${id}`);
export const likePost = (postId: string, userId: string) => api.post(`/posts/${postId}/like`, { userId });
export const unlikePost = (postId: string, userId: string) => api.delete(`/posts/${postId}/like`, { params: { userId } });
export const getPostLikes = (postId: string) => api.get(`/posts/${postId}/likes`);
export const hasUserLiked = (postId: string, userId: string) => api.get(`/posts/${postId}/liked`, { params: { userId } });
export const commentPost = (postId: string, data: { userId: string; content: string }) => api.post(`/posts/${postId}/comments`, data);
export const getPostComments = (postId: string) => api.get(`/posts/${postId}/comments`);
export const deleteComment = (commentId: string) => api.delete(`/posts/comments/${commentId}`);
export const getPostCount = (organizationId: string) => api.get("/posts/count/all", { params: { organizationId } });

// 💬 Messaging APIs
export const createMessage = (data: {
  organizationId: string;
  recipientUserIds: string[];
  title: string;
  body: string;
  type?: string;
}) => api.post("/messages", data);
export const getInboxMessages = () => api.get("/messages/inbox");
export const markMessageRead = (messageId: string) =>
  api.post("/messages/read", { messageId });

// ⚙️ Common APIs
export const uploadFile = (data: any, params?: any) => api.post("/common/upload", data, { params });
export const getCurrentTime = () => api.get("/common/time/now");

// 🧾 Log Reports APIs
export const createLogReport = (data: any) => api.post("/logreports", data);
export const getLogReports = (params: any) => api.get("/logreports", { params });
export const deleteLogReport = (id: string) => api.delete(`/logreports/${id}`);
export const getLogReportSettings = (orgId: string) => api.get(`/logreports/settings/${orgId}`);
export const updateLogReportSettings = (orgId: string, data: any) => api.put(`/logreports/settings/${orgId}`, data);

// 🚀 NEW: Single Employee Management API
export const getEmployeeManagementData = (params?: {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  department?: string;
  designation?: string;
  joinDateFilter?: string;
  sortBy?: string;
  sortOrder?: string;
}) => api.get("/dashboard/employees", { params });

export const getAttendanceReport2 = (params: {
  organizationId: string;
  year: number;
  month: number;
  userIds?: string;
}) => api.get("/attendance/report", { params });

// 🔄 Workflow Management APIs
export const getWorkflows = () => api.get("/workflows");
export const getWorkflow = (id: string) => api.get(`/workflows/${id}`);
export const createWorkflow = (data: any) => api.post("/workflows", data);
export const updateWorkflow = (id: string, data: any) => api.put(`/workflows/${id}`, data);
export const deleteWorkflow = (id: string) => api.delete(`/workflows/${id}`);

// Workflow Steps APIs
export const addWorkflowStep = (workflowId: string, data: any) => api.post(`/workflows/${workflowId}/steps`, data);
export const updateWorkflowStep = (stepId: string, data: any) => api.put(`/workflows/steps/${stepId}`, data);
export const deleteWorkflowStep = (stepId: string) => api.delete(`/workflows/steps/${stepId}`);

// Workflow Assignment APIs  
export const addWorkflowAssignment = (stepId: string, data: any) => api.post(`/workflows/steps/${stepId}/assignments`, data);
export const updateWorkflowAssignment = (id: string, data: any) => api.put(`/workflows/assignments/${id}`, data);
export const deleteWorkflowAssignment = (id: string) => api.delete(`/workflows/assignments/${id}`);

// 🕐 Timeslip APIs
export const createTimeslip = (data: any) => api.post("/timeslips", data);
export const getTimeslips = (params?: { page?: number; limit?: number }) =>
  api.get("/timeslips", { params });
export const getTimeslipsByEmployee = (employeeId: string, params?: any) => 
  api.get(`/timeslips/employee/${employeeId}`, { params });
export const getTimeslip = (id: string) => api.get(`/timeslips/${id}`);
export const updateTimeslip = (id: string, data: any) => api.patch(`/timeslips/${id}`, data);
export const deleteTimeslip = (id: string) => api.delete(`/timeslips/${id}`);
export const approveTimeslip = (id: string, data: any) => api.post(`/timeslips/${id}/approve`, data);
export const batchUpdateTimeslipStatuses = (data: {
  timeslipIds: string[];
  status: "PENDING" | "APPROVED" | "REJECTED";
  approverId?: string;
}) => api.post(`/timeslips/batch-update-status`, data);
export const getTimeslipsByApprover = (approverId: string, params?: { 
  status?: string; 
  page?: number; 
  limit?: number; 
}) => api.get(`/timeslips/approver/${approverId}`, { params });
export const updateStepApprover = (stepId: string, approverId: string) =>
  api.put(`/workflows/steps/${stepId}/approver`, { approverId });


// Employee List API (for HR to select approvers)
export const getEmployeesList = (organizationId: string) => getEmployees(organizationId);

// 💰 Payroll APIs
export const getPayrollRecords = (params: any) => api.get("/payroll", { params });
export const createPayrollRecord = (data: any) => api.post("/payroll", data);
export const updatePayrollRecord = (id: string, data: any) => api.put(`/payroll/${id}`, data);
export const getPayrollSettings = (orgId: string) => api.get(`/payroll/settings/${orgId}`);
export const updatePayrollSettings = (orgId: string, data: any) => api.put(`/payroll/settings/${orgId}`, data);
export const downloadPayrollSlip = (id: string) =>
  api.get(`/payroll/${id}/slip`, { responseType: "blob" });
export const sendPayslip = (id: string, method: 'email' | 'in_app' | 'both' = 'both') =>
  api.post(`/payroll/${id}/send`, { method });
export const getEmployeeBankDetail = (employeeId: string) =>
  api.get(`/payroll/bank-details/${employeeId}`);
export const updateEmployeeBankDetail = (employeeId: string, data: any) =>
  api.put(`/payroll/bank-details/${employeeId}`, data);

// 💰 Salary Structure APIs
export const getSalaryStructures = () =>
  api.get("/salary-structures");
export const getSalaryStructuresByEmployee = (employeeId: string) =>
  api.get(`/salary-structures/employee/${employeeId}`);
export const getActiveSalaryStructure = (employeeId: string) =>
  api.get(`/salary-structures/employee/${employeeId}/active`);
export const createSalaryStructure = (data: any) =>
  api.post("/salary-structures", data);
export const updateSalaryStructure = (id: string, data: any) =>
  api.put(`/salary-structures/${id}`, data);
export const deleteSalaryStructure = (id: string) =>
  api.delete(`/salary-structures/${id}`);

// 💬 Chat APIs
export const getChatConversations = () => api.get('/chat/conversations');
export const createDirectChat = (userId: string) =>
  api.post('/chat/conversations/direct', { userId });
export const createGroupChat = (data: { title: string; userIds: string[] }) =>
  api.post('/chat/conversations/group', data);
export const getChatMessages = (
  conversationId: string,
  params?: { limit?: number; before?: string },
) => api.get(`/chat/conversations/${conversationId}/messages`, { params });
export const sendChatMessage = (conversationId: string, data: FormData) =>
  api.post(`/chat/conversations/${conversationId}/messages`, data, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
export const markChatRead = (conversationId: string) =>
  api.post(`/chat/conversations/${conversationId}/read`);

// 🔔 Push notification token registration
export const updateFcmToken = (token: string) =>
  api.patch('/users/fcm-token', { token, platform: 'web' });

// 📡 WFH Monitoring APIs
export const wfhHeartbeat = (data: { mouseEvents: number; keyboardEvents: number; tabSwitches: number }) =>
  api.post('/wfh-monitoring/heartbeat', data);
export const wfhToggleLunch = () => api.post('/wfh-monitoring/lunch/toggle');
export const wfhToggleWork = () => api.post('/wfh-monitoring/work/toggle');
export const getWfhToday = () => api.get('/wfh-monitoring/today');
export const getWfhTimeline = (date?: string) =>
  api.get('/wfh-monitoring/timeline', { params: { date } });
export const getEmployeeWfhActivity = (userId: string, date?: string) =>
  api.get(`/wfh-monitoring/employee/${userId}`, { params: { date } });
export const getTeamWfhActivity = (date?: string) =>
  api.get('/wfh-monitoring/team', { params: { date } });
export const getWfhChartData = (date?: string) =>
  api.get('/wfh-monitoring/chart', { params: { date } });
export const getTeamDesktopActivity = (date?: string) =>
  api.get('/wfh-monitoring/team/app-summary', { params: { date } });
export const getTeamCurrentActivity = () =>
  api.get('/wfh-monitoring/team/current-activity');
export const getEmployeeAppSummary = (userId: string, date?: string) =>
  api.get(`/wfh-monitoring/employee/${userId}/app-summary`, { params: { date } });

// 📋 Company Policy APIs
export const getPolicies = () => api.get('/policy');
export const getPolicyById = (id: string) => api.get(`/policy/${id}`);
export const createPolicy = (data: { title: string; content: string; category?: string }) =>
  api.post('/policy', data);
export const updatePolicy = (id: string, data: Partial<{ title: string; content: string; category: string; isActive: boolean }>) =>
  api.put(`/policy/${id}`, data);
export const deletePolicy = (id: string) => api.delete(`/policy/${id}`);

// 🙋 Resignation APIs
export const createResignationRequest = (data: {
  message: string;
  proposedLastWorkingDay?: string;
}) => api.post('/resignations/request', data);

export const getMyResignationRequests = () => api.get('/resignations/me');

export const getOrgResignationRequests = (status?: string) =>
  api.get('/resignations/org', { params: { status } });

export const reviewResignationRequest = (
  id: string,
  data: {
    status: 'APPROVED' | 'REJECTED';
    hrRemarks?: string;
    approvedLastWorkingDay?: string;
    allowEarlyRelieving?: boolean;
  },
) => api.patch(`/resignations/${id}/review`, data);

// 🏆 Performance APIs
export const getPerformanceSettings = () => api.get('/performance/settings');
export const togglePerformanceEnabled = () => api.post('/performance/settings/toggle');
export const updatePerformanceSettings = (data: { requireHrApproval?: boolean }) =>
  api.patch('/performance/settings', data);
export const getPerformanceQuestions = () => api.get('/performance/questions');
export const createPerformanceQuestion = (data: { question: string; orderIndex?: number }) =>
  api.post('/performance/questions', data);
export const deletePerformanceQuestion = (id: string) => api.delete(`/performance/questions/${id}`);
export const checkIsManager = () => api.get('/performance/is-manager');
export const checkIsHr = () => api.get('/performance/is-hr');
export const getTeamWithReviews = () => api.get('/performance/team');
export const getAllEmployeesForHr = () => api.get('/performance/employees');
export const submitSelfReview = (data: { period?: string; answers: { questionId: string; question: string; answer: string }[]; overallRating?: number; comments?: string }) =>
  api.post('/performance/reviews/self', data);
export const submitManagerReview = (data: { employeeId: string; period?: string; answers?: { questionId: string; question: string; answer: string }[]; overallRating?: number; comments?: string }) =>
  api.post('/performance/reviews/manager', data);
export const submitHrReview = (data: { employeeId: string; period?: string; answers?: { questionId: string; question: string; answer: string }[]; overallRating?: number; comments?: string }) =>
  api.post('/performance/reviews/hr', data);
export const getMyPerformanceReviews = () => api.get('/performance/reviews/me');
export const getTeamPerformanceReviews = () => api.get('/performance/reviews/team');
export const getAllPerformanceReviews = () => api.get('/performance/reviews/all');
export const getAllReviewsAggregated = () => api.get('/performance/reviews/all-aggregated');

// 💸 Expenses & Travel APIs
export const createExpense = (userId: string, data: any) => api.post(`/expenses/${userId}`, data);
export const getMyExpenses = (userId: string) => api.get(`/expenses/my/${userId}`);
export const getAllExpenses = (organizationId: string) => api.get('/expenses/all', { params: { organizationId } });
export const exportExpensesExcel = (organizationId: string, status?: string) =>
  api.get('/expenses/export', {
    params: { organizationId, status },
    responseType: 'blob',
  });
export const updateExpenseStatus = (id: string, data: { status: string; adminRemarks?: string }) =>
  api.put(`/expenses/${id}/status`, data);
export const deleteExpense = (id: string, userId: string) => api.delete(`/expenses/${id}/${userId}`);

// ✈️ Office Trip / Client Visit APIs
export const createOfficeTrip = (userId: string, data: any) => api.post(`/office-trips/${userId}`, data);
export const getMyOfficeTrips = (userId: string) => api.get(`/office-trips/my/${userId}`);
export const getAllOfficeTrips = (organizationId: string, params?: any) =>
  api.get('/office-trips/all', { params: { organizationId, ...params } });
export const getOfficeTripById = (id: string) => api.get(`/office-trips/${id}`);
export const updateOfficeTripStatus = (id: string, approverId: string, data: { status: string; adminRemarks?: string }) =>
  api.put(`/office-trips/${id}/status/${approverId}`, data);
export const deleteOfficeTrip = (id: string, userId: string) => api.delete(`/office-trips/${id}/${userId}`);

// Credit earned leave (admin → employee who worked on weekend/holiday)
export const creditEarnedLeave = (userId: string, data: { days: number; organizationId: string }) =>
  api.post(`/leave/credit-earned/${userId}`, data);

// 📅 Meeting APIs
export const createMeeting = (data: {
  title: string;
  description?: string;
  scheduledAt: string;
  durationMinutes?: number;
  participantIds?: string[];
  organizationId: string;
  createdById: string;
}) => api.post('/meetings', data);

export const getMeetingsByOrg = (organizationId: string) =>
  api.get(`/meetings/org/${organizationId}`);

export const getUpcomingMeetingsByOrg = (organizationId: string) =>
  api.get(`/meetings/org/${organizationId}/upcoming`);

export const getMeetingsForUser = (userId: string) =>
  api.get(`/meetings/user/${userId}`);

export const getUpcomingMeetingsForUser = (userId: string) =>
  api.get(`/meetings/user/${userId}/upcoming`);

export const getMeetingById = (id: string) =>
  api.get(`/meetings/${id}`);

export const updateMeeting = (id: string, data: {
  title?: string;
  description?: string;
  scheduledAt?: string;
  durationMinutes?: number;
  participantIds?: string[];
  status?: string;
}) => api.put(`/meetings/${id}`, data);

export const deleteMeeting = (id: string) =>
  api.delete(`/meetings/${id}`);

export const sendMeetingNotification = (id: string) =>
  api.post(`/meetings/${id}/notify`);

export const updateMeetingStatus = (id: string, status: string) =>
  api.put(`/meetings/${id}/status`, { status });

// 📋 Menu Items API
export const getMenuItems = (role?: string, planType?: string) =>
  api.get('/menu-items', { params: { role, planType } });
export const getAllMenuItemsForAdmin = () => api.get('/menu-items/admin/all');
export const createMenuItem = (data: any) => api.post('/menu-items', data);
export const updateMenuItem = (id: string, data: any) => api.put(`/menu-items/${id}`, data);
export const deleteMenuItem = (id: string) => api.delete(`/menu-items/${id}`);

// 🚀 Superadmin APIs
export const getSuperadminStats = () => api.get('/superadmin/stats');
export const getSuperadminEnhancedStats = () => api.get('/superadmin/stats/enhanced');
export const getSuperadminOrganizations = () => api.get('/superadmin/organizations');
export const getSuperadminOrgDetails = (id: string) => api.get(`/superadmin/organizations/${id}/details`);
export const getSuperadminSubscriptions = () => api.get('/superadmin/subscriptions');
export const getSuperadminLogs = (limit = 100, offset = 0) =>
  api.get('/superadmin/logs', { params: { limit, offset } });
export const blockOrganization = (id: string) =>
  api.patch(`/superadmin/organizations/${id}/block`);
export const unblockOrganization = (id: string) =>
  api.patch(`/superadmin/organizations/${id}/unblock`);

// 💰 Revenue APIs
export const getSuperadminRevenue = () => api.get('/superadmin/revenue');
export const getSuperadminExpiringSoon = (days = 30) =>
  api.get('/superadmin/expiring-soon', { params: { days } });

// 📧 Renewal Email APIs
export const sendRenewalEmail = (data: { organizationId: string; customMessage?: string }) =>
  api.post('/superadmin/renewal-email', data);
export const sendBulkRenewalEmails = (data: { daysThreshold?: number; customMessage?: string }) =>
  api.post('/superadmin/renewal-email/bulk', data);
export const getRenewalEmailHistory = (limit = 50, offset = 0) =>
  api.get('/superadmin/renewal-history', { params: { limit, offset } });

// 💰 Pricing APIs
export const getPricingPlans = () => api.get('/api/pricing/plans?includeInactive=true');
export const createPricingPlan = (data: any) => api.post('/api/pricing/plans', data);
export const updatePricingPlan = (id: string, data: any) => api.put(`/api/pricing/plans/${id}`, data);
export const deletePricingPlan = (id: string) => api.delete(`/api/pricing/plans/${id}`);

export const createSubscription = (data: any) => api.post('/api/pricing/subscriptions', data);
export const updateSubscription = (id: string, data: any) => api.put(`/api/pricing/subscriptions/${id}`, data);
export const cancelSubscription = (id: string) => api.post(`/api/pricing/subscriptions/${id}/cancel`);
export const renewSubscription = (id: string) => api.post(`/api/pricing/subscriptions/${id}/renew`);

// Export the axios instance as default and named export
export { api, apiBaseURL };
export default api;

// Application email configuration and preview
export const getRequestEmailConfiguration = (kind: import("@/types/request-email").RequestEmailKind) =>
  api.get<{ templates: import("@/types/request-email").RequestEmailTemplate[]; placeholders: string[] }>(`/${kind}/email-configuration`);
export const saveRequestEmailTemplate = (kind: import("@/types/request-email").RequestEmailKind, data: import("@/types/request-email").SaveRequestEmailTemplate, id?: string) =>
  id
    ? api.put<import("@/types/request-email").RequestEmailTemplate>(`/${kind}/email-configuration/${id}`, data)
    : api.post<import("@/types/request-email").RequestEmailTemplate>(`/${kind}/email-configuration`, data);
export const sendTestRequestEmail = (
  kind: import("@/types/request-email").RequestEmailKind,
  data: { leaveTypeId?: string; recipients: string[]; subjectTemplate: string; bodyTemplate: string },
) => api.post<{ sent: boolean; recipients: string[]; subject: string }>(`/${kind}/email-configuration/test`, data);
export const deleteRequestEmailTemplate = (kind: import("@/types/request-email").RequestEmailKind, id: string) => api.delete(`/${kind}/email-configuration/${id}`);
export const previewRequestEmail = (kind: import("@/types/request-email").RequestEmailKind, userId: string, data: import("@/types/request-email").ApplicationEmailFields & { templateId?: string }, signal?: AbortSignal) =>
  api.post<import("@/types/request-email").RequestEmailPreview>(`/${kind}/email-preview/${userId}`, data, { signal });
export const getRequestEmailDeliveries = (kind: import("@/types/request-email").RequestEmailKind) => api.get<import("@/types/request-email").RequestEmailDelivery[]>(`/${kind}/email-deliveries`);
export const getRequestEmailDeliveryForRequest = (kind: import("@/types/request-email").RequestEmailKind, requestId: string, signal: AbortSignal) =>
  api.get<{ delivery: import("@/types/request-email").RequestEmailDeliveryDetail | null }>(`/${kind}/email-deliveries/by-request/${requestId}`, { signal });
export const retryRequestEmailDelivery = (kind: import("@/types/request-email").RequestEmailKind, id: string) => api.post(`/${kind}/email-deliveries/${id}/retry`);
