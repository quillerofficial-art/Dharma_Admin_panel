// Browser-side RFC 4180 compliant CSV parser
export interface ParsedCSV {
  headers: string[];
  rows: Record<string, string>[];
  errors: string[];
}

export function parseCSV(rawText: string): ParsedCSV {
  const errors: string[] = [];
  
  // Strip BOM if present
  let text = rawText.replace(/^\uFEFF/, '').trim();
  if (!text) {
    return { headers: [], rows: [], errors: ['CSV file is empty.'] };
  }

  const rawRows: string[][] = [];
  let currentRow: string[] = [];
  let currentToken = '';
  let inQuotes = false;
  let i = 0;

  while (i < text.length) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (inQuotes) {
      if (char === '"') {
        if (nextChar === '"') {
          // Escaped quote
          currentToken += '"';
          i += 2;
          continue;
        } else {
          // Closing quote
          inQuotes = false;
          i++;
          continue;
        }
      } else {
        currentToken += char;
        i++;
        continue;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
        i++;
        continue;
      } else if (char === ',') {
        currentRow.push(currentToken.trim());
        currentToken = '';
        i++;
        continue;
      } else if (char === '\r') {
        if (nextChar === '\n') {
          i++;
        }
        currentRow.push(currentToken.trim());
        rawRows.push(currentRow);
        currentRow = [];
        currentToken = '';
        i++;
        continue;
      } else if (char === '\n') {
        currentRow.push(currentToken.trim());
        rawRows.push(currentRow);
        currentRow = [];
        currentToken = '';
        i++;
        continue;
      } else {
        currentToken += char;
        i++;
        continue;
      }
    }
  }

  // Push final token and row if not empty
  if (currentToken || currentRow.length > 0) {
    currentRow.push(currentToken.trim());
    rawRows.push(currentRow);
  }

  if (inQuotes) {
    errors.push('Malformed CSV: Unclosed quotation mark detected in file.');
  }

  if (rawRows.length === 0) {
    return { headers: [], rows: [], errors: ['No data rows found in CSV.'] };
  }

  // Extract and clean headers
  const rawHeaders = rawRows[0];
  const headers = rawHeaders.map((h) => h.toLowerCase().trim());

  if (headers.length === 0 || headers.every((h) => !h)) {
    return { headers: [], rows: [], errors: ['Header row is empty or invalid.'] };
  }

  const rows: Record<string, string>[] = [];

  for (let r = 1; r < rawRows.length; r++) {
    const rowValues = rawRows[r];
    // Skip empty lines
    if (rowValues.length === 1 && !rowValues[0]) continue;

    const rowObj: Record<string, string> = {};
    headers.forEach((header, idx) => {
      if (header) {
        rowObj[header] = rowValues[idx] !== undefined ? rowValues[idx].trim() : '';
      }
    });

    rows.push(rowObj);
  }

  return { headers, rows, errors };
}
