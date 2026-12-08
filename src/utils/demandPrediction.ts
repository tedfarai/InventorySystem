import type { MovementLogEntry, StockItem } from '../types';
import { addDaysToIsoDate, formatLocalDateIso } from './stockForecastService';

export interface DemandChartPoint {
  month: string;
  actualUsage: number | null;
  forecastUsage: number | null;
}

export interface DemandChartData {
  points: DemandChartPoint[];
  totalUsage: number;
  dailyDemand: number;
}

export interface DemandReorderRecommendation {
  currentQty: number;
  reorderLevel: number;
  dailyUsage: number;
  daysUntilOrder: number | null;
  orderDate: string | null;
  suggestedQty: number;
  needsReorder: boolean;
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

export function calculateDemandChartData(
  movementLogs: MovementLogEntry[],
  referenceDate = new Date()
): DemandChartData {
  const historyStart = new Date(referenceDate.getTime() - 180 * 86_400_000);
  const actualByMonth = new Map<string, number>();
  for (const log of movementLogs) {
    const usage = getOutboundUsage(log);
    if (!usage) continue;
    const timestamp = Date.parse(String(log.Timestamp || '').replace(' ', 'T'));
    if (!Number.isFinite(timestamp) || timestamp < historyStart.getTime() || timestamp > referenceDate.getTime()) continue;
    const key = monthKey(new Date(timestamp));
    actualByMonth.set(key, (actualByMonth.get(key) || 0) + usage);
  }

  const historyMonths = Array.from({ length: 6 }, (_, index) => monthStart(referenceDate, index - 5));
  const totalUsage = historyMonths.reduce((sum, month) => sum + (actualByMonth.get(monthKey(month)) || 0), 0);
  const elapsedDays = Math.max(1, (referenceDate.getTime() - historyStart.getTime()) / 86_400_000);
  const dailyDemand = totalUsage / elapsedDays;
  const historical: DemandChartPoint[] = historyMonths.map((month) => ({
    month: monthLabel(month),
    actualUsage: actualByMonth.get(monthKey(month)) || 0,
    forecastUsage: null,
  }));
  const forecast: DemandChartPoint[] = Array.from({ length: 3 }, (_, index) => {
    const month = monthStart(referenceDate, index + 1);
    const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    return {
      month: monthLabel(month),
      actualUsage: null,
      forecastUsage: Math.round(dailyDemand * daysInMonth * 10) / 10,
    };
  });

  return { points: [...historical, ...forecast], totalUsage, dailyDemand };
}

export function prioritizeStockItems(stockItems: StockItem[], limit = 100): StockItem[] {
  return [...stockItems]
    .filter((item) => item?.ItemID)
    .sort((a, b) => {
      const aQty = Math.max(0, Number(a.Qty) || 0);
      const bQty = Math.max(0, Number(b.Qty) || 0);
      const aLevel = Math.max(1, Number(a.ReorderLevel) || 0);
      const bLevel = Math.max(1, Number(b.ReorderLevel) || 0);
      return aQty / aLevel - bQty / bLevel;
    })
    .slice(0, limit);
}

export function calculateDemandReorderRecommendation(
  item: Pick<StockItem, 'Qty' | 'ReorderLevel'>,
  dailyUsage: number,
  leadTimeDays: number,
  todayIso = formatLocalDateIso(new Date())
): DemandReorderRecommendation {
  const currentQty = Math.max(0, Number(item.Qty) || 0);
  const reorderLevel = Math.max(0, Number(item.ReorderLevel) || 0);
  const daysToSafety = dailyUsage > 0 ? Math.max(0, (currentQty - reorderLevel) / dailyUsage) : null;
  const daysUntilOrder = daysToSafety === null
    ? null
    : Math.max(0, Math.floor(daysToSafety - leadTimeDays));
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

  return {
    currentQty,
    reorderLevel,
    dailyUsage,
    daysUntilOrder,
    orderDate,
    suggestedQty,
    needsReorder: currentQty <= reorderLevel || suggestedQty > 0,
  };
}
