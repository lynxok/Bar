import { useEffect, useRef, useState } from 'react';
import { getIpc } from '../lib/ipc';
import {
  BarcodeScannerConfig,
  loadBarcodeScannerConfig,
  matchesPrefixEvent,
  SCANNER_CONFIG_EVENT,
} from '../lib/barcodeScanner';

interface UseBarcodeScannerOptions {
  onScan: (code: string) => void;
  onFocusInput?: () => void;
  enabled?: boolean;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function useBarcodeScanner({
  onScan,
  onFocusInput,
  enabled = true,
}: UseBarcodeScannerOptions) {
  const [config, setConfig] = useState<BarcodeScannerConfig>(() => loadBarcodeScannerConfig());
  const onScanRef = useRef(onScan);
  const onFocusRef = useRef(onFocusInput);

  onScanRef.current = onScan;
  onFocusRef.current = onFocusInput;

  useEffect(() => {
    const handleConfigChange = (e: Event) => {
      const detail = (e as CustomEvent<BarcodeScannerConfig>).detail;
      setConfig(detail || loadBarcodeScannerConfig());
    };
    window.addEventListener(SCANNER_CONFIG_EVENT, handleConfigChange);
    return () => window.removeEventListener(SCANNER_CONFIG_EVENT, handleConfigChange);
  }, []);

  useEffect(() => {
    if (!enabled || !config.enabled) return;
    const ipc = getIpc();
    if (!ipc) return;

    const handleFocus = () => {
      onFocusRef.current?.();
    };
    ipc.on('scanner-focus', handleFocus);
    return () => {
      ipc.removeListener('scanner-focus', handleFocus);
    };
  }, [enabled, config.enabled]);

  useEffect(() => {
    if (!enabled || !config.enabled) return;

    let buffer = '';
    let lastKeyTime = 0;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (config.mode === 'prefix' && matchesPrefixEvent(e, config.prefixShortcut)) {
        e.preventDefault();
        onFocusRef.current?.();
        return;
      }

      if (config.mode !== 'auto_hid') return;
      if (isEditableTarget(e.target)) return;

      const now = Date.now();
      if (e.key === 'Enter') {
        if (buffer.length >= config.minLength) {
          e.preventDefault();
          const code = buffer;
          buffer = '';
          lastKeyTime = 0;
          onFocusRef.current?.();
          onScanRef.current(code);
          return;
        }
        buffer = '';
        lastKeyTime = 0;
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        if (now - lastKeyTime > config.maxInterKeyMs) {
          buffer = '';
        }
        buffer += e.key;
        lastKeyTime = now;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, config]);

  return config;
}
