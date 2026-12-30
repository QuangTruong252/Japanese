export interface DueSummary {
  dueNow: number;
  laterToday: number;
  tomorrow: number;
}

export function summarizeDue(dueDates: Date[], now: Date): DueSummary {
  const nowMs = now.getTime();
  const tomorrowMs = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  const dayAfterMs = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2).getTime();
  const summary: DueSummary = { dueNow: 0, laterToday: 0, tomorrow: 0 };
  for (const due of dueDates) {
    const t = due.getTime();
    if (t <= nowMs) summary.dueNow += 1;
    else if (t < tomorrowMs) summary.laterToday += 1;
    else if (t < dayAfterMs) summary.tomorrow += 1;
  }
  return summary;
}
