import "server-only";
import { db } from "@/db";
import { hospitals, messages, roles, units, users } from "@/db/schema";
import { and, asc, desc, eq, or, sql } from "drizzle-orm";
import { resolveChatCapabilities } from "./permissions";
import type { SessionUser } from "./auth";

export type ChatContactDTO = {
  id: number;
  username: string;
  fullName: string;
  role: string;
  roleName: string;
  unitId: number | null;
  unitName: string | null;
  hospitalId: number | null;
  hospitalName: string | null;
  chatEnabled: boolean;
  unreadCount: number;
  lastMessageBody: string | null;
  lastMessageAt: string | null;
};

export type ChatMessageDTO = {
  id: number;
  senderId: number;
  recipientId: number;
  subject: string | null;
  body: string;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
};

export type MessagesPortalData = {
  canView: boolean;
  canSend: boolean;
  canBroadcast: boolean;
  unreadTotal: number;
  contacts: ChatContactDTO[];
  selectedPeerId: number | null;
  thread: ChatMessageDTO[];
  units: { id: number; name: string; hospitalName: string }[];
  roles: { code: string; name: string }[];
};

export async function getUnreadMessagesCount(userId: number): Promise<number> {
  try {
    const res = await db
      .select({ c: sql<number>`count(*)::int` })
      .from(messages)
      .where(and(eq(messages.recipientId, userId), eq(messages.isRead, false)));
    return Number(res[0]?.c || 0);
  } catch {
    return 0;
  }
}

export async function getMessagesPortalData(opts: {
  me: SessionUser;
  peerId?: number | null;
  markSelectedRead?: boolean;
}): Promise<MessagesPortalData> {
  const { me } = opts;

  if (!me.canViewMessages) {
    return {
      canView: false,
      canSend: false,
      canBroadcast: false,
      unreadTotal: 0,
      contacts: [],
      selectedPeerId: null,
      thread: [],
      units: [],
      roles: [],
    };
  }

  const [allUsers, allRoles, allUnits, allHospitals, myMessages] = await Promise.all([
    db.select().from(users).where(eq(users.isActive, true)).orderBy(asc(users.id)),
    db.select().from(roles).orderBy(asc(roles.id)),
    db.select().from(units).where(eq(units.isActive, true)).orderBy(asc(units.id)),
    db.select().from(hospitals).orderBy(asc(hospitals.id)),
    db
      .select()
      .from(messages)
      .where(or(eq(messages.senderId, me.id), eq(messages.recipientId, me.id)))
      .orderBy(desc(messages.createdAt)),
  ]);

  const roleMap = new Map(allRoles.map((r) => [r.code, r]));
  const unitMap = new Map(allUnits.map((u) => [u.id, u]));
  const hospitalMap = new Map(allHospitals.map((h) => [h.id, h.name]));

  // Aggregate per-peer unread counts & last message
  const unreadByPeer = new Map<number, number>();
  const lastMsgByPeer = new Map<number, typeof messages.$inferSelect>();

  for (const m of myMessages) {
    const peerId = m.senderId === me.id ? m.recipientId : m.senderId;
    if (!lastMsgByPeer.has(peerId)) {
      lastMsgByPeer.set(peerId, m);
    }
    if (m.recipientId === me.id && !m.isRead) {
      unreadByPeer.set(peerId, (unreadByPeer.get(peerId) || 0) + 1);
    }
  }

  const contacts: ChatContactDTO[] = allUsers
    .filter((u) => u.id !== me.id)
    .map((u) => {
      const rRow = roleMap.get(u.role);
      const rPerms = Array.isArray(rRow?.permissions) ? rRow.permissions : [];
      const caps = resolveChatCapabilities({
        role: u.role,
        chatAccess: u.chatAccess,
        permissions: rPerms,
      });
      const uRow = u.unitId ? unitMap.get(u.unitId) || null : null;
      const hId = u.hospitalId || uRow?.hospitalId || null;
      const last = lastMsgByPeer.get(u.id) || null;
      return {
        id: u.id,
        username: u.username,
        fullName: u.fullName,
        role: u.role,
        roleName: rRow?.name || u.role,
        unitId: u.unitId,
        unitName: uRow?.name || null,
        hospitalId: hId,
        hospitalName: hId ? hospitalMap.get(hId) || null : null,
        chatEnabled: caps.canView,
        unreadCount: unreadByPeer.get(u.id) || 0,
        lastMessageBody: last ? last.body : null,
        lastMessageAt: last ? last.createdAt.toISOString() : null,
      };
    })
    .sort((a, b) => {
      if (a.unreadCount !== b.unreadCount) return b.unreadCount - a.unreadCount;
      if (a.lastMessageAt && b.lastMessageAt) {
        return b.lastMessageAt.localeCompare(a.lastMessageAt);
      }
      if (a.lastMessageAt) return -1;
      if (b.lastMessageAt) return 1;
      return a.fullName.localeCompare(b.fullName, "fa");
    });

  let selectedPeerId: number | null = null;
  if (opts.peerId && contacts.some((c) => c.id === opts.peerId)) {
    selectedPeerId = opts.peerId;
  } else {
    selectedPeerId = contacts.find((c) => c.unreadCount > 0)?.id || contacts[0]?.id || null;
  }

  // Mark incoming unread messages from selectedPeerId as read if requested
  if (selectedPeerId && opts.markSelectedRead !== false) {
    const unreadFromPeer = unreadByPeer.get(selectedPeerId) || 0;
    if (unreadFromPeer > 0) {
      const now = new Date();
      await db
        .update(messages)
        .set({ isRead: true, readAt: now })
        .where(
          and(
            eq(messages.senderId, selectedPeerId),
            eq(messages.recipientId, me.id),
            eq(messages.isRead, false)
          )
        );
      for (const c of contacts) {
        if (c.id === selectedPeerId) c.unreadCount = 0;
      }
      for (const m of myMessages) {
        if (m.senderId === selectedPeerId && m.recipientId === me.id && !m.isRead) {
          m.isRead = true;
          m.readAt = now;
        }
      }
    }
  }

  const thread: ChatMessageDTO[] = selectedPeerId
    ? myMessages
        .filter(
          (m) =>
            (m.senderId === me.id && m.recipientId === selectedPeerId) ||
            (m.senderId === selectedPeerId && m.recipientId === me.id)
        )
        .reverse()
        .map((m) => ({
          id: m.id,
          senderId: m.senderId,
          recipientId: m.recipientId,
          subject: m.subject,
          body: m.body,
          isRead: m.isRead,
          readAt: m.readAt ? m.readAt.toISOString() : null,
          createdAt: m.createdAt.toISOString(),
        }))
    : [];

  const unreadTotal = contacts.reduce((acc, c) => acc + c.unreadCount, 0);

  return {
    canView: me.canViewMessages,
    canSend: me.canSendMessages,
    canBroadcast: me.canBroadcastMessages,
    unreadTotal,
    contacts,
    selectedPeerId,
    thread,
    units: allUnits.map((u) => ({
      id: u.id,
      name: u.name,
      hospitalName: hospitalMap.get(u.hospitalId) || "بیمارستان",
    })),
    roles: allRoles.map((r) => ({ code: r.code, name: r.name })),
  };
}
