import type { ComprehensionData } from './catalogs.ts';
import { db } from './db.ts';
import { applyComprehensionAction, type ComprehensionAction, type ComprehensionSession } from './comprehension-session.ts';

export async function startComprehension(session: ComprehensionSession): Promise<ComprehensionSession> {
  return db.transaction('rw', db.comprehensionSessions, async () => {
    const existing = await db.comprehensionSessions.get(session.id);
    if (existing) return existing;
    await db.comprehensionSessions.add(session);
    return session;
  });
}

export async function updateComprehension(id: string, index: number, action: ComprehensionAction, data: ComprehensionData): Promise<void> {
  await db.transaction('rw', db.comprehensionSessions, async () => {
    const current = await db.comprehensionSessions.get(id);
    if (!current) return;
    const next = applyComprehensionAction(current, index, action, data);
    if (next !== current) await db.comprehensionSessions.put(next);
  });
}
