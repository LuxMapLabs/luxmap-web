/**
 * Cột của sheet tài sản (nhãn tiếng Việt, tên kỹ thuật, ví dụ, cách điền) và các hàm đọc tệp Excel dùng chung.
 * BE trình bày sẵn tệp mẫu và tệp xuất, FE chỉ tải về, không tô lại.
 */

import type { Borders, Cell, Workbook, Worksheet } from 'exceljs';

export interface AssetColumnDef {
  key: string;
  label: string;
  required: boolean;
  example: string;
  rule: string;
}

export interface CodeMeaning {
  column: string;
  code: string;
  meaning: string;
}

export const ASSET_SHEETS: Record<string, AssetColumnDef[]> = {
  'Tuyến đường': [
    {
      key: 'external_ref',
      label: 'Mã tuyến',
      required: true,
      example: 'TUYEN-A',
      rule: 'Mã kiểm kê của xã, không trùng trong sheet.',
    },
    {
      key: 'segment_name',
      label: 'Tên tuyến',
      required: true,
      example: 'Đường liên xã ĐX-01',
      rule: '',
    },
    {
      key: 'road_class',
      label: 'Cấp đường',
      required: true,
      example: 'inter_commune',
      rule: 'Chọn trong danh sách, xem sheet Danh mục.',
    },
    {
      key: 'length_m',
      label: 'Chiều dài (m)',
      required: false,
      example: '1250',
      rule: 'Số mét, dùng dấu chấm cho phần thập phân.',
    },
    {
      key: 'geom_wkt',
      label: 'Hình tuyến',
      required: false,
      example: 'LINESTRING(106.70 10.77, 106.71 10.78)',
      rule: 'Kinh độ trước, vĩ độ sau. Để trống thì giữ hình đã vẽ trên bản đồ.',
    },
  ],
  'Tủ điện': [
    {
      key: 'external_ref',
      label: 'Mã tủ',
      required: true,
      example: 'TU-01',
      rule: 'Mã kiểm kê của xã, không trùng trong sheet.',
    },
    {
      key: 'cabinet_name',
      label: 'Tên tủ',
      required: true,
      example: 'Tủ điện ấp 3',
      rule: '',
    },
    {
      key: 'geom_wkt',
      label: 'Vị trí tủ',
      required: true,
      example: 'POINT(106.7012 10.7765)',
      rule: 'Kinh độ trước, vĩ độ sau.',
    },
    {
      key: 'install_date',
      label: 'Ngày lắp đặt',
      required: false,
      example: '2024-05-20',
      rule: 'Năm-tháng-ngày.',
    },
    {
      key: 'managing_unit',
      label: 'Đơn vị quản lý',
      required: false,
      example: 'UBND xã Long Bình',
      rule: 'Tối đa 256 ký tự.',
    },
    {
      key: 'rated_capacity_kva',
      label: 'Công suất định mức (kVA)',
      required: false,
      example: '15',
      rule: 'Số lớn hơn 0.',
    },
    {
      key: 'maintenance_interval_months',
      label: 'Chu kỳ bảo trì (tháng)',
      required: false,
      example: '6',
      rule: 'Số nguyên từ 1 đến 120.',
    },
    {
      key: 'warranty_expiry',
      label: 'Hết bảo hành',
      required: false,
      example: '2027-05-20',
      rule: 'Năm-tháng-ngày. Để trống thì giữ hạn đã lưu.',
    },
    {
      key: 'segment_external_ref',
      label: 'Đặt trên tuyến',
      required: false,
      example: 'TUYEN-A',
      rule: 'Tuyến đường nơi đặt tủ. Chọn mã tuyến đã nhập ở sheet Tuyến đường.',
    },
  ],
  'Mạch điện': [
    {
      key: 'external_ref',
      label: 'Mã mạch',
      required: true,
      example: 'MACH-01',
      rule: 'Mã kiểm kê của xã, không trùng trong sheet.',
    },
    {
      key: 'feeder_name',
      label: 'Tên mạch',
      required: true,
      example: 'Mạch 1 tủ ấp 3',
      rule: '',
    },
    {
      key: 'cabinet_external_ref',
      label: 'Thuộc tủ',
      required: false,
      example: 'TU-01',
      rule: 'Chọn mã tủ đã nhập ở sheet Tủ điện.',
    },
    {
      key: 'cabinet_source',
      label: 'Độ tin cậy liên kết tủ',
      required: false,
      example: 'verified',
      rule: 'Chọn trong danh sách, xem sheet Danh mục.',
    },
  ],
  'Cột điện': [
    {
      key: 'external_ref',
      label: 'Mã cột',
      required: true,
      example: 'CTA-001',
      rule: 'Mã kiểm kê của xã, không trùng trong sheet.',
    },
    {
      key: 'segment_external_ref',
      label: 'Thuộc tuyến',
      required: false,
      example: 'TUYEN-A',
      rule: 'Chọn mã tuyến đã nhập ở sheet Tuyến đường.',
    },
    {
      key: 'feeder_external_ref',
      label: 'Thuộc mạch',
      required: false,
      example: 'MACH-01',
      rule: 'Chọn mã mạch đã nhập ở sheet Mạch điện.',
    },
    {
      key: 'feeder_source',
      label: 'Độ tin cậy liên kết mạch',
      required: false,
      example: 'verified',
      rule: 'Chọn trong danh sách, xem sheet Danh mục.',
    },
    {
      key: 'geom_wkt',
      label: 'Vị trí cột',
      required: false,
      example: 'POINT(106.7015 10.7768)',
      rule: 'Để trống nếu chưa có GPS, kỹ sư sẽ quét QR để gán sau. Cột đã có thì giữ vị trí cũ.',
    },
    {
      key: 'near_sensitive_poi',
      label: 'Gần điểm nhạy cảm',
      required: false,
      example: 'true',
      rule: 'true nếu gần trường học, bệnh viện, ngã tư...',
    },
    {
      key: 'note',
      label: 'Ghi chú',
      required: false,
      example: 'Trước cổng trường tiểu học',
      rule: 'Bắt buộc với cột mới chưa có vị trí: mô tả chỗ đặt cột để kỹ sư tìm.',
    },
    {
      key: 'initial_status',
      label: 'Trạng thái ban đầu',
      required: false,
      example: 'normal',
      rule: 'Chỉ dùng khi nguồn dữ liệu là mô phỏng. Chỉ áp cho cột mới nạp, cột đã có thì bỏ qua. Để trống nếu không dùng.',
    },
    {
      key: 'install_date',
      label: 'Ngày lắp đặt',
      required: false,
      example: '2024-05-20',
      rule: 'Năm-tháng-ngày.',
    },
    {
      key: 'managing_unit',
      label: 'Đơn vị quản lý',
      required: false,
      example: 'UBND xã Long Bình',
      rule: 'Tối đa 256 ký tự.',
    },
    {
      key: 'is_owned',
      label: 'Thuộc đơn vị quản lý',
      required: false,
      example: 'Có',
      rule: 'Có hoặc Không (hoặc true/false).',
    },
    {
      key: 'material',
      label: 'Chất liệu trụ',
      required: false,
      example: 'Bê tông cốt thép',
      rule: 'Bê tông cốt thép, Gỗ, Thép hoặc Khác.',
    },
    {
      key: 'height_m',
      label: 'Chiều cao trụ (m)',
      required: false,
      example: '8.5',
      rule: 'Ô số lớn hơn 0.',
    },
    {
      key: 'cross_section_size_mm',
      label: 'Kích thước ngang trụ (mm)',
      required: false,
      example: '200',
      rule: 'Ô số lớn hơn 0, đo tại chân thân trụ.',
    },
    {
      key: 'cross_section_shape',
      label: 'Hình dạng tiết diện trụ',
      required: false,
      example: 'Tròn',
      rule: 'Tròn, Vuông, Đa giác hoặc Khác. Chọn Khác có kích thước thì bắt buộc ghi chú cách đo.',
    },
  ],
  'Bóng đèn': [
    {
      key: 'pole_external_ref',
      label: 'Gắn trên cột',
      required: true,
      example: 'CTA-001',
      rule: 'Chọn mã cột đã nhập ở sheet Cột điện.',
    },
    {
      key: 'lamp_code',
      label: 'Mã đèn thực tế',
      required: true,
      example: '0007',
      rule: 'Duy nhất trong xã, tối đa 64 ký tự. Định dạng ô là văn bản để giữ số 0 đầu.',
    },
    {
      key: 'lamp_model',
      label: 'Model đèn',
      required: false,
      example: 'LED đường 100W',
      rule: 'Tối đa 128 ký tự, được lặp lại giữa các bộ đèn.',
    },
    {
      key: 'fixture_type',
      label: 'Loại đèn',
      required: false,
      example: 'led_road_lamp',
      rule: 'Để trống là led_road_lamp.',
    },
    {
      key: 'power_source',
      label: 'Nguồn điện',
      required: true,
      example: 'grid',
      rule: 'Chọn trong danh sách, xem sheet Danh mục.',
    },
    {
      key: 'lamp_watt',
      label: 'Công suất (W)',
      required: true,
      example: '100',
      rule: 'Số nguyên dương.',
    },
    {
      key: 'install_date',
      label: 'Ngày lắp',
      required: true,
      example: '2024-05-20',
      rule: 'Năm-tháng-ngày.',
    },
    {
      key: 'lamp_count',
      label: 'Số bóng',
      required: false,
      example: '1',
      rule: 'Tệp xuất cũ có cột này; nhập tệp thì xoá cột này.',
    },
    {
      key: 'removed_date',
      label: 'Ngày tháo',
      required: false,
      example: '',
      rule: 'Chỉ điền nếu bộ đèn đã tháo.',
    },
    {
      key: 'warranty_expiry',
      label: 'Hết bảo hành',
      required: false,
      example: '2027-05-20',
      rule: 'Năm-tháng-ngày.',
    },
    {
      key: 'rated_lifetime_hours',
      label: 'Tuổi thọ danh định (giờ)',
      required: false,
      example: '50000',
      rule: 'Số lớn hơn 0.',
    },
    {
      key: 'note',
      label: 'Ghi chú',
      required: false,
      example: '',
      rule: '',
    },
  ],
};

/** Tiêu đề BE còn nhận ngoài nhãn của FE. */
const EXTRA_HEADERS: Record<string, Record<string, string>> = {
  'Bóng đèn': { 'mã đèn': 'lamp_code' },
};

const normalizeHeader = (text: string) =>
  text.normalize('NFC').split(/\s+/).filter(Boolean).join(' ').toLowerCase();

/**
 * Tên cột kỹ thuật của một tiêu đề trong tệp: tệp có thể ghi tên kỹ thuật (external_ref)
 * hoặc nhãn tiếng Việt (Mã tuyến), BE nhận cả hai. Không nhận ra thì trả lại nguyên văn.
 */
export function assetHeaderKey(sheetName: string, header: string): string {
  const wanted = normalizeHeader(header);
  const columns = ASSET_SHEETS[sheetName] ?? [];
  const found =
    columns.find((c) => c.key === wanted) ??
    columns.find((c) => normalizeHeader(c.label) === wanted);
  return found?.key ?? EXTRA_HEADERS[sheetName]?.[wanted] ?? header.trim();
}

export const CODE_MEANINGS: CodeMeaning[] = [
  { column: 'road_class', code: 'inter_commune', meaning: 'Đường liên xã' },
  { column: 'road_class', code: 'inter_village', meaning: 'Đường liên thôn' },
  { column: 'cabinet_source, feeder_source', code: 'verified', meaning: 'Đã kiểm tra tại hiện trường' },
  { column: 'cabinet_source, feeder_source', code: 'inferred', meaning: 'Suy ra từ sơ đồ, chưa kiểm tra' },
  { column: 'near_sensitive_poi', code: 'true', meaning: 'Gần điểm nhạy cảm' },
  { column: 'near_sensitive_poi', code: 'false', meaning: 'Không gần điểm nhạy cảm' },
  { column: 'initial_status', code: 'normal', meaning: 'Đèn sáng bình thường' },
  { column: 'initial_status', code: 'out', meaning: 'Đèn tắt' },
  { column: 'fixture_type', code: 'led_road_lamp', meaning: 'Đèn LED chiếu sáng đường' },
  { column: 'power_source', code: 'grid', meaning: 'Điện lưới' },
];

const NAVY = 'FF1F3864';
const NAVY_SOFT = 'FFE8EDF5';
const LINE = 'FFCBD5E1';
const WHITE = 'FFFFFFFF';
const FONT_NAME = 'Arial';

const BOX_BORDER: Partial<Borders> = {
  top: { style: 'thin', color: { argb: LINE } },
  left: { style: 'thin', color: { argb: LINE } },
  bottom: { style: 'thin', color: { argb: LINE } },
  right: { style: 'thin', color: { argb: LINE } },
};

/**
 * Vá tệp BE xuất (OpenXML SDK) trước khi ExcelJS ghi lại, để Excel không báo "Repaired" và bỏ mất dropdown:
 * - Không có theme: ExcelJS đọc thành danh sách theme rỗng, khi ghi vẫn trỏ tới xl/theme/theme1.xml
 *   nhưng không ghi tệp đó. Xoá danh sách rỗng để ExcelJS ghi theme mặc định.
 * - Sheet không có sheetFormatPr: ExcelJS ghi <sheetFormatPr> thiếu defaultRowHeight (Excel bắt buộc),
 *   Excel coi cả sheet là lỗi XML. Đặt 15 như tệp mẫu.
 */
export function prepareLoadedWorkbook(wb: Workbook): void {
  const internal = wb as unknown as { _themes?: Record<string, string> };
  if (!internal._themes || Object.keys(internal._themes).length === 0) {
    internal._themes = undefined;
  }
  for (const ws of wb.worksheets) {
    if (!ws.properties.defaultRowHeight) {
      ws.properties.defaultRowHeight = 15;
    }
  }
}

/** Ô tiêu đề: bắt buộc = nền xanh đậm chữ trắng, tuỳ chọn = nền xanh nhạt chữ xanh. Dùng chung cho Excel tài sản và IoT. */
export function styleHeaderCell(cell: Cell, required: boolean, note?: string): void {
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: required ? NAVY : NAVY_SOFT } };
  cell.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: required ? WHITE : NAVY } };
  cell.alignment = { vertical: 'middle', indent: 1 };
  cell.border = BOX_BORDER;
  if (note) cell.note = note;
}

/** Độ rộng cho cột FE chưa biết (BE mới thêm): theo nội dung, không hẹp hơn độ rộng BE đã đặt. */
export function autoColumnWidth(ws: Worksheet, col: number): number {
  let longest = String(ws.getCell(1, col).value ?? '').length;
  const lastRow = Math.min(ws.rowCount, 200);
  for (let r = 2; r <= lastRow; r++) {
    const v = ws.getCell(r, col).value;
    if (v === null || v === undefined) continue;
    longest = Math.max(longest, v instanceof Date ? 10 : String(v).length);
  }
  return Math.max(Math.min(Math.max(longest + 4, 16), 44), ws.getColumn(col).width ?? 0);
}

export async function normalizeSpreadsheetMlPrefix(
  input: ArrayBuffer,
): Promise<ArrayBuffer> {
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(input);

  const SPREADSHEETML_NS =
    'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const prefixRegex =
    /xmlns:([A-Za-z_][\w.-]*)="http:\/\/schemas\.openxmlformats\.org\/spreadsheetml\/2006\/main"/;

  let modified = false;

  for (const [filePath, file] of Object.entries(zip.files)) {
    if (file.dir || !filePath.endsWith('.xml')) {
      continue;
    }

    const rawText = await file.async('string');
    let text = rawText;

    if (text.charCodeAt(0) === 0xfeff) {
      text = text.slice(1);
    }

    const match = text.match(prefixRegex);
    if (match) {
      const p = match[1];
      const hasDefaultSpreadsheetMlNs = text.includes(
        `xmlns="${SPREADSHEETML_NS}"`,
      );

      if (hasDefaultSpreadsheetMlNs) {
        text = text.replace(
          new RegExp(`\\s*xmlns:${p}="${SPREADSHEETML_NS}"`, 'g'),
          '',
        );
      } else {
        let replacedFirst = false;
        text = text.replace(
          new RegExp(`xmlns:${p}="${SPREADSHEETML_NS}"`, 'g'),
          () => {
            if (!replacedFirst) {
              replacedFirst = true;
              return `xmlns="${SPREADSHEETML_NS}"`;
            }
            return '';
          },
        );
      }

      text = text.replace(new RegExp(`<${p}:`, 'g'), '<');
      text = text.replace(new RegExp(`</${p}:`, 'g'), '</');
    }

    if (text !== rawText) {
      modified = true;
      zip.file(filePath, text);
    }
  }

  if (!modified) {
    return input;
  }

  return await zip.generateAsync({
    type: 'arraybuffer',
    compression: 'DEFLATE',
  });
}

export function saveWorkbookFile(buffer: ArrayBuffer, fileName: string): void {
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
