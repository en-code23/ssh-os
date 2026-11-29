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
