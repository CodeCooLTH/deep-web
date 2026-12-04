# Sarabun-only Font Rule

> ทุก surface ของ Deep (buyer/seller/admin ทุก subdomain ทุก skin) แสดงผลด้วยฟอนต์ **Sarabun** เท่านั้น
> user เคาะ 2026-12-04 "ปรับฟ้อนทั้งระบบ" ตาม gochat-v3 (commit `35a5322b4` 19 พ.ย. 2569) — แทนกฎ Anuphan-only เดิม (2026-05-16)
> enforce ผ่าน skill `ui-theme-sourcing` + reviewer gate (ไม่ทำ CI hard-fail)

## กฎ

1. body text + heading ทุก element → `font-family` ต้อง resolve เป็น Sarabun เป็น segment แรก
2. stack ที่อนุญาต: `var(--font-latin), var(--font-thai), system-ui, -apple-system, "Segoe UI", sans-serif`
   (Sarabun แยกสองครอบครัว ชุดละติน/ชุดไทย ด้วย unicode-range — ใช้คู่กันเสมอ)
3. ที่อ่าน CSS variable ไม่ได้ (MUI theme · canvas · SVG `fontFamily` · ECharts) ใช้ `FONT_STACK` จาก `src/lib/fonts.ts` — ห้ามพิมพ์ชื่อ `"Sarabun"` ตรง ๆ
   (next/font ตั้งชื่อครอบครัวเป็นชื่อแฮช ชื่อตรง ๆ จะไม่ match แล้วตกไป fallback เงียบ ๆ)
4. น้ำหนักที่มี: 400 / 500 / 600 · 700 ใช้ไฟล์ 600 (เหมือน GoChat) · ต่ำกว่า 400 ตกไป 400
5. **ห้าม `font-mono` บน text/heading ภาษาไทย** — Sarabun ไม่มี monospace → ตกไป Courier/Menlo หลุดธีม · อยากได้ตัวเลขเรียงคอลัมน์ใช้ `tabular-nums`

## ข้อยกเว้น (เท่านี้)

| ยกเว้น | เหตุผล |
|---|---|
| `monospace` ใน code block `<pre>`/`<code>` | code ต้อง monospace |
| icon ของ `@iconify/react` | glyph ไม่ใช่ text font |
| third-party widget ใน iframe/Shadow DOM | CSS เราเข้าไม่ถึง |

ห้าม hardcode `font-family`/`fontFamily` เป็นค่าอื่น (Anuphan, Inter, Public Sans, Poppins, Nunito, Roboto ฯลฯ)

## Source of truth

| ไฟล์ | บทบาท |
|---|---|
| `src/lib/fonts.ts` | `next/font/local` Sarabun ชุดไทย+ละติน (ไฟล์ใน `src/assets/fonts/sarabun/` · OFL) → `fontVariables` · `FONT_STACK` |
| `src/app/(paces)/layout.tsx` · `(marketing)/layout.tsx` · `(public-report)/layout.tsx` · `global-error.tsx` | ใส่ `fontVariables` ที่ `<html>` |
| `src/assets/css/config/_root.css` · `safepay-overrides.css` | Paces `--font-body`/`--font-secondary` |
| `src/app/(marketing)/marketing.css` | Vuexy `--font-sans` / `.marketing-body` |
| `src/@core/theme/index.ts` · `typography.ts` | MUI typography = `FONT_STACK` |

## Acceptance

- `getComputedStyle(document.body).fontFamily` ทุก subdomain ขึ้นต้นด้วยครอบครัว Sarabun (ชื่อแฮชของ next/font)
- `document.fonts` ที่ status `loaded` มีแต่ Sarabun — ไม่มี request ไป fonts.googleapis.com
