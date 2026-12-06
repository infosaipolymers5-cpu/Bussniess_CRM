import { useState, type ChangeEvent } from 'react';
import { Dialog, Button } from '@/components/ui';
import type { Product } from '@/lib/database.types';
import {
  analyzeProductCsv,
  extractValidProductsForImport,
  isCsvFileName,
  SAMPLE_PRODUCT_CSV,
  type ProductCsvAnalysis,
} from './api/productCsvAnalyzer';
import { bulkCreateProducts } from './api/productService';

interface ProductCsvImportDialogProps {
  open: boolean;
  onClose: () => void;
  businessId: string;
  existingProducts: Product[];
  onImported: () => void;
}

export function ProductCsvImportDialog({
  open,
  onClose,
  businessId,
  existingProducts,
  onImported,
}: ProductCsvImportDialogProps) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<ProductCsvAnalysis | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const resetState = () => {
    setFileName(null);
    setAnalysis(null);
    setFileError(null);
    setImporting(false);
  };

  const handleClose = () => {
    resetState();
    onClose();
  };

  const handleDownloadSample = () => {
    const blob = new Blob([SAMPLE_PRODUCT_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'rushi-products-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setFileError(null);
    setAnalysis(null);
    if (!file) return;

    if (!isCsvFileName(file.name, file.type)) {
      setFileName(file.name);
      setFileError('Only CSV (.csv) files are allowed. Please select a valid .csv file.');
      return;
    }

    setFileName(file.name);
    try {
      const text = await file.text();
      const result = analyzeProductCsv(text, existingProducts);
      if (result.headerError) {
        setFileError(result.headerError);
        return;
      }
      setAnalysis(result);
    } catch {
      setFileError('Unable to read the selected CSV file.');
    }
  };

  const handleConfirmImport = async () => {
    if (!analysis || importing) return;
    const validItems = extractValidProductsForImport(analysis);
    if (validItems.length === 0) return;

    setImporting(true);
    setFileError(null);
    try {
      const { error } = await bulkCreateProducts(businessId, validItems);
      if (error) {
        setFileError(error);
        return;
      }
      onImported();
      handleClose();
    } finally {
      setImporting(false);
    }
  };

  return (
    <Dialog open={open} onClose={handleClose} title="Import Products from CSV (CSV Only)">
      <div className="space-y-4">
        <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-xs text-slate-600">
            <p className="font-semibold text-slate-800">
              Upload a <code>.csv</code> file with columns:{' '}
              <code>name, code, unit, price_rupees, is_active</code>
            </p>
            <p className="mt-0.5 text-slate-500">
              Allowed units: <code>bag</code>, <code>kg</code>, <code>quintal</code>,{' '}
              <code>unit</code>, <code>other</code>. Non-CSV files are rejected.
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleDownloadSample}
          >
            ⬇ Sample CSV
          </Button>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700">
            Select CSV File (.csv only)
          </label>
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => void handleFileChange(e)}
            className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-700 file:mr-4 file:rounded-md file:border-0 file:bg-emerald-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-emerald-700 hover:file:bg-emerald-100"
          />
          {fileName && (
            <p className="mt-1 text-xs text-slate-500">Selected: {fileName}</p>
          )}
        </div>

        {fileError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {fileError}
          </div>
        )}

        {analysis && (
          <div className="space-y-4">
            {/* Data Analysis Summary */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <div className="rounded-lg border border-slate-200 bg-white p-2.5 text-center">
                <div className="text-[11px] font-medium text-slate-500">Total Rows</div>
                <div className="text-lg font-bold text-slate-900">
                  {analysis.totalRows}
                </div>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-center">
                <div className="text-[11px] font-medium text-emerald-700">
                  Ready (New)
                </div>
                <div className="text-lg font-bold text-emerald-900">
                  {analysis.validNewCount}
                </div>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-center">
                <div className="text-[11px] font-medium text-amber-700">
                  Already Exists
                </div>
                <div className="text-lg font-bold text-amber-900">
                  {analysis.existingMatchCount}
                </div>
              </div>
              <div className="rounded-lg border border-orange-200 bg-orange-50 p-2.5 text-center">
                <div className="text-[11px] font-medium text-orange-700">
                  CSV Duplicates
                </div>
                <div className="text-lg font-bold text-orange-900">
                  {analysis.duplicateInCsvCount}
                </div>
              </div>
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-center">
                <div className="text-[11px] font-medium text-rose-700">Errors</div>
                <div className="text-lg font-bold text-rose-900">
                  {analysis.invalidCount}
                </div>
              </div>
            </div>

            {analysis.validNewCount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/50 px-3 py-2 text-xs text-emerald-900">
                <span>
                  <strong>Price Analysis:</strong> Avg ₹{analysis.averagePriceRupees} ·
                  Min ₹{analysis.minPriceRupees} · Max ₹{analysis.maxPriceRupees}
                </span>
                <span>
                  <strong>Units:</strong>{' '}
                  {Object.entries(analysis.unitBreakdown)
                    .map(([u, count]) => `${count} ${u}`)
                    .join(' · ')}
                </span>
              </div>
            )}

            {/* Preview Table */}
            <div className="max-h-60 overflow-y-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs text-slate-600">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Row</th>
                    <th className="px-3 py-2">Name</th>
                    <th className="px-3 py-2">Unit</th>
                    <th className="px-3 py-2 text-right">Price (₹)</th>
                    <th className="px-3 py-2">Analysis Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {analysis.rows.slice(0, 100).map((row) => (
                    <tr key={row.rowNumber}>
                      <td className="px-3 py-2 font-mono text-slate-400">
                        {row.rowNumber}
                      </td>
                      <td className="px-3 py-2 font-medium text-slate-900">
                        {row.name}
                        {row.code ? (
                          <span className="ml-1.5 text-[10px] text-slate-400">
                            ({row.code})
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2 uppercase">{row.unit}</td>
                      <td className="px-3 py-2 text-right font-mono">
                        ₹{row.defaultPriceRupees}
                      </td>
                      <td className="px-3 py-2">
                        {row.status === 'new' ? (
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-800">
                            New · Ready
                          </span>
                        ) : row.status === 'exists' ? (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">
                            Skipped · Exists
                          </span>
                        ) : row.status === 'duplicate_in_csv' ? (
                          <span className="rounded bg-orange-100 px-1.5 py-0.5 font-semibold text-orange-800">
                            Skipped · Duplicate
                          </span>
                        ) : (
                          <span className="rounded bg-rose-100 px-1.5 py-0.5 font-semibold text-rose-800">
                            Error: {row.reason}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
          <Button type="button" variant="secondary" onClick={handleClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            loading={importing}
            disabled={!analysis || analysis.validNewCount === 0}
            onClick={() => void handleConfirmImport()}
          >
            Import {analysis?.validNewCount ?? 0} New Products
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export default ProductCsvImportDialog;
