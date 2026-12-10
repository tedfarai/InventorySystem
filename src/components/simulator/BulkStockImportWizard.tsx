import React, { useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Loader2, Upload, X } from 'lucide-react';
import type { StockItem } from '../../types';
import { validateStockCsv, type StockImportValidationResult } from '../../utils/stockImport';
import { DraggableResizableModal } from '../common/DraggableResizableModal';

interface BulkStockImportWizardProps {
  existingItems: StockItem[];
  onImport: (items: StockItem[]) => Promise<void>;
  onClose: () => void;
}

const REQUIRED_COLUMNS = 'ItemID, ItemName, Category, Qty, ReorderLevel, Unit';

export const BulkStockImportWizard: React.FC<BulkStockImportWizardProps> = ({
  existingItems,
  onImport,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileReadId = useRef(0);
  const [fileName, setFileName] = useState('');
  const [validation, setValidation] = useState<StockImportValidationResult | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [commitError, setCommitError] = useState<string | null>(null);
  const [isReading, setIsReading] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

  const handleFile = async (file?: File) => {
    if (!file) return;
    const readId = ++fileReadId.current;
    setFileName(file.name);
    setValidation(null);
    setCommitError(null);
    setParseError(null);
    setIsReading(true);
    try {
      const result = validateStockCsv(await file.text(), existingItems);
      if (readId !== fileReadId.current) return;
      setValidation(result);
      setParseError(result.errors.length > 0 ? result.errors.join(' ') : null);
    } catch (error) {
      if (readId !== fileReadId.current) return;
      setValidation(null);
      setParseError(error instanceof Error ? error.message : 'Unable to read the selected CSV file.');
    } finally {
      if (readId === fileReadId.current) setIsReading(false);
    }
  };

  const invalidRows = validation?.rows.filter((row) => row.errors.length > 0) ?? [];
  const canCommit = !isReading && Boolean(validation?.items.length) && invalidRows.length === 0 && !parseError;
  const csvValue = (row: StockImportValidationResult['rows'][number], header: string) => {
    const columnIndex = validation?.headers.indexOf(header) ?? -1;
    return columnIndex >= 0 ? row.values[columnIndex] || '—' : '—';
  };

  const handleCommit = async () => {
    if (!validation || !canCommit || isImporting) return;
    setIsImporting(true);
    setCommitError(null);
    try {
      await onImport(validation.items);
      onClose();
    } catch (error) {
      setCommitError(error instanceof Error ? error.message : 'The import could not be committed.');
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <DraggableResizableModal
      onClose={isImporting ? () => {} : onClose}
      modalId="bulk-stock-import-wizard"
      className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-4xl max-h-[88vh] overflow-hidden flex flex-col"
    >
      <div
        data-drag-handle="true"
        className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between border-b border-slate-800 cursor-grab active:cursor-grabbing select-none"
      >
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-teal-500/15 text-teal-300">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-bold text-sm">Bulk Stock Import</h2>
            <p className="text-[11px] text-slate-300">Upload, validate, then commit to the Cloud Firestore products collection.</p>
          </div>
        </div>
        <button type="button" onClick={onClose} disabled={isImporting} aria-label="Close stock import" className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-50">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="min-h-0 overflow-y-auto p-5 space-y-4">
        <div className="grid gap-3 sm:grid-cols-3 text-xs">
          {['1. Select CSV', '2. Review validation', '3. Commit all valid rows'].map((step, index) => (
            <div key={step} className={`rounded-xl border px-3 py-2 font-semibold ${index === 0 ? 'border-teal-300 bg-teal-50 text-teal-800 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-200' : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'}`}>
              {step}
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div>
            <h3 className="text-xs font-bold text-slate-900 dark:text-white">CSV structure</h3>
            <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
              Required columns: <code className="font-mono text-teal-700 dark:text-teal-300">{REQUIRED_COLUMNS}</code>. Optional columns: UnitPrice, Currency, SupplierName, LastReceivedDate, Description.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              aria-label="Choose stock CSV file"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                void handleFile(file);
              }}
            />
            <button type="button" onClick={() => fileInputRef.current?.click()} disabled={isReading || isImporting} className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-500 disabled:cursor-not-allowed disabled:opacity-50">
              <Upload className="h-4 w-4" />
              {isReading ? 'Reading CSV…' : 'Choose CSV file'}
            </button>
            <span className="text-xs text-slate-600 dark:text-slate-300">{fileName || 'No file selected'}</span>
          </div>
        </div>

        {parseError && (
          <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{parseError}</span>
          </div>
        )}

        {isReading && (
          <p role="status" className="rounded-lg border border-teal-200 bg-teal-50 p-3 text-xs text-teal-800 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-200">
            Reading and validating {fileName}…
          </p>
        )}

        {validation && !isReading && (
          <section aria-label="CSV validation results" className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 font-bold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" /> {validation.items.length} ready
              </span>
              <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-bold ${invalidRows.length ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'}`}>
                <AlertTriangle className="h-3.5 w-3.5" /> {invalidRows.length} invalid
              </span>
              <span className="text-slate-600 dark:text-slate-300">No database writes occur until commit.</span>
            </div>

            {validation.rows.length > 0 ? (
              <div className="max-h-64 overflow-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full min-w-[720px] text-left text-[11px]">
                  <thead className="sticky top-0 bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <tr>
                      <th className="px-3 py-2">CSV row</th>
                      <th className="px-3 py-2">ItemID</th>
                      <th className="px-3 py-2">Item name</th>
                      <th className="px-3 py-2">Category</th>
                      <th className="px-3 py-2">Qty</th>
                      <th className="px-3 py-2">Validation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {validation.rows.map((row) => (
                      <tr key={row.lineNumber} className={row.errors.length ? 'bg-rose-50/70 dark:bg-rose-950/20' : ''}>
                        <td className="px-3 py-2 font-mono">{row.lineNumber}</td>
                        <td className="px-3 py-2 font-mono">{row.item?.ItemID || csvValue(row, 'itemid')}</td>
                        <td className="px-3 py-2">{row.item?.ItemName || csvValue(row, 'itemname')}</td>
                        <td className="px-3 py-2">{row.item?.Category || csvValue(row, 'category')}</td>
                        <td className="px-3 py-2 tabular-nums">{row.item?.Qty ?? csvValue(row, 'qty')}</td>
                        <td className="px-3 py-2">
                          {row.errors.length ? <span className="text-rose-700 dark:text-rose-300">{row.errors.join(' ')}</span> : <span className="text-emerald-700 dark:text-emerald-300">Ready</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : !parseError && (
              <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                The header is valid, but the file contains no stock rows to import.
              </p>
            )}
          </section>
        )}

        {commitError && <p role="alert" className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">{commitError}</p>}
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-950">
        <button type="button" onClick={onClose} disabled={isImporting} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-white disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
          Cancel
        </button>
        <button type="button" onClick={() => void handleCommit()} disabled={!canCommit || isImporting} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50">
          {isImporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
          {isImporting ? 'Committing…' : `Commit ${validation?.items.length ?? 0} items`}
        </button>
      </div>
    </DraggableResizableModal>
  );
};
