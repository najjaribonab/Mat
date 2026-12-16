"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Shield,
  Plus,
  CheckSquare,
  Square,
  Trash2,
  UserPlus,
  Users,
  Pencil,
  X,
  SlidersHorizontal,
} from "lucide-react";
import {
  ALL_PERMISSIONS,
  CHAT_ACCESS_LABELS,
  PERMISSION_CATALOG,
  groupPermissions,
  type ChatAccessMode,
  type PermissionKey,
} from "@/lib/permissions";
import { callAction } from "@/components/action-form";
import { formatJalaliDateTime, toFaDigits } from "@/lib/jalali";

export type AccessRoleRow = {
  id: number;
  code: string;
  name: string;
  description: string | null;
  permissions: string[];
  isSystem: boolean;
};

export type AccessUserRow = {
  id: number;
  username: string;
  fullName: string;
  role: string;
  chatAccess: string;
  hospitalId: number | null;
  unitId: number | null;
  personnelId: number | null;
  isActive: boolean;
  lastLoginAt: string | null;
};

export type SimpleOption = {
  id: number;
  name: string;
  hospitalId?: number;
};

const PERM_LABEL_MAP = new Map<string, string>(
  PERMISSION_CATALOG.map((p) => [p.key, p.label])
);

export default function SettingsAccessPanel({
  currentUserId,
  initialRoles,
  initialUsers,
  hospitals,
  units,
  personnel,
  canManageRoles,
  canManageUsers,
}: {
  currentUserId: number;
  initialRoles: AccessRoleRow[];
  initialUsers: AccessUserRow[];
  hospitals: SimpleOption[];
  units: SimpleOption[];
  personnel: SimpleOption[];
  canManageRoles: boolean;
  canManageUsers: boolean;
}) {
  const router = useRouter();
  const rolesSectionRef = useRef<HTMLElement | null>(null);

  const [rolesList, setRolesList] = useState<AccessRoleRow[]>(initialRoles);
  const [usersList, setUsersList] = useState<AccessUserRow[]>(initialUsers);

  // ---------- Roles & Permissions State ----------
  const [selectedCode, setSelectedCode] = useState(
    initialRoles.find((r) => r.code === "head_nurse")?.code ||
      initialRoles[0]?.code ||
      "admin"
  );
  const selectedRole = useMemo(
    () => rolesList.find((r) => r.code === selectedCode) || rolesList[0],
    [rolesList, selectedCode]
  );

  const [draftPerms, setDraftPerms] = useState<string[]>(
    selectedRole?.permissions || []
  );
  const [savingRole, setSavingRole] = useState(false);
  const [roleFeedback, setRoleFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Create new role state (with inline permissions selection)
  const [showCreateRole, setShowCreateRole] = useState(false);
  const [newRoleName, setNewRoleName] = useState("");
  const [newRoleDesc, setNewRoleDesc] = useState("");
  const [newRolePerms, setNewRolePerms] = useState<string[]>([
    "dashboard.view",
    "schedule.view",
    "requests.create",
  ]);
  const [creatingRole, setCreatingRole] = useState(false);

  // ---------- Create User State ----------
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [userRole, setUserRole] = useState(
    initialRoles.find((r) => r.code === "staff")?.code ||
      initialRoles[0]?.code ||
      "staff"
  );
  const [chatAccess, setChatAccess] = useState<string>("inherit");
  const [hospitalId, setHospitalId] = useState("");
  const [unitId, setUnitId] = useState("");
  const [personnelId, setPersonnelId] = useState("");
  const [creatingUser, setCreatingUser] = useState(false);
  const [userCreateMsg, setUserCreateMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // ---------- Edit User State ----------
  const [editingUser, setEditingUser] = useState<AccessUserRow | null>(null);
  const [editFullName, setEditFullName] = useState("");
  const [editRole, setEditRole] = useState("");
  const [editChatAccess, setEditChatAccess] = useState("inherit");
  const [editHospitalId, setEditHospitalId] = useState("");
  const [editUnitId, setEditUnitId] = useState("");
  const [editPersonnelId, setEditPersonnelId] = useState("");
  const [editPassword, setEditPassword] = useState("");
  const [savingEditUser, setSavingEditUser] = useState(false);
  const [userListMsg, setUserListMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const grouped = useMemo(() => groupPermissions(), []);

  const selectedUserRoleInfo = useMemo(
    () => rolesList.find((r) => r.code === userRole),
    [rolesList, userRole]
  );

  const filteredUnits = useMemo(() => {
    if (!hospitalId) return units;
    const hid = Number(hospitalId);
    return units.filter((u) => u.hospitalId === hid);
  }, [units, hospitalId]);

  const filteredEditUnits = useMemo(() => {
    if (!editHospitalId) return units;
    const hid = Number(editHospitalId);
    return units.filter((u) => u.hospitalId === hid);
  }, [units, editHospitalId]);

  function selectRoleByCode(code: string, scrollIntoView = false) {
    const found = rolesList.find((r) => r.code === code);
    if (!found) return;
    setSelectedCode(found.code);
    setDraftPerms(found.permissions || []);
    setRoleFeedback(null);
    if (scrollIntoView) {
      rolesSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function toggleDraftPerm(key: PermissionKey) {
    if (!canManageRoles || selectedRole?.code === "admin") return;
    setDraftPerms((prev) =>
      prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]
    );
  }

  function toggleNewRolePerm(key: PermissionKey) {
    setNewRolePerms((prev) =>
      prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]
    );
  }

  async function savePermissions() {
    if (!selectedRole || !canManageRoles) return;
    setSavingRole(true);
    setRoleFeedback(null);
    const res = await callAction("role.updatePermissions", {
      code: selectedRole.code,
      name: selectedRole.name,
      description: selectedRole.description || "",
      permissions: draftPerms,
    });
    setSavingRole(false);
    if (!res.ok) {
      setRoleFeedback({ type: "err", text: res.error || "خطا در ذخیره دسترسی‌ها" });
      return;
    }
    const updated = res.role as AccessRoleRow | undefined;
    if (updated) {
      setRolesList((prev) =>
        prev.map((r) => (r.code === updated.code ? { ...r, ...updated } : r))
      );
      setDraftPerms(updated.permissions);
    } else {
      setRolesList((prev) =>
        prev.map((r) =>
          r.code === selectedRole.code ? { ...r, permissions: [...draftPerms] } : r
        )
      );
    }
    setRoleFeedback({
      type: "ok",
      text: res.message || `دسترسی‌های گروه «${selectedRole.name}» ذخیره شد`,
    });
    router.refresh();
  }

  async function handleCreateRole(e: React.FormEvent) {
    e.preventDefault();
    if (!newRoleName.trim()) return;
    setCreatingRole(true);
    setRoleFeedback(null);
    const res = await callAction("role.create", {
      name: newRoleName.trim(),
      description: newRoleDesc.trim(),
      permissions: newRolePerms,
    });
    setCreatingRole(false);
    if (!res.ok) {
      setRoleFeedback({ type: "err", text: res.error || "خطا در ایجاد گروه جدید" });
      return;
    }
    const created = res.role as AccessRoleRow | undefined;
    if (created) {
      setRolesList((prev) => [...prev, created]);
      setSelectedCode(created.code);
      setDraftPerms(created.permissions);
      setUserRole(created.code);
    }
    setNewRoleName("");
    setNewRoleDesc("");
    setNewRolePerms(["dashboard.view", "schedule.view", "requests.create"]);
    setShowCreateRole(false);
    setRoleFeedback({
      type: "ok",
      text: res.message || "گروه جدید با دسترسی‌های انتخاب‌شده ایجاد شد",
    });
    router.refresh();
  }

  async function handleDeleteRole() {
    if (!selectedRole || selectedRole.isSystem) return;
    if (!window.confirm(`آیا از حذف گروه «${selectedRole.name}» اطمینان دارید؟`)) return;
    setSavingRole(true);
    setRoleFeedback(null);
    const res = await callAction("role.delete", { code: selectedRole.code });
    setSavingRole(false);
    if (!res.ok) {
      setRoleFeedback({ type: "err", text: res.error || "خطا در حذف گروه" });
      return;
    }
    const remaining = rolesList.filter((r) => r.code !== selectedRole.code);
    setRolesList(remaining);
    if (remaining[0]) {
      setSelectedCode(remaining[0].code);
      setDraftPerms(remaining[0].permissions);
    }
    setRoleFeedback({ type: "ok", text: res.message || "گروه حذف شد" });
    router.refresh();
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setUserCreateMsg(null);
    setCreatingUser(true);
    try {
      const res = await callAction("user.create", {
        username: username.trim(),
        password,
        fullName: fullName.trim(),
        role: userRole,
        chatAccess,
        hospitalId: hospitalId || null,
        unitId: unitId || null,
        personnelId: personnelId || null,
      });
      setCreatingUser(false);
      if (!res.ok) {
        setUserCreateMsg({ type: "err", text: res.error || "خطا در ایجاد کاربر" });
        return;
      }
      const createdUser = res.user as AccessUserRow | undefined;
      if (createdUser) {
        setUsersList((prev) => [...prev, createdUser]);
      }
      setUsername("");
      setPassword("");
      setFullName("");
      setChatAccess("inherit");
      setHospitalId("");
      setUnitId("");
      setPersonnelId("");
      setUserCreateMsg({
        type: "ok",
        text: res.message || "کاربر با موفقیت ایجاد شد و به فهرست کاربران اضافه گردید",
      });
      router.refresh();
    } catch {
      setCreatingUser(false);
      setUserCreateMsg({
        type: "err",
        text: "خطا در ارتباط با سرور هنگام ایجاد کاربر؛ لطفاً دوباره تلاش کنید",
      });
    }
  }

  function startEditUser(u: AccessUserRow) {
    setEditingUser(u);
    setEditFullName(u.fullName);
    setEditRole(u.role);
    setEditChatAccess(u.chatAccess || "inherit");
    setEditHospitalId(u.hospitalId ? String(u.hospitalId) : "");
    setEditUnitId(u.unitId ? String(u.unitId) : "");
    setEditPersonnelId(u.personnelId ? String(u.personnelId) : "");
    setEditPassword("");
    setUserListMsg(null);
  }

  async function handleSaveEditUser(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    setSavingEditUser(true);
    setUserListMsg(null);
    const res = await callAction("user.update", {
      id: editingUser.id,
      fullName: editFullName.trim(),
      role: editRole,
      chatAccess: editChatAccess,
      hospitalId: editHospitalId || null,
      unitId: editUnitId || null,
      personnelId: editPersonnelId || null,
      newPassword: editPassword,
    });
    setSavingEditUser(false);
    if (!res.ok) {
      setUserListMsg({ type: "err", text: res.error || "خطا در ذخیره تغییرات کاربر" });
      return;
    }
    const updatedUser = res.user as AccessUserRow | undefined;
    if (updatedUser) {
      setUsersList((prev) =>
        prev.map((u) => (u.id === updatedUser.id ? updatedUser : u))
      );
    }
    setEditingUser(null);
    setUserListMsg({
      type: "ok",
      text: res.message || "اطلاعات کاربر با موفقیت ذخیره شد",
    });
    router.refresh();
  }

  async function handleToggleUser(u: AccessUserRow) {
    setUserListMsg(null);
    const res = await callAction("user.toggle", { id: u.id });
    if (!res.ok) {
      setUserListMsg({ type: "err", text: res.error || "خطا در تغییر وضعیت کاربر" });
      return;
    }
    const nextActive = typeof res.isActive === "boolean" ? res.isActive : !u.isActive;
    setUsersList((prev) =>
      prev.map((item) => (item.id === u.id ? { ...item, isActive: nextActive } : item))
    );
    setUserListMsg({
      type: "ok",
      text: res.message || "وضعیت حساب کاربر به‌روزرسانی شد",
    });
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {/* SECTION 1: ROLE / GROUP PERMISSIONS MATRIX */}
      {(canManageRoles || canManageUsers) && (
        <section
          ref={rolesSectionRef}
          className="space-y-4 rounded-2xl bg-white p-5 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
            <div className="flex items-center gap-2.5">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-teal-50 text-teal-700">
                <Shield className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-black">
                  مدیریت گروه‌های کاربری (نقش‌ها) و تعیین سطح دسترسی
                </h2>
                <p className="text-xs text-slate-500">
                  روی هر گروه کلیک کنید تا دسترسی‌های مجاز آن را انتخاب و ذخیره نمایید. تغییرات فوراً روی تمام کاربران آن گروه اعمال می‌شود.
                </p>
              </div>
            </div>
            {canManageRoles && (
              <button
                type="button"
                onClick={() => setShowCreateRole((v) => !v)}
                className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" />
                {showCreateRole ? "بستن فرم گروه جدید" : "تعریف گروه دسترسی جدید"}
              </button>
            )}
          </div>

          {roleFeedback && (
            <div
              className={`rounded-xl px-4 py-2.5 text-sm font-medium ${
                roleFeedback.type === "ok"
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-red-50 text-red-700"
              }`}
            >
              {roleFeedback.text}
            </div>
          )}

          {showCreateRole && canManageRoles && (
            <form
              onSubmit={handleCreateRole}
              className="space-y-3 rounded-2xl border border-teal-200 bg-teal-50/40 p-4"
            >
              <div className="text-sm font-black text-teal-900">
                تعریف گروه جدید و انتخاب دسترسی‌های اولیه آن
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <input
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  required
                  placeholder="نام فارسی گروه (مثلاً مسئول کشیک اورژانس) *"
                  className="rounded-xl border bg-white px-3 py-2 text-sm"
                />
                <input
                  value={newRoleDesc}
                  onChange={(e) => setNewRoleDesc(e.target.value)}
                  placeholder="توضیح کوتاه درباره وظایف گروه"
                  className="rounded-xl border bg-white px-3 py-2 text-sm"
                />
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {PERMISSION_CATALOG.map((item) => (
                  <label
                    key={item.key}
                    className="flex cursor-pointer items-center gap-2 rounded-xl border bg-white px-2.5 py-1.5 text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={newRolePerms.includes(item.key)}
                      onChange={() => toggleNewRolePerm(item.key)}
                      className="h-4 w-4 accent-teal-600"
                    />
                    <span className="font-medium text-slate-700">{item.label}</span>
                  </label>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setNewRolePerms([...ALL_PERMISSIONS])}
                    className="rounded-lg border bg-white px-3 py-1 text-xs"
                  >
                    انتخاب همه
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewRolePerms(["dashboard.view"])}
                    className="rounded-lg border bg-white px-3 py-1 text-xs"
                  >
                    حداقل دسترسی
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={creatingRole}
                  className="rounded-xl bg-teal-600 px-5 py-2 text-sm font-bold text-white hover:bg-teal-700 disabled:opacity-50"
                >
                  {creatingRole ? "در حال ثبت..." : "ثبت گروه جدید"}
                </button>
              </div>
            </form>
          )}

          {/* Group Selector Buttons */}
          <div className="flex flex-wrap gap-2">
            {rolesList.map((r) => {
              const active = r.code === selectedRole?.code;
              return (
                <button
                  key={r.code}
                  type="button"
                  onClick={() => selectRoleByCode(r.code)}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                    active
                      ? "border-teal-600 bg-teal-600 text-white shadow-sm"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <span>{r.name}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] ${
                      active ? "bg-teal-700 text-teal-50" : "bg-white text-slate-500"
                    }`}
                  >
                    {toFaDigits(r.permissions.length)}/{toFaDigits(ALL_PERMISSIONS.length)}
                  </span>
                </button>
              );
            })}
          </div>

          {selectedRole && (
            <div className="space-y-4 rounded-2xl border bg-slate-50/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-black text-slate-800">
                      دسترسی‌های گروه: {selectedRole.name}
                    </h3>
                    <span className="rounded-full border bg-white px-2.5 py-0.5 text-xs text-slate-500">
                      {toFaDigits(
                        usersList.filter((u) => u.role === selectedRole.code).length
                      )}{" "}
                      کاربر عضو
                    </span>
                    {selectedRole.isSystem && (
                      <span className="rounded-full bg-teal-100 px-2.5 py-0.5 text-[11px] text-teal-800">
                        گروه پایه سامانه
                      </span>
                    )}
                  </div>
                  {selectedRole.description && (
                    <p className="mt-1 text-xs text-slate-500">
                      {selectedRole.description}
                    </p>
                  )}
                </div>

                {canManageRoles && selectedRole.code !== "admin" && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setDraftPerms([...ALL_PERMISSIONS])}
                      className="flex items-center gap-1 rounded-xl border bg-white px-3 py-1.5 text-xs hover:bg-slate-50"
                    >
                      <CheckSquare className="h-3.5 w-3.5 text-teal-600" />
                      انتخاب همه
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraftPerms(["dashboard.view"])}
                      className="flex items-center gap-1 rounded-xl border bg-white px-3 py-1.5 text-xs hover:bg-slate-50"
                    >
                      <Square className="h-3.5 w-3.5 text-slate-400" />
                      حداقل دسترسی
                    </button>
                    {!selectedRole.isSystem && (
                      <button
                        type="button"
                        onClick={handleDeleteRole}
                        disabled={savingRole}
                        className="flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700 hover:bg-red-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        حذف گروه
                      </button>
                    )}
                  </div>
                )}
              </div>

              {selectedRole.code === "admin" && (
                <div className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  گروه «مدیر کل سامانه» جهت حفظ امنیت همیشه دارای تمام دسترسی‌ها است. برای محدود کردن دسترسی‌ها، سایر گروه‌ها را انتخاب و ویرایش کنید یا گروه جدید بسازید.
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {grouped.map((grp) => (
                  <div key={grp.group} className="rounded-xl border bg-white p-3.5">
                    <div className="mb-2.5 border-b pb-2 text-xs font-black text-teal-800">
                      {grp.group}
                    </div>
                    <div className="space-y-2">
                      {grp.items.map((item) => {
                        const checked =
                          selectedRole.code === "admin" ||
                          draftPerms.includes(item.key);
                        const disabled =
                          !canManageRoles || selectedRole.code === "admin";
                        return (
                          <label
                            key={item.key}
                            className={`flex items-start gap-2 rounded-lg p-1.5 text-xs ${
                              disabled
                                ? "opacity-80"
                                : "cursor-pointer hover:bg-slate-50"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={disabled}
                              onChange={() => toggleDraftPerm(item.key)}
                              className="mt-0.5 h-4 w-4 rounded accent-teal-600"
                            />
                            <div>
                              <div className="font-bold text-slate-800">
                                {item.label}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {item.description}
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {canManageRoles && selectedRole.code !== "admin" && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                  <div className="text-xs text-slate-500">
                    دسترسی‌های فعال این گروه:{" "}
                    <b>
                      {toFaDigits(draftPerms.length)} از{" "}
                      {toFaDigits(ALL_PERMISSIONS.length)}
                    </b>
                  </div>
                  <button
                    type="button"
                    onClick={savePermissions}
                    disabled={savingRole}
                    className="rounded-xl bg-teal-600 px-6 py-2.5 text-sm font-bold text-white hover:bg-teal-700 disabled:opacity-50"
                  >
                    {savingRole
                      ? "در حال ذخیره..."
                      : `ذخیره دسترسی‌های «${selectedRole.name}»`}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* SECTION 2: CREATE USER + USERS LIST */}
      {canManageUsers && (
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Create User Form */}
          <form
            onSubmit={handleCreateUser}
            className="space-y-3 rounded-2xl bg-white p-5 shadow-sm"
          >
            <div className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-teal-600" />
              <h2 className="font-bold">ایجاد کاربر جدید</h2>
            </div>

            {userCreateMsg && (
              <div
                className={`rounded-xl px-3 py-2.5 text-xs font-medium ${
                  userCreateMsg.type === "ok"
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-red-50 text-red-700"
                }`}
              >
                {userCreateMsg.text}
              </div>
            )}

            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-slate-600">
                  نام کاربری (حداقل ۳ کاراکتر) *
                </label>
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  minLength={3}
                  placeholder="مثلاً nurse_ali"
                  className="w-full rounded-xl border px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-600">
                  رمز عبور (حداقل ۶ کاراکتر) *
                </label>
                <input
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  type="password"
                  required
                  minLength={6}
                  placeholder="••••••••"
                  className="w-full rounded-xl border px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-600">
                نام و نام خانوادگی کامل *
              </label>
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                placeholder="مثلاً علی احمدی"
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="text-xs text-slate-600">
                  گروه دسترسی (نقش کاربر) *
                </label>
                {canManageRoles && (
                  <button
                    type="button"
                    onClick={() => selectRoleByCode(userRole, true)}
                    className="inline-flex items-center gap-1 rounded-lg bg-teal-50 px-2 py-0.5 text-[11px] font-bold text-teal-700 hover:bg-teal-100"
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                    تنظیم دسترسی‌های این گروه
                  </button>
                )}
              </div>
              <select
                value={userRole}
                onChange={(e) => setUserRole(e.target.value)}
                className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
              >
                {rolesList.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.name} ({toFaDigits(r.permissions.length)} دسترسی)
                  </option>
                ))}
              </select>
              {selectedUserRoleInfo && (
                <div className="mt-2 rounded-xl bg-slate-50 p-2.5 text-[11px] leading-5 text-slate-600">
                  <span className="font-bold text-teal-800">
                    مجوزهای فعلی گروه «{selectedUserRoleInfo.name}»:{" "}
                  </span>
                  {selectedUserRoleInfo.permissions.length > 0
                    ? selectedUserRoleInfo.permissions
                        .slice(0, 6)
                        .map((k) => PERM_LABEL_MAP.get(k) || k)
                        .join("، ") +
                      (selectedUserRoleInfo.permissions.length > 6
                        ? ` و ${toFaDigits(
                            selectedUserRoleInfo.permissions.length - 6
                          )} مجوز دیگر`
                        : "")
                    : "بدون دسترسی"}
                </div>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-600">
                دسترسی پیام‌رسانی و چت داخلی این کاربر
              </label>
              <select
                value={chatAccess}
                onChange={(e) => setChatAccess(e.target.value)}
                className="w-full rounded-xl border bg-white px-3 py-2 text-xs font-bold"
              >
                {Object.entries(CHAT_ACCESS_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              <select
                value={hospitalId}
                onChange={(e) => {
                  setHospitalId(e.target.value);
                  setUnitId("");
                }}
                className="rounded-xl border bg-white px-2.5 py-2 text-xs"
              >
                <option value="">همه بیمارستان‌ها</option>
                {hospitals.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>

              <select
                value={unitId}
                onChange={(e) => setUnitId(e.target.value)}
                className="rounded-xl border bg-white px-2.5 py-2 text-xs"
              >
                <option value="">همه واحدها</option>
                {filteredUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>

              <select
                value={personnelId}
                onChange={(e) => setPersonnelId(e.target.value)}
                className="rounded-xl border bg-white px-2.5 py-2 text-xs"
              >
                <option value="">اتصال به پرونده پرسنل (اختیاری)</option>
                {personnel.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={creatingUser}
              className="w-full rounded-xl bg-teal-600 py-2.5 text-sm font-bold text-white hover:bg-teal-700 disabled:opacity-50"
            >
              {creatingUser ? "در حال ایجاد کاربر..." : "ایجاد کاربر"}
            </button>
          </form>

          {/* Users List & Live Editor */}
          <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-teal-600" />
                <h2 className="font-bold">
                  کاربران سامانه ({toFaDigits(usersList.length)} نفر)
                </h2>
              </div>
            </div>

            {userListMsg && (
              <div
                className={`rounded-xl px-3 py-2 text-xs font-medium ${
                  userListMsg.type === "ok"
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-red-50 text-red-700"
                }`}
              >
                {userListMsg.text}
              </div>
            )}

            <div className="space-y-2">
              {usersList.map((u) => {
                const rName =
                  rolesList.find((r) => r.code === u.role)?.name || u.role;
                const uName = units.find((x) => x.id === u.unitId)?.name;
                const hName = hospitals.find((x) => x.id === u.hospitalId)?.name;
                return (
                  <div
                    key={u.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-slate-50 px-3 py-2.5 text-sm"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-slate-800">
                          {u.fullName}
                        </span>
                        <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-800">
                          {rName}
                        </span>
                        {u.chatAccess && u.chatAccess !== "inherit" && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              u.chatAccess === "disabled"
                                ? "bg-red-50 text-red-700"
                                : u.chatAccess === "read_only"
                                  ? "bg-amber-50 text-amber-800"
                                  : "bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            چت: {CHAT_ACCESS_LABELS[u.chatAccess as ChatAccessMode] || u.chatAccess}
                          </span>
                        )}
                        {!u.isActive && (
                          <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] text-red-700">
                            غیرفعال
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        نام کاربری: <b>{u.username}</b>
                        {hName ? ` • ${hName}` : ""}
                        {uName ? ` • ${uName}` : ""}
                        {u.lastLoginAt
                          ? ` • آخرین ورود: ${formatJalaliDateTime(u.lastLoginAt)}`
                          : ""}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => startEditUser(u)}
                        className="flex items-center gap-1 rounded-lg border bg-white px-2.5 py-1 text-xs hover:bg-slate-100"
                      >
                        <Pencil className="h-3 w-3" />
                        ویرایش
                      </button>
                      {u.id !== currentUserId && (
                        <button
                          type="button"
                          onClick={() => handleToggleUser(u)}
                          className="rounded-lg border bg-white px-2.5 py-1 text-xs hover:bg-slate-100"
                        >
                          {u.isActive ? "غیرفعال‌سازی" : "فعال‌سازی"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {editingUser && (
              <form
                onSubmit={handleSaveEditUser}
                className="space-y-2.5 rounded-2xl border border-teal-200 bg-teal-50/40 p-4"
              >
                <div className="flex items-center justify-between">
                  <div className="text-sm font-black text-teal-900">
                    ویرایش کاربر: {editingUser.username}
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    className="rounded-lg p-1 text-slate-500 hover:bg-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    value={editFullName}
                    onChange={(e) => setEditFullName(e.target.value)}
                    required
                    placeholder="نام کامل"
                    className="rounded-xl border bg-white px-3 py-2 text-sm"
                  />
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value)}
                    className="rounded-xl border bg-white px-3 py-2 text-sm"
                  >
                    {rolesList.map((r) => (
                      <option key={r.code} value={r.code}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  <select
                    value={editHospitalId}
                    onChange={(e) => {
                      setEditHospitalId(e.target.value);
                      setEditUnitId("");
                    }}
                    className="rounded-xl border bg-white px-2 py-2 text-xs"
                  >
                    <option value="">همه بیمارستان‌ها</option>
                    {hospitals.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={editUnitId}
                    onChange={(e) => setEditUnitId(e.target.value)}
                    className="rounded-xl border bg-white px-2 py-2 text-xs"
                  >
                    <option value="">همه واحدها</option>
                    {filteredEditUnits.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={editPersonnelId}
                    onChange={(e) => setEditPersonnelId(e.target.value)}
                    className="rounded-xl border bg-white px-2 py-2 text-xs"
                  >
                    <option value="">بدون پرونده پرسنلی</option>
                    {personnel.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">
                    دسترسی چت و پیام‌رسانی این کاربر
                  </label>
                  <select
                    value={editChatAccess}
                    onChange={(e) => setEditChatAccess(e.target.value)}
                    className="w-full rounded-xl border bg-white px-3 py-2 text-xs font-bold"
                  >
                    {Object.entries(CHAT_ACCESS_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  type="password"
                  placeholder="رمز عبور جدید (در صورت عدم تغییر خالی بگذارید)"
                  className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={savingEditUser}
                    className="rounded-xl bg-teal-600 px-5 py-2 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50"
                  >
                    {savingEditUser ? "در حال ذخیره..." : "ذخیره تغییرات"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    className="rounded-xl border bg-white px-4 py-2 text-xs"
                  >
                    انصراف
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
