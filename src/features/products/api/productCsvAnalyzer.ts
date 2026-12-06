/**
 * Product CSV Parser & Data Analyzer
 *
 * Parses CSV-only uploads, validates each row, detects in-CSV and existing-catalogue
 * duplicates, and computes summary analytics before integrating into the database.
 */

import type { Product, ProductUnit } from '@/lib/database.types';
import type { ProductFormData } from '@/lib/validation';

const VALID_UNITS: readonly ProductUnit[] = ['bag', 'kg', 'quintal', 'unit', 'other'];

export type CsvRowStatus = 'new' | 'exists' | 'duplicate_in_csv' | 'invalid';

export interface AnalyzedProductRow {
  rowNumber: number;
  name: string;
  code: string;
  unit: ProductUnit;
  defaultPriceRupees: number;
  isActive: boolean;
  status: CsvRowStatus;
  reason?: string;
}

export interface ProductCsvAnalysis {
  totalRows: number;
  validNewCount: number;
  existingMatchCount: number;
  duplicateInCsvCount: number;
  invalidCount: number;
  unitBreakdown: Record<string, number>;
  minPriceRupees: number;
  maxPriceRupees: number;
  averagePriceRupees: number;
  rows: AnalyzedProductRow[];
  headerError: string | null;
}

export const SAMPLE_PRODUCT_CSV = [
  'name,code,unit,price_rupees,is_active',
  'Cattle Feed Gold 50kg,CFG50,bag,1250,true',
  'Bypass Protein Pellets 50kg,BPP50,bag,1420,true',
  'Mineral Mixture,MIN01,kg,180,true',
  'Cottonseed Cake,CSC100,quintal,3600,true',
].join('\n');

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export function isCsvFileName(fileName: string, mimeType?: string): boolean {
  const lower = fileName.toLowerCase().trim();
  if (!lower.endsWith('.csv')) return false;
  if (
    mimeType &&
    mimeType !== '' &&
    !['text/csv', 'application/csv', 'application/vnd.ms-excel', 'text/plain'].includes(
      mimeType.toLowerCase(),
    )
  ) {
    return false;
  }
  return true;
}

export function analyzeProductCsv(
  csvText: string,
  existingProducts: Product[],
): ProductCsvAnalysis {
  const cleanText = csvText.replace(/^\uFEFF/, '').trim();
  const lines = cleanText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const emptyAnalysis = (headerError: string | null): ProductCsvAnalysis => ({
    totalRows: 0,
    validNewCount: 0,
    existingMatchCount: 0,
    duplicateInCsvCount: 0,
    invalidCount: 0,
    unitBreakdown: {},
    minPriceRupees: 0,
    maxPriceRupees: 0,
    averagePriceRupees: 0,
    rows: [],
    headerError,
  });

  if (lines.length < 2) {
    return emptyAnalysis(
      'CSV file must include a header row and at least one product data row.',
    );
  }

  const headers = splitCsvLine(lines[0]!).map((h) =>
    h.toLowerCase().replace(/\s+/g, '_'),
  );
  const nameIdx = headers.findIndex((h) =>
    ['name', 'product_name', 'item_name'].includes(h),
  );
  const codeIdx = headers.findIndex((h) => ['code', 'sku', 'product_code'].includes(h));
  const unitIdx = headers.findIndex((h) => ['unit', 'uom', 'bag_or_weight'].includes(h));
  const priceIdx = headers.findIndex((h) =>
    ['price_rupees', 'price', 'rate', 'default_price_rupees', 'default_price'].includes(
      h,
    ),
  );
  const activeIdx = headers.findIndex((h) =>
    ['is_active', 'active', 'status'].includes(h),
  );

  if (nameIdx === -1 || priceIdx === -1) {
    return emptyAnalysis(
      'Missing required CSV columns. Expected at least "name" and "price_rupees" (or "price").',
    );
  }

  const existingNames = new Set(existingProducts.map((p) => p.name.trim().toLowerCase()));
  const existingCodes = new Set(
    existingProducts
      .map((p) => p.code?.trim().toLowerCase())
      .filter((c): c is string => Boolean(c)),
  );

  const seenCsvNames = new Set<string>();
  const seenCsvCodes = new Set<string>();

  const rows: AnalyzedProductRow[] = [];
  const unitBreakdown: Record<string, number> = {};
  let validNewCount = 0;
  let existingMatchCount = 0;
  let duplicateInCsvCount = 0;
  let invalidCount = 0;
  let priceSum = 0;
  let validPriceCount = 0;
  let minPriceRupees = Number.POSITIVE_INFINITY;
  let maxPriceRupees = 0;

  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i]!);
    const rawName = (cells[nameIdx] ?? '').trim();
    const rawCode = codeIdx >= 0 ? (cells[codeIdx] ?? '').trim() : '';
    const rawUnit = unitIdx >= 0 ? (cells[unitIdx] ?? '').trim().toLowerCase() : 'bag';
    const rawPrice = (cells[priceIdx] ?? '').trim();
    const rawActive =
      activeIdx >= 0 ? (cells[activeIdx] ?? '').trim().toLowerCase() : 'true';

    const parsedPrice = Number(rawPrice.replace(/[₹,\s]/g, ''));
    const unitCandidate = (rawUnit || 'bag') as ProductUnit;
    const isUnitValid = VALID_UNITS.includes(unitCandidate);
    const isActive = !['false', '0', 'no', 'inactive'].includes(rawActive);

    if (!rawName) {
      invalidCount++;
      rows.push({
        rowNumber: i + 1,
        name: '(Empty)',
        code: rawCode,
        unit: isUnitValid ? unitCandidate : 'bag',
        defaultPriceRupees: Number.isFinite(parsedPrice) ? parsedPrice : 0,
        isActive,
        status: 'invalid',
        reason: 'Product name is required',
      });
      continue;
    }

    if (!isUnitValid) {
      invalidCount++;
      rows.push({
        rowNumber: i + 1,
        name: rawName,
        code: rawCode,
        unit: 'bag',
        defaultPriceRupees: Number.isFinite(parsedPrice) ? parsedPrice : 0,
        isActive,
        status: 'invalid',
        reason: `Invalid unit "${rawUnit}". Allowed: bag, kg, quintal, unit, other`,
      });
      continue;
    }

    if (!rawPrice || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
      invalidCount++;
      rows.push({
        rowNumber: i + 1,
        name: rawName,
        code: rawCode,
        unit: unitCandidate,
        defaultPriceRupees: 0,
        isActive,
        status: 'invalid',
        reason: `Invalid price "${rawPrice}"`,
      });
      continue;
    }

    const normName = rawName.toLowerCase();
    const normCode = rawCode.toLowerCase();

    if (seenCsvNames.has(normName) || (normCode && seenCsvCodes.has(normCode))) {
      duplicateInCsvCount++;
      rows.push({
        rowNumber: i + 1,
        name: rawName,
        code: rawCode,
        unit: unitCandidate,
        defaultPriceRupees: parsedPrice,
        isActive,
        status: 'duplicate_in_csv',
        reason: 'Duplicate product name or code in CSV',
      });
      continue;
    }

    seenCsvNames.add(normName);
    if (normCode) seenCsvCodes.add(normCode);

    if (existingNames.has(normName) || (normCode && existingCodes.has(normCode))) {
      existingMatchCount++;
      rows.push({
        rowNumber: i + 1,
        name: rawName,
        code: rawCode,
        unit: unitCandidate,
        defaultPriceRupees: parsedPrice,
        isActive,
        status: 'exists',
        reason: 'Already exists in product catalogue',
      });
      continue;
    }

    validNewCount++;
    unitBreakdown[unitCandidate] = (unitBreakdown[unitCandidate] ?? 0) + 1;
    priceSum += parsedPrice;
    validPriceCount++;
    if (parsedPrice < minPriceRupees) minPriceRupees = parsedPrice;
    if (parsedPrice > maxPriceRupees) maxPriceRupees = parsedPrice;

    rows.push({
      rowNumber: i + 1,
      name: rawName,
      code: rawCode,
      unit: unitCandidate,
      defaultPriceRupees: parsedPrice,
      isActive,
      status: 'new',
    });
  }

  return {
    totalRows: rows.length,
    validNewCount,
    existingMatchCount,
    duplicateInCsvCount,
    invalidCount,
    unitBreakdown,
    minPriceRupees: validPriceCount > 0 ? minPriceRupees : 0,
    maxPriceRupees: validPriceCount > 0 ? maxPriceRupees : 0,
    averagePriceRupees:
      validPriceCount > 0 ? Math.round((priceSum / validPriceCount) * 100) / 100 : 0,
    rows,
    headerError: null,
  };
}

export function extractValidProductsForImport(
  analysis: ProductCsvAnalysis,
): ProductFormData[] {
  return analysis.rows
    .filter((r) => r.status === 'new')
    .map((r) => ({
      name: r.name,
      code: r.code || undefined,
      unit: r.unit,
      defaultPriceRupees: r.defaultPriceRupees,
      isActive: r.isActive,
    }));
}
