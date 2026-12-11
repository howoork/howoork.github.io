import { useEffect, useState } from 'react'
import { ArrowUp } from 'lucide-react'

/** Floating shortcut that appears after the visitor scrolls down the page. */
export function BackToTop() {
  const [isVisible, setIsVisible] = useState(false)

  useEffect(() => {
    const updateVisibility = () => {
      const shouldBeVisible = window.scrollY > 320
      setIsVisible((current) => (current === shouldBeVisible ? current : shouldBeVisible))
    }

    updateVisibility()
    window.addEventListener('scroll', updateVisibility, { passive: true })
    return () => window.removeEventListener('scroll', updateVisibility)
  }, [])

  if (!isVisible) return null

  const scrollToTop = () => {
    const prefersReducedMotion =
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      document.documentElement.classList.contains('reduce-site-motion')

    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    })
  }

  return (
    <button
      type="button"
      className="back-to-top"
      onClick={scrollToTop}
      aria-label="Вернуться наверх"
      title="Наверх"
    >
      <ArrowUp aria-hidden="true" size={21} strokeWidth={2.5} />
    </button>
  )
}
