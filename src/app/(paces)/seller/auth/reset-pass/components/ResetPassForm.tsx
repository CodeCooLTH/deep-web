/**
 * Seller reset-pass form — re-sourced จาก Paces card reset-pass template.
 *
 * Base: theme/paces/Admin/TS/src/app/auth/card/reset-pass/page.tsx (inline form ใน base)
 *
 * Changes vs base:
 * - แยก form ออกมาเป็น Client Component แยกไฟล์ (pattern เดียวกับ sign-in)
 * - เปลี่ยน email field → phone field (SafePay ใช้ phone-OTP เสมอ)
 * - ตัด "Agree the Terms & Policy" checkbox ออก (Controller decision OQ-2 + spec S-P2-4)
 * - form state: react-hook-form + Yup (แทน plain HTML form ใน base)
 * - onSubmit: POST /api/otp/send → redirect /auth/verify-otp?mode=reset&phone=
 * - 429 → pacesToast.error (ตาม spec S-P2-4)
 * - UI copy ภาษาไทย
 */

'use client'

import { pacesToast } from '@/lib/paces-toast'
import { cn } from '@/utils/helpers'
import { yupResolver } from '@hookform/resolvers/yup'
import { RawIcon as Icon } from '@/components/wrappers/Icon'
import { useRouter } from 'next/navigation'
import { useForm } from 'react-hook-form'
import * as Yup from 'yup'
import { MOBILE_PHONE_RE, MOBILE_RULE_TEXT } from '@/lib/phone'

const schema = Yup.object({
  phone: Yup.string()
    .matches(MOBILE_PHONE_RE, MOBILE_RULE_TEXT)
    .required('กรุณากรอกเบอร์โทร'),
})

type FormValues = Yup.InferType<typeof schema>

export default function ResetPassForm() {
  const router = useRouter()
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: yupResolver(schema),
    defaultValues: { phone: '' },
  })

  const onSubmit = async ({ phone }: FormValues) => {
    try {
      const res = await fetch('/api/otp/send', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ contact: phone, type: 'PHONE' }),
      })

      if (res.status === 429) {
        // rate limit — ผู้ใช้ส่งคำขอถี่เกินไป
        pacesToast.error('คุณส่งคำขอบ่อยเกินไป กรุณารอสักครู่')
        return
      }

      if (!res.ok) {
        // network/server error อื่น ๆ
        pacesToast.error('เกิดข้อผิดพลาด กรุณาลองใหม่')
        return
      }

      // phone ไม่มีในระบบ → otp/send ยัง ok (กัน phone oracle) → fail ตอน verify ตาม spec
      router.push(
        `/auth/verify-otp?mode=reset&phone=${encodeURIComponent(phone)}`
      )
    } catch {
      // network error (offline / fetch throw)
      pacesToast.error('เกิดข้อผิดพลาด กรุณาลองใหม่')
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <div className="mb-5">
        <label htmlFor="phone" className="form-label">
          เบอร์โทรศัพท์
          <span className="text-danger">*</span>
        </label>
        {/* input-icon-group — Paces utility class จาก theme */}
        <div className="input-icon-group">
          <Icon icon="tabler:phone" className="input-icon" />
          <input
            id="phone"
            type="tel"
            inputMode="numeric"
            autoComplete="tel"
            placeholder="08xxxxxxxx"
            className={cn('form-input w-full', errors.phone && '!border-danger')}
            {...register('phone')}
          />
        </div>
        {errors.phone && (
          <p className="invalid-msg mt-1 text-sm text-danger">{errors.phone.message}</p>
        )}
      </div>

      <div>
        <button
          type="submit"
          disabled={isSubmitting}
          className="btn bg-primary w-full py-3 font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
        >
          {isSubmitting ? 'กำลังส่ง...' : 'ส่งรหัส OTP'}
        </button>
      </div>
    </form>
  )
}
