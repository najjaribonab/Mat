import "server-only";
import { db } from "@/db";
import { settings } from "@/db/schema";
import { eq } from "drizzle-orm";
import {
  DEFAULT_SHIFT_POLICY,
  SHIFT_POLICY_SETTINGS_KEY,
  sanitizeShiftPolicy,
  type ShiftPolicyConfig,
} from "./shift-policy-shared";

export async function getShiftPolicy(): Promise<ShiftPolicyConfig> {
  try {
    const rows = await db
      .select()
      .from(settings)
      .where(eq(settings.key, SHIFT_POLICY_SETTINGS_KEY))
      .limit(1);
    if (!rows[0]) return { ...DEFAULT_SHIFT_POLICY };
    return sanitizeShiftPolicy(rows[0].value);
  } catch {
    return { ...DEFAULT_SHIFT_POLICY };
  }
}

export async function saveShiftPolicy(input: unknown): Promise<ShiftPolicyConfig> {
  const clean = sanitizeShiftPolicy(input);
  await db
    .insert(settings)
    .values({ key: SHIFT_POLICY_SETTINGS_KEY, value: clean as unknown as Record<string, unknown> })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value: clean as unknown as Record<string, unknown> },
    });
  return clean;
}
