import type { GameLogRec } from './gameLog';

/**
 * Speichert die Spiel-Logs im Browser (localStorage), über mehrere Partien und Tage hinweg,
 * bis sie exportiert und gelöscht werden.
 */

const KEY = 'sp_logs';
/** Obergrenze, damit localStorage (meist ~5 MB) nicht vollläuft: älteste Partien fliegen raus */
const MAX_BYTES = 3_000_000;

export function loadLogs(): GameLogRec[] {
  try {
    const v = localStorage.getItem(KEY);
    const a = v ? (JSON.parse(v) as GameLogRec[]) : [];
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
}

/** Partie einfügen oder ersetzen (gleiche id). Gibt false zurück, wenn nicht gespeichert werden konnte. */
export function saveLog(rec: GameLogRec): boolean {
  const all = loadLogs().filter((l) => l.id !== rec.id);
  all.push(rec);
  let json = JSON.stringify(all);
  while (json.length > MAX_BYTES && all.length > 1) {
    all.shift();
    json = JSON.stringify(all);
  }
  try {
    localStorage.setItem(KEY, json);
    return true;
  } catch {
    return false;
  }
}

/** Letzte nicht beendete Partie mit diesem Code (zum Weiterschreiben nach einem Reload) */
export function findOpenLog(code: string): GameLogRec | null {
  const all = loadLogs();
  for (let i = all.length - 1; i >= 0; i--) {
    const l = all[i];
    if (l.code === code && l.end === undefined && Date.now() - l.start < 12 * 3600e3) return l;
  }
  return null;
}

export function clearLogs() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* egal */
  }
}

export function logsSize() {
  try {
    return (localStorage.getItem(KEY) ?? '').length;
  } catch {
    return 0;
  }
}

export function exportFile(): File {
  const logs = loadLogs();
  const day = new Date().toISOString().slice(0, 10);
  const body = JSON.stringify({ app: 'startyparty', kind: 'logs', exported: new Date().toISOString(), logs }, null, 1);
  return new File([body], `startyparty-logs-${day}.json`, { type: 'application/json' });
}

/** Teilen (Handy: Messenger, Mail, Drive …) oder herunterladen */
export async function shareOrDownload(): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = exportFile();
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: file.name });
      return 'shared';
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return 'cancelled';
      /* sonst: herunterladen */
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'downloaded';
}
