import type { CurrencyCode, ItemCategory, StockItem } from '../types';

export interface StockImportValidationRow {
  lineNumber: number;
  item: StockItem | null;
  values: string[];
  errors: string[];
}

export interface StockImportValidationResult {
  headers: string[];
  rows: StockImportValidationRow[];
  items: StockItem[];
  errors: string[];
}

const REQUIRED_HEADERS = ['itemid', 'itemname', 'category', 'qty', 'reorderlevel', 'unit'];
const ALLOWED_HEADERS = new Set([
  ...REQUIRED_HEADERS,
  'unitprice',
  'currency',
  'suppliername',
  'lastreceiveddate',
  'description',
]);
const CATEGORIES: ItemCategory[] = ['Stationery', 'Cleaning', 'General'];
const CURRENCIES: CurrencyCode[] = ['USD', 'ZWG'];

function parseCsvRows(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  let closedQuote = false;

  for (let index = 0; index < csv.length; index += 1) {
    const character = csv[index];

    if (inQuotes) {
      if (character === '"') {
        if (csv[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          inQuotes = false;
          closedQuote = true;
        }
      } else {
        cell += character;
      }
      continue;
    }

    if (character === ',' ) {
      row.push(cell);
      cell = '';
      closedQuote = false;
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && csv[index + 1] === '\n') index += 1;
      row.push(cell);
      if (row.some((value) => value.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
      closedQuote = false;
    } else if (character === '"') {
      if (cell.trim() !== '' || closedQuote) {
        throw new Error(`Unexpected quote in CSV near row ${rows.length + 1}.`);
      }
      cell = '';
      inQuotes = true;
    } else {
      if (closedQuote && character.trim() !== '') {
        throw new Error(`Unexpected text after a quoted CSV value near row ${rows.length + 1}.`);
      }
      cell += character;
    }
  }

  if (inQuotes) throw new Error('CSV contains an unclosed quoted value.');
  row.push(cell);
  if (row.some((value) => value.trim() !== '')) rows.push(row);
  return rows;
}

function normalizeHeader(header: string): string {
  return header.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function readNonNegativeNumber(value: string, label: string, errors: string[]): number | null {
  const parsed = Number(value.trim());
  if (!value.trim() || !Number.isFinite(parsed) || parsed < 0) {
    errors.push(`${label} must be a non-negative number.`);
    return null;
  }
  return parsed;
}

export function validateStockCsv(
  csv: string,
  existingItems: StockItem[] = []
): StockImportValidationResult {
  let csvRows: string[][];
  try {
    csvRows = parseCsvRows(csv.replace(/^\uFEFF/, ''));
  } catch (error) {
    return {
      headers: [],
      rows: [],
      items: [],
      errors: [error instanceof Error ? error.message : 'Unable to parse CSV.'],
    };
  }

  if (csvRows.length === 0) {
    return { headers: [], rows: [], items: [], errors: ['The CSV file is empty.'] };
  }

  const headers = csvRows[0].map(normalizeHeader);
  const headerErrors: string[] = [];
  const duplicateHeaders = headers.filter((header, index) => headers.indexOf(header) !== index);
  if (duplicateHeaders.length > 0) {
    headerErrors.push(`Duplicate CSV column: ${duplicateHeaders[0]}.`);
  }
  const missingHeaders = REQUIRED_HEADERS.filter((header) => !headers.includes(header));
  if (missingHeaders.length > 0) {
    headerErrors.push(`Missing required columns: ${missingHeaders.join(', ')}.`);
  }
  const unsupportedHeaders = headers.filter((header) => !ALLOWED_HEADERS.has(header));
  if (unsupportedHeaders.length > 0) {
    headerErrors.push(`Unsupported CSV column: ${unsupportedHeaders[0]}.`);
  }
  if (headerErrors.length > 0) {
    return { headers, rows: [], items: [], errors: headerErrors };
  }

  const columnIndex = new Map(headers.map((header, index) => [header, index]));
  const existingIds = new Set(
    existingItems.map((item) => String(item?.ItemID || '').trim().toLowerCase()).filter(Boolean)
  );
  const seenIds = new Set<string>();
  const rows: StockImportValidationRow[] = [];

  for (let rowIndex = 1; rowIndex < csvRows.length; rowIndex += 1) {
    const values = csvRows[rowIndex];
    const lineNumber = rowIndex + 1;
    const errors: string[] = [];
    if (values.length !== headers.length) {
      rows.push({
        lineNumber,
        item: null,
        values,
        errors: [`Expected ${headers.length} columns, received ${values.length}.`],
      });
      continue;
    }

    const valueFor = (header: string) => values[columnIndex.get(header)!]?.trim() ?? '';
    const itemId = valueFor('itemid');
    const itemName = valueFor('itemname');
    const categoryValue = valueFor('category');
    const unit = valueFor('unit');

    if (!itemId) errors.push('ItemID is required.');
    if (!itemName) errors.push('ItemName is required.');
    if (!unit) errors.push('Unit is required.');

    const category = CATEGORIES.find(
      (candidate) => candidate.toLowerCase() === categoryValue.toLowerCase()
    );
    if (!category) errors.push(`Category must be one of: ${CATEGORIES.join(', ')}.`);

    const qty = readNonNegativeNumber(valueFor('qty'), 'Qty', errors);
    const reorderLevel = readNonNegativeNumber(valueFor('reorderlevel'), 'ReorderLevel', errors);
    const unitPriceValue = valueFor('unitprice');
    const unitPrice = unitPriceValue
      ? readNonNegativeNumber(unitPriceValue, 'UnitPrice', errors)
      : undefined;
    const currencyValue = valueFor('currency').toUpperCase();
    const currency = currencyValue
      ? CURRENCIES.find((candidate) => candidate === currencyValue)
      : 'USD';
    if (!currency) errors.push(`Currency must be one of: ${CURRENCIES.join(', ')}.`);

    const normalizedId = itemId.toLowerCase();
    if (normalizedId && existingIds.has(normalizedId)) errors.push('ItemID already exists in stock.');
    if (normalizedId && seenIds.has(normalizedId)) errors.push('ItemID is duplicated in this CSV.');
    if (normalizedId) seenIds.add(normalizedId);

    const item: StockItem | null =
      errors.length === 0 && category && qty !== null && reorderLevel !== null
        ? {
            ItemID: itemId,
            ItemName: itemName,
            Category: category,
            Qty: qty,
            ReorderLevel: reorderLevel,
            Unit: unit,
            ...(unitPrice !== undefined ? { UnitPrice: unitPrice } : {}),
            Currency: currency || 'USD',
            SupplierName: valueFor('suppliername') || undefined,
            LastReceivedDate: valueFor('lastreceiveddate') || undefined,
            Description: valueFor('description') || undefined,
          }
        : null;

    rows.push({ lineNumber, item, values, errors });
  }

  return {
    headers,
    rows,
    items: rows.flatMap((row) => (row.item ? [row.item] : [])),
    errors: [],
  };
}
