import { useState, useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid
} from 'recharts';
import { Download, TrendingUp, Calendar, ArrowUpRight } from 'lucide-react';
import { useStore } from "../contexts/StoreContext";
import { cn } from "../lib/utils";
import { formatMoney } from "../lib/format";
import { useToast } from "../components/ui/Toast";
import * as XLSX from 'xlsx';


export function Analytics() {
  const { orders, expenses, products } = useStore();
  const { showToast } = useToast();
  const [timeFilter, setTimeFilter] = useState('Hoy');


  // Determine date filter
  const getStartDate = () => {
    const now = new Date();
    if (timeFilter === 'Hoy') {
      return new Date(now.setHours(0,0,0,0));
    }
    if (timeFilter === 'Últimos 7 Días') {
      const d = new Date();
      d.setDate(d.getDate() - 7);
      return new Date(d.setHours(0,0,0,0));
    }
    if (timeFilter === 'Este Mes') {
      return new Date(now.getFullYear(), now.getMonth(), 1);
    }
    return new Date(0);
  };

  const startDate = getStartDate();

  // Filter real data
  const filteredOrders = useMemo(() => {
    return orders.filter(o => o.status === 'closed' && new Date(o.timestamp) >= startDate);
  }, [orders, startDate]);

  const filteredExpenses = useMemo(() => {
    return expenses.filter(e => new Date(e.date) >= startDate);
  }, [expenses, startDate]);

  // KPIs
  const totalSales = filteredOrders.reduce((acc, o) => acc + o.total, 0);
  const totalExpenses = filteredExpenses.reduce((acc, e) => acc + e.amount, 0);
  const netProfit = totalSales - totalExpenses;
  const margin = totalSales > 0 ? (netProfit / totalSales) * 100 : 0;

  // Real Hourly Distribution (12:00 to 05:00 trasnoche)
  const hourlyData = useMemo(() => {
    const hours = [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4, 5];
    return hours.map((hourNum) => {
      const hour = `${String(hourNum).padStart(2, '0')}:00`;
      const salesForHour = filteredOrders.reduce((sum, o) => {
        const d = new Date(o.timestamp);
        if (d.getHours() === hourNum) {
          return sum + o.total;
        }
        return sum;
      }, 0);
      return { hour, sales: salesForHour };
    });
  }, [filteredOrders]);

  // Top / Bottom productos y margen bruto estimado usando cost
  const { topProducts, bottomProducts, grossMarginAmount, grossMarginPct } = useMemo(() => {
    const costById = new Map<number, number>();
    const costByName = new Map<string, number>();
    for (const p of products || []) {
      const c = Number((p as any).cost) || 0;
      if (p.id != null) costById.set(p.id, c);
      if (p.name) costByName.set(p.name, c);
    }
    const map = new Map<string, { name: string; qty: number; revenue: number }>();
    let totalCost = 0;
    for (const order of filteredOrders) {
      for (const item of order.items || []) {
        const qty = item.qty || 1;
        const rev = (item.price || 0) * qty;
        const name = String(item.name || 'Producto');
        const cur = map.get(name) || { name, qty: 0, revenue: 0 };
        cur.qty += qty;
        cur.revenue += rev;
        map.set(name, cur);
        const pid = item.productId ?? (typeof item.id === 'number' ? item.id : undefined);
        const unitCost = Number(item.cost) || (pid != null ? costById.get(pid) : undefined) || costByName.get(name) || 0;
        totalCost += unitCost * qty;
      }
    }
    const sorted = Array.from(map.values()).sort((a, b) => b.qty - a.qty);
    const grossMarginAmount = totalSales - totalCost;
    const grossMarginPct = totalSales > 0 ? (grossMarginAmount / totalSales) * 100 : 0;
    return {
      topProducts: sorted.slice(0, 5),
      bottomProducts: [...sorted].reverse().slice(0, 5),
      grossMarginAmount,
      grossMarginPct,
    };
  }, [filteredOrders, products, totalSales]);

  // Real Category Data from Order Items
  const categoryData = useMemo(() => {
    const categoryTotals = filteredOrders.reduce((acc, order) => {
      order.items?.forEach((item: any) => {
        const cat = item.category || 'Otros';
        acc[cat] = (acc[cat] || 0) + (item.price * item.qty);
      });
      return acc;
    }, {} as Record<string, number>);

    return Object.keys(categoryTotals)
      .map(name => ({ name, value: categoryTotals[name] }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 5); // Top 5 categories
  }, [filteredOrders]);

  // Excel Export Handler
  const handleDownloadReport = () => {
    const reportData = filteredOrders.map(order => ({
      ID: order.id,
      Fecha: new Date(order.timestamp).toLocaleString('es-AR'),
      Mesa: order.tableId,
      Total: order.total,
      Metodo_Pago: order.paymentMethod || 'Efectivo',
      Articulos_Vendidos: order.items?.map((i: any) => `${i.qty}x ${i.name}`).join(', ') || ''
    }));

    if (reportData.length === 0) {
      showToast("No hay datos de ventas para este periodo.", "info");
      return;
    }


    const ws = XLSX.utils.json_to_sheet(reportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Reporte_Ventas");
    
    const fileName = `Reporte_Analitica_${timeFilter.replace(/ /g, '_')}.xlsx`;
    XLSX.writeFile(wb, fileName);
  };

  return (
    <div className="p-container-padding space-y-6 animate-in fade-in duration-700">
      
      {/* Top Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-6 rounded-2xl shadow-sm border border-slate-200 dark:bg-[var(--bg-surface)] dark:border-white/10">
        <div>
          <h1 className="font-light text-[28px] tracking-tight text-slate-900 leading-tight mb-1 dark:text-zinc-100">Analítica y Rendimiento</h1>
          <p className="text-slate-500 text-sm dark:text-zinc-400">Visualización avanzada de ventas y rentabilidad real.</p>
        </div>
        <div className="flex gap-3">
          <div className="relative">
             <select 
                value={timeFilter}
                onChange={(e) => setTimeFilter(e.target.value)}
                className="appearance-none bg-slate-50 border border-slate-200 text-slate-700 text-sm font-bold rounded-lg px-4 py-2.5 pr-10 hover:bg-slate-100 transition-colors cursor-pointer outline-none focus:ring-2 focus:ring-brand dark:bg-[var(--color-paper-subtle)] dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/10"
              >
               <option value="Hoy">Hoy</option>
               <option value="Últimos 7 Días">Últimos 7 Días</option>
               <option value="Este Mes">Este Mes</option>
             </select>
             <Calendar className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none dark:text-zinc-400" />
          </div>
          <button 
            onClick={handleDownloadReport}
            className="px-4 py-2.5 bg-brand hover:bg-brand-hover text-white rounded-lg flex items-center gap-2 font-bold text-sm shadow-md transition-colors"
          >
            <Download className="w-4 h-4" /> Exportar a Excel
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm relative overflow-hidden group dark:bg-[var(--bg-surface)] dark:border-white/10">
          <p className="text-slate-500 font-bold text-xs uppercase tracking-wider mb-2 relative z-10 dark:text-zinc-400">Ingresos Brutos ({timeFilter})</p>
          <h3 className="text-[36px] font-bold text-slate-900 mb-2 relative z-10 tabular-nums dark:text-zinc-100">{formatMoney(totalSales)}</h3>
          <div className="flex items-center gap-2 text-emerald-600 font-bold text-sm relative z-10">
            <TrendingUp className="w-4 h-4" />
            <span>Basado en ventas cerradas</span>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm relative overflow-hidden group dark:bg-[var(--bg-surface)] dark:border-white/10">
          <p className="text-slate-500 font-bold text-xs uppercase tracking-wider mb-2 relative z-10 dark:text-zinc-400">Gastos Directos ({timeFilter})</p>
          <h3 className="text-[36px] font-bold text-slate-900 mb-2 relative z-10 tabular-nums dark:text-zinc-100">{formatMoney(totalExpenses)}</h3>
          <div className="flex items-center gap-2 text-slate-500 font-bold text-sm relative z-10 dark:text-zinc-400">
            <span className="text-emerald-700 font-semibold">Registro de egresos</span>
          </div>
        </div>

        <div className="bg-brand p-6 rounded-2xl shadow-xl relative overflow-hidden group text-white">
          <p className="text-emerald-200 font-bold text-xs uppercase tracking-wider mb-2 relative z-10">Utilidad Operativa</p>
          <h3 className="text-[36px] font-bold mb-2 relative z-10 tabular-nums">{formatMoney(netProfit)}</h3>
          <div className="flex items-center gap-2 font-bold text-sm relative z-10">
            <span className="bg-white/20 px-2 py-0.5 rounded flex items-center gap-1 font-mono">
              <ArrowUpRight className="w-3 h-3" /> {margin.toLocaleString('es-AR', { maximumFractionDigits: 1 })}%
            </span>
            <span className="opacity-80">Rendimiento Actual</span>
          </div>
        </div>
      </div>

      {/* Main Charts Area */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col dark:bg-[var(--bg-surface)] dark:border-white/10">
          <div className="mb-6">
            <h3 className="font-bold text-lg text-slate-800 dark:text-zinc-100">Tendencia de Ventas (Horaria)</h3>
            <p className="text-slate-500 text-sm dark:text-zinc-400">Distribución de facturación en el rango de 12:00 a 23:00.</p>
          </div>
          <div className="flex-1 w-full h-[300px]">
             <ResponsiveContainer width="100%" height="100%">
                <BarChart data={hourlyData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="hour" axisLine={false} tickLine={false} tick={{fill: '#94a3b8', fontSize: 12}} dy={10} />
                  <YAxis axisLine={false} tickLine={false} tick={{fill: '#94a3b8', fontSize: 12}} />
                  <Tooltip 
                    cursor={{fill: '#f8fafc'}}
                    contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                    formatter={(value: number) => [formatMoney(value), 'Ventas']}
                  />
                  <Bar dataKey="sales" fill="#0F6B41" radius={[6, 6, 0, 0]} />
                </BarChart>
             </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col dark:bg-[var(--bg-surface)] dark:border-white/10">
          <div className="mb-6">
            <h3 className="font-bold text-lg text-slate-800 dark:text-zinc-100">Mix de Ventas</h3>
            <p className="text-slate-500 text-sm dark:text-zinc-400">Desglose proporcional por categoría de productos (Top 5).</p>
          </div>
          <div className="flex-1 w-full h-[300px]">
             {categoryData.length > 0 ? (
               <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={categoryData} layout="vertical">
                     <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f1f5f9" />
                     <XAxis type="number" axisLine={false} tickLine={false} tick={{fill: '#94a3b8', fontSize: 12}} />
                     <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} tick={{fill: '#475569', fontSize: 12, fontWeight: 700}} width={80} />
                     <Tooltip 
                        cursor={{fill: '#f8fafc'}}
                        contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                        formatter={(value: number) => [formatMoney(value), 'Ingresos']}
                     />
                     <Bar dataKey="value" fill="#1E4437" radius={[0, 6, 6, 0]} barSize={24} />
                  </BarChart>
               </ResponsiveContainer>
             ) : (
               <div className="flex items-center justify-center h-full text-slate-400 text-sm font-medium dark:text-zinc-400">
                 No hay suficientes datos en este periodo.
               </div>
             )}

          </div>
        </div>

      </div>

      {/* Margen bruto estimado + Top / Bottom Productos */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm dark:bg-[var(--bg-surface)] dark:border-white/10">
          <h3 className="font-bold text-lg text-slate-800 dark:text-zinc-100">Margen Bruto Estimado</h3>
          <p className="text-slate-500 text-sm dark:text-zinc-400 mb-4">Ventas menos costo unitario (`cost`).</p>
          <p className="text-3xl font-black text-brand dark:text-emerald-400 tabular-nums">{formatMoney(grossMarginAmount)}</p>
          <p className="text-sm font-semibold text-slate-600 dark:text-zinc-300 mt-1">{grossMarginPct.toFixed(1)}% sobre ventas</p>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm dark:bg-[var(--bg-surface)] dark:border-white/10">
          <h3 className="font-bold text-lg text-slate-800 dark:text-zinc-100 mb-3">Top Productos</h3>
          {topProducts.length > 0 ? (
            <div className="space-y-2 text-sm">
              {topProducts.map((p) => (
                <div key={p.name} className="flex justify-between items-center">
                  <span className="font-medium text-slate-700 dark:text-zinc-200 truncate">{p.name}</span>
                  <span className="font-bold tabular-nums text-slate-800 dark:text-zinc-100">{p.qty} u. · {formatMoney(p.revenue)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-400">Sin datos en este periodo.</p>
          )}
        </div>

        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm dark:bg-[var(--bg-surface)] dark:border-white/10">
          <h3 className="font-bold text-lg text-slate-800 dark:text-zinc-100 mb-3">Bottom Productos</h3>
          {bottomProducts.length > 0 ? (
            <div className="space-y-2 text-sm">
              {bottomProducts.map((p) => (
                <div key={p.name} className="flex justify-between items-center">
                  <span className="font-medium text-slate-700 dark:text-zinc-200 truncate">{p.name}</span>
                  <span className="font-bold tabular-nums text-slate-800 dark:text-zinc-100">{p.qty} u. · {formatMoney(p.revenue)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-400">Sin datos en este periodo.</p>
          )}
        </div>
      </div>

    </div>
  );
}
