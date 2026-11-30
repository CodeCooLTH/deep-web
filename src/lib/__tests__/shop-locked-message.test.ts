import { describe, expect, it } from 'vitest'
import { SHOP_LOCK_REASON, shopLockedMessage } from '@/lib/business-package'

describe('shopLockedMessage', () => {
  it('ต่ออายุไม่สำเร็จ = บอกว่าเครดิตไม่พอ', () => {
    expect(shopLockedMessage(SHOP_LOCK_REASON.RENEWAL_FAILED)).toContain('เครดิตไม่พอ')
  })
  it('ทุกสาเหตุได้ข้อความไทย ไม่มีคำว่า "ลองใหม่"', () => {
    for (const r of [...Object.values(SHOP_LOCK_REASON), null, 'UNKNOWN']) {
      expect(shopLockedMessage(r)).not.toMatch(/ลองใหม่|SHOP_LOCKED/)
    }
  })
})
