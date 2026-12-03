// Điện thoại: mỗi hàng bảng thành một thẻ 2 cột, ẩn tiêu đề; ô có data-label hiện nhãn phía trên.
// Chỉ gồm lớp max-md: nên bảng trên máy tính giữ nguyên.
export const MOBILE_CARD_TABLE = [
  'max-md:block max-md:[&_thead]:hidden max-md:[&_tbody]:block max-md:[&_tbody]:w-full',
  'max-md:[&_tbody_tr]:grid max-md:[&_tbody_tr]:grid-cols-2 max-md:[&_tbody_tr]:gap-x-3 max-md:[&_tbody_tr]:gap-y-2',
  'max-md:[&_tbody_tr]:px-4 max-md:[&_tbody_tr]:py-3 max-md:[&_tbody_tr]:border-b max-md:[&_tbody_tr]:border-slate-100',
  'max-md:[&_tbody_td]:block max-md:[&_tbody_td]:p-0! max-md:[&_tbody_td]:min-w-0 max-md:[&_tbody_td]:max-w-none',
  'max-md:[&_tbody_td]:text-left max-md:[&_tbody_td]:whitespace-normal! max-md:[&_tbody_td]:break-words',
  'max-md:[&_td[colspan]]:col-span-2 max-md:[&_td[colspan]]:text-center',
  'max-md:[&_td[data-label]]:before:content-[attr(data-label)] max-md:[&_td[data-label]]:before:block',
  'max-md:[&_td[data-label]]:before:text-[11px] max-md:[&_td[data-label]]:before:font-medium max-md:[&_td[data-label]]:before:text-slate-400',
].join(' ')

// Trang Tài sản: mỗi hàng là một thẻ rời, dòng cuối là thanh thao tác
export const MOBILE_ASSET_TABLE = [
  MOBILE_CARD_TABLE,
  'max-md:[&_tbody]:space-y-3',
  'max-md:[&_tbody_tr]:bg-white max-md:[&_tbody_tr]:border max-md:[&_tbody_tr]:border-slate-200 max-md:[&_tbody_tr]:rounded-2xl max-md:[&_tbody_tr]:shadow-xs max-md:[&_tbody_tr]:pb-1',
  'max-md:[&_tbody_td:last-child]:col-span-2 max-md:[&_tbody_td:last-child]:border-t max-md:[&_tbody_td:last-child]:border-slate-100 max-md:[&_tbody_td:last-child]:pt-1!',
  // Nút thao tác trải đều hàng cuối, có chữ (nút xoá / tháo dỡ màu đỏ)
  'max-md:[&_button[data-short]]:flex-1 max-md:[&_button[data-short]]:min-h-11 max-md:[&_button[data-short]]:flex max-md:[&_button[data-short]]:items-center max-md:[&_button[data-short]]:justify-center max-md:[&_button[data-short]]:gap-1.5 max-md:[&_button[data-short]]:text-xs max-md:[&_button[data-short]]:font-semibold max-md:[&_button[data-short]]:after:content-[attr(data-short)]',
  'max-md:[&_div:has(>button[data-short])]:w-full max-md:[&_div:has(>button[data-short])]:flex-[3]',
  'max-md:[&_button[data-danger]]:text-rose-600',
].join(' ')
// Khung bao bảng: bỏ nền trên điện thoại để các thẻ tách rời nhau
export const MOBILE_ASSET_WRAP = 'max-md:bg-transparent max-md:shadow-none max-md:border-0 max-md:rounded-none max-md:overflow-visible'
