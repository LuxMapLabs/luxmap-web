import '@testing-library/jest-dom/vitest'

// jsdom không có matchMedia: giả lập màn hình desktop rộng 1280px.
// Test cần màn hình hẹp thì tự stub lại bằng vi.stubGlobal('matchMedia', ...).
const DESKTOP_WIDTH = 1280
const matchesDesktop = (query: string) => {
  if (query.includes('pointer: coarse')) return false
  const min = /min-width:\s*(\d+)px/.exec(query)
  const max = /max-width:\s*(\d+)px/.exec(query)
  return (!min || DESKTOP_WIDTH >= Number(min[1])) && (!max || DESKTOP_WIDTH <= Number(max[1]))
}
if (typeof window !== 'undefined' && !window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: matchesDesktop(query),
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList
}
