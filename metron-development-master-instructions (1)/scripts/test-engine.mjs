// تست‌های خودکار موتور شیفت‌بندی مترون — اجرا: node scripts/test-engine.mjs
// منطق محاسبه مدت و بازه شیفت (آینه src/lib/jalali.ts)

function parseTimeToMinutes(t) {
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}
function shiftDurationMinutes(start, end) {
  let s = parseTimeToMinutes(start);
  let e = parseTimeToMinutes(end);
  if (e <= s) e += 24 * 60;
  return e - s;
}
function buildShiftInterval(dateOnly, startTime, endTime) {
  const [y, m, d] = dateOnly.split("-").map(Number);
  const [sh, sm] = startTime.split(":").map(Number);
  const [eh, em] = endTime.split(":").map(Number);
  const startAt = new Date(y, m - 1, d, sh, sm, 0);
  const endAt = new Date(y, m - 1, d, eh, em, 0);
  if (endAt <= startAt) endAt.setDate(endAt.getDate() + 1);
  return { startAt, endAt };
}

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log(`✓ ${name}`); }
  else { failed++; console.log(`✗ ${name}`); }
}

check("شیفت صبح ۷ تا ۱۵ = ۸ ساعت", shiftDurationMinutes("07:00", "15:00") === 480);
check("شیفت شب ۲۳ تا ۷ = ۸ ساعت", shiftDurationMinutes("23:00", "07:00") === 480);
check("شیفت ۱۲ ساعته ۷ تا ۱۹ = ۱۲ ساعت", shiftDurationMinutes("07:00", "19:00") === 720);
check("شیفت ۲۴ ساعته ۷ تا ۷ = ۲۴ ساعت", shiftDurationMinutes("07:00", "07:00") === 1440);

const iv = buildShiftInterval("2026-03-01", "23:00", "07:00");
check("پایان شیفت شب روز بعد است", iv.endAt.getDate() === 2 && iv.endAt.getHours() === 7);

const iv2 = buildShiftInterval("2026-03-01", "07:00", "15:00");
check("پایان شیفت صبح همان روز است", iv2.endAt.getDate() === 1 && iv2.endAt.getHours() === 15);

const overlap = iv.startAt < new Date(2026, 2, 2, 6, 0) && iv.endAt > new Date(2026, 2, 2, 5, 0);
check("تشخیص تداخل زمانی درست است", overlap === true);

const gapHours = (iv2.startAt - new Date(2026, 1, 28, 23, 0)) / 3600000;
check("محاسبه فاصله استراحت ۸ ساعت", gapHours === 8);

console.log(`\nنتیجه: ${passed} موفق، ${failed} ناموفق`);
process.exit(failed > 0 ? 1 : 0);
