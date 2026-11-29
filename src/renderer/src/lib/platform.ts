import { useEffect, useState } from 'react'
import { create } from 'zustand'

/** Touch screen (iPhone, iPad, touch laptops). */
export const isTouch = () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches

/** Phone-sized touch screen: SSH OS shows a home screen and full-screen apps instead of windows. */
export const isPhoneNow = () => isTouch() && Math.min(window.innerWidth, window.innerHeight) < 600

export function usePhone() {
  const [phone, setPhone] = useState(isPhoneNow)
  useEffect(() => {
    const f = () => setPhone(isPhoneNow())
    window.addEventListener('resize', f)
    return () => window.removeEventListener('resize', f)
  }, [])
  return phone
}

/** Phone navigation: whether the home screen is in front of the open apps. */
export const usePhoneNav = create<{ home: boolean; setHome: (v: boolean) => void }>((set) => ({
  home: true,
  setHome: (home) => set({ home }),
}))

/**
 * Touch devices: keep CSS variables in sync with the visible part of the screen, so full-screen
 * apps end above the on-screen keyboard instead of disappearing behind it.
 */
export function trackVisualViewport() {
  const vv = window.visualViewport
  if (!vv || !isTouch()) return
  const root = document.documentElement
  const update = () => {
    root.style.setProperty('--vvh', `${Math.round(vv.height)}px`)
    root.style.setProperty('--vvtop', `${Math.round(vv.offsetTop)}px`)
    root.classList.toggle('kb-open', window.innerHeight - vv.height > 120)
  }
  update()
  vv.addEventListener('resize', update)
  vv.addEventListener('scroll', update)
}
