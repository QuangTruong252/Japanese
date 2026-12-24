'use client';

import { useState, useSyncExternalStore } from 'react';
import { SettingRow, SettingsGroup } from '@/components/settings/SettingRow';
import { Button } from '@/components/ui/button';
import { saveBackup } from '@/lib/backup';
import { backedUpRecently, lastBackupText, readLastBackup, subscribeLastBackup } from '@/lib/backup-status';

/** Nhắc sao lưu cuối trang tổng kết tuần; vừa sao lưu trong tuần thì chỉ còn ngày. */
export function BackupReminder() {
  const last = useSyncExternalStore(subscribeLastBackup, readLastBackup, () => null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const save = async () => {
    setSaving(true);
    setFailed(false);
    try {
      await saveBackup();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsGroup>
      <SettingRow
        label="Sao lưu tiến độ"
        hint={
          <>
            <span role="status">{lastBackupText(last)}</span>
            {failed && <span role="alert" className="block text-destructive">✕ Chưa lưu được file. Thử lại.</span>}
          </>
        }
      >
        {!backedUpRecently(last) && (
          <Button type="button" variant="outline" className="min-h-11 px-4" disabled={saving} onClick={save}>
            Lưu file
          </Button>
        )}
      </SettingRow>
    </SettingsGroup>
  );
}
