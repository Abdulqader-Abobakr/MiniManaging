import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { formatFileTimestamp } from '../utils';

export interface SaveBackupFileResult {
  saved: boolean;
  canceled?: boolean;
  uri?: string;
  filename: string;
  method: 'saf' | 'share';
}

export interface PickedBackupFileResult {
  canceled: boolean;
  filename?: string;
  content?: string;
  uri?: string;
}

/**
 * Saves backup content outside the app sandbox so it survives uninstall/reinstall.
 * On Android: opens Android Storage Access Framework (SAF) directory picker
 * so the user can choose Downloads, Documents, SD card, or any permitted folder.
 */
export async function saveBackupToExternalStorage(
  content: string,
  filename: string
): Promise<SaveBackupFileResult> {
  if (Platform.OS === 'android') {
    try {
      const selectedDirectory = await Directory.pickDirectoryAsync();
      const targetFile = selectedDirectory.createFile(filename, 'application/json');
      await targetFile.write(content);
      return {
        saved: true,
        uri: targetFile.uri,
        filename,
        method: 'saf',
      };
    } catch (error) {
      const msg = error instanceof Error ? error.message.toLowerCase() : '';
      if (msg.includes('cancel') || msg.includes('abort')) {
        return {
          saved: false,
          canceled: true,
          filename,
          method: 'saf',
        };
      }
      throw error;
    }
  }

  return shareBackupFile(content, filename);
}

/**
 * Secondary export helper allowing user to share or transfer the backup file directly
 * via Android share sheet / file managers / USB transfer apps.
 */
export async function shareBackupFile(
  content: string,
  filename: string
): Promise<SaveBackupFileResult> {
  const tempFile = new File(Paths.cache, filename);
  tempFile.create({ overwrite: true });
  await tempFile.write(content);

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('مشاركة الملفات غير متاحة على هذا الجهاز.');
  }

  await Sharing.shareAsync(tempFile.uri, {
    mimeType: 'application/json',
    dialogTitle: 'حفظ أو نقل ملف النسخة الاحتياطية',
    UTI: 'public.json',
  });

  return {
    saved: true,
    uri: tempFile.uri,
    filename,
    method: 'share',
  };
}

/**
 * Opens Android system file picker so user can select any previously exported backup file.
 */
export async function pickBackupFileFromStorage(): Promise<PickedBackupFileResult> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'application/octet-stream', '*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (picked.canceled || !picked.assets || picked.assets.length === 0) {
    return { canceled: true };
  }

  const asset = picked.assets[0];
  const file = new File(asset.uri);
  const content = await file.text();

  return {
    canceled: false,
    filename: asset.name,
    uri: asset.uri,
    content,
  };
}

/**
 * Saves an automatic pre-restore safety snapshot inside app private documents directory
 * before replacing local data, rotating older snapshots so disk space stays bounded.
 */
export async function savePreRestoreSafetySnapshot(snapshotJson: string): Promise<string> {
  const snapshotsDir = new Directory(Paths.document, 'safety_snapshots');
  if (!snapshotsDir.exists) {
    snapshotsDir.create({ intermediates: true, idempotent: true });
  }
  try {
    const existing = snapshotsDir
      .list()
      .filter((entry): entry is File => entry instanceof File)
      .sort((a, b) => a.name.localeCompare(b.name));
    while (existing.length >= 2) {
      const oldest = existing.shift();
      oldest?.delete();
    }
  } catch {
    // Best-effort rotation
  }
  const snapFile = new File(
    snapshotsDir,
    `pre_restore_snapshot_${formatFileTimestamp()}.json`
  );
  snapFile.create({ overwrite: true });
  await snapFile.write(snapshotJson);
  return snapFile.uri;
}

export function deleteSafetySnapshot(uri: string | null): void {
  if (!uri) return;
  try {
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Best-effort cleanup
  }
}
