import { db, SystemLog, AuditLog } from '../db/database';

const LAST_CLEANUP_KEY = 'logger_last_cleanup_at';
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export class LoggerService {
  private static maybeCleanupOldLogs() {
    try {
      const now = Date.now();
      const last = Number(localStorage.getItem(LAST_CLEANUP_KEY) || '0');
      if (now - last >= ONE_DAY_MS) {
        localStorage.setItem(LAST_CLEANUP_KEY, String(now));
        this.clearOldLogs(30).catch(() => {});
      }
    } catch {
      // Ignorar si localStorage no está disponible (ej. tests/SSR)
    }
  }

  /**
   * Registra un error en el sistema
   */
  static async error(message: string, context?: string) {
    this.maybeCleanupOldLogs();
    const log: SystemLog = {
      level: 'error',
      message,
      context,
      timestamp: new Date().toISOString()
    };
    await db.systemLogs.add(log);
    console.error(`[SYSTEM_ERROR] ${message}`, context);
  }

  /**
   * Registra una advertencia
   */
  static async warn(message: string, context?: string) {
    this.maybeCleanupOldLogs();
    const log: SystemLog = {
      level: 'warning',
      message,
      context,
      timestamp: new Date().toISOString()
    };
    await db.systemLogs.add(log);
  }

  /**
   * Registra un evento de auditoría (cambios realizados por usuarios)
   */
  static async audit(action: string, module: string, details: string, userId: string = 'system', userName: string = 'Sistema') {
    this.maybeCleanupOldLogs();
    const log: AuditLog = {
      userId,
      userName,
      action,
      module,
      details,
      timestamp: new Date().toISOString()
    };
    await db.auditLogs.add(log);
    console.log(`[AUDIT] ${action} in ${module}: ${details}`);
  }

  /**
   * Limpia los logs antiguos (opcional, para mantenimiento)
   */
  static async clearOldLogs(days: number = 30) {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);
    const isoCutoff = cutoff.toISOString();
    
    await db.systemLogs.where('timestamp').below(isoCutoff).delete();
    await db.auditLogs.where('timestamp').below(isoCutoff).delete();
  }

  /**
   * Serializa una lista de logs a JSON formateado
   */
  static exportLogsJSON(logs: Record<string, any>[]): string {
    return JSON.stringify(logs, null, 2);
  }

  /**
   * Serializa una lista de logs a CSV con escape RFC 4180
   */
  static exportLogsCSV(logs: Record<string, any>[]): string {
    if (!logs.length) return '';
    const headers = Array.from(
      logs.reduce<Set<string>>((set, row) => {
        Object.keys(row).forEach((k) => set.add(k));
        return set;
      }, new Set<string>())
    );
    const escapeCell = (val: unknown): string => {
      const str = val === null || val === undefined ? '' : typeof val === 'object' ? JSON.stringify(val) : String(val);
      return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
    };
    const lines = [
      headers.map(escapeCell).join(','),
      ...logs.map((row) => headers.map((h) => escapeCell(row[h])).join(','))
    ];
    return lines.join('\r\n');
  }
}
