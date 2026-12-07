import React, { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CalendarClock, Clock3, Package, TrendingUp } from 'lucide-react';
import type { MovementLogEntry, StockItem } from '../../types';
import { useStockUsageTrend } from '../../context/UsageTrendContext';
import { addDaysToIsoDate, formatLocalDateIso, formatReadableIsoDate } from '../../utils/stockForecastService';

interface DemandPredictionTabProps {
  stockItems: StockItem[];
  movementLogs: MovementLogEntry[];
  onSelectItemForReorder?: (item: StockItem) => void;
}

interface DemandChartPoint {
  month: string;
  actualUsage: number | null;
  forecastUsage: number | null;
}

function monthStart(date: Date, monthOffset: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + monthOffset, 1);
}

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(date: Date): string {
  return date.toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
}

function getOutboundUsage(log: MovementLogEntry): number {
  const quantity = Number(log.Qty);
  if (!Number.isFinite(quantity)) return 0;
  if (log.Type === 'ISSUE') return Math.abs(quantity);
  return log.Type === 'ADJUSTMENT' && quantity < 0 ? Math.abs(quantity) : 0;
}

const DemandPredictionRow: React.FC<{
  item: StockItem;
  leadTimeDays: number;
  todayIso: string;
  onSelectItemForReorder?: (item: StockItem) => void;
}> = ({ item, leadTimeDays, todayIso, onSelectItemForReorder }) => {
  const trend = useStockUsageTrend(item, 180);
  const currentQty = Math.max(0, Number(item.Qty) || 0);
  const reorderLevel = Math.max(0, Number(item.ReorderLevel) || 0);
  const dailyUsage = trend.averageDailyUsage;
  const daysToSafety = dailyUsage > 0 ? Math.max(0, (currentQty - reorderLevel) / dailyUsage) : null;
  const daysUntilOrder = daysToSafety === null ? null : Math.max(0, Math.floor(daysToSafety - leadTimeDays));
  const orderDate = currentQty <= reorderLevel
    ? todayIso
    : daysUntilOrder === null
      ? null
      : addDaysToIsoDate(todayIso, daysUntilOrder);
  const suggestedQty = dailyUsage > 0
    ? Math.max(0, Math.ceil(dailyUsage * (leadTimeDays + 30) + reorderLevel - currentQty))
    : currentQty <= reorderLevel
      ? Math.max(0, Math.ceil(reorderLevel * 2 - currentQty))
      : 0;
  const needsReorder = currentQty <= reorderLevel || suggestedQty > 0;

  return (
    <tr className="border-t border-slate-100 dark:border-slate-800">
      <td className="px-3 py-2.5">
        <div className="font-semibold text-slate-900 dark:text-white">{item.ItemName}</div>
        <div className="font-mono text-[10px] text-slate-500">{item.ItemID} · {item.Category}</div>
      </td>
      <td className="px-3 py-2.5 text-right tabular-nums">{currentQty} <span className="text-slate-400">{item.Unit}</span></td>
      <td className="px-3 py-2.5 text-right tabular-nums">{dailyUsage.toFixed(2)} / day</td>
      <td className="px-3 py-2.5 text-right tabular-nums">{leadTimeDays} days</td>
      <td className="px-3 py-2.5 whitespace-nowrap">
        {orderDate
          ? <span className={daysUntilOrder === 0 || currentQty <= reorderLevel ? 'font-bold text-rose-700 dark:text-rose-300' : 'font-semibold text-amber-700 dark:text-amber-300'}>{formatReadableIsoDate(orderDate)}</span>
          : <span className="text-slate-400">No recent usage</span>}
      </td>
      <td className="px-3 py-2.5 text-right tabular-nums">{suggestedQty > 0 ? suggestedQty : '—'}</td>
      <td className="px-3 py-2.5 text-right">
        {needsReorder && onSelectItemForReorder ? (
          <button type="button" onClick={() => onSelectItemForReorder(item)} className="rounded-md border border-teal-300 px-2 py-1 text-[10px] font-bold text-teal-700 hover:bg-teal-50 dark:border-teal-800 dark:text-teal-300 dark:hover:bg-teal-950/50">
            Reorder
          </button>
        ) : (
          <span className="text-[10px] font-semibold text-slate-400">{needsReorder ? 'Review' : 'Covered'}</span>
        )}
      </td>
    </tr>
  );
};

export const DemandPredictionTab: React.FC<DemandPredictionTabProps> = ({
  stockItems = [],
  movementLogs = [],
  onSelectItemForReorder,
}) => {
  const [leadTimeDays, setLeadTimeDays] = useState(7);
  const todayIso = useMemo(() => formatLocalDateIso(new Date()), []);

  const chartData = useMemo(() => {
    const now = new Date();
    const historyStart = new Date(now.getTime() - 180 * 86_400_000);
    const actualByMonth = new Map<string, number>();
    for (const log of movementLogs) {
      const usage = getOutboundUsage(log);
      if (!usage) continue;
      const timestamp = Date.parse(String(log.Timestamp || '').replace(' ', 'T'));
      if (!Number.isFinite(timestamp) || timestamp < historyStart.getTime() || timestamp > now.getTime()) continue;
      const key = monthKey(new Date(timestamp));
      actualByMonth.set(key, (actualByMonth.get(key) || 0) + usage);
    }

    const historyMonths = Array.from({ length: 6 }, (_, index) => monthStart(now, index - 5));
    const totalUsage = historyMonths.reduce((sum, month) => sum + (actualByMonth.get(monthKey(month)) || 0), 0);
    const elapsedDays = Math.max(1, (now.getTime() - historyStart.getTime()) / 86_400_000);
    const dailyDemand = totalUsage / elapsedDays;
    const historical: DemandChartPoint[] = historyMonths.map((month) => ({
      month: monthLabel(month),
      actualUsage: actualByMonth.get(monthKey(month)) || 0,
      forecastUsage: null,
    }));
    const forecast: DemandChartPoint[] = Array.from({ length: 3 }, (_, index) => {
      const month = monthStart(now, index + 1);
      const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
      return {
        month: monthLabel(month),
        actualUsage: null,
        forecastUsage: Math.round(dailyDemand * daysInMonth * 10) / 10,
      };
    });
    return { points: [...historical, ...forecast], totalUsage, dailyDemand };
  }, [movementLogs]);

  const prioritizedItems = useMemo(
    () =>
      [...stockItems]
        .filter((item) => item?.ItemID)
        .sort((a, b) => {
          const aQty = Math.max(0, Number(a.Qty) || 0);
          const bQty = Math.max(0, Number(b.Qty) || 0);
          const aLevel = Math.max(1, Number(a.ReorderLevel) || 0);
          const bLevel = Math.max(1, Number(b.ReorderLevel) || 0);
          return aQty / aLevel - bQty / bLevel;
        })
        .slice(0, 100),
    [stockItems]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-teal-200 bg-gradient-to-r from-teal-50 to-white p-4 dark:border-teal-900/70 dark:from-teal-950/40 dark:to-slate-900 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900 dark:text-white">
            <TrendingUp className="h-5 w-5 text-teal-600 dark:text-teal-400" />
            Future Demand · Six-Month Movement Analysis
          </h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
            Average daily consumption and stock requirements are derived from issues and negative adjustments over the last 180 days.
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <Clock3 className="h-4 w-4 text-teal-600" />
          Supplier lead time
          <input
            type="number"
            min={1}
            max={60}
            value={leadTimeDays}
            onChange={(event) => {
              const value = Number(event.target.value);
              if (Number.isFinite(value)) setLeadTimeDays(Math.max(1, Math.min(60, Math.round(value))));
            }}
            className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-right font-mono dark:border-slate-700 dark:bg-slate-800"
            aria-label="Supplier lead time in days"
          />
          days
        </label>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(220px,0.7fr)]">
        <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Historical usage and projected demand</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Actual outbound movement vs. the six-month daily average projection</p>
            </div>
            <CalendarClock className="h-4 w-4 text-teal-600 dark:text-teal-400" />
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData.points} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(value, name) => [value ?? '—', name === 'actualUsage' ? 'Actual outbound units' : 'Forecast units']} />
                <ReferenceLine x={chartData.points[5]?.month} stroke="#64748b" strokeDasharray="4 4" />
                <Bar dataKey="actualUsage" name="Actual usage" fill="#0d9488" radius={[4, 4, 0, 0]} maxBarSize={38} />
                <Line dataKey="forecastUsage" name="Forecast demand" stroke="#2563eb" strokeWidth={3} strokeDasharray="6 4" dot={{ r: 4 }} connectNulls />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <Package className="h-4 w-4 text-teal-600" /> Outbound units in 180 days
            </div>
            <div className="mt-2 text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">{Math.round(chartData.totalUsage).toLocaleString()}</div>
            <p className="mt-1 text-[11px] text-slate-500">ISSUE and negative ADJUSTMENT movements</p>
          </div>
          <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 dark:border-blue-900 dark:bg-blue-950/30">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-800 dark:text-blue-200">
              <TrendingUp className="h-4 w-4" /> Portfolio average consumption
            </div>
            <div className="mt-2 text-2xl font-extrabold tabular-nums text-blue-900 dark:text-blue-100">{chartData.dailyDemand.toFixed(2)} <span className="text-sm font-semibold">units/day</span></div>
            <p className="mt-1 text-[11px] text-blue-700 dark:text-blue-300">Projected next month: {Math.round(chartData.dailyDemand * 30).toLocaleString()} units</p>
          </div>
        </section>
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Item demand and optimal reorder dates</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Order date protects the reorder threshold through the selected supplier lead time.</p>
          </div>
          <span className="text-[10px] font-mono text-slate-500">{prioritizedItems.length} prioritized items · {leadTimeDays}d lead time</span>
        </div>
        <div className="max-h-[30rem] overflow-auto">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead className="sticky top-0 z-10 bg-slate-100 text-[10px] uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <tr>
                <th className="px-3 py-2.5">Stock item</th>
                <th className="px-3 py-2.5 text-right">On hand</th>
                <th className="px-3 py-2.5 text-right">Average usage</th>
                <th className="px-3 py-2.5 text-right">Lead time</th>
                <th className="px-3 py-2.5">Optimal order date</th>
                <th className="px-3 py-2.5 text-right">Suggested qty</th>
                <th className="px-3 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {prioritizedItems.map((item) => (
                <DemandPredictionRow
                  key={item.ItemID}
                  item={item}
                  leadTimeDays={leadTimeDays}
                  todayIso={todayIso}
                  onSelectItemForReorder={onSelectItemForReorder}
                />
              ))}
              {prioritizedItems.length === 0 && (
                <tr><td colSpan={7} className="p-8 text-center text-slate-500">No stock items are available for demand prediction.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {stockItems.length > prioritizedItems.length && (
          <p className="border-t border-slate-200 px-4 py-2 text-[10px] text-slate-500 dark:border-slate-800">
            Showing the 100 items with the least stock coverage first.
          </p>
        )}
      </section>
    </div>
  );
};
