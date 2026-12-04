# ไอคอนทั้งระบบ = Solar (Linear)

> user เคาะ 2026-12-04 "icon ด้วยครับ" (พร้อมฟอนต์ Sarabun — `docs/conventions/sarabun-font.md`) ตาม gochat-v3 commit `35a5322b4`
> แทนกฎเดิม "`@iconify/react` ชื่อ tabler"

## กฎ

1. **เขียนชื่อไอคอนเป็น tabler เหมือนเดิม** (ชื่อเปล่า `'chart-bar'` · `'tabler:x'` · คลาส `tabler-x` ของ Vuexy) — ระบบแปลงเป็น Solar Linear ให้ที่จุดเดียว: `src/lib/icon-map.ts` (`TABLER_TO_SOLAR`)
   ทำไมไม่เขียน `solar:` ตรง ๆ: โค้ด 800+ ไฟล์ใช้ชื่อ tabler อยู่แล้ว ตารางเดียวเปลี่ยนทั้งระบบได้และย้อนกลับได้บรรทัดเดียว
2. **ใช้ผ่าน wrapper เท่านั้น** — `import Icon from '@/components/wrappers/Icon'` (ชื่อเปล่า = tabler)
   ไฟล์ที่ต้องการกติกาชื่อแบบ `@iconify/react` ดิบ (ชื่อเปล่าไม่เติม `tabler:` เช่นส่ง `tabler-star`) → `import { RawIcon } from '@/components/wrappers/Icon'`
   🛑 ห้าม `import { Icon } from '@iconify/react'` ตรง — ไอคอนจะหลุดเป็น tabler (ข้อยกเว้นเดียว: `BxIcon` สำหรับชุด `bx`/`bxl`)
3. **ใช้ไอคอน tabler ชื่อใหม่ที่ยังไม่อยู่ในตาราง** → เพิ่มคู่ใน `TABLER_TO_SOLAR` (ค่า = ชื่อ Solar ไม่รวม `-linear`) แล้วรัน
   `npx tsx scripts/build-solar-icon-css.ts` (สร้าง `src/assets/iconify-icons/solar-overrides.css` ให้คลาส `tabler-*` ฝั่ง Vuexy) — เทส `src/lib/__tests__/icon-map.test.ts` แดงถ้าชื่อ Solar ไม่มีจริง
   หาชื่อ Solar: `node -e "const j=require('@iconify/json/json/solar.json');console.log(Object.keys(j.icons).filter(n=>n.endsWith('-linear')&&n.includes('<คำ>')))"`
4. **ไม่มีคู่ที่ความหมายตรง = ปล่อยเป็น tabler** (อย่ายัดตัวที่ความหมายเพี้ยน) — ปัจจุบันคงไว้โดยตั้งใจ: โลโก้แบรนด์ (`brand-*` — Solar ไม่มี) · spinner `loader-2` · `x`/`check`/`plus`/`minus` พื้นฐาน · ไอคอน `*-off` · ลากเรียง `grip-vertical` (รายชื่อเต็มอยู่หัว `icon-map.ts`)
5. เลือกเขียน `solar:<ชื่อ>-linear` ตรง ๆ ได้ถ้าไม่มีชื่อ tabler ที่สื่อความหมาย — ห้ามใช้น้ำหนักอื่น (bold/duotone/broken) ในจุดใหม่ ยกเว้นจุดเดิมที่ตั้งใจเน้น
6. คุมสีด้วย token/`currentColor` (HR7) · ห้าม emoji (HR12 · `no-emoji-use-icons.md`) · ไม่รู้จะใช้ไอคอนไหน → ถาม user

## Source of truth

| ไฟล์ | บทบาท |
|---|---|
| `src/lib/icon-map.ts` | ตาราง tabler → Solar + `resolveIconName` / `resolveRawIconName` |
| `src/components/wrappers/Icon.tsx` | `Icon` (default) · `RawIcon` |
| `scripts/build-solar-icon-css.ts` → `src/assets/iconify-icons/solar-overrides.css` | คลาส `tabler-*` (Vuexy · import หลัง `generated-icons.css` ใน `marketing.css`) |

เครดิต: Solar Icon Set — 480 Design (CC BY 4.0)
