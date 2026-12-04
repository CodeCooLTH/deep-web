'use client'

import Icon from '@/components/wrappers/Icon'
import { menuItems as defaultMenuItems } from '@/layouts/components/data'
import type { MenuItemType } from '@/types'
import { cn } from '@/utils/helpers'
import { scrollToElement } from '@/utils/layout'
import { computeMenuScrollTarget } from '@/lib/menu-scroll'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { createContext, Fragment, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useT } from '@/i18n/LocaleProvider'

/**
 * URL ของเมนูที่ "ตรงกับ path ปัจจุบันมากที่สุด" — มีตัวเดียวเสมอ
 *
 * WARNING: เดิมเมนูใช้ `pathname.startsWith(item.url)` ล้วน ทำให้เมนูที่ URL เป็นคำนำหน้าของอีกอัน
 * สว่างพร้อมกัน เช่นอยู่ที่ /settings/auto-reply แล้ว "บัญชีที่เชื่อมต่อ" (/settings) สว่างด้วย
 * (บั๊กจริงที่ user เห็นบน prod 2026-07-29 — มีมาก่อนตั้งแต่ /settings/ai ของ feature 00019)
 *
 * แก้เป็น "ตรงที่สุดชนะ": เทียบทุก URL ในเมนูแล้วเลือกอันที่ยาวที่สุดที่ยัง match
 * ผลข้างเคียงที่ตั้งใจ: /products ยังสว่างตอนอยู่ /products/123 (ไม่มีเมนูอื่นที่ยาวกว่าและ match)
 */
const BestMatchContext = createContext<string | null>(null)

/** match ตามขอบเขต segment — กัน /settings ไปติดกับ /settings-foo */
function pathMatches(pathname: string, url: string) {
  return pathname === url || pathname.startsWith(url.endsWith('/') ? url : `${url}/`)
}

function collectUrls(items: MenuItemType[]): string[] {
  return items.flatMap((i) => [...(i.url ? [i.url] : []), ...(i.children ? collectUrls(i.children) : [])])
}

const MenuItemWithChildren = ({ item, openMenuKey, setOpenMenuKey, level = 0 }: { item: MenuItemType; openMenuKey: string | null; setOpenMenuKey: (key: string | null) => void; level?: number }) => {
  const pathname = usePathname()
  const isTopLevel = level === 0

  const [localOpen, setLocalOpen] = useState(false)
  const [didAutoOpen, setDidAutoOpen] = useState(false)

  const isChildActive = useCallback(
    function checkChildren(children: MenuItemType[] = []): boolean {
      return children.some((child) => (child.url && pathname.startsWith(child.url)) || (child.children && checkChildren(child.children)))
    },
    [pathname]
  )

  const isActive = (item.url && pathname.startsWith(item.url)) || isChildActive(item.children)

  const isOpen = isTopLevel ? openMenuKey === item.slug : localOpen

  useEffect(() => {
    if (isActive && !didAutoOpen) {
      if (isTopLevel) {
        setOpenMenuKey(item.slug)
      } else {
        setLocalOpen(true)
      }
      setDidAutoOpen(true)
    }
  }, [isActive, didAutoOpen, isTopLevel, item.slug, setOpenMenuKey])

  const toggleOpen = (e: React.MouseEvent) => {
    if (item.children?.length) e.preventDefault()
    if (isTopLevel) {
      setOpenMenuKey(isOpen ? null : item.slug)
    } else {
      setLocalOpen((prev) => !prev)
    }
  }

  return (
    <li
      className={cn('menu-item hs-accordion', {
        active: isActive,
      })}
    >
      <Link href={item.url ?? '#'} onClick={toggleOpen} className={cn('hs-accordion-toggle menu-link', isActive && 'active')} aria-expanded={isOpen}>
        {item.icon && isTopLevel && (
          <span className="menu-icon">
            <Icon icon={item.icon} />
          </span>
        )}
        <span className="menu-text">{item.label}</span>
        {item.badge ? <span className={cn('badge text-white', item.badge.className)}>{item.badge.text}</span> : <span className="menu-arrow" />}
      </Link>

      <ul className={cn('sub-menu hs-accordion-content hs-accordion-group', { 'hidden': !isOpen })}>
        {(item.children || []).map((child) => (child.children ? <MenuItemWithChildren key={child.slug} item={child} openMenuKey={openMenuKey} setOpenMenuKey={setOpenMenuKey} level={level + 1} /> : <MenuItem key={child.slug} item={child} level={level + 1} />))}
      </ul>
    </li>
  )
}

const MenuItem = ({ item, level = 0 }: { item: MenuItemType; level?: number }) => {
  const isTopLevel = level === 0

  // สว่างเฉพาะเมนูที่ตรงที่สุด — ไม่ใช่ทุกอันที่ URL เป็นคำนำหน้า (ดู BestMatchContext ด้านบน)
  const bestMatch = useContext(BestMatchContext)
  const isActive = !!item.url && item.url === bestMatch
  if (!item.url) return null
  return (
    <li className={cn('menu-item', isActive && 'active')}>
      <Link href={item.url ?? '/'} className={cn('menu-link', isActive && 'active', item.isDisabled && 'disabled', item.isSpecial && 'special-menu')}>
        {item.icon && isTopLevel && (
          <span className="menu-icon">
            <Icon icon={item.icon} />
          </span>
        )}
        <span className="menu-text">{item.label}</span>
        {item.badge && <span className={cn('badge text-white', item.badge.className)}>{item.badge.text}</span>}
      </Link>
    </li>
  )
}

/**
 * แผงรายการย่อยที่เด้งออกด้านขวาของแถบเมนู (เมนูแบบกลุ่มของ seller — ตามเมนู GoChat, user 2026-12-04)
 * Base: gochat-v3 `src/components/nav-rail-v3.tsx` → Flyout (portal + วางตำแหน่งจากขอบขวาของแถบ)
 * portal ไป body เพราะแถบเมนูอยู่ใน SimpleBar ที่ overflow ตัด popover (docs/conventions/scroll-container-clips-popovers.md)
 */
const MenuFlyout = ({ group, parent, onClose }: { group: MenuItemType; parent: HTMLElement; onClose: () => void }) => {
  const ref = useRef<HTMLDivElement>(null)
  const bestMatch = useContext(BestMatchContext)
  const [pos, setPos] = useState<{ left: number; top: number; maxHeight: number } | null>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const r = parent.getBoundingClientRect()
    const rail = parent.closest('aside')?.getBoundingClientRect()
    const maxHeight = window.innerHeight - 16
    const h = Math.min(el.scrollHeight, maxHeight)
    // จอแคบ (เมนู offcanvas บนมือถือ) ขวามือไม่มีที่ — ดันกลับเข้าจอ ยอมทับแถบเมนู
    const left = Math.max(8, Math.min((rail?.right ?? r.right) + 8, window.innerWidth - el.offsetWidth - 8))
    setPos({ left, top: Math.max(8, Math.min(r.top - 6, window.innerHeight - h - 8)), maxHeight })
  }, [parent])

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (!ref.current?.contains(t) && !parent.contains(t)) onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      parent.focus()
      onClose()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose, parent])

  return createPortal(
    <div ref={ref} role="group" aria-label={group.label} className="menu-flyout" style={pos ?? { visibility: 'hidden' }}>
      {(group.children ?? []).filter((c) => c.url).map((c) => (
        <Link key={c.slug} href={c.url!} onClick={onClose} className={cn('dropdown-item', c.url === bestMatch && 'active', c.isDisabled && 'disabled')} aria-current={c.url === bestMatch ? 'page' : undefined}>
          {c.icon && (
            <span className="menu-flyout-icon">
              <Icon icon={c.icon} />
            </span>
          )}
          <span className="min-w-0 grow truncate">{c.label}</span>
          {c.badge && <span className={cn('badge text-white', c.badge.className)}>{c.badge.text}</span>}
        </Link>
      ))}
    </div>,
    document.body,
  )
}

/** แถวกลุ่ม: ไอคอน + ชื่อกลุ่ม + ลูกศรขวา — กดแล้วเปิดแผงรายการย่อย */
const MenuGroupRow = ({ group, open, onOpen, onClose }: { group: MenuItemType; open: boolean; onOpen: (el: HTMLElement) => void; onClose: () => void }) => {
  const bestMatch = useContext(BestMatchContext)
  const isActive = !!bestMatch && collectUrls(group.children ?? []).includes(bestMatch)
  return (
    <li className={cn('menu-item', isActive && 'active')}>
      <button type="button" className={cn('menu-link menu-group-toggle w-full text-start', isActive && 'active', open && 'is-open')} aria-expanded={open} aria-haspopup="true" onClick={(e) => (open ? onClose() : onOpen(e.currentTarget))}>
        {group.icon && (
          <span className="menu-icon">
            <Icon icon={group.icon} />
          </span>
        )}
        <span className="menu-text">{group.label}</span>
        <Icon icon="chevron-right" className="menu-group-chev" aria-hidden="true" />
      </button>
    </li>
  )
}

/** เมนูแบบกลุ่ม + ช่องค้นหาเมนู — กลุ่มที่เหลือรายการเดียวแสดงเป็นลิงก์ตรง */
const GroupedMenu = ({ items }: { items: MenuItemType[] }) => {
  const t = useT()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<{ slug: string; el: HTMLElement } | null>(null)
  const close = useCallback(() => setOpen(null), [])

  const query = q.trim().toLowerCase()
  const hits = query
    ? items.flatMap((g) => (g.children ?? [g]).filter((c) => c.url && (c.label.toLowerCase().includes(query) || g.label.toLowerCase().includes(query))))
    : []
  const openGroup = open && items.find((g) => g.slug === open.slug)

  return (
    <>
      <div className="menu-search px-2.5 pt-2 pb-1">
        <div className="input-icon-group">
          <Icon icon="search" className="input-icon text-default-400 text-base" />
          <input type="search" className="form-input form-input-sm w-full" placeholder={t.menu.searchPlaceholder} aria-label={t.menu.searchPlaceholder} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setQ('')} />
        </div>
      </div>
      <ul className="side-nav side-nav-grouped px-2.5 pb-16.5">
        {query ? (
          hits.length ? hits.map((c) => <MenuItem key={c.slug} item={c} />) : <li className="text-default-400 px-3 py-2 text-sm">{t.menu.searchEmpty}</li>
        ) : (
          items.map((g) => {
            const kids = g.children ?? [g]
            if (kids.length === 1 && !kids[0].children) return <MenuItem key={g.slug} item={kids[0]} />
            return <MenuGroupRow key={g.slug} group={g} open={open?.slug === g.slug} onOpen={(el) => setOpen({ slug: g.slug, el })} onClose={close} />
          })
        )}
      </ul>
      {openGroup && open && <MenuFlyout group={openGroup} parent={open.el} onClose={close} />}
    </>
  )
}

const AppMenu = ({ items = defaultMenuItems, grouped = false }: { items?: MenuItemType[]; grouped?: boolean }) => {
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null)
  const pathname = usePathname()

  // หา URL ที่ตรงกับ path ปัจจุบันมากที่สุดครั้งเดียวที่ระดับบนสุด แล้วส่งลงไปให้ทุกรายการเทียบ
  // (ถ้าให้แต่ละรายการตัดสินเอง มันไม่รู้ว่ามีเมนูอื่นที่ตรงกว่าอยู่)
  const bestMatch = useMemo(() => {
    const candidates = collectUrls(items).filter((u) => pathMatches(pathname, u))
    if (candidates.length === 0) return null
    return candidates.reduce((a, b) => (b.length > a.length ? b : a))
  }, [items, pathname])
  /**
   * เลื่อนหาเมนูที่ active — 🛑 **เฉพาะตอนที่มันไม่อยู่ในสายตาแล้วจริง ๆ**
   *
   * user report 2026-08-27 (หน้าแชท): "ครั้งแรกที่เข้ามันจะไม่เห็นภาพรวมร้านค้า (มันเหมือนมัน
   * auto scroll ลงมา)" — สูตรเดิมคือ `offsetTop - window.innerHeight * 0.4` ซึ่งเลื่อน *เสมอ*
   * และวัดด้วยความสูงของ **จอ** ไม่ใช่ของกล่องที่เลื่อน (rail ของหน้าแชทเริ่มใต้ topbar จึงเตี้ยกว่า)
   * ⇒ เมนูที่ active ถูกดันไปกลางจอ แล้วหัวรายการหลุดออกนอกกรอบตั้งแต่วินาทีแรก
   *
   * ตรรกะย้ายไป `computeMenuScrollTarget()` (ฟังก์ชันบริสุทธิ์ + เทส) — ที่นี่เหลือแค่อ่าน DOM
   */
  const scrollToActiveLink = () => {
    const activeItem: HTMLAnchorElement | null = document.querySelector('.menu-link.active')
    if (!activeItem) return
    const box = document.querySelector<HTMLElement>('#sidenav-menu .simplebar-content-wrapper')
    if (!box) return
    const target = computeMenuScrollTarget({
      itemTop: activeItem.offsetTop,
      itemHeight: activeItem.offsetHeight,
      scrollTop: box.scrollTop,
      clientHeight: box.clientHeight,
      scrollHeight: box.scrollHeight,
    })
    if (target === null) return
    scrollToElement(box, target, 500)
  }
  useEffect(() => {
    setTimeout(scrollToActiveLink, 150)
  }, [])

  return (
    <BestMatchContext.Provider value={bestMatch}>
    {grouped ? <GroupedMenu items={items} /> : (
    <ul className="side-nav hs-accordion-group px-2.5 pb-16.5">
      {items.map((item, idx) => (
        <Fragment key={idx}>
          {item.isTitle && (
            <li className="menu-title mt-0!">
              {' '}
              <span>{item.label}</span>
            </li>
          )}
          {(item.children || [item]).map((item, idx) => (
            <Fragment key={idx}>{item.children ? <MenuItemWithChildren key={item.slug} item={item} openMenuKey={openMenuKey} setOpenMenuKey={setOpenMenuKey} /> : <MenuItem key={item.slug} item={item} />}</Fragment>
          ))}
        </Fragment>
      ))}
    </ul>
    )}
    </BestMatchContext.Provider>
  )
}

export default AppMenu
