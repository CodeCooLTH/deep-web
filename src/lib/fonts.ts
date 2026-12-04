import localFont from 'next/font/local'

/**
 * ฟอนต์ของทั้งระบบคือ **Sarabun** (SIL OFL 1.1 · src/assets/fonts/sarabun/LICENSE-sarabun)
 * user เคาะ 2026-12-04 "ปรับฟ้อนทั้งระบบ" ตาม gochat-v3 (commit 35a5322b4) — แทน Anuphan (HR5 เดิม)
 * Base: gochat-v3 `src/app/layout.tsx` (ไฟล์ woff2 ชุดเดียวกัน @fontsource/sarabun 5.3.0) · ไฟล์ในเครื่อง ไม่โหลดจาก CDN
 *
 * แยกชุดไทย/ละตินเป็นสองครอบครัว เพราะ next/font/local ใส่ unicode-range ต่อ src ไม่ได้ —
 * ใช้คู่กันผ่าน `FONT_STACK` เสมอ เบราว์เซอร์โหลดเฉพาะชุดที่หน้านั้นมีตัวอักษร
 * มีน้ำหนัก 400/500/600 · 700 ใช้ไฟล์ 600 (เหมือน GoChat) · น้ำหนักต่ำกว่า 400 ตกไปใช้ 400
 * adjustFontFallback ปิด — ฟอนต์สำรองที่ปรับขนาดจาก Arial จะมาคั่นกลางระหว่างชุดละตินกับชุดไทย
 * unicode-range ต้องเป็นค่าตรงในตัวเรียก (next/font ไม่รับตัวแปร)
 */
export const sarabunThai = localFont({
  src: [
    { path: '../assets/fonts/sarabun/sarabun-thai-400-normal.woff2', weight: '400', style: 'normal' },
    { path: '../assets/fonts/sarabun/sarabun-thai-500-normal.woff2', weight: '500', style: 'normal' },
    { path: '../assets/fonts/sarabun/sarabun-thai-600-normal.woff2', weight: '600', style: 'normal' },
    { path: '../assets/fonts/sarabun/sarabun-thai-600-normal.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-thai',
  declarations: [{ prop: 'unicode-range', value: 'U+02D7,U+0303,U+0331,U+0E01-0E5B,U+200C-200D,U+25CC' }],
  adjustFontFallback: false,
  display: 'swap',
})

export const sarabunLatin = localFont({
  src: [
    { path: '../assets/fonts/sarabun/sarabun-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: '../assets/fonts/sarabun/sarabun-latin-500-normal.woff2', weight: '500', style: 'normal' },
    { path: '../assets/fonts/sarabun/sarabun-latin-600-normal.woff2', weight: '600', style: 'normal' },
    { path: '../assets/fonts/sarabun/sarabun-latin-600-normal.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-latin',
  declarations: [{ prop: 'unicode-range', value: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD' }],
  adjustFontFallback: false,
  display: 'swap',
})

/** ใส่ที่ <html className> ของทุก root layout — ประกาศ --font-latin/--font-thai */
export const fontVariables = `${sarabunLatin.variable} ${sarabunThai.variable}`

/** font-family สำหรับที่อ่าน CSS variable ไม่ได้ (MUI theme · canvas · SVG · ECharts) */
export const FONT_STACK = `${sarabunLatin.style.fontFamily}, ${sarabunThai.style.fontFamily}, system-ui, -apple-system, "Segoe UI", sans-serif`
