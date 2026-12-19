import html2canvas from 'html2canvas'
import { jsPDF } from 'jspdf'

/** Backend nhận tối đa 5 MiB cho file báo cáo (DASHBOARD-REPORT-PDF). */
export const MAX_REPORT_PDF_BYTES = 5 * 1024 * 1024

const PAGE_WIDTH_MM = 210
const PAGE_HEIGHT_MM = 297
const MARGIN_MM = 10
const BLOCK_GAP_MM = 4

/**
 * Chụp từng khối `[data-pdf-block]` trong `container` rồi xếp lần lượt lên trang A4.
 * Khối không vừa phần còn lại của trang thì sang trang mới, nên không cắt ngang dòng bảng.
 * Khối cao hơn một trang (hiếm) thì cắt qua nhiều trang như biên bản ở /reports.
 */
export async function renderBlocksToPdfBlob(container: HTMLElement): Promise<Blob> {
  const blocks = Array.from(container.querySelectorAll<HTMLElement>('[data-pdf-block]'))
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })

  const printWidth = PAGE_WIDTH_MM - MARGIN_MM * 2
  const usableHeight = PAGE_HEIGHT_MM - MARGIN_MM * 2
  const pageBottom = PAGE_HEIGHT_MM - MARGIN_MM
  let y = MARGIN_MM

  // html2canvas đo đường chân chữ bằng một ảnh 1x1 chèn vào body; preflight của Tailwind đặt
  // img { display: block } làm phép đo sai, mọi chữ trên PDF bị tụt xuống.
  const metricsFix = document.createElement('style')
  metricsFix.textContent = 'body > div > img[width="1"][height="1"] { display: inline !important; }'
  document.head.appendChild(metricsFix)

  try {
    for (const block of blocks) {
      const canvas = await html2canvas(block, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
        // html2canvas sao chép cả trang cho mỗi khối. Chỉ giữ <head> (style), khối đang chụp và các thẻ bọc nó,
        // nếu không mỗi khối đều sao chép lại toàn bộ dashboard phía sau.
        ignoreElements: (element) =>
          !element.contains(block) && !block.contains(element) && !document.head.contains(element),
      })
      if (canvas.width === 0 || canvas.height === 0) continue

      const height = (canvas.height * printWidth) / canvas.width
      const image = canvas.toDataURL('image/jpeg', 0.9)

      if (y > MARGIN_MM && y + height > pageBottom) {
        pdf.addPage()
        y = MARGIN_MM
      }

      if (height <= usableHeight) {
        pdf.addImage(image, 'JPEG', MARGIN_MM, y, printWidth, height)
        y += height + BLOCK_GAP_MM
        continue
      }

      // Khối dài hơn một trang: cắt qua nhiều trang, khối kế tiếp bắt đầu trang mới
      let offset = 0
      while (offset < height) {
        pdf.addImage(image, 'JPEG', MARGIN_MM, MARGIN_MM - offset, printWidth, height)
        offset += usableHeight
        if (offset < height) pdf.addPage()
      }
      y = pageBottom
    }
  } finally {
    metricsFix.remove()
  }

  // Chân trang chỉ dùng ký tự ASCII: font mặc định của jsPDF không có dấu tiếng Việt
  const pageCount = pdf.getNumberOfPages()
  pdf.setFontSize(8)
  pdf.setTextColor(148, 163, 184)
  for (let page = 1; page <= pageCount; page += 1) {
    pdf.setPage(page)
    pdf.text(`${page}/${pageCount}`, PAGE_WIDTH_MM - MARGIN_MM, PAGE_HEIGHT_MM - 4, { align: 'right' })
  }

  return pdf.output('blob')
}

/** Ngày theo giờ Việt Nam (UTC+7, không đổi giờ theo mùa) dạng yyyyMMdd. Tên file không ghi giờ. */
function vietnamDateStamp(date: Date): string {
  const vn = new Date(date.getTime() + 7 * 60 * 60 * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${vn.getUTCFullYear()}${pad(vn.getUTCMonth() + 1)}${pad(vn.getUTCDate())}`
}

export function dashboardReportFileName(communeId: string, date: Date): string {
  const commune = communeId ? `-${communeId}` : ''
  return `bao-cao-dashboard${commune}-${vietnamDateStamp(date)}.pdf`
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = window.URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.setAttribute('download', fileName)
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.URL.revokeObjectURL(url)
}
