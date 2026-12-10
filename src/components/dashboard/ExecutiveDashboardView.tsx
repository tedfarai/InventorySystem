import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  SlidersHorizontal,
  Package,
  TrendingDown,
  TrendingUp,
  Activity,
  ShieldAlert,
  Layers,
  ArrowDownToLine,
  Send,
  Building2,
  Database,
  CheckCircle2,
  FileSpreadsheet,
  Sparkles,
  ChevronRight,
  Check,
  DollarSign,
  Coins,
  CalendarClock,
} from 'lucide-react';
import {
  StockItem,
  MovementLogEntry,
  Department,
  StockAdjustmentRequest,
  AdminUser,
  BackupSnapshot,
  ReceivedDocument,
  CurrencyCode,
} from '../../types';
import { DraggableResizableModal } from '../common/DraggableResizableModal';
import { getExecutiveAnalytics } from '../../utils/predictiveAnalytics';
import { ExecutiveChartsView } from './ExecutiveChartsView';
import { DailyMovementTrendsChart } from './DailyMovementTrendsChart';
import { CategoryMovementFrequencyChart } from './CategoryMovementFrequencyChart';
import { ExecutiveAiInsightsPanel } from './ExecutiveAiInsightsPanel';
import { ExecutiveDemandForecastingView } from './ExecutiveDemandForecastingView';
import { ExecutiveLinearForecastTab } from './ExecutiveLinearForecastTab';
import { ExecutiveAiCategoryReorderView } from './ExecutiveAiCategoryReorderView';
import { DemandPredictionTab } from './DemandPredictionTab';
import { SupplierPriceCostPanel } from './SupplierPriceCostPanel';
import { PredictiveReorderModule } from './PredictiveReorderModule';
import {
  formatCurrency,
  getDashboardCurrencyMode,
  setDashboardCurrencyMode,
  DashboardCurrencyMode,
} from '../../utils/currencyUtils';
import { asArray } from '../../utils/arrayUtils';

interface ExecutiveDashboardViewProps {
  stockItems: StockItem[];
  movementLogs: MovementLogEntry[];
  departments?: Department[];
  adjustmentRequests?: StockAdjustmentRequest[];
  currentUser: AdminUser | null;
  receivedDocs?: ReceivedDocument[];
  backups?: BackupSnapshot[];
  initialViewMode?: 'overview' | 'forecasting' | 'forecast' | 'aiReorder';
  onNavigateTab?: (tab: 'simulator' | 'audit' | 'export') => void;
  onNavigateSheet?: (sheet: string) => void;
  onOpenQuickAction?: (actionType: 'delivery' | 'issue' | 'adjustment' | 'reorderReport') => void;
  onOpenMovementDoc?: (log: MovementLogEntry) => void;
  onSelectItemForReorder?: (item: StockItem) => void;
}

export interface DashboardWidgetConfig {
  financialCollation: boolean;
  predictiveReorder: boolean;
  supplierCostAnalytics: boolean;
  dailyMovementTrends: boolean;
  categoryMovementFrequency: boolean;
  consumptionCharts: boolean;
  aiInsights: boolean;
  lowStock: boolean;
  recentActivity: boolean;
  pendingAdjustments: boolean;
  categoryDistribution: boolean;
  departmentConsumption: boolean;
  systemStorageStatus: boolean;
  quickLaunchpad: boolean;
}

const DEFAULT_WIDGETS: DashboardWidgetConfig = {
  financialCollation: true,
  predictiveReorder: true,
  supplierCostAnalytics: true,
  dailyMovementTrends: true,
  categoryMovementFrequency: true,
  consumptionCharts: true,
  aiInsights: true,
  lowStock: true,
  recentActivity: true,
  pendingAdjustments: true,
  categoryDistribution: true,
  departmentConsumption: true,
  systemStorageStatus: true,
  quickLaunchpad: true,
};

const kpiContainerVariants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.08,
    },
  },
};

const kpiCardVariants = {
  hidden: { opacity: 0, y: 14, scale: 0.98 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.35, ease: 'easeOut' as const },
  },
};

export const ExecutiveDashboardView: React.FC<ExecutiveDashboardViewProps> = ({
  stockItems = [],
  movementLogs = [],
  departments = [],
  adjustmentRequests = [],
  receivedDocs = [],
  backups = [],
  initialViewMode = 'overview',
  onNavigateTab,
  onNavigateSheet,
  onOpenQuickAction,
  onOpenMovementDoc,
  onSelectItemForReorder,
}) => {
  const [dashboardViewMode, setDashboardViewMode] = useState<'overview' | 'forecasting' | 'forecast' | 'aiReorder' | 'demandPrediction'>(
    initialViewMode
  );
  const [currencyMode, setCurrencyMode] = useState<DashboardCurrencyMode>(() => {
    return getDashboardCurrencyMode();
  });

  const handleCurrencyModeChange = (mode: DashboardCurrencyMode) => {
    setCurrencyMode(mode);
    setDashboardCurrencyMode(mode);
  };
  const [widgets, setWidgets] = useState<DashboardWidgetConfig>(() => {
    try {
      const saved = localStorage.getItem('paramount_dashboard_widgets');
      if (saved) {
        return { ...DEFAULT_WIDGETS, ...JSON.parse(saved) };
      }
    } catch (e) {
      // ignore
    }
    return DEFAULT_WIDGETS;
  });

  const [isCustomizeOpen, setIsCustomizeOpen] = useState(false);

  // Safe action dispatcher
  const handleQuickAction = (actionType: 'delivery' | 'issue' | 'adjustment' | 'reorderReport') => {
    if (onOpenQuickAction) {
      onOpenQuickAction(actionType);
      return;
    }
    if (onNavigateSheet) {
      if (actionType === 'delivery') onNavigateSheet('Receive +');
      else if (actionType === 'issue') onNavigateSheet('Issue Out Requests');
      else if (actionType === 'adjustment') onNavigateSheet('Stock Adjustment +/−');
      else if (actionType === 'reorderReport') onNavigateSheet('Stock Re-Order & Safety Threshold Report');
      return;
    }
    if (onNavigateTab) {
      onNavigateTab('simulator');
    }
  };

  useEffect(() => {
    try {
      localStorage.setItem('paramount_dashboard_widgets', JSON.stringify(widgets));
    } catch (e) {
      // ignore
    }
  }, [widgets]);

  const toggleWidget = (key: keyof DashboardWidgetConfig) => {
    setWidgets((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const resetWidgets = () => {
    setWidgets(DEFAULT_WIDGETS);
  };

  // Safe data arrays
  const safeStock = asArray<StockItem>(stockItems);
  const safeLogs = asArray<MovementLogEntry>(movementLogs);
  const safeRequests = asArray<StockAdjustmentRequest>(adjustmentRequests);

  const activeBaseCurrency: CurrencyCode = currencyMode === 'ZWG' ? 'ZWG' : 'USD';

  // Calculate predictive analytics summary normalized to active base currency
  const analyticsSummary = useMemo(() => {
    return getExecutiveAnalytics(safeStock, safeLogs, activeBaseCurrency);
  }, [safeStock, safeLogs, activeBaseCurrency]);

  // Summary Metrics
  const totalSkus = safeStock.length;
  const totalUnits = safeStock.reduce((acc, item) => acc + (Number(item?.Qty) || 0), 0);
  const lowStockItems = safeStock.filter(
    (item) => item && (Number(item.Qty) || 0) <= (Number(item.ReorderLevel) || 10)
  );
  const outOfStockItems = safeStock.filter((item) => (Number(item.Qty) || 0) <= 0);
  const pendingRequests = safeRequests.filter((r) => r?.status === 'PENDING');

  // Category breakdown
  const stationeryItems = safeStock.filter((s) => s?.Category === 'Stationery');
  const cleaningItems = safeStock.filter((s) => s?.Category === 'Cleaning');
  const generalItems = safeStock.filter((s) => s?.Category === 'General');

  // Department requisitions aggregation
  const deptIssueCounts: { [deptName: string]: number } = {};
  safeLogs
    .filter((l) => l?.Type === 'ISSUE')
    .forEach((l) => {
      const name = l.DeptName || 'Unknown Dept';
      deptIssueCounts[name] = (deptIssueCounts[name] || 0) + (Number(l.Qty) || 0);
    });
  const topDepts = Object.entries(deptIssueCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);

  const deptConsumptionList = topDepts.map(([name, qty]) => ({ name, qty }));

  return (
    <div className="w-full space-y-5 pb-8 animate-in fade-in duration-150">
      {/* Top Banner & Control Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              Executive Inventory Dashboard
            </h1>
            <span className="hidden sm:inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300">
              Live Real-time
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Stationery &amp; Cleaning stock overview, threshold monitor, and pending operational requests.
          </p>
        </div>

        <div className="flex items-center space-x-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsCustomizeOpen(true)}
            className="flex items-center space-x-1.5 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 rounded-xl transition cursor-pointer shadow-2xs"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Customize Widgets</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab && onNavigateTab('simulator')}
            className="flex items-center space-x-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 rounded-xl transition cursor-pointer shadow-md"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Master Stock Sheet</span>
          </button>
        </div>
      </div>

      {/* Sub-View Navigation Tabs: Overview vs Forecast vs Demand Forecasting */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center flex-wrap gap-1.5 p-1.5 bg-slate-100 dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700/80">
          <button
            type="button"
            id="dashboard-tab-overview"
            onClick={() => setDashboardViewMode('overview')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
              dashboardViewMode === 'overview'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs border border-slate-200/80 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Activity className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Operational Overview</span>
          </button>

          <button
            type="button"
            id="dashboard-tab-forecast"
            onClick={() => setDashboardViewMode('forecast')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
              dashboardViewMode === 'forecast'
                ? 'bg-teal-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <TrendingUp className={`w-4 h-4 ${dashboardViewMode === 'forecast' ? 'text-white' : 'text-teal-600 dark:text-teal-400'}`} />
            <span>Forecast</span>
          </button>

          <button
            type="button"
            id="dashboard-tab-forecasting"
            onClick={() => setDashboardViewMode('forecasting')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
              dashboardViewMode === 'forecasting'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Sparkles className={`w-4 h-4 ${dashboardViewMode === 'forecasting' ? 'text-white' : 'text-indigo-500'}`} />
            <span>Demand Forecasting</span>
            <span
              className={`text-[10px] px-1.5 py-0.5 rounded-md font-mono ${
                dashboardViewMode === 'forecasting'
                  ? 'bg-indigo-700 text-indigo-100'
                  : 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300'
              }`}
            >
              Upcoming Month
            </span>
          </button>
          <button
            type="button"
            id="dashboard-tab-ai-reorder"
            onClick={() => setDashboardViewMode('aiReorder')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
              dashboardViewMode === 'aiReorder'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <CalendarClock className={`w-4 h-4 ${dashboardViewMode === 'aiReorder' ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'}`} />
            <span>AI Reorder Dates</span>
          </button>
          <button
            type="button"
            id="dashboard-tab-demand-prediction"
            onClick={() => setDashboardViewMode('demandPrediction')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
              dashboardViewMode === 'demandPrediction'
                ? 'bg-teal-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <TrendingUp className={`w-4 h-4 ${dashboardViewMode === 'demandPrediction' ? 'text-white' : 'text-teal-600 dark:text-teal-400'}`} />
            <span>Demand Prediction</span>
          </button>
        </div>

        {dashboardViewMode !== 'overview' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDashboardViewMode('overview')}
              className="text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 underline cursor-pointer"
            >
              &larr; Back to Operational Overview
            </button>
          </div>
        )}
      </div>

      {dashboardViewMode === 'demandPrediction' ? (
        <DemandPredictionTab
          stockItems={safeStock}
          movementLogs={safeLogs}
          onSelectItemForReorder={onSelectItemForReorder}
        />
      ) : dashboardViewMode === 'aiReorder' ? (
        <ExecutiveAiCategoryReorderView
          stockItems={safeStock}
          movementLogs={safeLogs}
          onOpenQuickAction={handleQuickAction}
          onSelectItemForReorder={onSelectItemForReorder}
        />
      ) : dashboardViewMode === 'forecast' ? (
        <ExecutiveLinearForecastTab
          stockItems={safeStock}
          movementLogs={safeLogs}
          onNavigateToReorder={() => handleQuickAction('reorderReport')}
        />
      ) : dashboardViewMode === 'forecasting' ? (
        <ExecutiveDemandForecastingView
          stockItems={safeStock}
          movementLogs={safeLogs}
          onOpenQuickAction={handleQuickAction}
          onSelectItemForReorder={onSelectItemForReorder}
        />
      ) : (
        <>
      {/* KPI Metric Cards with Zimbabwe Dual Currency Holding Valuation & Restock Budget */}
      <motion.div
        className="grid grid-cols-2 lg:grid-cols-4 gap-3"
        variants={kpiContainerVariants}
        initial="hidden"
        animate="visible"
      >
        {/* Metric 1: Total SKUs */}
        <motion.div variants={kpiCardVariants} className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Total Catalog SKUs
            </span>
            <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950/80 text-teal-600 dark:text-teal-400 flex items-center justify-center">
              <Package className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
            {totalSkus}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1">
            <span>In Stationery, Cleaning &amp; General</span>
          </div>
        </motion.div>

        {/* Metric 2: Total Units On Hand */}
        <motion.div variants={kpiCardVariants} className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Total Units On Hand
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/80 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
            {totalUnits.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1">
            <span>Verified physical quantity</span>
          </div>
        </motion.div>

        {/* Metric 3: Total Holding Inventory Valuation (Zimbabwe Dual Currency) */}
        <motion.div variants={kpiCardVariants} className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Inventory Valuation
            </span>
            <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950/80 text-teal-600 dark:text-teal-400 flex items-center justify-center">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1 truncate">
            {currencyMode === 'ZWG'
              ? formatCurrency(analyticsSummary.totalInventoryValueZwg, 'ZWG', { showCode: true })
              : formatCurrency(analyticsSummary.totalInventoryValueUsd, 'USD', { showCode: true })}
          </div>
          <div className="text-[10px] font-bold text-purple-600 dark:text-purple-400 mt-1 truncate">
            {currencyMode === 'ZWG'
              ? `≈ ${formatCurrency(analyticsSummary.totalInventoryValueUsd, 'USD', { showCode: true })}`
              : `≈ ${formatCurrency(analyticsSummary.totalInventoryValueZwg, 'ZWG', { showCode: true })}`}
          </div>
        </motion.div>

        {/* Metric 4: Projected Restock Cost (Zimbabwe Dual Currency) */}
        <motion.div
          variants={kpiCardVariants}
          onClick={() => handleQuickAction('reorderReport')}
          className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 rounded-2xl shadow-2xs cursor-pointer transition"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Projected Restock Budget
            </span>
            <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/80 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Coins className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-extrabold text-blue-600 dark:text-blue-400 mt-1 truncate">
            {currencyMode === 'ZWG'
              ? formatCurrency(analyticsSummary.totalProjectedRestockCostZwg, 'ZWG', { showCode: true })
              : formatCurrency(analyticsSummary.totalProjectedRestockCostUsd, 'USD', { showCode: true })}
          </div>
          <div className="text-[10px] font-bold text-purple-600 dark:text-purple-400 mt-1 truncate">
            {currencyMode === 'ZWG'
              ? `≈ ${formatCurrency(analyticsSummary.totalProjectedRestockCostUsd, 'USD', { showCode: true })}`
              : `≈ ${formatCurrency(analyticsSummary.totalProjectedRestockCostZwg, 'ZWG', { showCode: true })}`}
          </div>
        </motion.div>
      </motion.div>

      {/* Secondary Quick Status & Zimbabwe Currency Collation Strip */}
      {widgets.financialCollation && (
        <div className="p-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xs flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            {/* Low stock pill */}
            <div
              onClick={() => handleQuickAction('reorderReport')}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-bold border border-rose-200 dark:border-rose-800 cursor-pointer hover:bg-rose-100 transition"
            >
              <TrendingDown className="w-3.5 h-3.5" />
              <span>Below Safety Threshold: {lowStockItems.length} items</span>
              {outOfStockItems.length > 0 && <span className="text-[10px] opacity-80">({outOfStockItems.length} OOS)</span>}
            </div>

            {/* Pending adjustments pill */}
            <div
              onClick={() => handleQuickAction('adjustment')}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-bold border border-amber-200 dark:border-amber-800 cursor-pointer hover:bg-amber-100 transition"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Pending Adjustments: {pendingRequests.length}</span>
            </div>

            {/* Historical Spend */}
            <div className="hidden md:flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium">
              <span>Historical Spend:</span>
              <strong className="text-emerald-600 dark:text-emerald-400 font-mono">
                ${analyticsSummary.historicalProcurementSpendUsd.toLocaleString()} USD
              </strong>
              <span className="text-[10px] text-purple-600 dark:text-purple-400 font-mono">
                (≈ ZiG {analyticsSummary.historicalProcurementSpendZwg.toLocaleString()})
              </span>
            </div>
          </div>

          {/* Currency Toggle & Benchmark Rate */}
          <div className="flex items-center gap-2 ml-auto">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline">
              1 USD = <strong>{analyticsSummary.exchangeRate} ZWG</strong>
            </span>
            <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl border border-slate-300 dark:border-slate-700 text-[10px] font-bold">
              <button
                type="button"
                onClick={() => handleCurrencyModeChange('DUAL')}
                className={`px-2 py-0.5 rounded-lg transition cursor-pointer ${
                  currencyMode === 'DUAL'
                    ? 'bg-teal-600 text-white font-bold'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Dual
              </button>
              <button
                type="button"
                onClick={() => handleCurrencyModeChange('USD')}
                className={`px-2 py-0.5 rounded-lg transition cursor-pointer ${
                  currencyMode === 'USD'
                    ? 'bg-emerald-600 text-white font-bold'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                USD
              </button>
              <button
                type="button"
                onClick={() => handleCurrencyModeChange('ZWG')}
                className={`px-2 py-0.5 rounded-lg transition cursor-pointer ${
                  currencyMode === 'ZWG'
                    ? 'bg-purple-600 text-white font-bold'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                ZWG
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Widget 7: Quick Procurement Launchpad (if enabled) */}
      {widgets.quickLaunchpad && (
        <div className="p-4 bg-emerald-950/20 dark:bg-emerald-950/40 border border-emerald-500/30 rounded-2xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
            <div className="text-xs font-bold text-emerald-900 dark:text-emerald-200 uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Fast Procurement Launchpad</span>
            </div>
            <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
              One-click access to core inventory workflows
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <button
              type="button"
              onClick={() => handleQuickAction('delivery')}
              className="p-3 bg-white dark:bg-slate-900 hover:bg-sky-50 dark:hover:bg-sky-950/50 border border-slate-200 dark:border-slate-800 rounded-xl text-left cursor-pointer transition shadow-2xs group"
            >
              <ArrowDownToLine className="w-4 h-4 text-sky-600 mb-1.5 group-hover:scale-110 transition-transform" />
              <div className="text-xs font-bold text-slate-900 dark:text-white">Receive Stock</div>
              <div className="text-[10px] text-slate-500">Log GRN delivery note</div>
            </button>

            <button
              type="button"
              onClick={() => handleQuickAction('issue')}
              className="p-3 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 border border-slate-200 dark:border-slate-800 rounded-xl text-left cursor-pointer transition shadow-2xs group"
            >
              <Send className="w-4 h-4 text-emerald-600 mb-1.5 group-hover:scale-110 transition-transform" />
              <div className="text-xs font-bold text-slate-900 dark:text-white">Issue Out Request</div>
              <div className="text-[10px] text-slate-500">Department issue slip</div>
            </button>

            <button
              type="button"
              onClick={() => handleQuickAction('adjustment')}
              className="p-3 bg-white dark:bg-slate-900 hover:bg-amber-50 dark:hover:bg-amber-950/50 border border-slate-200 dark:border-slate-800 rounded-xl text-left cursor-pointer transition shadow-2xs group"
            >
              <SlidersHorizontal className="w-4 h-4 text-amber-600 mb-1.5 group-hover:scale-110 transition-transform" />
              <div className="text-xs font-bold text-slate-900 dark:text-white">Stock Adjustment</div>
              <div className="text-[10px] text-slate-500">Physical count variance</div>
            </button>

            <button
              type="button"
              onClick={() => setDashboardViewMode('forecasting')}
              className="p-3 bg-white dark:bg-slate-900 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 border border-slate-200 dark:border-slate-800 rounded-xl text-left cursor-pointer transition shadow-2xs group"
            >
              <Sparkles className="w-4 h-4 text-indigo-600 mb-1.5 group-hover:scale-110 transition-transform" />
              <div className="text-xs font-bold text-slate-900 dark:text-white">Demand Forecast</div>
              <div className="text-[10px] text-slate-500">Next month stock usage</div>
            </button>

            <button
              type="button"
              onClick={() => setDashboardViewMode('aiReorder')}
              className="p-3 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 border border-slate-200 dark:border-slate-800 rounded-xl text-left cursor-pointer transition shadow-2xs group"
            >
              <CalendarClock className="w-4 h-4 text-emerald-600 mb-1.5 group-hover:scale-110 transition-transform" />
              <div className="text-xs font-bold text-slate-900 dark:text-white">AI Reorder Dates</div>
              <div className="text-[10px] text-slate-500">Category reorder schedule</div>
            </button>
          </div>
        </div>
      )}

      {/* Widget: Predictive Reorder & Stockout Runway */}
      {widgets.predictiveReorder && (
        <PredictiveReorderModule
          stockItems={safeStock}
          movementLogs={safeLogs}
          currencyMode={currencyMode}
          onOpenQuickAction={handleQuickAction}
          onSelectItemForReorder={onSelectItemForReorder}
        />
      )}

      {/* Widget: Daily Stock Movement Trends — Last 30 Days (Recharts) */}
      {widgets.dailyMovementTrends && (
        <DailyMovementTrendsChart
          stockItems={safeStock}
          movementLogs={safeLogs}
        />
      )}

      {/* Widget: 30-Day Movement Frequency by Category & High-Demand Items (Recharts) */}
      {widgets.categoryMovementFrequency && (
        <CategoryMovementFrequencyChart
          stockItems={safeStock}
          movementLogs={safeLogs}
          onSelectItemForReorder={onSelectItemForReorder}
        />
      )}

      {/* Widget: Consumption Trend & Visualizations (Recharts) */}
      {widgets.consumptionCharts && (
        <ExecutiveChartsView
          stockItems={safeStock}
          movementLogs={safeLogs}
          monthlyTrend={analyticsSummary.monthlyTrend}
          categoryDistribution={analyticsSummary.categoryDistribution}
          deptConsumption={deptConsumptionList}
        />
      )}

      {/* Widget: AI Insights & Predictive Demand Engine */}
      {widgets.aiInsights && (
        <ExecutiveAiInsightsPanel
          stockItems={safeStock}
          movementLogs={safeLogs}
          analyticsSummary={analyticsSummary}
          onOpenQuickAction={handleQuickAction}
          onSelectItemForReorder={onSelectItemForReorder}
        />
      )}

      {/* Widget: Supplier Price & Cost Intelligence (Zimbabwe USD & ZWG) */}
      {widgets.supplierCostAnalytics && (
        <SupplierPriceCostPanel
          stockItems={safeStock}
          receivedDocs={receivedDocs}
          initialCurrencyMode={currencyMode}
        />
      )}

      {/* Main Grid: Configurable Widgets */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Widget 1: Low Stock & Safety Stock Alerts */}
        {widgets.lowStock && (
          <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center space-x-2">
                <TrendingDown className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Low Stock &amp; Safety Threshold Alerts
                </h3>
              </div>
              <span className="text-xs font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/80 px-2 py-0.5 rounded-full">
                {lowStockItems.length} items
              </span>
            </div>

            <div className="py-2 flex-1 divide-y divide-slate-100 dark:divide-slate-800/80 overflow-y-auto max-h-72">
              {lowStockItems.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto mb-1.5" />
                  All stock items are currently above safety reorder levels!
                </div>
              ) : (
                lowStockItems.slice(0, 8).map((item, idx) => {
                  const qty = Number(item.Qty) || 0;
                  const reorder = Number(item.ReorderLevel) || 10;
                  const percent = Math.min(Math.round((qty / reorder) * 100), 100);
                  const isZero = qty <= 0;

                  return (
                    <div key={item.ItemID || `low-stock-${idx}`} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] font-bold text-teal-700 dark:text-teal-400 bg-slate-100 dark:bg-slate-800 px-1 rounded">
                            {item.ItemID}
                          </span>
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {item.ItemName}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                          <div className="flex-1 bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden max-w-[140px]">
                            <div
                              className={`h-full rounded-full ${isZero ? 'bg-rose-600' : 'bg-amber-500'}`}
                              style={{ width: `${percent}%` }}
                            />
                          </div>
                          <span className="text-[10px] text-slate-400">
                            Reorder threshold: {reorder} {item.Unit}
                          </span>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`text-xs font-extrabold ${
                            isZero ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {qty} {item.Unit}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleQuickAction('delivery')}
                          className="text-[10px] font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                        >
                          Replenish &rarr;
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => handleQuickAction('reorderReport')}
                className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span>View Full Reorder Safety Report</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Widget 2: Recent Inventory Activity & Live Movement Feed */}
        {widgets.recentActivity && (
          <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center space-x-2">
                <Activity className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Recent Inventory Movements
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('audit')}
                className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                View Audit &rarr;
              </button>
            </div>

            <div className="py-2 flex-1 divide-y divide-slate-100 dark:divide-slate-800/80 overflow-y-auto max-h-72">
              {safeLogs.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  No transaction activity logged yet.
                </div>
              ) : (
                safeLogs.slice(0, 8).map((log, idx) => {
                  const isDelivery = log.Type === 'DELIVERY';
                  const isIssue = log.Type === 'ISSUE';
                  const logKey = log.id || `log-${log.Timestamp || ''}-${idx}`;

                  return (
                    <div
                      key={logKey}
                      onClick={() => onOpenMovementDoc && onOpenMovementDoc(log)}
                      className="py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/50 px-1.5 rounded-lg cursor-pointer transition"
                    >
                      <div className="flex items-center space-x-2.5 min-w-0">
                        <div
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-xs font-bold ${
                            isDelivery
                              ? 'bg-sky-100 dark:bg-sky-950/80 text-sky-700 dark:text-sky-300'
                              : isIssue
                              ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-100 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {isDelivery ? '+' : isIssue ? '-' : 'Δ'}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                            {log.ItemName}
                          </div>
                          <div className="text-[10px] text-slate-400 flex items-center gap-2">
                            <span>{log.DeptName || log.Type}</span>
                            <span>•</span>
                            <span>{log.Timestamp ? log.Timestamp.substring(0, 16) : 'Recently'}</span>
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`text-xs font-bold font-mono ${
                            isDelivery ? 'text-sky-600' : isIssue ? 'text-emerald-600' : 'text-amber-600'
                          }`}
                        >
                          {isDelivery ? '+' : isIssue ? '-' : ''}
                          {log.Qty}
                        </div>
                        <div className="text-[9px] text-slate-400 font-mono">
                          {log.IssuerID || 'ADM001'}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Widget 3: Pending Stock Adjustments & Authorizations */}
        {widgets.pendingAdjustments && (
          <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center space-x-2">
                <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Pending Stock Adjustments &amp; Requests
                </h3>
              </div>
              <span className="text-xs font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/80 px-2 py-0.5 rounded-full">
                {pendingRequests.length} pending
              </span>
            </div>

            <div className="py-2 flex-1 divide-y divide-slate-100 dark:divide-slate-800/80 overflow-y-auto max-h-72">
              {pendingRequests.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto mb-1.5" />
                  No pending adjustment requests. Stock counts are fully verified!
                </div>
              ) : (
                pendingRequests.map((req, idx) => {
                  const reqKey = req.id || (req as any).requestId || `pending-req-${idx}`;
                  const reasonDisplay =
                    req.items && req.items[0]?.ReasonLabel
                      ? req.items[0].ReasonLabel
                      : req.items && req.items[0]?.ReasonCode
                      ? req.items[0].ReasonCode
                      : req.requestTitle || 'Stock Discrepancy';

                  return (
                    <div key={reqKey} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/80 px-1 rounded">
                            {req.id || (req as any).requestId || `SAR-${idx + 1}`}
                          </span>
                          <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {req.items && req.items[0] ? req.items[0].ItemName : req.requestTitle || 'Stock Item'}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                          By {req.requesterName} ({req.requesterId}) • {reasonDisplay}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleQuickAction('adjustment')}
                        className="px-2.5 py-1 text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/80 border border-amber-300 dark:border-amber-800 rounded-lg hover:bg-amber-100 cursor-pointer transition shrink-0"
                      >
                        Authorize
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Widget 4: Stock Distribution by Category */}
        {widgets.categoryDistribution && (
          <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center space-x-2">
                <Layers className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Category Stock Distribution
                </h3>
              </div>
            </div>

            <div className="py-4 space-y-3 flex-1">
              {/* Stationery */}
              <div>
                <div className="flex justify-between text-xs font-semibold mb-1">
                  <span className="text-slate-800 dark:text-slate-200">Stationery Supplies</span>
                  <span className="text-teal-600 dark:text-teal-400">
                    {stationeryItems.length} SKUs (
                    {stationeryItems.reduce((acc, s) => acc + (Number(s.Qty) || 0), 0)} units)
                  </span>
                </div>
                <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-teal-500 h-full rounded-full"
                    style={{
                      width: `${totalSkus ? (stationeryItems.length / totalSkus) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>

              {/* Cleaning */}
              <div>
                <div className="flex justify-between text-xs font-semibold mb-1">
                  <span className="text-slate-800 dark:text-slate-200">Cleaning &amp; Hygiene</span>
                  <span className="text-sky-600 dark:text-sky-400">
                    {cleaningItems.length} SKUs (
                    {cleaningItems.reduce((acc, s) => acc + (Number(s.Qty) || 0), 0)} units)
                  </span>
                </div>
                <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-sky-500 h-full rounded-full"
                    style={{
                      width: `${totalSkus ? (cleaningItems.length / totalSkus) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>

              {/* General */}
              <div>
                <div className="flex justify-between text-xs font-semibold mb-1">
                  <span className="text-slate-800 dark:text-slate-200">General Hardware</span>
                  <span className="text-emerald-600 dark:text-emerald-400">
                    {generalItems.length} SKUs (
                    {generalItems.reduce((acc, s) => acc + (Number(s.Qty) || 0), 0)} units)
                  </span>
                </div>
                <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-emerald-500 h-full rounded-full"
                    style={{
                      width: `${totalSkus ? (generalItems.length / totalSkus) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Widget 5: Department Consumption Breakdown */}
        {widgets.departmentConsumption && (
          <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center space-x-2">
                <Building2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Top Department Consumption
                </h3>
              </div>
            </div>

            <div className="py-2 flex-1 divide-y divide-slate-100 dark:divide-slate-800/80 overflow-y-auto max-h-72">
              {topDepts.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  No department issues logged yet.
                </div>
              ) : (
                topDepts.map(([dept, qty], index) => (
                  <div key={dept || `dept-${index}`} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <span className="w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center text-[10px] font-bold">
                        {index + 1}
                      </span>
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {dept}
                      </span>
                    </div>
                    <span className="text-xs font-bold font-mono text-emerald-600 dark:text-emerald-400">
                      {qty} units issued
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Widget 6: System Storage & Database Health */}
        {widgets.systemStorageStatus && (
          <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center space-x-2">
                <Database className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Offline Database &amp; Vault Health
                </h3>
              </div>
              <div className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/80 px-2 py-0.5 rounded-full">
                <Check className="w-3 h-3" />
                <span>100% Offline Ready</span>
              </div>
            </div>

            <div className="py-3 space-y-2.5 text-xs">
              <div className="flex justify-between items-center p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700">
                <span className="text-slate-600 dark:text-slate-300">Cloud Firestore Persistent Cache</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">Multi-Tab &amp; Active</span>
              </div>
              <div className="flex justify-between items-center p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700">
                <span className="text-slate-600 dark:text-slate-300">Automatic Backup Vault Snapshots</span>
                <span className="font-bold text-slate-900 dark:text-white">{backups.length} points</span>
              </div>
              <div className="flex justify-between items-center p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700">
                <span className="text-slate-600 dark:text-slate-300">IndexedDB Local Persistence</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">Synchronized</span>
              </div>
            </div>
          </div>
        )}
      </div>
      </>
      )}

      {/* Customize Widgets Modal */}
      {isCustomizeOpen && (
        <DraggableResizableModal
          onClose={() => setIsCustomizeOpen(false)}
          modalId="customize-widgets-modal"
          zIndex="z-50"
          className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden my-auto flex flex-col"
        >
          <div
            data-drag-handle="true"
            className="p-4 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between cursor-grab active:cursor-grabbing select-none shrink-0"
          >
            <div className="flex items-center space-x-2">
              <SlidersHorizontal className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Customize Dashboard Widgets
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setIsCustomizeOpen(false)}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs px-2 py-1 rounded cursor-pointer"
            >
              Done
            </button>
          </div>

          <div className="p-5 space-y-3 flex-1 min-h-0 overflow-y-auto">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Select which executive widgets to display on your landing dashboard:
            </p>

            <div className="space-y-2">
              {[
                { key: 'financialCollation', label: 'Zimbabwe Currency Collation & Status Strip', desc: 'USD vs ZWG rates, historical spend, and safety threshold shortcuts' },
                { key: 'predictiveReorder', label: 'Predictive Reorder & Stockout Runway', desc: 'Estimates days until stockout from historical movement trends and lead time' },
                { key: 'supplierCostAnalytics', label: 'Zimbabwe Supplier Price & Cost Intelligence', desc: 'Supplier procurement spend in USD/ZWG & per-item cost movements' },
                { key: 'dailyMovementTrends', label: '30-Day Daily Stock Movement Trends', desc: 'Recharts daily volume & inbound/outbound trends with category toggles' },
                { key: 'categoryMovementFrequency', label: '30-Day Category Movement Frequency & High-Demand SKUs', desc: 'Recharts movement frequency per category with high-demand item ranking' },
                { key: 'consumptionCharts', label: '6-Month Consumption Trends & Charts', desc: 'Recharts trends: Stationery vs Cleaning, Category Pie & Dept Bar' },
                { key: 'aiInsights', label: 'AI Demand Forecast & Reorder Engine', desc: 'Predictive Monthly/Quarterly/6M consumption and reorder advice' },
                { key: 'quickLaunchpad', label: 'Fast Procurement Launchpad', desc: 'One-click shortcuts to key actions' },
                { key: 'lowStock', label: 'Low Stock & Threshold Alerts', desc: 'Monitor items nearing zero' },
                { key: 'recentActivity', label: 'Recent Inventory Movements', desc: 'Live feed of deliveries & issues' },
                { key: 'pendingAdjustments', label: 'Pending Stock Adjustments', desc: 'Authorizations awaiting review' },
                { key: 'categoryDistribution', label: 'Category Stock Distribution', desc: 'Stationery vs Cleaning vs General' },
                { key: 'departmentConsumption', label: 'Top Department Consumption', desc: 'Departments requisitioning the most items' },
                { key: 'systemStorageStatus', label: 'Offline Database & Vault Health', desc: 'Firestore offline cache and snapshot stats' },
              ].map((w) => (
                <label
                  key={w.key}
                  className="flex items-start space-x-3 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer transition"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(widgets[w.key as keyof DashboardWidgetConfig])}
                    onChange={() => toggleWidget(w.key as keyof DashboardWidgetConfig)}
                    className="w-4 h-4 mt-0.5 text-emerald-600 rounded focus:ring-emerald-500 cursor-pointer"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">{w.label}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{w.desc}</div>
                  </div>
                </label>
              ))}
            </div>

            <div className="pt-3 flex justify-between items-center border-t border-slate-200 dark:border-slate-800 shrink-0">
              <button
                type="button"
                onClick={resetWidgets}
                className="text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 cursor-pointer"
              >
                Reset Defaults
              </button>
              <button
                type="button"
                onClick={() => setIsCustomizeOpen(false)}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl shadow-md cursor-pointer transition"
              >
                Save &amp; Close
              </button>
            </div>
          </div>
        </DraggableResizableModal>
      )}
    </div>
  );
};
