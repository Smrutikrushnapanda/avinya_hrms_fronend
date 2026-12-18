"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import api, {
  getProfile,
  updateAttendanceSettings,
  getWifiLocations,
  createWifiLocation,
  updateWifiLocation,
  deleteWifiLocation,
  getBranches,
  createBranch,
  updateBranch,
  deleteBranch,
  getShifts,
  createShift,
  updateShift,
  deleteShift,
} from "@/app/api/api";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Save, Loader2, MapPin, Clock, Shield, AlertCircle, Wifi, Plus, Pencil, Trash2, Building2 } from "lucide-react";
import { toast } from "sonner";
import { AdminPasskeyManagement } from "@/components/admin-passkey-management";

interface AttendanceSettings {
  id?: string;
  workStartTime: string;
  workEndTime: string;
  graceMinutes: number;
  lateThresholdMinutes: number;
  requiredWorkingMinutes: number | null;
  officeLatitude: number | null;
  officeLongitude: number | null;
  officeLocationName: string | null;
  officeLocationAddress: string | null;
  allowedRadiusMeters: number;
  enableGpsValidation: boolean;
  enableWifiValidation: boolean;
  enableFaceValidation: boolean;
  enableCheckinValidation: boolean;
  enableCheckoutValidation: boolean;
  enableBiometricVerification: boolean;
  requireBiometricOnCheckin: boolean;
  requireBiometricOnCheckout: boolean;
  allowSelfieFallbackOnBiometricUnavailable: boolean;
  halfDayCutoffTime: string;
  workingDays: number[];
  weekdayOffRules: Record<string, number[]>;
}

interface WifiNetwork {
  id: string;
  name: string;
  ssid: string;
  bssid: string;
  locationDescription?: string;
  latitude?: number;
  longitude?: number;
  allowedRadiusMeters: number;
  isActive: boolean;
  createdAt: string;
}

interface Branch {
  id: string;
  name: string;
  workStartTime: string;
  workEndTime: string;
  graceMinutes: number;
  lateThresholdMinutes: number;
  halfDayCutoffTime?: string;
  workingDays?: number[];
  weekdayOffRules?: Record<string, number[]>;
  officeLatitude?: number | null;
  officeLongitude?: number | null;
  allowedRadiusMeters?: number;
  isActive: boolean;
  organizationId: string;
  createdAt: string;
}

interface Shift {
  id: string;
  name: string;
  description?: string | null;
  workStartTime: string;
  workEndTime: string;
  graceMinutes: number;
  lateThresholdMinutes: number;
  halfDayCutoffTime?: string;
  workingDays?: number[];
  weekdayOffRules?: Record<string, number[]>;
  isActive: boolean;
  organizationId: string;
  createdAt: string;
}

const defaultSettings: AttendanceSettings = {
  workStartTime: "09:00:00",
  workEndTime: "18:00:00",
  graceMinutes: 15,
  lateThresholdMinutes: 30,
  requiredWorkingMinutes: null,
  officeLatitude: null,
  officeLongitude: null,
  officeLocationName: null,
  officeLocationAddress: null,
  allowedRadiusMeters: 100,
  enableGpsValidation: true,
  enableWifiValidation: false,
  enableFaceValidation: true,
  enableCheckinValidation: true,
  enableCheckoutValidation: true,
  enableBiometricVerification: false,
  requireBiometricOnCheckin: false,
  requireBiometricOnCheckout: false,
  allowSelfieFallbackOnBiometricUnavailable: true,
  halfDayCutoffTime: "14:00:00",
  workingDays: [1, 2, 3, 4, 5, 6],
  weekdayOffRules: {},
};

const defaultWifiForm = {
  name: "",
  ssid: "",
  bssid: "",
  locationDescription: "",
  latitude: "",
  longitude: "",
  allowedRadiusMeters: "50",
};

const defaultBranchForm = {
  name: "",
  workStartTime: "09:00",
  workEndTime: "18:00",
  graceMinutes: "15",
  lateThresholdMinutes: "30",
  halfDayCutoffTime: "14:00",
  workingDays: [1, 2, 3, 4, 5, 6] as number[],
  weekdayOffRules: {} as Record<string, number[]>,
  officeLatitude: "",
  officeLongitude: "",
  allowedRadiusMeters: "100",
  isActive: true,
};

type ShiftFormState = {
  name: string;
  description: string;
  workStartTime: string;
  workEndTime: string;
  graceMinutes: string;
  lateThresholdMinutes: string;
  halfDayCutoffTime: string;
  workingDays: number[];
  weekdayOffRules: Record<string, number[]>;
  isActive: boolean;
};

const createDefaultShiftForm = (base: AttendanceSettings = defaultSettings): ShiftFormState => ({
  name: "",
  description: "",
  workStartTime: (base.workStartTime || defaultSettings.workStartTime).slice(0, 5),
  workEndTime: (base.workEndTime || defaultSettings.workEndTime).slice(0, 5),
  graceMinutes: String(base.graceMinutes ?? defaultSettings.graceMinutes),
  lateThresholdMinutes: String(base.lateThresholdMinutes ?? defaultSettings.lateThresholdMinutes),
  halfDayCutoffTime: (base.halfDayCutoffTime || defaultSettings.halfDayCutoffTime).slice(0, 5),
  workingDays:
    Array.isArray(base.workingDays) && base.workingDays.length
      ? base.workingDays
      : [1, 2, 3, 4, 5, 6],
  weekdayOffRules: base.weekdayOffRules || {},
  isActive: true,
});

const sanitizeIntInput = (value: string) => value.replace(/[^0-9]/g, "");
const sanitizeFloatInput = (value: string) => value.replace(/[^0-9.-]/g, "");
const normalizeBranchName = (value: string) => value.trim().replace(/\s+/g, " ");
const canonicalBranchName = (value: string) => normalizeBranchName(value).toLowerCase();
const parseOptionalNumber = (value: string) => {
  if (value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

export default function AttendanceSettingsPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState("timing");
  const [settings, setSettings] = useState<AttendanceSettings>(defaultSettings);
  const [officeLatitudeInput, setOfficeLatitudeInput] = useState("");
  const [officeLongitudeInput, setOfficeLongitudeInput] = useState("");
  const [organizationId, setOrganizationId] = useState<string>("");

  // WiFi state
  const [wifiNetworks, setWifiNetworks] = useState<WifiNetwork[]>([]);
  const [wifiLoading, setWifiLoading] = useState(false);
  const [wifiDialogOpen, setWifiDialogOpen] = useState(false);
  const [wifiSaving, setWifiSaving] = useState(false);
  const [editingWifi, setEditingWifi] = useState<WifiNetwork | null>(null);
  const [wifiForm, setWifiForm] = useState(defaultWifiForm);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // Branch state
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchLoading, setBranchLoading] = useState(false);
  const [branchDialogOpen, setBranchDialogOpen] = useState(false);
  const [branchSaving, setBranchSaving] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [branchForm, setBranchForm] = useState(defaultBranchForm);
  const [branchDeleteId, setBranchDeleteId] = useState<string | null>(null);
  const [selectedTimingBranchId, setSelectedTimingBranchId] = useState<string>("organization");
  const [branchTimingDraft, setBranchTimingDraft] = useState({
    workStartTime: defaultBranchForm.workStartTime,
    workEndTime: defaultBranchForm.workEndTime,
    graceMinutes: defaultBranchForm.graceMinutes,
    lateThresholdMinutes: defaultBranchForm.lateThresholdMinutes,
    halfDayCutoffTime: defaultBranchForm.halfDayCutoffTime,
    workingDays: defaultBranchForm.workingDays,
    weekdayOffRules: defaultBranchForm.weekdayOffRules,
  });

  // Shift state
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [shiftLoading, setShiftLoading] = useState(false);
  const [shiftDialogOpen, setShiftDialogOpen] = useState(false);
  const [shiftSaving, setShiftSaving] = useState(false);
  const [editingShift, setEditingShift] = useState<Shift | null>(null);
  const [shiftForm, setShiftForm] = useState<ShiftFormState>(() => createDefaultShiftForm(defaultSettings));
  const [shiftDeleteId, setShiftDeleteId] = useState<string | null>(null);

  const handleBranchSave = async () => {
    if (!organizationId) {
      toast.error("Organization not found. Please login again.");
      return;
    }
    const normalizedName = normalizeBranchName(branchForm.name);
    if (!normalizedName) {
      toast.error("Branch name is required");
      return;
    }
    const duplicateBranch = branches.find(
      (branch) =>
        canonicalBranchName(branch.name) === canonicalBranchName(normalizedName) &&
        branch.id !== editingBranch?.id,
    );
    if (duplicateBranch) {
      toast.error("Branch name already exists");
      return;
    }
    setBranchSaving(true);
    try {
      const branchPayload = {
        organizationId,
        name: normalizedName,
        workStartTime: `${branchForm.workStartTime}:00`,
        workEndTime: `${branchForm.workEndTime}:00`,
        graceMinutes: Number(branchForm.graceMinutes || 0),
        lateThresholdMinutes: Number(branchForm.lateThresholdMinutes || 0),
        halfDayCutoffTime: `${branchForm.halfDayCutoffTime}:00`,
        workingDays: branchForm.workingDays,
        weekdayOffRules: branchForm.weekdayOffRules,
        officeLatitude: parseOptionalNumber(branchForm.officeLatitude),
        officeLongitude: parseOptionalNumber(branchForm.officeLongitude),
        allowedRadiusMeters: Number(branchForm.allowedRadiusMeters || 100),
        isActive: branchForm.isActive,
      };
      if (editingBranch) {
        await updateBranch(editingBranch.id, branchPayload);
        toast.success("Branch updated");
      } else {
        await createBranch(branchPayload);
        toast.success("Branch created");
      }
      setBranchDialogOpen(false);
      setEditingBranch(null);
      setBranchForm(defaultBranchForm);
      fetchBranches(organizationId);
    } catch (error) {
      console.error("Error saving branch:", error);
      const message =
        (error as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
      toast.error(Array.isArray(message) ? message[0] : message || "Failed to save branch");
    } finally {
      setBranchSaving(false);
    }
  };

  const handleBranchEdit = (branch: Branch) => {
    setEditingBranch(branch);
    setBranchForm({
      ...defaultBranchForm,
      name: branch.name,
      workStartTime: (branch.workStartTime || defaultBranchForm.workStartTime).slice(0, 5),
      workEndTime: (branch.workEndTime || defaultBranchForm.workEndTime).slice(0, 5),
      graceMinutes: String(branch.graceMinutes ?? defaultBranchForm.graceMinutes),
      lateThresholdMinutes: String(branch.lateThresholdMinutes ?? defaultBranchForm.lateThresholdMinutes),
      halfDayCutoffTime: (branch.halfDayCutoffTime || defaultBranchForm.halfDayCutoffTime).slice(0, 5),
      workingDays: Array.isArray(branch.workingDays) && branch.workingDays.length ? branch.workingDays : defaultBranchForm.workingDays,
      weekdayOffRules: branch.weekdayOffRules || {},
      officeLatitude: branch.officeLatitude == null ? "" : String(branch.officeLatitude),
      officeLongitude: branch.officeLongitude == null ? "" : String(branch.officeLongitude),
      allowedRadiusMeters: String(branch.allowedRadiusMeters ?? 100),
      isActive: branch.isActive,
    });
    setBranchDialogOpen(true);
  };

  const handleBranchDelete = async () => {
    if (!branchDeleteId) return;
    try {
      await deleteBranch(branchDeleteId);
      toast.success("Branch deleted");
      fetchBranches(organizationId);
    } catch (error) {
      console.error("Error deleting branch:", error);
      toast.error("Failed to delete branch");
    } finally {
      setBranchDeleteId(null);
    }
  };

  useEffect(() => {
    getProfile()
      .then((res) => {
        const orgId = res.data?.organizationId;
        if (orgId) {
          setOrganizationId(orgId);
          fetchSettings(orgId);
          fetchWifiNetworks(orgId);
          fetchBranches(orgId);
          fetchShifts(orgId);
        } else {
          setLoading(false);
          toast.error("Organization not found. Please login again.");
        }
      })
      .catch(() => {
        setLoading(false);
        toast.error("Failed to load profile.");
      });
  }, []);

  const fetchSettings = async (orgId: string) => {
    setLoading(true);
    try {
      const response = await api.get("/attendance/settings", {
        params: { organizationId: orgId },
      });
      if (response.data) {
        const nextSettings = { ...defaultSettings, ...response.data };
        setSettings(nextSettings);
        setOfficeLatitudeInput(nextSettings.officeLatitude == null ? "" : String(nextSettings.officeLatitude));
        setOfficeLongitudeInput(nextSettings.officeLongitude == null ? "" : String(nextSettings.officeLongitude));
      }
    } catch (error) {
      console.error("Error fetching settings:", error);
    } finally {
      setLoading(false);
    }
  };

  const fetchWifiNetworks = async (orgId: string) => {
    setWifiLoading(true);
    try {
      const response = await getWifiLocations(orgId);
      setWifiNetworks(response.data || []);
    } catch (error) {
      console.error("Error fetching WiFi networks:", error);
    } finally {
      setWifiLoading(false);
    }
  };

  const fetchBranches = async (orgId: string) => {
    setBranchLoading(true);
    try {
      const response = await getBranches(orgId);
      setBranches(response.data || []);
    } catch (error) {
      console.error("Error fetching branches:", error);
    } finally {
      setBranchLoading(false);
    }
  };

  const fetchShifts = async (orgId: string) => {
    setShiftLoading(true);
    try {
      const response = await getShifts(orgId);
      setShifts(response.data || []);
    } catch (error) {
      console.error("Error fetching shifts:", error);
    } finally {
      setShiftLoading(false);
    }
  };

  useEffect(() => {
    if (selectedTimingBranchId === "organization") return;
    const branchExists = branches.some((b) => b.id === selectedTimingBranchId);
    if (!branchExists) {
      setSelectedTimingBranchId("organization");
    }
  }, [branches, selectedTimingBranchId]);

  const selectedTimingBranch =
    selectedTimingBranchId === "organization"
      ? null
      : branches.find((b) => b.id === selectedTimingBranchId) || null;

  const syncTimingDraftFromBranch = (branch: Branch | null) => {
    if (!branch) {
      setBranchTimingDraft({
        workStartTime: (settings.workStartTime || defaultSettings.workStartTime).slice(0, 5),
        workEndTime: (settings.workEndTime || defaultSettings.workEndTime).slice(0, 5),
        graceMinutes: String(settings.graceMinutes ?? defaultSettings.graceMinutes),
        lateThresholdMinutes: String(
          settings.lateThresholdMinutes ?? defaultSettings.lateThresholdMinutes
        ),
        halfDayCutoffTime: (settings.halfDayCutoffTime || defaultSettings.halfDayCutoffTime).slice(0, 5),
        workingDays:
          Array.isArray(settings.workingDays) && settings.workingDays.length
            ? settings.workingDays
            : defaultSettings.workingDays,
        weekdayOffRules: settings.weekdayOffRules || defaultSettings.weekdayOffRules,
      });
      return;
    }
    setBranchTimingDraft({
      workStartTime: (branch.workStartTime || settings.workStartTime || defaultSettings.workStartTime).slice(0, 5),
      workEndTime: (branch.workEndTime || settings.workEndTime || defaultSettings.workEndTime).slice(0, 5),
      graceMinutes: String(branch.graceMinutes ?? settings.graceMinutes ?? defaultSettings.graceMinutes),
      lateThresholdMinutes: String(
        branch.lateThresholdMinutes ??
          settings.lateThresholdMinutes ??
          defaultSettings.lateThresholdMinutes
      ),
      halfDayCutoffTime: (branch.halfDayCutoffTime || settings.halfDayCutoffTime || defaultSettings.halfDayCutoffTime).slice(0, 5),
      workingDays:
        Array.isArray(branch.workingDays) && branch.workingDays.length
          ? branch.workingDays
          : defaultBranchForm.workingDays,
      weekdayOffRules: branch.weekdayOffRules || {},
    });
  };

  useEffect(() => {
    syncTimingDraftFromBranch(selectedTimingBranch);
  }, [selectedTimingBranchId, branches, settings]);

  const saveBranchTimingFromOfficeTab = async (branch: Branch) => {
    const payload = {
      workStartTime: `${branchTimingDraft.workStartTime}:00`,
      workEndTime: `${branchTimingDraft.workEndTime}:00`,
      graceMinutes: Number(branchTimingDraft.graceMinutes || 0),
      lateThresholdMinutes: Number(branchTimingDraft.lateThresholdMinutes || 0),
      halfDayCutoffTime: `${branchTimingDraft.halfDayCutoffTime}:00`,
      workingDays: branchTimingDraft.workingDays,
      weekdayOffRules: branchTimingDraft.weekdayOffRules,
      officeLatitude: branch.officeLatitude ?? null,
      officeLongitude: branch.officeLongitude ?? null,
      allowedRadiusMeters: branch.allowedRadiusMeters ?? 100,
    };

    await updateBranch(branch.id, payload);
    await fetchBranches(organizationId);
    toast.success(`Updated timing for ${branch.name}`);
  };

  const handleSave = async () => {
    if (!organizationId) {
      toast.error("Organization not found. Please login again.");
      return;
    }

    if (activeTab === "timing" && selectedTimingBranch) {
      if (!branchTimingDraft.workStartTime || !branchTimingDraft.workEndTime) {
        toast.error("Start and end time are required");
        return;
      }
      if (!branchTimingDraft.halfDayCutoffTime) {
        toast.error("Half day cutoff time is required");
        return;
      }
      if (!branchTimingDraft.workingDays.length) {
        toast.error("Select at least one working day for the branch");
        return;
      }
      setSaving(true);
      try {
        await saveBranchTimingFromOfficeTab(selectedTimingBranch);
      } catch (error: any) {
        const message = error.response?.data?.message;
        toast.error(Array.isArray(message) ? message[0] : message || "Failed to save branch timing");
      } finally {
        setSaving(false);
      }
      return;
    }

    setSaving(true);
    try {
      const raw: Record<string, any> = {
        workStartTime: settings.workStartTime,
        workEndTime: settings.workEndTime,
        graceMinutes: settings.graceMinutes,
        lateThresholdMinutes: settings.lateThresholdMinutes,
        requiredWorkingMinutes: settings.requiredWorkingMinutes,
        officeLatitude: parseOptionalNumber(officeLatitudeInput),
        officeLongitude: parseOptionalNumber(officeLongitudeInput),
        officeLocationName: settings.officeLocationName,
        officeLocationAddress: settings.officeLocationAddress,
        allowedRadiusMeters: settings.allowedRadiusMeters,
        enableGpsValidation: settings.enableGpsValidation,
        enableWifiValidation: settings.enableWifiValidation,
        enableFaceValidation: settings.enableFaceValidation,
        enableCheckinValidation: settings.enableCheckinValidation,
        enableCheckoutValidation: settings.enableCheckoutValidation,
        enableBiometricVerification: settings.enableBiometricVerification,
        requireBiometricOnCheckin: settings.requireBiometricOnCheckin,
        requireBiometricOnCheckout: settings.requireBiometricOnCheckout,
        allowSelfieFallbackOnBiometricUnavailable: settings.allowSelfieFallbackOnBiometricUnavailable,
        halfDayCutoffTime: settings.halfDayCutoffTime,
        workingDays: settings.workingDays,
        weekdayOffRules: settings.weekdayOffRules,
      };
      const payload = Object.fromEntries(
        Object.entries(raw).filter(([, v]) => v !== undefined)
      );
      await updateAttendanceSettings(organizationId, payload);
      setSettings((prev) => ({
        ...prev,
        officeLatitude: payload.officeLatitude ?? null,
        officeLongitude: payload.officeLongitude ?? null,
      }));

      toast.success("Settings saved successfully!");
    } catch (error) {
      console.error("Error saving settings:", error);
      const message =
        (error as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Failed to save settings";
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const handleInputChange = (field: keyof AttendanceSettings, value: any) => {
    setSettings((prev) => ({ ...prev, [field]: value }));
  };

  const workingDayOptions = [
    { label: "Mon", value: 1 },
    { label: "Tue", value: 2 },
    { label: "Wed", value: 3 },
    { label: "Thu", value: 4 },
    { label: "Fri", value: 5 },
    { label: "Sat", value: 6 },
    { label: "Sun", value: 0 },
  ];

  const saturdayWeekOptions = [
    { label: "1st", value: 1 },
    { label: "2nd", value: 2 },
    { label: "3rd", value: 3 },
    { label: "4th", value: 4 },
    { label: "5th", value: 5 },
  ];

  const weekdayRuleOptions = [
    { label: "Mon", value: 1 },
    { label: "Tue", value: 2 },
    { label: "Wed", value: 3 },
    { label: "Thu", value: 4 },
    { label: "Fri", value: 5 },
    { label: "Sat", value: 6 },
  ];

  const formatWeekdayOffRules = (rules?: Record<string, number[]>) => {
    const safeRules = rules || {};
    const parts = weekdayRuleOptions
      .map((day) => {
        const weeks = safeRules[String(day.value)] || [];
        if (!weeks.length) return "";
        const labels = weeks
          .map((weekValue) => saturdayWeekOptions.find((w) => w.value === weekValue)?.label)
          .filter(Boolean)
          .join("/");
        return labels ? `${day.label}(${labels})` : "";
      })
      .filter(Boolean);
    return parts.length ? parts.join(", ") : "None";
  };

  const toggleWeekdayOffRule = (day: number, week: number) => {
    setSettings((prev) => {
      const rules = { ...(prev.weekdayOffRules || {}) };
      const set = new Set(rules[String(day)] || []);
      if (set.has(week)) set.delete(week);
      else set.add(week);
      rules[String(day)] = Array.from(set).sort((a, b) => a - b);
      return { ...prev, weekdayOffRules: rules };
    });
  };

  const toggleWorkingDay = (day: number) => {
    setSettings((prev) => {
      const set = new Set(prev.workingDays || []);
      if (set.has(day)) {
        if (set.size === 1) {
          toast.error("At least one working day is required.");
          return prev;
        }
        set.delete(day);
      } else {
        set.add(day);
      }
      const ordered = Array.from(set).sort((a, b) => {
        const aa = a === 0 ? 7 : a;
        const bb = b === 0 ? 7 : b;
        return aa - bb;
      });
      return { ...prev, workingDays: ordered };
    });
  };

  const toggleBranchTimingWorkingDay = (day: number) => {
    setBranchTimingDraft((prev) => {
      const set = new Set(prev.workingDays || []);
      if (set.has(day)) {
        if (set.size === 1) {
          toast.error("At least one working day is required.");
          return prev;
        }
        set.delete(day);
      } else {
        set.add(day);
      }
      const ordered = Array.from(set).sort((a, b) => {
        const aa = a === 0 ? 7 : a;
        const bb = b === 0 ? 7 : b;
        return aa - bb;
      });
      return { ...prev, workingDays: ordered };
    });
  };

  const toggleBranchTimingWeekdayOffRule = (day: number, week: number) => {
    setBranchTimingDraft((prev) => {
      const rules = { ...(prev.weekdayOffRules || {}) };
      const set = new Set(rules[String(day)] || []);
      if (set.has(week)) set.delete(week);
      else set.add(week);
      rules[String(day)] = Array.from(set).sort((a, b) => a - b);
      return { ...prev, weekdayOffRules: rules };
    });
  };

  const toggleShiftWorkingDay = (day: number) => {
    setShiftForm((prev) => {
      const set = new Set(prev.workingDays || []);
      if (set.has(day)) {
        if (set.size === 1) {
          toast.error("At least one working day is required.");
          return prev;
        }
        set.delete(day);
      } else {
        set.add(day);
      }
      const ordered = Array.from(set).sort((a, b) => {
        const aa = a === 0 ? 7 : a;
        const bb = b === 0 ? 7 : b;
        return aa - bb;
      });
      return { ...prev, workingDays: ordered };
    });
  };

  const toggleShiftWeekdayOffRule = (day: number, week: number) => {
    setShiftForm((prev) => {
      const rules = { ...(prev.weekdayOffRules || {}) };
      const set = new Set(rules[String(day)] || []);
      if (set.has(week)) set.delete(week);
      else set.add(week);
      rules[String(day)] = Array.from(set).sort((a, b) => a - b);
      return { ...prev, weekdayOffRules: rules };
    });
  };

  // WiFi CRUD handlers
  const openAddWifi = () => {
    setEditingWifi(null);
    setWifiForm(defaultWifiForm);
    setWifiDialogOpen(true);
  };

  const openEditWifi = (wifi: WifiNetwork) => {
    setEditingWifi(wifi);
    setWifiForm({
      name: wifi.name,
      ssid: wifi.ssid,
      bssid: wifi.bssid,
      locationDescription: wifi.locationDescription || "",
      latitude: wifi.latitude?.toString() || "",
      longitude: wifi.longitude?.toString() || "",
      allowedRadiusMeters: wifi.allowedRadiusMeters?.toString() || "50",
    });
    setWifiDialogOpen(true);
  };

  const handleSaveWifi = async () => {
    if (!wifiForm.name || !wifiForm.ssid || !wifiForm.bssid) {
      toast.error("Name, SSID, and BSSID are required");
      return;
    }
    setWifiSaving(true);
    try {
      const data: Record<string, any> = {
        name: wifiForm.name,
        ssid: wifiForm.ssid,
        bssid: wifiForm.bssid,
      };
      if (wifiForm.locationDescription) data.locationDescription = wifiForm.locationDescription;
      if (wifiForm.latitude) data.latitude = parseFloat(wifiForm.latitude);
      if (wifiForm.longitude) data.longitude = parseFloat(wifiForm.longitude);
      if (wifiForm.allowedRadiusMeters) data.allowedRadiusMeters = parseInt(wifiForm.allowedRadiusMeters);

      if (editingWifi) {
        await updateWifiLocation(editingWifi.id, data);
        toast.success("WiFi network updated!");
      } else {
        await createWifiLocation({ ...data, organizationId });
        toast.success("WiFi network added!");
      }
      setWifiDialogOpen(false);
      fetchWifiNetworks(organizationId);
    } catch (error: any) {
      toast.error(error.response?.data?.message || "Failed to save WiFi network");
    } finally {
      setWifiSaving(false);
    }
  };

  const handleDeleteWifi = async (id: string) => {
    try {
      await deleteWifiLocation(id);
      toast.success("WiFi network deleted!");
      setDeleteConfirmId(null);
      fetchWifiNetworks(organizationId);
    } catch (error) {
      toast.error("Failed to delete WiFi network");
    }
  };

  const handleToggleWifiActive = async (wifi: WifiNetwork) => {
    try {
      await updateWifiLocation(wifi.id, { isActive: !wifi.isActive });
      fetchWifiNetworks(organizationId);
    } catch (error) {
      toast.error("Failed to update WiFi network");
    }
  };

  const openAddShift = () => {
    setEditingShift(null);
    setShiftForm(createDefaultShiftForm(settings));
    setShiftDialogOpen(true);
  };

  const openEditShift = (shift: Shift) => {
    setEditingShift(shift);
    setShiftForm({
      name: shift.name,
      description: shift.description || "",
      workStartTime: (shift.workStartTime || settings.workStartTime || defaultSettings.workStartTime).slice(0, 5),
      workEndTime: (shift.workEndTime || settings.workEndTime || defaultSettings.workEndTime).slice(0, 5),
      graceMinutes: String(shift.graceMinutes ?? settings.graceMinutes ?? defaultSettings.graceMinutes),
      lateThresholdMinutes: String(
        shift.lateThresholdMinutes ??
          settings.lateThresholdMinutes ??
          defaultSettings.lateThresholdMinutes
      ),
      halfDayCutoffTime: (shift.halfDayCutoffTime || settings.halfDayCutoffTime || defaultSettings.halfDayCutoffTime).slice(0, 5),
      workingDays:
        Array.isArray(shift.workingDays) && shift.workingDays.length
          ? shift.workingDays
          : [1, 2, 3, 4, 5, 6],
      weekdayOffRules: shift.weekdayOffRules || {},
      isActive: shift.isActive,
    });
    setShiftDialogOpen(true);
  };

  const handleSaveShift = async () => {
    if (!organizationId) {
      toast.error("Organization not found. Please login again.");
      return;
    }

    const normalizedName = normalizeBranchName(shiftForm.name);
    if (!normalizedName) {
      toast.error("Shift name is required");
      return;
    }
    if (!shiftForm.workStartTime || !shiftForm.workEndTime || !shiftForm.halfDayCutoffTime) {
      toast.error("Shift timing is required");
      return;
    }
    if (!shiftForm.workingDays.length) {
      toast.error("Select at least one working day");
      return;
    }

    const duplicateShift = shifts.find(
      (shift) =>
        canonicalBranchName(shift.name) === canonicalBranchName(normalizedName) &&
        shift.id !== editingShift?.id,
    );
    if (duplicateShift) {
      toast.error("Shift name already exists");
      return;
    }

    setShiftSaving(true);
    try {
      const payload = {
        organizationId,
        name: normalizedName,
        description: shiftForm.description.trim() || undefined,
        workStartTime: `${shiftForm.workStartTime}:00`,
        workEndTime: `${shiftForm.workEndTime}:00`,
        graceMinutes: Number(shiftForm.graceMinutes || 0),
        lateThresholdMinutes: Number(shiftForm.lateThresholdMinutes || 0),
        halfDayCutoffTime: `${shiftForm.halfDayCutoffTime}:00`,
        workingDays: shiftForm.workingDays,
        weekdayOffRules: shiftForm.weekdayOffRules,
        isActive: shiftForm.isActive,
      };

      if (editingShift) {
        await updateShift(editingShift.id, payload);
        toast.success("Shift updated");
      } else {
        await createShift(payload);
        toast.success("Shift created");
      }

      setShiftDialogOpen(false);
      setEditingShift(null);
      setShiftForm(createDefaultShiftForm(settings));
      fetchShifts(organizationId);
    } catch (error: any) {
      console.error("Error saving shift:", error);
      const message =
        (error as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
      toast.error(Array.isArray(message) ? message[0] : message || "Failed to save shift");
    } finally {
      setShiftSaving(false);
    }
  };

  const handleDeleteShift = async () => {
    if (!shiftDeleteId) return;
    try {
      await deleteShift(shiftDeleteId);
      toast.success("Shift deleted");
      fetchShifts(organizationId);
    } catch (error) {
      console.error("Error deleting shift:", error);
      toast.error("Failed to delete shift");
    } finally {
      setShiftDeleteId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Attendance Configuration</h1>
          <p className="text-muted-foreground">Configure office timing, location, and validation settings</p>
        </div>
        {["timing", "location", "validation"].includes(activeTab) ? (
          <Button onClick={handleSave} loading={saving} className="flex items-center gap-2">
            <Save className="h-4 w-4" />
            {activeTab === "timing" && selectedTimingBranch ? "Save Branch Timing" : "Save Changes"}
          </Button>
        ) : null}
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="timing" className="flex items-center gap-2">
            <Clock className="h-4 w-4" />
            Office Timing
          </TabsTrigger>
          <TabsTrigger value="location" className="flex items-center gap-2">
            <MapPin className="h-4 w-4" />
            Location
          </TabsTrigger>
          <TabsTrigger value="validation" className="flex items-center gap-2">
            <Shield className="h-4 w-4" />
            Validation
          </TabsTrigger>
          <TabsTrigger value="wifi" className="flex items-center gap-2">
            <Wifi className="h-4 w-4" />
            WiFi Networks
          </TabsTrigger>
          <TabsTrigger value="branches" className="flex items-center gap-2">
            <Building2 className="h-4 w-4" />
            Branches
          </TabsTrigger>
          <TabsTrigger value="shifts" className="flex items-center gap-2">
            <Clock className="h-4 w-4" />
            Shifts
          </TabsTrigger>
        </TabsList>

        {/* Office Timing Tab */}
        <TabsContent value="timing">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Clock className="h-5 w-5" />
                Office Timing Configuration
              </CardTitle>
              <CardDescription>
                {selectedTimingBranch
                  ? `Set timing for ${selectedTimingBranch.name}`
                  : "Set default organization timing. Branches can override this from the selector below."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-[2fr_auto_auto] gap-4 items-end">
                <div className="space-y-2">
                  <Label>Configure For</Label>
                  <Select
                    value={selectedTimingBranchId}
                    onValueChange={setSelectedTimingBranchId}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select branch" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="organization">Organization Default</SelectItem>
                      {branches.map((branch) => (
                        <SelectItem key={branch.id} value={branch.id}>
                          {branch.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button variant="outline" onClick={() => setActiveTab("branches")}>
                  Manage Branches
                </Button>
                <Button variant="outline" onClick={() => setActiveTab("shifts")}>
                  Manage Shifts
                </Button>
              </div>

              {selectedTimingBranch ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <Label htmlFor="branchWorkStartTime">Work Start Time</Label>
                    <Input
                      id="branchWorkStartTime"
                      type="time"
                      value={branchTimingDraft.workStartTime}
                      onChange={(e) =>
                        setBranchTimingDraft((prev) => ({
                          ...prev,
                          workStartTime: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="branchWorkEndTime">Work End Time</Label>
                    <Input
                      id="branchWorkEndTime"
                      type="time"
                      value={branchTimingDraft.workEndTime}
                      onChange={(e) =>
                        setBranchTimingDraft((prev) => ({
                          ...prev,
                          workEndTime: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="branchGraceMinutes">Grace Minutes</Label>
                    <Input
                      id="branchGraceMinutes"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={branchTimingDraft.graceMinutes}
                      onChange={(e) =>
                        setBranchTimingDraft((prev) => ({
                          ...prev,
                          graceMinutes: sanitizeIntInput(e.target.value),
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="branchLateThresholdMinutes">Late Threshold (minutes)</Label>
                    <Input
                      id="branchLateThresholdMinutes"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={branchTimingDraft.lateThresholdMinutes}
                      onChange={(e) =>
                        setBranchTimingDraft((prev) => ({
                          ...prev,
                          lateThresholdMinutes: sanitizeIntInput(e.target.value),
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="branchHalfDayCutoffTime">Half Day Cutoff Time</Label>
                    <Input
                      id="branchHalfDayCutoffTime"
                      type="time"
                      value={branchTimingDraft.halfDayCutoffTime}
                      onChange={(e) =>
                        setBranchTimingDraft((prev) => ({
                          ...prev,
                          halfDayCutoffTime: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-2 md:col-span-2">
                    <Label>Branch Working Days</Label>
                    <div className="flex flex-wrap gap-4">
                      {workingDayOptions.map((day) => (
                        <label key={`branch-${day.value}`} className="flex items-center gap-2">
                          <Checkbox
                            checked={branchTimingDraft.workingDays.includes(day.value)}
                            onCheckedChange={() => toggleBranchTimingWorkingDay(day.value)}
                          />
                          <span className="text-sm">{day.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-2 md:col-span-2">
                    <Label>Branch Weekday Off Rules (Mon–Sat)</Label>
                    <div className="space-y-3">
                      {weekdayRuleOptions.map((day) => (
                        <div key={`branch-rule-${day.value}`} className="flex flex-wrap items-center gap-3">
                          <div className="w-12 text-sm font-medium text-muted-foreground">
                            {day.label}
                          </div>
                          {saturdayWeekOptions.map((week) => (
                            <label key={`branch-rule-${day.value}-${week.value}`} className="flex items-center gap-2">
                              <Checkbox
                                checked={
                                  branchTimingDraft.weekdayOffRules?.[String(day.value)]?.includes(week.value) || false
                                }
                                onCheckedChange={() => toggleBranchTimingWeekdayOffRule(day.value, week.value)}
                                disabled={!branchTimingDraft.workingDays?.includes(day.value)}
                              />
                              <span className="text-sm">{week.label}</span>
                            </label>
                          ))}
                        </div>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Example: select 2nd and 4th for Saturday to make those Saturdays off for this branch
                    </p>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <Label htmlFor="workStartTime">Work Start Time</Label>
                    <Input
                      id="workStartTime"
                      type="time"
                      value={settings.workStartTime?.slice(0, 5) || "09:00"}
                      onChange={(e) => handleInputChange("workStartTime", e.target.value + ":00")}
                    />
                    <p className="text-xs text-muted-foreground">When the workday begins</p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="workEndTime">Work End Time</Label>
                    <Input
                      id="workEndTime"
                      type="time"
                      value={settings.workEndTime?.slice(0, 5) || "18:00"}
                      onChange={(e) => handleInputChange("workEndTime", e.target.value + ":00")}
                    />
                    <p className="text-xs text-muted-foreground">When the workday ends</p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="graceMinutes">Grace Minutes</Label>
                    <Input
                      id="graceMinutes"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={String(settings.graceMinutes ?? 15)}
                      onChange={(e) => {
                        const digitsOnly = sanitizeIntInput(e.target.value);
                        handleInputChange("graceMinutes", digitsOnly === "" ? 0 : parseInt(digitsOnly, 10));
                      }}
                    />
                    <p className="text-xs text-muted-foreground">Allowed late arrival in minutes</p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="lateThresholdMinutes">Late Threshold (minutes)</Label>
                    <Input
                      id="lateThresholdMinutes"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={String(settings.lateThresholdMinutes ?? 30)}
                      onChange={(e) => {
                        const digitsOnly = sanitizeIntInput(e.target.value);
                        handleInputChange("lateThresholdMinutes", digitsOnly === "" ? 0 : parseInt(digitsOnly, 10));
                      }}
                    />
                    <p className="text-xs text-muted-foreground">Minutes after start time to mark as late</p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="halfDayCutoffTime">Half Day Cutoff Time</Label>
                    <Input
                      id="halfDayCutoffTime"
                      type="time"
                      value={settings.halfDayCutoffTime?.slice(0, 5) || "14:00"}
                      onChange={(e) => handleInputChange("halfDayCutoffTime", e.target.value + ":00")}
                    />
                    <p className="text-xs text-muted-foreground">Time after which half day is marked</p>
                  </div>
                  <div className="space-y-2 md:col-span-2">
                    <Label>Minimum Working Hours for Full Day</Label>
                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-1">
                        <Input
                          type="number"
                          min={0}
                          max={23}
                          className="w-20"
                          placeholder="HH"
                          value={settings.requiredWorkingMinutes != null ? Math.floor(settings.requiredWorkingMinutes / 60) : ""}
                          onChange={(e) => {
                            const hours = parseInt(e.target.value, 10) || 0;
                            const currentMinutes = settings.requiredWorkingMinutes != null ? settings.requiredWorkingMinutes % 60 : 0;
                            const total = hours * 60 + currentMinutes;
                            handleInputChange("requiredWorkingMinutes", total > 0 ? total : null);
                          }}
                        />
                        <span className="text-sm text-muted-foreground">h</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Input
                          type="number"
                          min={0}
                          max={59}
                          className="w-20"
                          placeholder="MM"
                          value={settings.requiredWorkingMinutes != null ? settings.requiredWorkingMinutes % 60 : ""}
                          onChange={(e) => {
                            const minutes = parseInt(e.target.value, 10) || 0;
                            const currentHours = settings.requiredWorkingMinutes != null ? Math.floor(settings.requiredWorkingMinutes / 60) : 0;
                            const total = currentHours * 60 + minutes;
                            handleInputChange("requiredWorkingMinutes", total > 0 ? total : null);
                          }}
                        />
                        <span className="text-sm text-muted-foreground">m</span>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 px-2 text-xs"
                        onClick={() => handleInputChange("requiredWorkingMinutes", null)}
                      >
                        Reset
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Minimum working time required to mark an employee as Full Present.
                      When not set, the full shift duration is used.
                    </p>
                    {settings.requiredWorkingMinutes != null && settings.requiredWorkingMinutes > 0 && (
                      <div className="mt-2 rounded-md bg-muted/50 border px-3 py-2 text-xs text-muted-foreground space-y-0.5">
                        <p>
                          <span className="font-medium text-foreground">Calculated Half-Day Threshold: </span>
                          {Math.floor((Math.floor(settings.requiredWorkingMinutes / 2) + 60) / 60)}h {(Math.floor(settings.requiredWorkingMinutes / 2) + 60) % 60}m
                        </p>
                       
                      </div>
                    )}
                  </div>
                  <div className="space-y-2 md:col-span-2">
                    <Label>Working Days</Label>
                    <div className="flex flex-wrap gap-4">
                      {workingDayOptions.map((day) => (
                        <label key={day.value} className="flex items-center gap-2">
                          <Checkbox
                            checked={settings.workingDays?.includes(day.value)}
                            onCheckedChange={() => toggleWorkingDay(day.value)}
                          />
                          <span className="text-sm">{day.label}</span>
                        </label>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Days considered working for attendance calculations
                    </p>
                  </div>
                  <div className="space-y-2 md:col-span-2">
                    <Label>Weekday Off Rules (Mon–Sat)</Label>
                    <div className="space-y-3">
                      {weekdayRuleOptions.map((day) => (
                        <div key={day.value} className="flex flex-wrap items-center gap-3">
                          <div className="w-12 text-sm font-medium text-muted-foreground">
                            {day.label}
                          </div>
                          {saturdayWeekOptions.map((week) => (
                            <label key={`${day.value}-${week.value}`} className="flex items-center gap-2">
                              <Checkbox
                                checked={
                                  settings.weekdayOffRules?.[String(day.value)]?.includes(week.value) || false
                                }
                                onCheckedChange={() => toggleWeekdayOffRule(day.value, week.value)}
                                disabled={!settings.workingDays?.includes(day.value)}
                              />
                              <span className="text-sm">{week.label}</span>
                            </label>
                          ))}
                        </div>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Example: select 1st and 3rd for Monday to make those Mondays off
                    </p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Location Tab */}
        <TabsContent value="location">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MapPin className="h-5 w-5" />
                Primary Office Location
              </CardTitle>
              <CardDescription>
                Set the primary office coordinates for GPS-based attendance validation
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg p-4">
                <div className="flex items-start gap-3">
                  <AlertCircle className="h-5 w-5 text-blue-600 mt-0.5" />
                  <div>
                    <p className="font-medium text-blue-900 dark:text-blue-100">Primary Office Location</p>
                    <p className="text-sm text-blue-700 dark:text-blue-300">
                      This location is used for GPS attendance validation. Enable GPS validation in the Validation tab.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="officeLocationName">Location Name</Label>
                  <Input
                    id="officeLocationName"
                    placeholder="e.g., Main Office, Branch 1"
                    value={settings.officeLocationName || ""}
                    onChange={(e) => handleInputChange("officeLocationName", e.target.value)}
                  />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="officeLocationAddress">Location Address</Label>
                  <Input
                    id="officeLocationAddress"
                    placeholder="e.g., DLF Cybercity, Bhubaneswar"
                    value={settings.officeLocationAddress || ""}
                    onChange={(e) => handleInputChange("officeLocationAddress", e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="officeLatitude">Latitude</Label>
                  <Input
                    id="officeLatitude"
                    type="text"
                    inputMode="decimal"
                    placeholder="e.g., 20.3494624"
                    value={officeLatitudeInput}
                    onChange={(e) => setOfficeLatitudeInput(sanitizeFloatInput(e.target.value))}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="officeLongitude">Longitude</Label>
                  <Input
                    id="officeLongitude"
                    type="text"
                    inputMode="decimal"
                    placeholder="e.g., 85.8078853"
                    value={officeLongitudeInput}
                    onChange={(e) => setOfficeLongitudeInput(sanitizeFloatInput(e.target.value))}
                  />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="allowedRadiusMeters">Allowed Radius (meters)</Label>
                  <Input
                    id="allowedRadiusMeters"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={String(settings.allowedRadiusMeters ?? 100)}
                    onChange={(e) => {
                      const digitsOnly = sanitizeIntInput(e.target.value);
                      handleInputChange(
                        "allowedRadiusMeters",
                        digitsOnly === "" ? 0 : parseInt(digitsOnly, 10)
                      );
                    }}
                  />
                  <p className="text-xs text-muted-foreground">Maximum distance from office for valid check-in</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Validation Tab */}
        <TabsContent value="validation">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Shield className="h-5 w-5" />
                Attendance Validation Settings
              </CardTitle>
              <CardDescription>
                Configure which validation methods to use for attendance tracking
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-4">
                <div className="flex items-center justify-between p-4 border rounded-lg">
                  <div className="space-y-1">
                    <Label htmlFor="enableGpsValidation" className="text-base">GPS Location Validation</Label>
                    <p className="text-sm text-muted-foreground">Validate check-in location using GPS coordinates</p>
                  </div>
                  <Switch
                    id="enableGpsValidation"
                    checked={settings.enableGpsValidation ?? true}
                    onCheckedChange={(checked) => handleInputChange("enableGpsValidation", checked)}
                  />
                </div>
                <div className="flex items-center justify-between p-4 border rounded-lg">
                  <div className="space-y-1">
                    <Label htmlFor="enableWifiValidation" className="text-base">WiFi Validation</Label>
                    <p className="text-sm text-muted-foreground">
                      Validate check-in using office WiFi network. Configure networks in the WiFi Networks tab.
                    </p>
                  </div>
                  <Switch
                    id="enableWifiValidation"
                    checked={settings.enableWifiValidation ?? false}
                    onCheckedChange={(checked) => handleInputChange("enableWifiValidation", checked)}
                  />
                </div>
                <div className="flex items-center justify-between p-4 border rounded-lg">
                  <div className="space-y-1">
                    <Label htmlFor="enableFaceValidation" className="text-base">Face Recognition</Label>
                    <p className="text-sm text-muted-foreground">Verify employee using facial recognition</p>
                  </div>
                  <Switch
                    id="enableFaceValidation"
                    checked={settings.enableFaceValidation ?? true}
                    onCheckedChange={(checked) => handleInputChange("enableFaceValidation", checked)}
                  />
                </div>
                <div className="flex items-center justify-between p-4 border rounded-lg">
                  <div className="space-y-1">
                    <Label htmlFor="enableCheckinValidation" className="text-base">Check-in Validation</Label>
                    <p className="text-sm text-muted-foreground">Enable validation for morning check-in</p>
                  </div>
                  <Switch
                    id="enableCheckinValidation"
                    checked={settings.enableCheckinValidation ?? true}
                    onCheckedChange={(checked) => handleInputChange("enableCheckinValidation", checked)}
                  />
                </div>
                <div className="flex items-center justify-between p-4 border rounded-lg">
                  <div className="space-y-1">
                    <Label htmlFor="enableCheckoutValidation" className="text-base">Check-out Validation</Label>
                    <p className="text-sm text-muted-foreground">Enable validation for evening check-out</p>
                  </div>
                  <Switch
                    id="enableCheckoutValidation"
                    checked={settings.enableCheckoutValidation ?? true}
                    onCheckedChange={(checked) => handleInputChange("enableCheckoutValidation", checked)}
                  />
                </div>

                <div className="pt-2 border-t space-y-4">
                  <div>
                    <h4 className="text-sm font-semibold">Biometric &amp; Passkey Verification</h4>
                    <p className="text-xs text-muted-foreground">
                      Verify employees using native Android biometrics or WebAuthn passkeys before selfie capture.
                    </p>
                  </div>
                  <div className="flex items-center justify-between p-4 border rounded-lg">
                    <div className="space-y-1">
                      <Label htmlFor="enableBiometricVerification" className="text-base">
                        Enable Biometric Attendance Verification
                      </Label>
                      <p className="text-sm text-muted-foreground">
                        Require device biometric (Android) or WebAuthn user verification (mobile PWA) before camera capture
                      </p>
                    </div>
                    <Switch
                      id="enableBiometricVerification"
                      checked={settings.enableBiometricVerification ?? false}
                      onCheckedChange={(checked) =>
                        handleInputChange("enableBiometricVerification", checked)
                      }
                    />
                  </div>

                  {settings.enableBiometricVerification && (
                    <>
                      <div className="flex items-center justify-between p-4 border rounded-lg">
                        <div className="space-y-1">
                          <Label htmlFor="requireBiometricOnCheckin" className="text-base">
                            Require Verification During Punch In
                          </Label>
                          <p className="text-sm text-muted-foreground">
                            Enforce biometric or WebAuthn verification when employees punch in
                          </p>
                        </div>
                        <Switch
                          id="requireBiometricOnCheckin"
                          checked={settings.requireBiometricOnCheckin ?? false}
                          onCheckedChange={(checked) =>
                            handleInputChange("requireBiometricOnCheckin", checked)
                          }
                        />
                      </div>

                      <div className="flex items-center justify-between p-4 border rounded-lg">
                        <div className="space-y-1">
                          <Label htmlFor="requireBiometricOnCheckout" className="text-base">
                            Require Verification During Punch Out
                          </Label>
                          <p className="text-sm text-muted-foreground">
                            Enforce biometric or WebAuthn verification when employees punch out
                          </p>
                        </div>
                        <Switch
                          id="requireBiometricOnCheckout"
                          checked={settings.requireBiometricOnCheckout ?? false}
                          onCheckedChange={(checked) =>
                            handleInputChange("requireBiometricOnCheckout", checked)
                          }
                        />
                      </div>

                      <div className="flex items-center justify-between p-4 border rounded-lg">
                        <div className="space-y-1">
                          <Label htmlFor="allowSelfieFallbackOnBiometricUnavailable" className="text-base">
                            Allow Selfie-Only Fallback When Unavailable
                          </Label>
                          <p className="text-sm text-muted-foreground">
                            Allow selfie-only attendance if device biometric hardware, enrollment, or WebAuthn is unavailable (failed or cancelled prompts are never bypassed)
                          </p>
                        </div>
                        <Switch
                          id="allowSelfieFallbackOnBiometricUnavailable"
                          checked={settings.allowSelfieFallbackOnBiometricUnavailable ?? true}
                          onCheckedChange={(checked) =>
                            handleInputChange("allowSelfieFallbackOnBiometricUnavailable", checked)
                          }
                        />
                      </div>
                    </>
                  )}
                  <AdminPasskeyManagement />
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* WiFi Networks Tab */}
        <TabsContent value="wifi">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Wifi className="h-5 w-5" />
                    WiFi Networks
                  </CardTitle>
                  <CardDescription>
                    Configure allowed WiFi networks for attendance validation. Employees must be connected to one of these networks to check in.
                  </CardDescription>
                </div>
                <Button onClick={openAddWifi} className="flex items-center gap-2">
                  <Plus className="h-4 w-4" />
                  Add Network
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {!settings.enableWifiValidation && (
                <div className="bg-yellow-50 dark:bg-yellow-950/30 border border-yellow-200 dark:border-yellow-800 rounded-lg p-4 mb-6">
                  <div className="flex items-start gap-3">
                    <AlertCircle className="h-5 w-5 text-yellow-600 mt-0.5" />
                    <div>
                      <p className="font-medium text-yellow-900 dark:text-yellow-100">WiFi Validation Disabled</p>
                      <p className="text-sm text-yellow-700 dark:text-yellow-300">
                        Enable WiFi validation in the Validation tab for these networks to be used during attendance check-in.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {wifiLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : wifiNetworks.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <Wifi className="h-12 w-12 mx-auto mb-3 opacity-30" />
                  <p className="text-lg font-medium">No WiFi networks configured</p>
                  <p className="text-sm mt-1">Add your office WiFi networks to enable WiFi-based attendance validation</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {wifiNetworks.map((wifi) => (
                    <div
                      key={wifi.id}
                      className="flex items-center justify-between p-4 border rounded-lg hover:bg-muted/50 transition-colors"
                    >
                      <div className="flex items-start gap-4 flex-1 min-w-0">
                        <div className="mt-1">
                          <Wifi className={`h-5 w-5 ${wifi.isActive ? "text-green-600" : "text-gray-400"}`} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="font-medium truncate">{wifi.name}</p>
                            <Badge variant={wifi.isActive ? "default" : "secondary"} className="text-xs">
                              {wifi.isActive ? "Active" : "Inactive"}
                            </Badge>
                          </div>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1 text-sm text-muted-foreground">
                            <span>SSID: <span className="font-mono">{wifi.ssid}</span></span>
                            <span>BSSID: <span className="font-mono">{wifi.bssid}</span></span>
                            {wifi.allowedRadiusMeters && (
                              <span>Radius: {wifi.allowedRadiusMeters}m</span>
                            )}
                          </div>
                          {wifi.locationDescription && (
                            <p className="text-xs text-muted-foreground mt-1">{wifi.locationDescription}</p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 ml-4">
                        <Switch
                          checked={wifi.isActive}
                          onCheckedChange={() => handleToggleWifiActive(wifi)}
                        />
                        <Button variant="ghost" size="icon" onClick={() => openEditWifi(wifi)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => setDeleteConfirmId(wifi.id)}>
                          <Trash2 className="h-4 w-4 text-red-500" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Branches Tab */}
        <TabsContent value="branches">
          <Card>
            <CardHeader className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Building2 className="h-5 w-5" />
                  Branches & Timings
                </CardTitle>
                <CardDescription>Set per-branch working hours. Employees inherit their branch timing.</CardDescription>
              </div>
              <Button
                onClick={() => {
                  setEditingBranch(null);
                  setBranchForm(defaultBranchForm);
                  setBranchDialogOpen(true);
                }}
                className="flex items-center gap-2"
              >
                <Plus className="h-4 w-4" />
                Add Branch
              </Button>
            </CardHeader>
            <CardContent>
              {branchLoading ? (
                <div className="flex items-center justify-center py-10 text-muted-foreground">
                  <Loader2 className="h-5 w-5 animate-spin mr-2" />
                  Loading branches...
                </div>
              ) : branches.length === 0 ? (
                <div className="text-center py-10 text-muted-foreground">
                  <Building2 className="h-10 w-10 mx-auto mb-2 opacity-40" />
                  <p className="font-medium">No branches yet</p>
                  <p className="text-sm">Create a branch to set specific timings.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {branches.map((branch) => (
                    <div key={branch.id} className="flex items-center justify-between border rounded-lg p-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold">{branch.name}</span>
                          <Badge variant={branch.isActive ? "default" : "secondary"}>
                            {branch.isActive ? "Active" : "Inactive"}
                          </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          {branch.workStartTime.slice(0, 5)} - {branch.workEndTime.slice(0, 5)} | Grace {branch.graceMinutes}m | Late {branch.lateThresholdMinutes}m | Radius {branch.allowedRadiusMeters ?? 100}m
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Half-day cutoff {(branch.halfDayCutoffTime || "14:00:00").slice(0, 5)} | Working days {(branch.workingDays || [1, 2, 3, 4, 5, 6]).map((d) => workingDayOptions.find((w) => w.value === d)?.label).filter(Boolean).join(", ")} | Off rules {formatWeekdayOffRules(branch.weekdayOffRules)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button variant="outline" size="icon" onClick={() => handleBranchEdit(branch)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => setBranchDeleteId(branch.id)}>
                          <Trash2 className="h-4 w-4 text-red-500" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Shifts Tab */}
        <TabsContent value="shifts">
          <Card>
            <CardHeader className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Clock className="h-5 w-5" />
                  Shifts
                </CardTitle>
                <CardDescription>
                  Create reusable shifts like morning, general, or night shift and assign them to employees.
                </CardDescription>
              </div>
              <Button onClick={openAddShift} className="flex items-center gap-2">
                <Plus className="h-4 w-4" />
                Add Shift
              </Button>
            </CardHeader>
            <CardContent>
              {shiftLoading ? (
                <div className="flex items-center justify-center py-10 text-muted-foreground">
                  <Loader2 className="h-5 w-5 animate-spin mr-2" />
                  Loading shifts...
                </div>
              ) : shifts.length === 0 ? (
                <div className="text-center py-10 text-muted-foreground">
                  <Clock className="h-10 w-10 mx-auto mb-2 opacity-40" />
                  <p className="font-medium">No shifts yet</p>
                  <p className="text-sm">Create shifts here, then assign them to employees from Employee Management.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {shifts.map((shift) => (
                    <div key={shift.id} className="flex items-center justify-between border rounded-lg p-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold">{shift.name}</span>
                          <Badge variant={shift.isActive ? "default" : "secondary"}>
                            {shift.isActive ? "Active" : "Inactive"}
                          </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          {shift.workStartTime.slice(0, 5)} - {shift.workEndTime.slice(0, 5)} | Grace {shift.graceMinutes}m | Late {shift.lateThresholdMinutes}m
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Half-day cutoff {(shift.halfDayCutoffTime || "14:00:00").slice(0, 5)} | Working days {(shift.workingDays || [1, 2, 3, 4, 5, 6]).map((d) => workingDayOptions.find((w) => w.value === d)?.label).filter(Boolean).join(", ")} | Off rules {formatWeekdayOffRules(shift.weekdayOffRules)}
                        </p>
                        {shift.description ? (
                          <p className="text-xs text-muted-foreground mt-1">{shift.description}</p>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-2">
                        <Button variant="outline" size="icon" onClick={() => openEditShift(shift)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => setShiftDeleteId(shift.id)}>
                          <Trash2 className="h-4 w-4 text-red-500" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Add/Edit WiFi Dialog */}
      <Dialog open={wifiDialogOpen} onOpenChange={setWifiDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingWifi ? "Edit WiFi Network" : "Add WiFi Network"}</DialogTitle>
            <DialogDescription>
              {editingWifi
                ? "Update the WiFi network details"
                : "Add a new WiFi network for attendance validation"}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="wifi-name">Network Name *</Label>
              <Input
                id="wifi-name"
                placeholder="e.g., Main Office WiFi"
                value={wifiForm.name}
                onChange={(e) => setWifiForm({ ...wifiForm, name: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="wifi-ssid">SSID (Network Name) *</Label>
                <Input
                  id="wifi-ssid"
                  placeholder="e.g., Office_5G"
                  value={wifiForm.ssid}
                  onChange={(e) => setWifiForm({ ...wifiForm, ssid: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="wifi-bssid">BSSID (MAC Address) *</Label>
                <Input
                  id="wifi-bssid"
                  placeholder="e.g., AA:BB:CC:DD:EE:FF"
                  value={wifiForm.bssid}
                  onChange={(e) => setWifiForm({ ...wifiForm, bssid: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="wifi-desc">Description</Label>
              <Input
                id="wifi-desc"
                placeholder="e.g., 2nd Floor Conference Room"
                value={wifiForm.locationDescription}
                onChange={(e) => setWifiForm({ ...wifiForm, locationDescription: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="wifi-lat">Latitude</Label>
                <Input
                  id="wifi-lat"
                  type="text"
                  inputMode="decimal"
                  placeholder="Optional"
                  value={wifiForm.latitude}
                  onChange={(e) =>
                    setWifiForm({
                      ...wifiForm,
                      latitude: sanitizeFloatInput(e.target.value),
                    })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="wifi-lng">Longitude</Label>
                <Input
                  id="wifi-lng"
                  type="text"
                  inputMode="decimal"
                  placeholder="Optional"
                  value={wifiForm.longitude}
                  onChange={(e) =>
                    setWifiForm({
                      ...wifiForm,
                      longitude: sanitizeFloatInput(e.target.value),
                    })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="wifi-radius">Radius (m)</Label>
                <Input
                  id="wifi-radius"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={wifiForm.allowedRadiusMeters}
                  onChange={(e) =>
                    setWifiForm({
                      ...wifiForm,
                      allowedRadiusMeters: sanitizeIntInput(e.target.value),
                    })
                  }
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWifiDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSaveWifi} loading={wifiSaving}>
              {editingWifi ? "Update" : "Add Network"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deleteConfirmId} onOpenChange={() => setDeleteConfirmId(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete WiFi Network</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete this WiFi network? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteConfirmId(null)}>Cancel</Button>
            <Button variant="destructive" onClick={() => deleteConfirmId && handleDeleteWifi(deleteConfirmId)}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Branch Dialog */}
      <Dialog open={branchDialogOpen} onOpenChange={setBranchDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingBranch ? "Edit Branch" : "Add Branch"}</DialogTitle>
            <DialogDescription>
              Create branch name here. Configure timings and off rules from Office Timing Configuration.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="branch-name">Branch Name *</Label>
              <Input
                id="branch-name"
                value={branchForm.name}
                onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })}
                placeholder="e.g., Branch A"
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="branch-latitude">Latitude</Label>
                <Input
                  id="branch-latitude"
                  type="text"
                  inputMode="decimal"
                  value={branchForm.officeLatitude}
                  onChange={(e) => setBranchForm({ ...branchForm, officeLatitude: sanitizeFloatInput(e.target.value) })}
                  placeholder="20.3494624"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="branch-longitude">Longitude</Label>
                <Input
                  id="branch-longitude"
                  type="text"
                  inputMode="decimal"
                  value={branchForm.officeLongitude}
                  onChange={(e) => setBranchForm({ ...branchForm, officeLongitude: sanitizeFloatInput(e.target.value) })}
                  placeholder="85.8078853"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="branch-radius">Radius (m)</Label>
                <Input
                  id="branch-radius"
                  type="text"
                  inputMode="numeric"
                  value={branchForm.allowedRadiusMeters}
                  onChange={(e) => setBranchForm({ ...branchForm, allowedRadiusMeters: sanitizeIntInput(e.target.value) })}
                  placeholder="100"
                />
              </div>
            </div>
            <div className="flex items-center justify-between p-3 border rounded-lg">
              <div>
                <p className="font-medium">Active</p>
                <p className="text-sm text-muted-foreground">Inactive branches will be ignored for timing rules.</p>
              </div>
              <Switch
                checked={branchForm.isActive}
                onCheckedChange={(checked) => setBranchForm({ ...branchForm, isActive: checked })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBranchDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleBranchSave} loading={branchSaving}>
              {editingBranch ? "Update" : "Add Branch"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Shift Dialog */}
      <Dialog open={shiftDialogOpen} onOpenChange={setShiftDialogOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingShift ? "Edit Shift" : "Add Shift"}</DialogTitle>
            <DialogDescription>
              Define the timeline employees should follow for punch in and punch out.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="shift-name">Shift Name *</Label>
                <Input
                  id="shift-name"
                  value={shiftForm.name}
                  onChange={(e) => setShiftForm({ ...shiftForm, name: e.target.value })}
                  placeholder="e.g., Morning Shift"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="shift-description">Description</Label>
                <Input
                  id="shift-description"
                  value={shiftForm.description}
                  onChange={(e) => setShiftForm({ ...shiftForm, description: e.target.value })}
                  placeholder="Optional note for HR/admin"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="shift-work-start-time">Work Start Time</Label>
                <Input
                  id="shift-work-start-time"
                  type="time"
                  value={shiftForm.workStartTime}
                  onChange={(e) => setShiftForm({ ...shiftForm, workStartTime: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="shift-work-end-time">Work End Time</Label>
                <Input
                  id="shift-work-end-time"
                  type="time"
                  value={shiftForm.workEndTime}
                  onChange={(e) => setShiftForm({ ...shiftForm, workEndTime: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="shift-grace-minutes">Grace Minutes</Label>
                <Input
                  id="shift-grace-minutes"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={shiftForm.graceMinutes}
                  onChange={(e) =>
                    setShiftForm({
                      ...shiftForm,
                      graceMinutes: sanitizeIntInput(e.target.value),
                    })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="shift-late-threshold-minutes">Late Threshold (minutes)</Label>
                <Input
                  id="shift-late-threshold-minutes"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={shiftForm.lateThresholdMinutes}
                  onChange={(e) =>
                    setShiftForm({
                      ...shiftForm,
                      lateThresholdMinutes: sanitizeIntInput(e.target.value),
                    })
                  }
                />
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="shift-half-day-cutoff-time">Half Day Cutoff Time</Label>
                <Input
                  id="shift-half-day-cutoff-time"
                  type="time"
                  value={shiftForm.halfDayCutoffTime}
                  onChange={(e) =>
                    setShiftForm({
                      ...shiftForm,
                      halfDayCutoffTime: e.target.value,
                    })
                  }
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Working Days</Label>
              <div className="flex flex-wrap gap-4">
                {workingDayOptions.map((day) => (
                  <label key={`shift-day-${day.value}`} className="flex items-center gap-2">
                    <Checkbox
                      checked={shiftForm.workingDays.includes(day.value)}
                      onCheckedChange={() => toggleShiftWorkingDay(day.value)}
                    />
                    <span className="text-sm">{day.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Weekday Off Rules (Mon–Sat)</Label>
              <div className="space-y-3">
                {weekdayRuleOptions.map((day) => (
                  <div key={`shift-rule-${day.value}`} className="flex flex-wrap items-center gap-3">
                    <div className="w-12 text-sm font-medium text-muted-foreground">
                      {day.label}
                    </div>
                    {saturdayWeekOptions.map((week) => (
                      <label key={`shift-rule-${day.value}-${week.value}`} className="flex items-center gap-2">
                        <Checkbox
                          checked={
                            shiftForm.weekdayOffRules?.[String(day.value)]?.includes(week.value) || false
                          }
                          onCheckedChange={() => toggleShiftWeekdayOffRule(day.value, week.value)}
                          disabled={!shiftForm.workingDays?.includes(day.value)}
                        />
                        <span className="text-sm">{week.label}</span>
                      </label>
                    ))}
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between p-3 border rounded-lg">
              <div>
                <p className="font-medium">Active</p>
                <p className="text-sm text-muted-foreground">Inactive shifts stay in history but cannot be newly assigned.</p>
              </div>
              <Switch
                checked={shiftForm.isActive}
                onCheckedChange={(checked) => setShiftForm({ ...shiftForm, isActive: checked })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShiftDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSaveShift} loading={shiftSaving}>
              {editingShift ? "Update Shift" : "Add Shift"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Branch Delete Confirmation */}
      <Dialog open={!!branchDeleteId} onOpenChange={() => setBranchDeleteId(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete Branch</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete this branch? Employees assigned to it will fall back to default timing.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBranchDeleteId(null)}>Cancel</Button>
            <Button variant="destructive" onClick={handleBranchDelete}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Shift Delete Confirmation */}
      <Dialog open={!!shiftDeleteId} onOpenChange={() => setShiftDeleteId(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete Shift</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete this shift? Employees assigned to it will fall back to branch or organization default timing.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShiftDeleteId(null)}>Cancel</Button>
            <Button variant="destructive" onClick={handleDeleteShift}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
