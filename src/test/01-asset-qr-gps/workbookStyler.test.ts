// @vitest-environment node
import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { normalizeSpreadsheetMlPrefix } from '../../utils/assets/workbookStyler';

function getOriginalTemplateBuffer(): ArrayBuffer {
  const filePath = path.resolve(process.cwd(), 'public/templates/assets-workbook.xlsx');
  const file = fs.readFileSync(filePath);
  return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
}

describe('normalizeSpreadsheetMlPrefix', { timeout: 30000 }, () => {
  it('normalizeSpreadsheetMlPrefix trả về đúng buffer đầu vào khi template không có tiền tố', async () => {
    const origAb = getOriginalTemplateBuffer();
    const resultAb = await normalizeSpreadsheetMlPrefix(origAb);
    expect(resultAb).toBe(origAb);
  });
});
