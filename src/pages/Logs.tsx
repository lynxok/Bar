import { useToast } from "../components/ui/Toast";
import { useState, useEffect, useMemo } from "react";
import { db } from "../db/database";
import { LoggerService } from "../lib/LoggerService";
import { Terminal, Trash2, AlertCircle, RefreshCw, ShieldAlert, Database, Download, Search, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "../lib/utils";

const PAGE_SIZE = 50;

export function Logs() {
  const { showToast, confirm } = useToast();
  const [activeTab, setActiveTab] = useState<'system' | 'audit'>('system');
  const [systemLogs, setSystemLogs] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [levelFilter, setLevelFilter] = useState<'all' | 'error' | 'warning'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  const fetchLogs = async () => {
    setIsLoading(true);
    try {
      const sys = await db.systemLogs.orderBy('timestamp').reverse().toArray();
      const aud = await db.auditLogs.orderBy('timestamp').reverse().toArray();
      setSystemLogs(sys);
      setAuditLogs(aud);
    } catch (e) {
      console.error("Error fetching logs:", e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
    const interval = setInterval(fetchLogs, 5000);
    return () => clearInterval(interval);
  }, []);

  const handleClearLogs = async () => {
    const ok = await confirm({ title: "Limpiar registros", message: "¿Está seguro de que desea limpiar todos los registros?", isDestructive: true }); if (!ok) return;
    try {
      await db.systemLogs.clear();
      await db.auditLogs.clear();
      await fetchLogs();
    } catch (e) {
      showToast("Error al limpiar los logs", "error");
    }
  };

  const handleAddTestError = async () => {
    await LoggerService.error("Error de prueba generado manualmente por Superadmin Dev", "Logs.tsx:38");
    await fetchLogs();
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, levelFilter, searchQuery]);

  const filteredSystemLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return systemLogs.filter((log) => {
      if (levelFilter !== 'all' && log.level !== levelFilter) return false;
      if (!q) return true;
      return (
        String(log.message || '').toLowerCase().includes(q) ||
        String(log.context || '').toLowerCase().includes(q) ||
        String(log.level || '').toLowerCase().includes(q)
      );
    });
  }, [systemLogs, levelFilter, searchQuery]);

  const filteredAuditLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter((log) =>
      String(log.userName || '').toLowerCase().includes(q) ||
      String(log.userId || '').toLowerCase().includes(q) ||
      String(log.action || '').toLowerCase().includes(q) ||
      String(log.module || '').toLowerCase().includes(q) ||
      String(log.details || '').toLowerCase().includes(q)
    );
  }, [auditLogs, searchQuery]);

  const activeLogs = activeTab === 'system' ? filteredSystemLogs : filteredAuditLogs;
  const totalPages = Math.max(1, Math.ceil(activeLogs.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedLogs = useMemo(
    () => activeLogs.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [activeLogs, safePage]
  );

  const handleExport = (format: 'json' | 'csv') => {
    if (activeLogs.length === 0) {
      showToast("No hay registros para exportar", "info");
      return;
    }
    const content = format === 'json'
      ? LoggerService.exportLogsJSON(activeLogs)
      : LoggerService.exportLogsCSV(activeLogs);
    const mime = format === 'json' ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8';
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `logs-${activeTab}-${new Date().toISOString().slice(0, 10)}.${format}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-6 space-y-6 bg-surface-container-low text-on-surface min-h-[calc(100vh-64px)]">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-outline-variant pb-6 bg-surface-container-lowest p-6 rounded-2xl border border-outline shadow-sm">
        <div>
          <div className="flex items-center gap-3">
            <div className="bg-rose-500/10 p-2.5 rounded-xl text-rose-600">
              <Terminal size={24} />
            </div>
            <div>
              <h1 className="font-light text-[28px] text-on-surface tracking-tight">Registro Técnico (Logs)</h1>
              <p className="text-xs text-on-surface-variant mt-1">
                Panel exclusivo de diagnóstico para el rol <span className="font-bold text-rose-600">Superadmin</span>.
              </p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => handleExport('json')}
            className="h-11 px-4 bg-surface-container-high border border-outline-variant hover:bg-surface-container rounded-xl flex items-center gap-2 font-bold text-xs uppercase tracking-wider transition-all active:scale-95 text-on-surface cursor-pointer"
          >
            <Download className="h-4 w-4 text-primary" />
            Exportar JSON
          </button>
          <button
            onClick={() => handleExport('csv')}
            className="h-11 px-4 bg-surface-container-high border border-outline-variant hover:bg-surface-container rounded-xl flex items-center gap-2 font-bold text-xs uppercase tracking-wider transition-all active:scale-95 text-on-surface cursor-pointer"
          >
            <Download className="h-4 w-4 text-primary" />
            Exportar CSV
          </button>
          <button
            onClick={handleAddTestError}
            className="h-11 px-4 bg-surface-container-high border border-outline-variant hover:bg-surface-container rounded-xl flex items-center gap-2 font-bold text-xs uppercase tracking-wider transition-all active:scale-95 text-on-surface cursor-pointer"
          >
            <ShieldAlert className="h-4 w-4 text-rose-600" />
            Generar Error Test
          </button>
          <button
            onClick={handleClearLogs}
            className="h-11 px-4 bg-rose-600 text-white rounded-xl flex items-center gap-2 font-bold text-xs uppercase tracking-wider shadow-md hover:bg-rose-700 transition-all active:scale-95 cursor-pointer"
          >
            <Trash2 className="h-4 w-4" />
            Limpiar Logs
          </button>
        </div>
      </div>

      {/* Tabs Selector */}
      <div className="flex bg-surface-container p-1 rounded-xl shadow-sm border border-outline-variant w-fit">
        <button
          className={cn(
            "px-5 py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer",
            activeTab === 'system' ? "bg-primary text-on-primary shadow-sm" : "text-on-surface-variant hover:bg-surface-container-low"
          )}
          onClick={() => setActiveTab('system')}
        >
          <AlertCircle className="h-4 w-4" /> Logs de Sistema ({systemLogs.length})
        </button>
        <button
          className={cn(
            "px-5 py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer",
            activeTab === 'audit' ? "bg-primary text-on-primary shadow-sm" : "text-on-surface-variant hover:bg-surface-container-low"
          )}
          onClick={() => setActiveTab('audit')}
        >
          <Database className="h-4 w-4" /> Auditoría de Acciones ({auditLogs.length})
        </button>
      </div>

      {/* Table Container */}
      <div className="bg-surface-container-lowest rounded-2xl border border-outline shadow-sm overflow-hidden">
        <div className="p-4 border-b border-outline-variant flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-surface-container-low">
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar en logs..."
                className="w-full h-9 pl-9 pr-3 rounded-lg bg-surface-container-lowest border border-outline-variant text-xs text-on-surface focus:outline-none focus:border-primary"
              />
            </div>
            {activeTab === 'system' && (
              <select
                value={levelFilter}
                onChange={(e) => setLevelFilter(e.target.value as 'all' | 'error' | 'warning')}
                className="h-9 px-3 rounded-lg bg-surface-container-lowest border border-outline-variant text-xs font-bold text-on-surface focus:outline-none focus:border-primary"
              >
                <option value="all">Todos los niveles</option>
                <option value="error">Solo Error</option>
                <option value="warning">Solo Warning</option>
              </select>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-on-surface-variant font-bold uppercase tracking-wider">
              {activeLogs.length} registros
            </span>
            <button
              onClick={fetchLogs}
              className="p-2 hover:bg-surface-container rounded-lg text-on-surface-variant transition-colors"
            >
              <RefreshCw className={cn("w-4 h-4", isLoading && "animate-spin")} />
            </button>
          </div>
        </div>

        {activeTab === 'system' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono text-xs border-collapse">
              <thead>
                <tr className="border-b border-outline-variant bg-surface-container-low font-bold">
                  <th className="p-4 uppercase tracking-wider text-on-surface-variant w-[20%]">Timestamp</th>
                  <th className="p-4 uppercase tracking-wider text-on-surface-variant w-[10%]">Nivel</th>
                  <th className="p-4 uppercase tracking-wider text-on-surface-variant w-[50%]">Mensaje</th>
                  <th className="p-4 uppercase tracking-wider text-on-surface-variant w-[20%]">Contexto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {paginatedLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-8 text-center text-on-surface-variant italic font-sans">
                      No hay registros de errores en el sistema. ¡Todo funciona perfectamente!
                    </td>
                  </tr>
                ) : (
                  paginatedLogs.map((log) => (
                    <tr 
                      key={log.id} 
                      className={cn(
                        "hover:bg-surface-container-high transition-colors",
                        log.level === 'error' ? "bg-rose-500/5 text-rose-950" : "bg-amber-500/5 text-amber-950"
                      )}
                    >
                      <td className="p-4 font-bold">{new Date(log.timestamp).toLocaleString('es-AR')}</td>
                      <td className="p-4">
                        <span className={cn(
                          "px-2 py-0.5 rounded-md text-xs font-black uppercase tracking-wider",
                          log.level === 'error' ? "bg-rose-600 text-white" : "bg-amber-500 text-slate-900"
                        )}>
                          {log.level}
                        </span>
                      </td>
                      <td className="p-4 whitespace-pre-wrap break-all font-sans font-medium">{log.message}</td>
                      <td className="p-4 font-semibold text-xs text-on-surface-variant">{log.context || '-'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono text-xs border-collapse">
              <thead>
                <tr className="border-b border-outline-variant bg-surface-container-low font-bold">
                  <th className="p-4 uppercase tracking-wider text-on-surface-variant w-[20%]">Timestamp</th>
                  <th className="p-4 uppercase tracking-wider text-on-surface-variant w-[15%]">Usuario</th>
                  <th className="p-4 uppercase tracking-wider text-on-surface-variant w-[15%]">Acción / Módulo</th>
                  <th className="p-4 uppercase tracking-wider text-on-surface-variant w-[50%]">Detalles</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {paginatedLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-8 text-center text-on-surface-variant italic font-sans">
                      No hay registros de auditoría aún.
                    </td>
                  </tr>
                ) : (
                  paginatedLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-surface-container-high transition-colors text-on-surface">
                      <td className="p-4 font-bold">{new Date(log.timestamp).toLocaleString('es-AR')}</td>
                      <td className="p-4 font-bold font-sans">
                        {log.userName} <span className="text-xs text-on-surface-variant block font-mono">({log.userId})</span>
                      </td>
                      <td className="p-4">
                        <span className="px-2 py-0.5 bg-primary/10 text-primary rounded-md text-xs font-black uppercase tracking-wider block w-fit mb-1">
                          {log.action}
                        </span>
                        <span className="text-xs font-semibold text-on-surface-variant">
                          {log.module}
                        </span>
                      </td>
                      <td className="p-4 font-sans font-medium text-on-surface">{log.details}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {activeLogs.length > PAGE_SIZE && (
          <div className="p-4 border-t border-outline-variant flex items-center justify-between bg-surface-container-low text-xs">
            <span className="text-on-surface-variant font-semibold">
              Página {safePage} de {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                className="h-8 px-3 rounded-lg border border-outline-variant bg-surface-container-lowest text-on-surface disabled:opacity-40 flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4" /> Anterior
              </button>
              <button
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                className="h-8 px-3 rounded-lg border border-outline-variant bg-surface-container-lowest text-on-surface disabled:opacity-40 flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
              >
                Siguiente <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

    </div>
  );
}
