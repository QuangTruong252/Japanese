import type { AudioFileRecord } from '@/types';

export function planRollback(previous: Map<string, AudioFileRecord | undefined>): {
  restore: AudioFileRecord[];
  remove: string[];
} {
  const restore: AudioFileRecord[] = [];
  const remove: string[] = [];
  for (const [id, record] of previous) {
    if (record) restore.push(record);
    else remove.push(id);
  }
  return { restore, remove };
}
