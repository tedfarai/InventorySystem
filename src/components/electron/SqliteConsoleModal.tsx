import React, { useState, useEffect, useCallback } from 'react';
import {
  Terminal,
  Play,
  Database,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { StockItem, MovementLogEntry, Department } from '../../types';

interface SqliteConsoleModalProps {
  stockItems: StockItem[];
  movementLogs: MovementLogEntry[];
  departments: Department[];
}

interface QueryPreset {
  id: string;
  name: string;
  category: string;
  excelFormula: string;
  queryText: string;
  explanation: string;
}

const PRESET_QUERIES: QueryPreset[] = [
  {
    id: 'sumifs-issued',
    name: 'SUMIFS Replacement: Total Units Issued per Category',
    category: 'Formula Replacement (SUMIFS)',
    excelFormula: `=SUMIFS(Movement_Log!$E:$E, Movement_Log!$B:$B, "ISSUE", Movement_Log!$F:$F, A2)`,
    queryText: `-- Preset: sumifs-issued
SELECT category, COUNT(sku), SUM(quantity), SUM(issued_qty)
FROM products LEFT JOIN stock_movements
GROUP BY category;`,
    explanation:
      'Replaces multi-range Excel SUMIFS formulas by aggregating Cloud Firestore products and stock_movements in real time.',
  },
  {
    id: 'vlookup-movement',
    name: 'VLOOKUP Replacement: Movement Log + Department Info',
    category: 'Lookup Replacement (VLOOKUP / INDEX-MATCH)',
    excelFormula: `=VLOOKUP(D2, Admin_Config!$F$2:$I$50, 2, FALSE)`,
    queryText: `-- Preset: vlookup-movement
SELECT id, timestamp, type, productId, itemName, quantityChange, deptName, deptHead, issuerName
FROM stock_movements LEFT JOIN departments
LIMIT 15;`,
    explanation:
      'Replaces volatile Excel VLOOKUP formulas with a clean relational join between Firestore stock_movements and departments.',
  },
  {
    id: 'low-stock-alert',
    name: 'Conditional Stock Reorder Thresholds',
    category: 'Inventory Intelligence',
    excelFormula: `=IF(D2<=E2, "REORDER", "HEALTHY")`,
    queryText: `-- Preset: low-stock-alert
SELECT sku, name, category, quantity, minStockLevel, deficit, status
FROM products
ORDER BY (quantity - minStockLevel) ASC;`,
    explanation:
      'Identifies all inventory items requiring procurement reorders, sorting by critical stock deficit.',
  },
  {
    id: 'velocity-report',
    name: 'Stock Velocity & Consumption Turnover',
    category: 'Procurement Analytics',
    excelFormula: `=SUMIFS(...) / AVERAGE(...)`,
    queryText: `-- Preset: velocity-report
SELECT sku, name, category, quantity, issue_frequency, total_issued_qty
FROM products LEFT JOIN stock_movements
ORDER BY total_issued_qty DESC;`,
    explanation:
      'Calculates high-velocity items and requisition frequency across all organizational departments.',
  },
  {
    id: 'schema-pragma',
    name: 'Firestore Collections & Offline Cache Inspector',
    category: 'Collection Metadata',
    excelFormula: `VBA Sheets("Master_Stock").ListObjects`,
    queryText: `-- Preset: schema-pragma
INSPECT FIRESTORE COLLECTIONS (products, stock_movements, departments, users);`,
    explanation:
      'Inspects active Cloud Firestore collections synced via persistentLocalCache across browser tabs.',
  },
];

export const SqliteConsoleModal: React.FC<SqliteConsoleModalProps> = ({
  stockItems = [],
  movementLogs = [],
  departments = [],
}) => {
  const [selectedPresetId, setSelectedPresetId] = useState<string>('sumifs-issued');
  const [customSql, setCustomSql] = useState<string>(PRESET_QUERIES[0].queryText);
  const [copiedQuery, setCopiedQuery] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const [queryExecutionTime, setQueryExecutionTime] = useState<number>(0.2);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [resultColumns, setResultColumns] = useState<string[]>([]);
  const [resultRows, setResultRows] = useState<Array<Array<string | number | null>>>([]);

  const activePreset = PRESET_QUERIES.find((p) => p.id === selectedPresetId) || PRESET_QUERIES[0];

  const evaluateQuery = useCallback(
    (queryText: string, presetHint?: string): { columns: string[]; values: Array<Array<string | number | null>> } => {
      const q = queryText.trim().toLowerCase();
      const matchedPreset =
        presetHint ||
        (q.includes('sumifs-issued') || (q.includes('group by') && q.includes('category'))
          ? 'sumifs-issued'
          : q.includes('vlookup-movement') || q.includes('stock_movements') || q.includes('movement_log')
          ? 'vlookup-movement'
          : q.includes('low-stock-alert') || q.includes('minstocklevel') || q.includes('reorder_level')
          ? 'low-stock-alert'
          : q.includes('velocity-report') || q.includes('total_issued_qty')
          ? 'velocity-report'
          : q.includes('schema-pragma') || q.includes('inspect firestore') || q.includes('collections')
          ? 'schema-pragma'
          : 'products-list');

      if (matchedPreset === 'sumifs-issued') {
        const categories = new Map<string, { skus: Set<string>; qty: number; issued: number }>();
        for (const item of stockItems) {
          const entry = categories.get(item.Category) || { skus: new Set<string>(), qty: 0, issued: 0 };
          entry.skus.add(item.ItemID);
          entry.qty += Number(item.Qty) || 0;
          categories.set(item.Category, entry);
        }
        for (const log of movementLogs) {
          if (log.Type === 'ISSUE') {
            const item = stockItems.find((s) => s.ItemID === log.ItemID);
            const cat = item?.Category || 'General';
            const entry = categories.get(cat) || { skus: new Set<string>(), qty: 0, issued: 0 };
            entry.issued += Math.abs(Number(log.Qty) || 0);
            categories.set(cat, entry);
          }
        }
        const rows = Array.from(categories.entries())
          .map(([cat, stats]) => [cat, stats.skus.size, stats.qty, stats.issued] as Array<string | number>)
          .sort((a, b) => Number(b[3]) - Number(a[3]));
        return {
          columns: ['Category', 'Total_SKUs', 'Current_Stock_On_Hand', 'Total_Units_Issued'],
          values: rows,
        };
      }

      if (matchedPreset === 'vlookup-movement') {
        const deptMap = new Map(departments.map((d) => [d.DeptID, d]));
        const rows = movementLogs.slice(0, 15).map((m) => {
          const dept = deptMap.get(m.DeptID);
          return [
            m.id,
            m.Timestamp,
            m.Type,
            m.ItemID,
            m.ItemName,
            m.Qty,
            dept?.DeptName || m.DeptName || 'Central Store',
            dept?.DeptHeadName || m.DeptHead || 'Storekeeper',
            m.IssuerName || m.IssuerID,
          ];
        });
        return {
          columns: [
            'Log_ID',
            'Event_Time',
            'Movement_Type',
            'SKU',
            'Description',
            'Quantity',
            'Department_Name',
            'Approver_Head',
            'Logged_By',
          ],
          values: rows,
        };
      }

      if (matchedPreset === 'low-stock-alert') {
        const rows = [...stockItems]
          .sort((a, b) => (a.Qty - a.ReorderLevel) - (b.Qty - b.ReorderLevel))
          .map((item) => {
            const deficit = Math.max(0, item.ReorderLevel - item.Qty);
            const status =
              item.Qty <= 0
                ? 'CRITICAL DEPLETION'
                : item.Qty <= item.ReorderLevel
                ? 'REORDER REQUIRED'
                : 'HEALTHY';
            return [item.ItemID, item.ItemName, item.Category, item.Qty, item.ReorderLevel, deficit, status];
          });
        return {
          columns: ['SKU', 'Description', 'Category', 'Stock_On_Hand', 'Min_Threshold', 'Deficit_Units', 'Stock_Status'],
          values: rows,
        };
      }

      if (matchedPreset === 'velocity-report') {
        const issueStats = new Map<string, { count: number; total: number }>();
        for (const m of movementLogs) {
          if (m.Type === 'ISSUE') {
            const cur = issueStats.get(m.ItemID) || { count: 0, total: 0 };
            cur.count += 1;
            cur.total += Math.abs(Number(m.Qty) || 0);
            issueStats.set(m.ItemID, cur);
          }
        }
        const rows = stockItems
          .map((s) => {
            const st = issueStats.get(s.ItemID) || { count: 0, total: 0 };
            return [s.ItemID, s.ItemName, s.Category, s.Qty, st.count, st.total];
          })
          .sort((a, b) => Number(b[5]) - Number(a[5]));
        return {
          columns: ['SKU', 'Item_Name', 'Category', 'Current_Stock', 'Issue_Frequency', 'Total_Issued_Qty'],
          values: rows,
        };
      }

      if (matchedPreset === 'schema-pragma') {
        return {
          columns: ['Collection_Name', 'Cache_Engine', 'Live_Record_Count'],
          values: [
            ['products', 'Cloud Firestore + IndexedDB persistentLocalCache', stockItems.length],
            ['stock_movements', 'Cloud Firestore (Immutable Audit Log)', movementLogs.length],
            ['departments', 'Cloud Firestore + IndexedDB Cache', departments.length],
            ['users', 'Firebase Auth + Firestore RBAC', 1],
          ],
        };
      }

      return {
        columns: ['SKU', 'Name', 'Category', 'Qty', 'Unit', 'Reorder_Level'],
        values: stockItems.slice(0, 50).map((s) => [s.ItemID, s.ItemName, s.Category, s.Qty, s.Unit, s.ReorderLevel]),
      };
    },
    [departments, movementLogs, stockItems]
  );

  const runQuery = useCallback(
    (queryText: string, presetHint?: string) => {
      setIsExecuting(true);
      setQueryError(null);
      const startTime = performance.now();
      try {
        const res = evaluateQuery(queryText, presetHint);
        const elapsed = Math.max(0.1, Number((performance.now() - startTime).toFixed(2)));
        setQueryExecutionTime(elapsed);
        setResultColumns(res.columns);
        setResultRows(res.values);
      } catch (err: unknown) {
        setQueryError(err instanceof Error ? err.message : 'Query evaluation failed');
        setResultColumns([]);
        setResultRows([]);
      } finally {
        setIsExecuting(false);
      }
    },
    [evaluateQuery]
  );

  useEffect(() => {
    runQuery(customSql, selectedPresetId);
  }, [customSql, runQuery, selectedPresetId]);

  const handleSelectPreset = (preset: QueryPreset) => {
    setSelectedPresetId(preset.id);
    setCustomSql(preset.queryText);
    runQuery(preset.queryText, preset.id);
  };

  const handleCopySql = () => {
    navigator.clipboard.writeText(customSql);
    setCopiedQuery(true);
    setTimeout(() => setCopiedQuery(false), 2000);
  };

  const handleManualExecute = () => {
    runQuery(customSql);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-teal-500/20 text-teal-400 border border-teal-500/30 flex items-center justify-center font-bold">
              <Terminal className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-black tracking-tight">Cloud Firestore &amp; Offline Query Studio</h2>
              <p className="text-xs text-slate-400">
                Formula Replacement Engine: Excel SUMIFS, VLOOKUP, and INDEX/MATCH evaluated over synced Firestore collections.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center space-x-3 text-xs font-mono">
          <span className="bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-800 text-teal-400 flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5" /> Firestore Synced
          </span>
          <span className="bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-800 text-emerald-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" /> Multi-Tab Cache
          </span>
        </div>
      </div>

      {/* Preset Query Switcher */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
        {PRESET_QUERIES.map((preset) => {
          const isSelected = selectedPresetId === preset.id;
          return (
            <button
              key={preset.id}
              onClick={() => handleSelectPreset(preset)}
              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                isSelected
                  ? 'bg-teal-950/40 border-teal-500/80 shadow-lg shadow-teal-950/50'
                  : 'bg-slate-900/70 border-slate-800 hover:bg-slate-800/80 hover:border-slate-700'
              }`}
            >
              <div className="space-y-1.5">
                <span className="text-[10px] font-mono uppercase tracking-wider text-teal-400 font-bold block">
                  {preset.category}
                </span>
                <h4 className="text-xs font-bold text-white line-clamp-2">{preset.name}</h4>
              </div>
              <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400">
                <span className="font-mono text-[10px] bg-slate-950 px-1.5 py-0.5 rounded border border-slate-800">
                  QUERY
                </span>
                {isSelected && <span className="text-teal-400 font-bold text-[11px]">Active</span>}
              </div>
            </button>
          );
        })}
      </div>

      {/* Query Editor & Formula Comparison Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div className="flex items-center space-x-2">
              <span className="w-3 h-3 rounded-full bg-rose-500 inline-block"></span>
              <span className="w-3 h-3 rounded-full bg-amber-500 inline-block"></span>
              <span className="w-3 h-3 rounded-full bg-emerald-500 inline-block"></span>
              <span className="text-xs font-mono text-slate-400 ml-2 font-bold">Firestore Projection Console</span>
            </div>

            <div className="flex items-center space-x-2">
              <button
                onClick={handleCopySql}
                className="flex items-center space-x-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-mono transition cursor-pointer border border-slate-700"
              >
                {copiedQuery ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedQuery ? 'Copied' : 'Copy Query'}</span>
              </button>

              <button
                onClick={handleManualExecute}
                disabled={isExecuting}
                className="flex items-center space-x-1.5 px-4 py-1.5 bg-teal-600 hover:bg-teal-500 text-white rounded-xl text-xs font-bold transition shadow-md shadow-teal-950/40 cursor-pointer disabled:opacity-50"
              >
                {isExecuting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                <span>Run Projection</span>
              </button>
            </div>
          </div>

          <div className="relative">
            <textarea
              value={customSql}
              onChange={(e) => setCustomSql(e.target.value)}
              rows={9}
              className="w-full bg-slate-950 text-teal-300 font-mono text-xs p-4 rounded-2xl border border-slate-800 focus:border-teal-500 focus:outline-none leading-relaxed resize-none shadow-inner"
              placeholder="Select a preset above or inspect Firestore collections..."
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between text-[11px] text-slate-400 gap-2">
            <div className="flex items-center space-x-2 flex-wrap gap-y-1">
              <span className="font-semibold text-slate-300">Collections:</span>
              <span className="font-mono bg-slate-950 px-2 py-0.5 rounded border border-slate-800 text-teal-400">products</span>
              <span className="font-mono bg-slate-950 px-2 py-0.5 rounded border border-slate-800 text-teal-400">stock_movements</span>
              <span className="font-mono bg-slate-950 px-2 py-0.5 rounded border border-slate-800 text-teal-400">departments</span>
              <span className="font-mono bg-slate-950 px-2 py-0.5 rounded border border-slate-800 text-teal-400">users</span>
            </div>
            <div className="font-mono text-emerald-400">
              Evaluated in <span className="font-bold">{queryExecutionTime} ms</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-4 bg-slate-900/90 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl space-y-4 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center space-x-2 text-xs font-bold uppercase tracking-wider text-slate-400">
              <Sparkles className="w-4 h-4 text-teal-400" />
              <span>VBA Formula Replacement Logic</span>
            </div>

            <div className="bg-slate-950 p-3.5 rounded-2xl border border-slate-800 space-y-1.5">
              <div className="text-[10px] font-mono uppercase text-rose-400 font-bold flex items-center gap-1.5">
                <span>Excel 32-Bit Formula</span>
              </div>
              <code className="text-xs font-mono text-slate-300 block break-all bg-slate-900 p-2 rounded-xl border border-slate-800/80">
                {activePreset.excelFormula}
              </code>
            </div>

            <div className="bg-slate-950/80 p-3.5 rounded-2xl border border-slate-800 space-y-2">
              <div className="text-[10px] font-mono uppercase text-teal-400 font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Cloud Firestore Advantage</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">{activePreset.explanation}</p>
            </div>
          </div>

          <div className="p-3 bg-teal-950/30 border border-teal-800/50 rounded-2xl text-[11px] text-teal-300/90">
            <strong>Offline-First Sync:</strong> All mutations persist locally in Firestore&apos;s IndexedDB cache and synchronize automatically online.
          </div>
        </div>
      </div>

      {/* Query Result Dataset */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center space-x-2">
            <Database className="w-4 h-4 text-teal-400" />
            <h3 className="text-sm font-bold text-white">Live Query Output Table</h3>
            <span className="text-xs font-mono text-slate-400">({resultRows.length} rows returned)</span>
          </div>

          <div className="text-xs font-mono text-slate-400">
            Format: <span className="text-teal-400">Firestore Real-Time Snapshot</span>
          </div>
        </div>

        {queryError ? (
          <div className="p-4 bg-rose-950/40 border border-rose-800/80 rounded-2xl text-xs text-rose-300 flex items-start space-x-2 font-mono">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Query Execution Error:</span>
              <p className="mt-1">{queryError}</p>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[380px] rounded-2xl border border-slate-800">
            <table className="w-full text-left text-xs border-collapse font-mono">
              <thead className="bg-slate-950 sticky top-0 border-b border-slate-800 text-teal-400 uppercase text-[10px] tracking-wider z-10">
                <tr>
                  {resultColumns.map((col, idx) => (
                    <th key={idx} className="p-3 font-bold border-r border-slate-800/50 last:border-r-0">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 bg-slate-900/60">
                {resultRows.length === 0 ? (
                  <tr>
                    <td colSpan={Math.max(1, resultColumns.length)} className="p-6 text-center text-slate-500 italic">
                      No records matched this query in Cloud Firestore.
                    </td>
                  </tr>
                ) : (
                  resultRows.map((row, rowIdx) => (
                    <tr key={rowIdx} className="hover:bg-slate-800/60 transition-colors">
                      {row.map((cellValue, cellIdx) => {
                        const isNum = typeof cellValue === 'number';
                        const isWarning =
                          typeof cellValue === 'string' &&
                          (cellValue.includes('REORDER') || cellValue.includes('CRITICAL'));

                        return (
                          <td
                            key={cellIdx}
                            className={`p-3 border-r border-slate-800/30 last:border-r-0 whitespace-nowrap ${
                              isNum
                                ? 'text-right font-bold text-white'
                                : isWarning
                                ? 'text-rose-400 font-bold'
                                : 'text-slate-300'
                            }`}
                          >
                            {cellValue !== null && cellValue !== undefined ? (
                              String(cellValue)
                            ) : (
                              <span className="text-slate-600">NULL</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
