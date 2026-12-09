// Tóm tắt quota còn lại từ `orca account list --json` (không in email/PII).
// node scripts/orca-quota.mjs
import { execFileSync } from 'node:child_process';

const raw =
  process.platform === 'win32'
    ? execFileSync('cmd.exe', ['/d', '/c', 'orca', 'account', 'list', '--json'], { encoding: 'utf8', maxBuffer: 1 << 24 })
    : execFileSync('orca', ['account', 'list', '--json'], { encoding: 'utf8', maxBuffer: 1 << 24 });

const limits = JSON.parse(raw).result?.rateLimits ?? {};

const fmtReset = (win) => {
  if (!win) return '';
  if (win.resetDescription) return ` (reset ${win.resetDescription})`;
  if (!win.resetsAt) return '';
  const d = new Date(win.resetsAt);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  return ` (reset ${dd}/${mo} ${hh}:${mm})`;
};

const fmtWin = (label, win) =>
  win && typeof win.usedPercent === 'number' ? `${label}: ${win.usedPercent}%${fmtReset(win)}` : `${label}: -`;

const statusOf = (ok, ...wins) => {
  if (!ok) return 'UNAVAILABLE';
  const max = Math.max(0, ...wins.map((w) => (typeof w?.usedPercent === 'number' ? w.usedPercent : 0)));
  if (max >= 95) return 'HẾT';
  if (max >= 80) return 'GẦN HẾT';
  return 'OK';
};

const rows = [];
for (const key of ['claude', 'codex']) {
  const r = limits[key];
  if (!r) continue;
  const st = statusOf(r.status === 'ok', r.session, r.weekly, r.fableWeekly);
  const extra = r.fableWeekly ? ` | fable7d: ${r.fableWeekly.usedPercent}%${fmtReset(r.fableWeekly)}` : '';
  rows.push(`${key.padEnd(18)} ${st.padEnd(11)} ${fmtWin('5h', r.session)} | ${fmtWin('7d', r.weekly)}${extra}`);
}

const agy = limits.antigravity;
if (agy) {
  const buckets = Array.isArray(agy.buckets) ? agy.buckets : [];
  const byId = Object.fromEntries(buckets.map((b) => [b.id, b]));
  if (byId['gemini-5h'] || byId['gemini-weekly'] || byId['3p-5h'] || byId['3p-weekly']) {
    for (const [name, h5, d7] of [
      ['antigravity/gemini', byId['gemini-5h'], byId['gemini-weekly']],
      ['antigravity/3p', byId['3p-5h'], byId['3p-weekly']],
    ]) {
      const st = statusOf(agy.status === 'ok', h5, d7);
      rows.push(`${name.padEnd(18)} ${st.padEnd(11)} ${fmtWin('5h', h5)} | ${fmtWin('7d', d7)}`);
    }
  } else {
    const st = statusOf(agy.status === 'ok', agy.session, agy.weekly);
    rows.push(`${'antigravity'.padEnd(18)} ${st.padEnd(11)} ${fmtWin('5h', agy.session)} | ${fmtWin('7d', agy.weekly)}`);
  }
}

console.log(rows.join('\n'));
