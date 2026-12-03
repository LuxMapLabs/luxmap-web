import type { IotCommandChoice } from './iotCommand'

/** Lớp CSS của một nút lúc mạch đang chờ lệnh: nút đang chuyển tới viền nét đứt, các nút còn lại mờ đi. */
export function relayWaitClass(
  pending: IotCommandChoice | undefined,
  button: IotCommandChoice
): string {
  if (!pending) return ''
  return pending === button
    ? 'outline-2 -outline-offset-2 outline-dashed outline-emerald-600 bg-emerald-50! text-emerald-700! shadow-none! flex items-center gap-1'
    : 'opacity-40'
}
