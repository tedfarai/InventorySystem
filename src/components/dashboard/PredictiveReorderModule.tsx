import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  Info,
  Minus,
  Package,
  Search,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { CurrencyCode, MovementLogEntry, StockItem } from '../../types';
import { DashboardCurrencyMode, formatCurrency } from '../../utils/currencyUtils';
import { addJsonDataToWorksheet, downloadExcelWorkbook } from '../../utils/pwaExport';
import {
  buildPredictiveReorderReport,
  ConsumptionTrendDirection,
  PredictiveReorderItem,
  ReorderRunwayUrgency,
} from '../../utils/predictiveReorder';
import { formatLocalDateIso, formatReadableIsoDate } from '../../utils/stockForecastService';

interface PredictiveReorderModuleProps {
  stockItems: StockItem[];
  movementLogs: MovementLogEntry[];
  currencyMode?: DashboardCurrencyMode;
  onOpenQuickAction?: (actionType: 'delivery' | 'issue' | 'adjustment' | 'reorderReport') => void;
  onSelectItemForReorder?: (item: StockItem) => void;
}

type UrgencyFilter = 'ALL' | 'AT_RISK' | 'WARNING' | 'ACCELERATING' | 'NO_TREND';
type SortMode = 'runout' | 'burn' | 'trend' | 'stock';

const LOOKBACK_OPTIONS = [30, 60, 90, 180] as const;

function getUrgencyDisplay(urgency: ReorderRunwayUrgency): {
  label: string;
  className: string;
  icon: React.ReactNode;
} {
  switch (urgency) {
    case 'OUT_OF_STOCK':
      return {
        label: 'Out of Stock',
        className:
          'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800',
        icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0" />,
      };
    case 'CRITICAL':
      return {
        label: 'Critical',
        className:
          'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800',
        icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0" />,
      };
    case 'WARNING':
      return {
        label: 'Reorder Soon',
        className:
          'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800',
        icon: <Clock className="w-3.5 h-3.5 shrink-0" />,
      };
    case 'NO_TREND':
      return {
        label: 'No Trend Data',
        className:
          'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700',
        icon: <Info className="w-3.5 h-3.5 shrink-0" />,
      };
    default:
      return {
        label: 'Healthy Runway',
        className:
          'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800',
        icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />,
      };
  }
}

function getTrendBadge(
  direction: ConsumptionTrendDirection,
  trendChangePct: number | null
): {
  label: string;
  className: string;
  icon: React.ReactNode;
} {
  switch (direction) {
    case 'ACCELERATING':
      return {
        label: trendChangePct !== null ? `Accelerating +${trendChangePct}%` : 'Accelerating (New)',
        className: 'text-amber-700 dark:text-amber-300',
        icon: <TrendingUp className="w-3.5 h-3.5 shrink-0" />,
      };
    case 'EASING':
      return {
        label: trendChangePct !== null ? `Easing ${trendChangePct}%` : 'Easing',
        className: 'text-emerald-700 dark:text-emerald-400',
        icon: <TrendingDown className="w-3.5 h-3.5 shrink-0" />,
      };
    case 'STEADY':
      return {
        label:
          trendChangePct !== null
            ? `Steady (${trendChangePct > 0 ? '+' : ''}${trendChangePct}%)`
            : 'Steady',
        className: 'text-slate-600 dark:text-slate-300',
        icon: <Minus className="w-3.5 h-3.5 shrink-0" />,
      };
    default:
      return {
        label: 'No outbound trend',
        className: 'text-slate-500 dark:text-slate-400',
        icon: <Minus className="w-3.5 h-3.5 shrink-0" />,
      };
  }
}

function formatRunoutLabel(item: PredictiveReorderItem): { primary: string; secondary: string } {
  if (item.currentQty <= 0) {
    return {
      primary: '0 days',
      secondary: 'Stockout now',
    };
  }
  if (item.daysUntilStockout === null) {
    return {
      primary: 'No trend',
      secondary: 'No outbound movement',
    };
  }
  if (item.daysUntilStockout === 0) {
    return {
      primary: '< 1 day',
      secondary: 'Depletes today',
    };
  }
  const dateText = item.estimatedStockoutDateIso
    ? `Est. ${formatReadableIsoDate(item.estimatedStockoutDateIso)}`
    : '';
  return {
    primary: `${item.daysUntilStockout} ${item.daysUntilStockout === 1 ? 'day' : 'days'}`,
    secondary: dateText,
  };
}

export const PredictiveReorderModule: React.FC<PredictiveReorderModuleProps> = ({
  stockItems = [],
  movementLogs = [],
  currencyMode = 'DUAL',
  onOpenQuickAction,
  onSelectItemForReorder,
}) => {
  const [lookbackDays, setLookbackDays] = useState<number>(90);
  const [leadTimeDays, setLeadTimeDays] = useState<number>(7);
  const [urgencyFilter, setUrgencyFilter] = useState<UrgencyFilter>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortMode, setSortMode] = useState<SortMode>('runout');
  const [showAllRows, setShowAllRows] = useState<boolean>(false);

  const todayIso = useMemo(() => formatLocalDateIso(new Date()), []);
  const activeCurrency: CurrencyCode = currencyMode === 'ZWG' ? 'ZWG' : 'USD';

  const report = useMemo(() => {
    return buildPredictiveReorderReport(stockItems, movementLogs, {
      lookbackDays,
      leadTimeDays,
      referenceDate: todayIso,
      baseCurrency: activeCurrency,
    });
  }, [stockItems, movementLogs, lookbackDays, leadTimeDays, todayIso, activeCurrency]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const item of report.items) {
      if (item.category) set.add(item.category);
    }
    return Array.from(set).sort();
  }, [report.items]);

  const filterCounts = useMemo(() => {
    let atRisk = 0;
    let warning = 0;
    let accelerating = 0;
    let noTrend = 0;
    for (const item of report.items) {
      if (item.urgency === 'OUT_OF_STOCK' || item.urgency === 'CRITICAL') atRisk++;
      if (item.urgency === 'WARNING') warning++;
      if (item.trendDirection === 'ACCELERATING') accelerating++;
      if (item.urgency === 'NO_TREND') noTrend++;
    }
    return {
      all: report.items.length,
      atRisk,
      warning,
      accelerating,
      noTrend,
    };
  }, [report.items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = report.items.filter((row) => {
      if (categoryFilter !== 'ALL' && row.category !== categoryFilter) return false;

      if (urgencyFilter === 'AT_RISK') {
        if (row.urgency !== 'OUT_OF_STOCK' && row.urgency !== 'CRITICAL') return false;
      } else if (urgencyFilter === 'WARNING') {
        if (row.urgency !== 'WARNING') return false;
      } else if (urgencyFilter === 'ACCELERATING') {
        if (row.trendDirection !== 'ACCELERATING') return false;
      } else if (urgencyFilter === 'NO_TREND') {
        if (row.urgency !== 'NO_TREND') return false;
      }

      if (q) {
        const matchName = row.itemName.toLowerCase().includes(q);
        const matchId = row.itemID.toLowerCase().includes(q);
        const matchCat = row.category.toLowerCase().includes(q);
        if (!matchName && !matchId && !matchCat) return false;
      }

      return true;
    });

    list.sort((a, b) => {
      if (sortMode === 'runout') {
        const aDays = a.daysUntilStockout ?? Number.POSITIVE_INFINITY;
        const bDays = b.daysUntilStockout ?? Number.POSITIVE_INFINITY;
        if (aDays !== bDays) return aDays - bDays;
        return b.projectedDailyBurn - a.projectedDailyBurn;
      }
      if (sortMode === 'burn') {
        return b.projectedDailyBurn - a.projectedDailyBurn;
      }
      if (sortMode === 'trend') {
        const aPct = a.trendChangePct ?? (a.trendDirection === 'ACCELERATING' ? 999 : -999);
        const bPct = b.trendChangePct ?? (b.trendDirection === 'ACCELERATING' ? 999 : -999);
        return bPct - aPct;
      }
      if (sortMode === 'stock') {
        return a.currentQty - b.currentQty;
      }
      return 0;
    });

    return list;
  }, [report.items, categoryFilter, urgencyFilter, searchQuery, sortMode]);

  const displayedItems = showAllRows ? filteredItems : filteredItems.slice(0, 12);

  const handleExportSchedule = async () => {
    const rows = filteredItems.map((item) => ({
      'Item ID': item.itemID,
      'Item Name': item.itemName,
      Category: item.category,
      Unit: item.unit,
      'Current Stock': item.currentQty,
      'Reorder Level': item.reorderLevel,
      [`Outbound (${lookbackDays}d)`]: item.outboundUnitsInWindow,
      'Baseline Burn (/day)': item.baselineDailyBurn,
      'Recent Burn (/day)': item.recentDailyBurn,
      'Trend-Weighted Burn (/day)': item.projectedDailyBurn,
      'Movement Trend': item.trendDirection,
      'Trend Shift (%)': item.trendChangePct === null ? 'New' : item.trendChangePct,
      'Est. Days Until Runout':
        item.daysUntilStockout === null ? 'No outbound trend' : item.daysUntilStockout,
      'Est. Stockout Date': item.estimatedStockoutDateIso || 'N/A',
      'Order-By Date': item.orderByDateIso || 'N/A',
      'Suggested Reorder Qty': item.suggestedReorderQty,
      'Urgency Status': item.urgency,
      Notes: item.reasonSummary,
    }));

    try {
      const { default: ExcelJS } = await import('exceljs');
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('Predictive_Reorder_Runway');
      addJsonDataToWorksheet(worksheet, rows);
      const fileName = `Paramount_Predictive_Reorder_${todayIso}.xlsx`;
      await downloadExcelWorkbook(workbook, fileName);
    } catch (err) {
      console.error('Predictive reorder export failed:', err);
    }
  };

  const handleTriggerReorder = (item: PredictiveReorderItem) => {
    if (onSelectItemForReorder) {
      onSelectItemForReorder(item.item);
      return;
    }
    if (onOpenQuickAction) {
      onOpenQuickAction('reorderReport');
    }
  };

  const imminentCount = report.outOfStockCount + report.criticalCount;

  return (
    <section
      id="predictive-reorder-module"
      aria-label="Predictive Reorder and Stockout Runway"
      className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs space-y-4"
    >
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
              Predictive Reorder &amp; Days-Until-Stockout Runway
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 max-w-3xl">
            Estimates remaining days of supply per item using trend-weighted historical outbound movements (65% recent half + 35% baseline half) and supplier lead time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Lookback Window Toggle */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 px-2">
              Trend Window
            </span>
            {LOOKBACK_OPTIONS.map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setLookbackDays(days)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold font-mono tabular-nums transition cursor-pointer ${
                  lookbackDays === days
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs border border-slate-200 dark:border-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {days}d
              </button>
            ))}
          </div>

          {/* Supplier Lead Time Input */}
          <div className="flex items-center gap-1.5 px-2.5 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl">
            <label
              htmlFor="predictive-reorder-lead-time"
              className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
            >
              Lead Time
            </label>
            <input
              id="predictive-reorder-lead-time"
              type="number"
              min={1}
              max={60}
              value={leadTimeDays}
              onChange={(e) => {
                const next = Math.max(1, Math.min(60, Math.round(Number(e.target.value) || 1)));
                setLeadTimeDays(next);
              }}
              className="w-12 px-1.5 py-0.5 text-xs font-bold font-mono tabular-nums text-right bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
            />
            <span className="text-[11px] text-slate-500 dark:text-slate-400">days</span>
          </div>

          <button
            type="button"
            onClick={handleExportSchedule}
            className="px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 rounded-xl transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Export Schedule</span>
          </button>
        </div>
      </div>

      {/* 4-Metric Runway Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Immediate &amp; Critical
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-extrabold font-mono tabular-nums text-rose-600 dark:text-rose-400">
              {imminentCount}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {report.outOfStockCount} OOS · &le;{Math.max(leadTimeDays, 7)}d cover
            </span>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Reorder Window
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-extrabold font-mono tabular-nums text-amber-600 dark:text-amber-400">
              {report.warningCount}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              &le;{leadTimeDays + 14}d · {report.acceleratingCount} accelerating
            </span>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Soonest Runout SKU
          </div>
          {report.soonestRunoutItem ? (
            <div className="mt-1">
              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {report.soonestRunoutItem.itemName}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 mt-0.5">
                {report.soonestRunoutItem.itemID} ·{' '}
                <strong className="text-rose-600 dark:text-rose-400">
                  {formatRunoutLabel(report.soonestRunoutItem).primary}
                </strong>
              </div>
            </div>
          ) : (
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              No active depletion detected
            </div>
          )}
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Recommended Reorder Total
          </div>
          <div className="mt-1 text-xl font-extrabold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {report.totalSuggestedUnits.toLocaleString()}{' '}
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">units</span>
          </div>
          {report.totalSuggestedCostUsd > 0 && (
            <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
              {currencyMode === 'ZWG'
                ? formatCurrency(report.totalSuggestedCostZwg, 'ZWG', { showCode: true })
                : formatCurrency(report.totalSuggestedCostUsd, 'USD', { showCode: true })}
            </div>
          )}
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filter items by stockout urgency"
          className="flex flex-wrap items-center gap-1.5"
        >
          {[
            { id: 'ALL', label: `All Items (${filterCounts.all})` },
            { id: 'AT_RISK', label: `Critical & OOS (${filterCounts.atRisk})` },
            { id: 'WARNING', label: `Reorder Soon (${filterCounts.warning})` },
            { id: 'ACCELERATING', label: `Accelerating (${filterCounts.accelerating})` },
            { id: 'NO_TREND', label: `No Trend (${filterCounts.noTrend})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={urgencyFilter === tab.id}
              onClick={() => {
                setUrgencyFilter(tab.id as UrgencyFilter);
                setShowAllRows(false);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold font-mono tabular-nums transition cursor-pointer border ${
                urgencyFilter === tab.id
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                  : 'bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search SKU or item..."
              className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:border-emerald-500 text-slate-900 dark:text-white w-48"
            />
          </div>

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-700 dark:text-slate-300 focus:outline-none"
          >
            <option value="ALL">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort predictive reorder table"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-700 dark:text-slate-300 focus:outline-none"
          >
            <option value="runout">Sort: Soonest Runout</option>
            <option value="burn">Sort: Highest Daily Burn</option>
            <option value="trend">Sort: Fastest Acceleration</option>
            <option value="stock">Sort: Lowest Stock On Hand</option>
          </select>
        </div>
      </div>

      {/* Empty Catalog State */}
      {report.items.length === 0 ? (
        <div className="py-10 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
          <Package className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="text-sm font-bold text-slate-800 dark:text-slate-200">
            No Stock Items Registered Yet
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Add inventory items and record issue transactions to calculate stockout runway and predictive reorder schedules.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold bg-slate-50/70 dark:bg-slate-800/40">
                <th className="py-2.5 px-3">Item &amp; SKU</th>
                <th className="py-2.5 px-2 text-right">On Hand / Min</th>
                <th className="py-2.5 px-2 text-right">Daily Velocity ({lookbackDays}d)</th>
                <th className="py-2.5 px-2">Movement Trend</th>
                <th className="py-2.5 px-2">Est. Days Until Runout</th>
                <th className="py-2.5 px-2">Order-By &amp; Qty</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {displayedItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    No stock items matched the active filter criteria.
                  </td>
                </tr>
              ) : (
                displayedItems.map((row) => {
                  const urgencyDisplay = getUrgencyDisplay(row.urgency);
                  const trendDisplay = getTrendBadge(row.trendDirection, row.trendChangePct);
                  const runout = formatRunoutLabel(row);

                  return (
                    <tr
                      key={row.itemID}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      {/* Item & Metadata (zero-pill metadata) */}
                      <td className="py-2.5 px-3 max-w-[240px]">
                        <div className="font-bold text-slate-900 dark:text-white truncate">
                          {row.itemName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums truncate">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">
                            {row.itemID}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span>{row.category}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{row.unit}</span>
                        </div>
                      </td>

                      {/* On Hand / Safety Min */}
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                        <div
                          className={`font-bold ${
                            row.currentQty <= 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : row.currentQty <= row.reorderLevel
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {row.currentQty.toLocaleString()}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          min {row.reorderLevel.toLocaleString()}
                        </div>
                      </td>

                      {/* Trend-Weighted Daily Velocity */}
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {row.projectedDailyBurn.toFixed(2)}/d
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {row.outboundUnitsInWindow.toLocaleString()} issued
                        </div>
                      </td>

                      {/* Movement Trend Direction */}
                      <td className="py-2.5 px-2">
                        <div
                          className={`inline-flex items-center gap-1 text-xs font-semibold ${trendDisplay.className}`}
                        >
                          {trendDisplay.icon}
                          <span className="font-mono tabular-nums">{trendDisplay.label}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          {row.outboundTransactionCount > 0
                            ? `${row.baselineDailyBurn.toFixed(1)} -> ${row.recentDailyBurn.toFixed(1)}/d`
                            : '0 outbound events'}
                        </div>
                      </td>

                      {/* Est. Days Until Runout */}
                      <td className="py-2.5 px-2">
                        <div className="flex flex-col items-start gap-1">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border font-mono tabular-nums ${urgencyDisplay.className}`}
                          >
                            {urgencyDisplay.icon}
                            <span>
                              {row.daysUntilStockout === null
                                ? urgencyDisplay.label
                                : `${runout.primary} · ${urgencyDisplay.label}`}
                            </span>
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {runout.secondary}
                            {row.daysUntilSafetyBreach !== null && row.currentQty > row.reorderLevel
                              ? ` · Min in ${row.daysUntilSafetyBreach}d`
                              : row.currentQty <= row.reorderLevel
                              ? ' · Below min'
                              : ''}
                          </span>
                        </div>
                      </td>

                      {/* Order-By Date & Suggested Reorder Qty */}
                      <td className="py-2.5 px-2 font-mono tabular-nums">
                        {row.suggestedReorderQty > 0 ? (
                          <div>
                            <div className="font-bold text-emerald-700 dark:text-emerald-400">
                              +{row.suggestedReorderQty.toLocaleString()} {row.unit}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {row.orderByDateIso === todayIso
                                ? 'Order today'
                                : row.orderByDateIso
                                ? `Order by ${formatReadableIsoDate(row.orderByDateIso)}`
                                : 'Plan order'}
                            </div>
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {row.daysUntilStockout === null ? 'Monitor activity' : 'No order needed'}
                          </div>
                        )}
                      </td>

                      {/* Action */}
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleTriggerReorder(row)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 rounded-lg transition cursor-pointer whitespace-nowrap"
                        >
                          <ArrowDownToLine className="w-3 h-3" />
                          <span>Reorder</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Footer & Show More Toggle */}
      <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <div>
          Showing <strong className="font-mono tabular-nums">{displayedItems.length}</strong> of{' '}
          <strong className="font-mono tabular-nums">{filteredItems.length}</strong> matching items
          <span aria-hidden="true"> · </span>
          <span>
            Includes ISSUE &amp; negative ADJUSTMENT logs over {lookbackDays}d ({leadTimeDays}d supplier lead time)
          </span>
        </div>

        {filteredItems.length > 12 && (
          <button
            type="button"
            onClick={() => setShowAllRows((prev) => !prev)}
            className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer self-start sm:self-auto"
          >
            {showAllRows ? 'Show Top 12 Priority Rows' : `Show All ${filteredItems.length} Items`}
          </button>
        )}
      </div>
    </section>
  );
};
