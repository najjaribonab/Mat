"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Check,
  CheckCheck,
  Lock,
  Megaphone,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  Shield,
  Trash2,
  X,
} from "lucide-react";
import type {
  ChatMessageDTO,
  MessagesPortalData,
} from "@/lib/message-queries";
import { callAction } from "@/components/action-form";
import {
  getFallbackSession,
  useFallbackToken,
  withFallbackToken,
} from "@/components/session-sync";
import { formatJalaliDateTime, toFaDigits } from "@/lib/jalali";

export default function MessagesWorkbench({
  meId,
  isAdmin,
  initialData,
}: {
  meId: number;
  isAdmin: boolean;
  initialData: MessagesPortalData;
}) {
  const [data, setData] = useState<MessagesPortalData>(initialData);
  const [selectedPeerId, setSelectedPeerId] = useState<number | null>(
    initialData.selectedPeerId
  );
  const [search, setSearch] = useState("");
  const [filterTab, setFilterTab] = useState<"all" | "unread">("all");
  const [draftBody, setDraftBody] = useState("");
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Broadcast modal state
  const [showBroadcast, setShowBroadcast] = useState(false);
  const [bcScope, setBcScope] = useState<"all" | "unit" | "role">("all");
  const [bcUnitId, setBcUnitId] = useState(
    initialData.units[0]?.id ? String(initialData.units[0].id) : ""
  );
  const [bcRoleCode, setBcRoleCode] = useState(
    initialData.roles[0]?.code || "head_nurse"
  );
  const [bcSubject, setBcSubject] = useState("");
  const [bcBody, setBcBody] = useState("");
  const [bcSending, setBcSending] = useState(false);

  const fallbackToken = useFallbackToken();
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  const selectedPeer = useMemo(
    () => data.contacts.find((c) => c.id === selectedPeerId) || null,
    [data.contacts, selectedPeerId]
  );

  const filteredContacts = useMemo(() => {
    return data.contacts.filter((c) => {
      if (filterTab === "unread" && c.unreadCount === 0) return false;
      if (search.trim()) {
        const hay = `${c.fullName} ${c.username} ${c.roleName} ${c.unitName || ""} ${c.hospitalName || ""}`;
        if (!hay.includes(search.trim())) return false;
      }
      return true;
    });
  }, [data.contacts, filterTab, search]);

  async function loadThread(peerId: number | null, markRead = true) {
    setRefreshing(true);
    try {
      const params = new URLSearchParams();
      if (peerId) params.set("peerId", String(peerId));
      params.set("markRead", markRead ? "1" : "0");
      const url = withFallbackToken(
        `/api/messages?${params.toString()}`,
        getFallbackSession()
      );
      const res = await fetch(url, { credentials: "include", cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok && json.data) {
        setData(json.data as MessagesPortalData);
        if (peerId) setSelectedPeerId(peerId);
      }
    } catch {
      // ignore transient network errors on background poll
    }
    setRefreshing(false);
  }

  // Gentle auto-refresh every 12 seconds so incoming chat messages appear live
  useEffect(() => {
    if (!data.canView) return;
    const timer = window.setInterval(() => {
      const params = new URLSearchParams();
      if (selectedPeerId) params.set("peerId", String(selectedPeerId));
      params.set("markRead", "1");
      const url = withFallbackToken(
        `/api/messages?${params.toString()}`,
        getFallbackSession()
      );
      fetch(url, { credentials: "include", cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (j?.ok && j.data) setData(j.data as MessagesPortalData);
        })
        .catch(() => {});
    }, 12000);
    return () => window.clearInterval(timer);
  }, [data.canView, selectedPeerId]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [data.thread.length, selectedPeerId]);

  async function handleSelectPeer(peerId: number) {
    setSelectedPeerId(peerId);
    setToast(null);
    await loadThread(peerId, true);
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPeer || !draftBody.trim() || !data.canSend) return;
    setSending(true);
    setToast(null);
    const res = await callAction("message.send", {
      recipientId: selectedPeer.id,
      body: draftBody.trim(),
    });
    setSending(false);
    if (!res.ok) {
      setToast({ type: "err", text: res.error || "خطا در ارسال پیام" });
      return;
    }
    const created = res.chatMessage as ChatMessageDTO | undefined;
    setDraftBody("");
    if (created) {
      setData((prev) => ({
        ...prev,
        thread: [...prev.thread, created],
        contacts: prev.contacts.map((c) =>
          c.id === selectedPeer.id
            ? { ...c, lastMessageBody: created.body, lastMessageAt: created.createdAt }
            : c
        ),
      }));
    } else {
      await loadThread(selectedPeer.id, true);
    }
  }

  async function handleDeleteMessage(id: number) {
    if (!window.confirm("آیا این پیام حذف شود؟")) return;
    const res = await callAction("message.delete", { id });
    if (!res.ok) {
      setToast({ type: "err", text: res.error || "خطا در حذف پیام" });
      return;
    }
    setData((prev) => ({
      ...prev,
      thread: prev.thread.filter((m) => m.id !== id),
    }));
  }

  async function handleBroadcast(e: React.FormEvent) {
    e.preventDefault();
    if (!bcBody.trim()) return;
    setBcSending(true);
    setToast(null);
    const res = await callAction("message.broadcast", {
      scope: bcScope,
      unitId: bcScope === "unit" ? Number(bcUnitId) : null,
      roleCode: bcScope === "role" ? bcRoleCode : null,
      subject: bcSubject.trim() || "اطلاعیه سازمانی",
      body: bcBody.trim(),
    });
    setBcSending(false);
    if (!res.ok) {
      setToast({ type: "err", text: res.error || "خطا در ارسال پیام گروهی" });
      return;
    }
    setBcSubject("");
    setBcBody("");
    setShowBroadcast(false);
    setToast({ type: "ok", text: res.message || "پیام گروهی ارسال شد" });
    await loadThread(selectedPeerId, true);
  }

  // If user has NO chat view permission at all
  if (!data.canView) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 shadow-sm">
        <div className="flex items-center gap-2 text-amber-900">
          <Lock className="h-5 w-5" />
          <h1 className="text-lg font-black">
            دسترسی پیام‌رسانی و چت داخلی برای حساب شما فعال نشده است
          </h1>
        </div>
        <p className="mt-2 text-sm leading-7 text-amber-800">
          دسترسی مشاهده و ارسال پیام در سامانه مترون توسط مدیر سامانه کنترل می‌شود. در صورت نیاز به گفتگو با همکاران، از مدیر سامانه بخواهید در بخش «تنظیمات و دسترسی‌ها» مجوز پیام‌رسانی را برای گروه یا حساب کاربری شما فعال کند.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-2xl bg-teal-600 text-white">
            <MessageSquare className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-black text-slate-900">پیام‌ها و چت داخلی سامانه</h1>
              {data.unreadTotal > 0 && (
                <span className="rounded-full bg-red-500 px-2.5 py-0.5 text-xs font-bold text-white">
                  {toFaDigits(data.unreadTotal)} خوانده‌نشده
                </span>
              )}
              {!data.canSend && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                  حالت فقط مشاهده (چک کردن پیام‌ها)
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              ارتباط مستقیم بین پرستاران، سرپرستاران، دفتر پرستاری، کارگزینی و مدیران بر اساس سطوح دسترسی مجاز
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => loadThread(selectedPeerId, true)}
            className="inline-flex items-center gap-1.5 rounded-xl border bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            بروزرسانی پیام‌ها
          </button>

          {data.canBroadcast && (
            <button
              type="button"
              onClick={() => setShowBroadcast(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-700"
            >
              <Megaphone className="h-3.5 w-3.5" />
              ارسال پیام گروهی
            </button>
          )}

          {isAdmin && (
            <Link
              href={withFallbackToken("/settings", fallbackToken)}
              prefetch={false}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              <Shield className="h-3.5 w-3.5" />
              مدیریت دسترسی چت گروه‌ها و کاربران
            </Link>
          )}
        </div>
      </div>

      {toast && (
        <div
          className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-sm font-medium ${
            toast.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} className="rounded p-1">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 2-COLUMN CHAT WORKSPACE */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* RIGHT COLUMN: CONTACTS & CONVERSATIONS */}
        <aside className="flex flex-col rounded-2xl bg-white p-4 shadow-sm lg:col-span-4 lg:h-[640px]">
          <div className="space-y-2 border-b pb-3">
            <div className="relative">
              <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="جستجوی نام، پست یا بخش..."
                className="w-full rounded-xl border bg-slate-50 py-2 pl-3 pr-9 text-xs focus:bg-white focus:outline-none"
              />
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setFilterTab("all")}
                className={`flex-1 rounded-xl py-1.5 text-xs font-bold ${
                  filterTab === "all"
                    ? "bg-teal-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                همه همکاران ({toFaDigits(data.contacts.length)})
              </button>
              <button
                type="button"
                onClick={() => setFilterTab("unread")}
                className={`flex-1 rounded-xl py-1.5 text-xs font-bold ${
                  filterTab === "unread"
                    ? "bg-teal-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                خوانده‌نشده ({toFaDigits(data.unreadTotal)})
              </button>
            </div>
          </div>

          <div className="mt-3 flex-1 space-y-1.5 overflow-y-auto">
            {filteredContacts.length === 0 && (
              <p className="py-8 text-center text-xs text-slate-400">
                همکاری با این مشخصات یافت نشد.
              </p>
            )}
            {filteredContacts.map((c) => {
              const active = c.id === selectedPeerId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleSelectPeer(c.id)}
                  className={`flex w-full items-start gap-2.5 rounded-xl border p-2.5 text-right transition ${
                    active
                      ? "border-teal-500 bg-teal-50/70 shadow-xs"
                      : "border-transparent bg-slate-50/70 hover:bg-slate-100"
                  }`}
                >
                  <div
                    className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-sm font-black ${
                      active ? "bg-teal-600 text-white" : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {c.fullName.slice(0, 1)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-sm font-bold text-slate-900">
                        {c.fullName}
                      </span>
                      {c.unreadCount > 0 && (
                        <span className="shrink-0 rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-bold text-white">
                          {toFaDigits(c.unreadCount)}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-slate-500">
                      <span className="rounded bg-white px-1.5 py-0.5 font-medium text-teal-800 border">
                        {c.roleName}
                      </span>
                      {c.unitName && <span>• {c.unitName}</span>}
                      {!c.chatEnabled && (
                        <span className="rounded bg-slate-200 px-1.5 py-0.5 text-slate-600">
                          چت غیرفعال
                        </span>
                      )}
                    </div>
                    {c.lastMessageBody && (
                      <div className="mt-1 truncate text-[11px] text-slate-500">
                        {c.lastMessageBody}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* LEFT COLUMN: ACTIVE CHAT THREAD */}
        <section className="flex flex-col rounded-2xl bg-white shadow-sm lg:col-span-8 lg:h-[640px]">
          {!selectedPeer ? (
            <div className="grid flex-1 place-items-center p-8 text-center text-sm text-slate-400">
              یک همکار را از فهرست سمت راست انتخاب کنید تا گفتگو نمایش داده شود.
            </div>
          ) : (
            <>
              {/* Conversation Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3.5">
                <div className="flex items-center gap-3">
                  <div className="grid h-10 w-10 place-items-center rounded-xl bg-teal-600 text-sm font-black text-white">
                    {selectedPeer.fullName.slice(0, 1)}
                  </div>
                  <div>
                    <div className="font-black text-slate-900">{selectedPeer.fullName}</div>
                    <div className="text-xs text-slate-500">
                      {selectedPeer.roleName}
                      {selectedPeer.hospitalName ? ` • ${selectedPeer.hospitalName}` : ""}
                      {selectedPeer.unitName ? ` — بخش ${selectedPeer.unitName}` : ""}
                    </div>
                  </div>
                </div>
                {!selectedPeer.chatEnabled && (
                  <span className="rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold text-amber-900">
                    چت برای این کاربر غیرفعال است
                  </span>
                )}
              </div>

              {/* Messages List */}
              <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/70 p-4">
                {data.thread.length === 0 ? (
                  <div className="grid h-full place-items-center py-12 text-center text-xs text-slate-400">
                    هنوز پیامی بین شما و {selectedPeer.fullName} رد و بدل نشده است.
                  </div>
                ) : (
                  data.thread.map((m) => {
                    const mine = m.senderId === meId;
                    return (
                      <div
                        key={m.id}
                        className={`flex ${mine ? "justify-start" : "justify-end"}`}
                      >
                        <div
                          className={`group relative max-w-[82%] rounded-2xl px-4 py-2.5 text-sm shadow-xs ${
                            mine
                              ? "rounded-tr-sm bg-teal-600 text-white"
                              : "rounded-tl-sm border bg-white text-slate-800"
                          }`}
                        >
                          {m.subject && (
                            <div
                              className={`mb-1 text-xs font-black ${
                                mine ? "text-teal-100" : "text-teal-700"
                              }`}
                            >
                              {m.subject}
                            </div>
                          )}
                          <div className="whitespace-pre-wrap leading-6">{m.body}</div>
                          <div
                            className={`mt-1.5 flex items-center justify-between gap-3 text-[10px] ${
                              mine ? "text-teal-100" : "text-slate-400"
                            }`}
                          >
                            <span>{formatJalaliDateTime(m.createdAt)}</span>
                            <div className="flex items-center gap-1.5">
                              {mine && (
                                <span
                                  className="inline-flex items-center gap-0.5"
                                  title={m.isRead ? "خوانده‌شده" : "ارسال‌شده"}
                                >
                                  {m.isRead ? (
                                    <>
                                      <CheckCheck className="h-3.5 w-3.5" />
                                      خوانده‌شده
                                    </>
                                  ) : (
                                    <>
                                      <Check className="h-3.5 w-3.5" />
                                      ارسال‌شده
                                    </>
                                  )}
                                </span>
                              )}
                              {(mine || isAdmin) && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMessage(m.id)}
                                  className={`rounded p-0.5 opacity-60 transition hover:opacity-100 ${
                                    mine ? "hover:bg-teal-700" : "hover:bg-red-50 hover:text-red-600"
                                  }`}
                                  title="حذف پیام"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={threadEndRef} />
              </div>

              {/* Composer */}
              <div className="border-t bg-white p-3">
                {!data.canSend ? (
                  <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-medium text-amber-900">
                    <Lock className="h-4 w-4 shrink-0" />
                    حساب کاربری شما فقط مجوز <b>مشاهده و چک کردن پیام‌ها</b> را دارد. برای فعال‌سازی ارسال پیام، مدیر سامانه باید مجوز «ارسال پیام به همکاران» را فعال کند.
                  </div>
                ) : !selectedPeer.chatEnabled && !isAdmin ? (
                  <div className="rounded-xl bg-slate-100 px-3 py-2.5 text-xs text-slate-600">
                    دسترسی پیام‌رسانی برای «{selectedPeer.fullName}» توسط مدیر سامانه غیرفعال است؛ امکان ارسال پیام جدید به این کاربر وجود ندارد.
                  </div>
                ) : (
                  <form onSubmit={handleSend} className="flex items-end gap-2">
                    <textarea
                      value={draftBody}
                      onChange={(e) => setDraftBody(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          if (draftBody.trim() && !sending) {
                            handleSend(e as unknown as React.FormEvent);
                          }
                        }
                      }}
                      rows={2}
                      placeholder={`پیام به ${selectedPeer.fullName} بنویسید... (Enter برای ارسال)`}
                      className="flex-1 resize-none rounded-xl border bg-slate-50 px-3 py-2 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={sending || !draftBody.trim()}
                      className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-teal-600 px-5 text-sm font-bold text-white shadow-sm hover:bg-teal-700 disabled:opacity-50"
                    >
                      <Send className="h-4 w-4" />
                      {sending ? "..." : "ارسال"}
                    </button>
                  </form>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      {/* BROADCAST MODAL */}
      {showBroadcast && data.canBroadcast && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
          onClick={() => setShowBroadcast(false)}
        >
          <form
            onSubmit={handleBroadcast}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2 font-black text-slate-900">
                <Megaphone className="h-5 w-5 text-teal-600" />
                ارسال پیام گروهی
              </div>
              <button
                type="button"
                onClick={() => setShowBroadcast(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">مخاطبان پیام</label>
              <select
                value={bcScope}
                onChange={(e) => setBcScope(e.target.value as "all" | "unit" | "role")}
                className="w-full rounded-xl border bg-white px-3 py-2 text-sm font-bold"
              >
                <option value="all">همه کاربران مجاز سامانه</option>
                <option value="unit">اعضای یک بخش خاص</option>
                <option value="role">اعضای یک پست / گروه دسترسی خاص</option>
              </select>
            </div>

            {bcScope === "unit" && (
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">انتخاب بخش</label>
                <select
                  value={bcUnitId}
                  onChange={(e) => setBcUnitId(e.target.value)}
                  className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
                >
                  {data.units.map((u) => (
                    <option key={u.id} value={String(u.id)}>
                      {u.hospitalName} — {u.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {bcScope === "role" && (
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">انتخاب گروه / پست</label>
                <select
                  value={bcRoleCode}
                  onChange={(e) => setBcRoleCode(e.target.value)}
                  className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
                >
                  {data.roles.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">عنوان پیام</label>
              <input
                value={bcSubject}
                onChange={(e) => setBcSubject(e.target.value)}
                required
                placeholder="مثلاً اطلاعیه تحویل شیفت ماه جدید"
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">متن پیام *</label>
              <textarea
                value={bcBody}
                onChange={(e) => setBcBody(e.target.value)}
                required
                rows={4}
                placeholder="متن پیام گروهی را بنویسید..."
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 border-t pt-3">
              <button
                type="button"
                onClick={() => setShowBroadcast(false)}
                className="rounded-xl border px-4 py-2 text-xs font-bold text-slate-600"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={bcSending}
                className="rounded-xl bg-teal-600 px-5 py-2 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50"
              >
                {bcSending ? "در حال ارسال..." : "ارسال پیام گروهی"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
