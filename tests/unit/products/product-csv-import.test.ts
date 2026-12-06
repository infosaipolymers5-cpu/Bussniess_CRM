import { describe, it, expect } from 'vitest';
import {
  analyzeProductCsv,
  extractValidProductsForImport,
  isCsvFileName,
  SAMPLE_PRODUCT_CSV,
} from '@/features/products/api/productCsvAnalyzer';
import type { Product } from '@/lib/database.types';

const EXISTING_PRODUCTS: Product[] = [
  {
    id: 'prod-1',
    business_id: 'biz-1',
    name: 'Cattle Feed Gold 50kg',
    code: 'CFG50',
    unit: 'bag',
    default_price_paise: 125000,
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
];

describe('Product CSV-Only Validation & Data Analyzer', () => {
  it('allows only .csv files and rejects non-CSV files', () => {
    expect(isCsvFileName('products.csv', 'text/csv')).toBe(true);
    expect(isCsvFileName('products.CSV', '')).toBe(true);
    expect(
      isCsvFileName(
        'products.xlsx',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      ),
    ).toBe(false);
    expect(isCsvFileName('products.json', 'application/json')).toBe(false);
    expect(isCsvFileName('products.pdf', 'application/pdf')).toBe(false);
  });

  it('analyzes valid rows, existing matches, in-CSV duplicates, and invalid rows', () => {
    const csv = [
      'name,code,unit,price_rupees,is_active',
      'Cattle Feed Gold 50kg,CFG50,bag,1250,true', // exists
      'Bypass Protein Pellets,BPP50,bag,1400,true', // new
      'Mineral Mixture,MIN01,kg,200,true', // new
      'Mineral Mixture,MIN01,kg,200,true', // duplicate_in_csv
      ',BAD01,bag,500,true', // invalid: empty name
      'Bad Unit Feed,BUF01,ton,500,true', // invalid: bad unit
      'Bad Price Feed,BPF01,bag,-10,true', // invalid: negative price
    ].join('\n');

    const analysis = analyzeProductCsv(csv, EXISTING_PRODUCTS);
    expect(analysis.headerError).toBeNull();
    expect(analysis.totalRows).toBe(7);
    expect(analysis.validNewCount).toBe(2);
    expect(analysis.existingMatchCount).toBe(1);
    expect(analysis.duplicateInCsvCount).toBe(1);
    expect(analysis.invalidCount).toBe(3);

    expect(analysis.unitBreakdown).toEqual({ bag: 1, kg: 1 });
    expect(analysis.minPriceRupees).toBe(200);
    expect(analysis.maxPriceRupees).toBe(1400);
    expect(analysis.averagePriceRupees).toBe(800);

    const ready = extractValidProductsForImport(analysis);
    expect(ready).toHaveLength(2);
    expect(ready[0]?.name).toBe('Bypass Protein Pellets');
    expect(ready[1]?.unit).toBe('kg');
  });

  it('analyzes the sample CSV template cleanly', () => {
    const analysis = analyzeProductCsv(SAMPLE_PRODUCT_CSV, []);
    expect(analysis.headerError).toBeNull();
    expect(analysis.validNewCount).toBe(4);
    expect(analysis.invalidCount).toBe(0);
  });
});
