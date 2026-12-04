import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { TABLER_TO_SOLAR, resolveIconName, resolveRawIconName } from '../icon-map'

const require = createRequire(import.meta.url)
const solar = JSON.parse(readFileSync(require.resolve('@iconify/json/json/solar.json'), 'utf8'))

describe('icon-map — tabler → Solar Linear (2026-12-04)', () => {
  it('ทุกค่าในตารางมี solar:<ค่า>-linear จริง (ไม่งั้นได้กล่องว่าง)', () => {
    const missing = Object.values(TABLER_TO_SOLAR).filter((s) => !solar.icons[`${s}-linear`])
    expect(missing).toEqual([])
  })

  it('wrapper: ชื่อเปล่า / tabler: / tabler- ที่มีคู่ → Solar · ไม่มีคู่ → tabler · namespace อื่นผ่านตรง', () => {
    expect(resolveIconName('chart-bar')).toBe('solar:chart-linear')
    expect(resolveIconName('tabler:chart-bar')).toBe('solar:chart-linear')
    expect(resolveIconName('tabler-alert-triangle')).toBe('solar:danger-triangle-linear')
    expect(resolveIconName('brand-line')).toBe('tabler:brand-line')
    expect(resolveIconName('tabler-brand-line')).toBe('tabler:brand-line')
    expect(resolveIconName('mdi:loading')).toBe('mdi:loading')
  })

  it('raw: แปลงเฉพาะ tabler ที่มีคู่ · ชื่ออื่นคืนค่าเดิมไม่แตะ', () => {
    expect(resolveRawIconName('tabler-star')).toBe('solar:star-linear')
    expect(resolveRawIconName('tabler:x')).toBe('tabler:x')
    expect(resolveRawIconName('ri-anchor-line')).toBe('ri-anchor-line')
    expect(resolveRawIconName('chart-bar')).toBe('chart-bar')
  })
})
