import { getIpc } from './ipc';

export type BarcodeScannerMode = 'auto_hid' | 'prefix';

export interface BarcodeScannerConfig {
  enabled: boolean;
  mode: BarcodeScannerMode;
  prefixShortcut: string;
  maxInterKeyMs: number;
  minLength: number;
  focusAppOnScan: boolean;
}

export const DEFAULT_BARCODE_SCANNER_CONFIG: BarcodeScannerConfig = {
  enabled: true,
  mode: 'auto_hid',
  prefixShortcut: 'F12',
  maxInterKeyMs: 50,
  minLength: 4,
  focusAppOnScan: true,
};

export const PREFIX_PRESETS: string[] = [
  'F12',
  'F11',
  'F9',
  'F8',
  'CommandOrControl+Shift+B',
  'Alt+B',
];

const STORAGE_KEY = 'lynx_barcode_scanner_config';
export const SCANNER_CONFIG_EVENT = 'lynx:scanner-config-changed';

export function loadBarcodeScannerConfig(): BarcodeScannerConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_BARCODE_SCANNER_CONFIG };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_BARCODE_SCANNER_CONFIG,
      ...parsed,
      mode: parsed?.mode === 'prefix' ? 'prefix' : 'auto_hid',
      maxInterKeyMs: Number(parsed?.maxInterKeyMs) > 0 ? Number(parsed.maxInterKeyMs) : DEFAULT_BARCODE_SCANNER_CONFIG.maxInterKeyMs,
      minLength: Number(parsed?.minLength) > 0 ? Number(parsed.minLength) : DEFAULT_BARCODE_SCANNER_CONFIG.minLength,
    };
  } catch {
    return { ...DEFAULT_BARCODE_SCANNER_CONFIG };
  }
}

export async function saveBarcodeScannerConfig(
  cfg: BarcodeScannerConfig
): Promise<{ ok: boolean; registered?: boolean; config: BarcodeScannerConfig }> {
  const normalized: BarcodeScannerConfig = {
    ...DEFAULT_BARCODE_SCANNER_CONFIG,
    ...cfg,
    prefixShortcut: (cfg.prefixShortcut || 'F12').trim(),
    maxInterKeyMs: Math.max(15, Math.min(300, Number(cfg.maxInterKeyMs) || 50)),
    minLength: Math.max(1, Math.min(32, Number(cfg.minLength) || 4)),
  };

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // ignore storage quota errors
  }

  window.dispatchEvent(new CustomEvent(SCANNER_CONFIG_EVENT, { detail: normalized }));

  const ipc = getIpc();
  if (ipc) {
    try {
      const res = await ipc.invoke('scanner-config-set', normalized);
      return { ok: true, registered: res?.registered, config: normalized };
    } catch {
      return { ok: false, config: normalized };
    }
  }

  return { ok: true, config: normalized };
}

export function matchesPrefixEvent(e: KeyboardEvent, shortcut: string): boolean {
  if (!shortcut) return false;
  const parts = shortcut
    .split('+')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  if (parts.length === 0) return false;

  const keyPart = parts[parts.length - 1];
  const mods = new Set(parts.slice(0, -1));

  const needCtrlOrCmd = mods.has('commandorcontrol') || mods.has('ctrl') || mods.has('control') || mods.has('cmd');
  const needShift = mods.has('shift');
  const needAlt = mods.has('alt');

  if ((e.ctrlKey || e.metaKey) !== needCtrlOrCmd) return false;
  if (e.shiftKey !== needShift) return false;
  if (e.altKey !== needAlt) return false;

  return e.key.toLowerCase() === keyPart;
}
