import "server-only";
import { db } from "@/db";
import { assignments, hospitals, shiftTypes, units } from "@/db/schema";
import { and, gte, inArray, lte, ne } from "drizzle-orm";

export type ExternalAssignmentDTO = {
  id: number;
  personnelId: number;
  date: string;
  unitId: number;
  unitName: string;
  hospitalId: number;
  hospitalName: string;
  isOtherHospital: boolean;
  shiftTypeId: number;
  shiftName: string;
  shiftColor: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  notes: string | null;
};

export async function getExternalAssignmentsForStaff(opts: {
  personnelIds: number[];
  currentUnitId: number;
  currentHospitalId: number;
  startDate: string;
  endDate: string;
}): Promise<ExternalAssignmentDTO[]> {
  if (opts.personnelIds.length === 0) return [];

  const [extRows, allUnits, allHospitals, allShifts] = await Promise.all([
    db
      .select()
      .from(assignments)
      .where(
        and(
          inArray(assignments.personnelId, opts.personnelIds),
          ne(assignments.unitId, opts.currentUnitId),
          gte(assignments.date, opts.startDate),
          lte(assignments.date, opts.endDate)
        )
      ),
    db.select().from(units),
    db.select().from(hospitals),
    db.select().from(shiftTypes),
  ]);

  const unitMap = new Map(allUnits.map((u) => [u.id, u]));
  const hospitalMap = new Map(allHospitals.map((h) => [h.id, h]));
  const shiftMap = new Map(allShifts.map((s) => [s.id, s]));

  return extRows
    .map((a) => {
      const u = unitMap.get(a.unitId);
      const h = u ? hospitalMap.get(u.hospitalId) : null;
      const s = shiftMap.get(a.shiftTypeId);
      return {
        id: a.id,
        personnelId: a.personnelId,
        date: a.date,
        unitId: a.unitId,
        unitName: u?.name || "بخش دیگر",
        hospitalId: u?.hospitalId || 0,
        hospitalName: h?.name || "بیمارستان دیگر",
        isOtherHospital: Boolean(u && u.hospitalId !== opts.currentHospitalId),
        shiftTypeId: a.shiftTypeId,
        shiftName: s?.name || "شیفت",
        shiftColor: s?.color || "#7c3aed",
        startTime: s ? s.startTime.slice(0, 5) : "",
        endTime: s ? s.endTime.slice(0, 5) : "",
        durationMinutes: s?.durationMinutes || 480,
        notes: a.notes,
      };
    })
    .sort((x, y) => x.date.localeCompare(y.date));
}
