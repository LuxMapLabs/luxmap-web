// @vitest-environment node
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { normalizeSpreadsheetMlPrefix } from '../../utils/assets/workbookStyler';

describe('normalizeSpreadsheetMlPrefix', { timeout: 30000 }, () => {
  it('trả về đúng buffer đầu vào khi tệp không có tiền tố', async () => {
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet('Tuyến đường').addRow(['Mã tuyến']);
    const original = (await workbook.xlsx.writeBuffer()) as ArrayBuffer;
    expect(await normalizeSpreadsheetMlPrefix(original)).toBe(original);
  });
});
