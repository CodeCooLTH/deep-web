import { Icon as IconifyIcon, IconProps } from '@iconify/react'
import { resolveIconName, resolveRawIconName } from '@/lib/icon-map'

const Icon = ({ icon, ...props }: { icon: string } & IconProps) => {
  // ชื่อเปล่า (เช่น "chart-bar") และ "tabler:x" = ชื่อ tabler → แปลงเป็น Solar Linear ถ้ามีคู่ (src/lib/icon-map.ts · user 2026-12-04)
  // ชื่อ namespace อื่น (เช่น "solar:pen-2-linear", "mdi:loading") ส่งผ่านตรง ๆ
  return <IconifyIcon icon={resolveIconName(icon)} {...props} />
}
export default Icon

/**
 * ตัวแทน `{ Icon } from '@iconify/react'` แบบเดิมเป๊ะ (ชื่อเปล่าไม่เติม tabler:) — แปลงเฉพาะ tabler ที่มีคู่ Solar
 * ไฟล์ที่เคย import iconify ดิบย้ายมาใช้ตัวนี้ (2026-12-04) เพื่อให้ไอคอนเป็น Solar ทั้งระบบโดยไม่เปลี่ยนกติกาชื่อของไฟล์นั้น
 */
export const RawIcon = ({ icon, ...props }: IconProps) => (
  <IconifyIcon icon={typeof icon === 'string' ? resolveRawIconName(icon) : icon} {...props} />
)
