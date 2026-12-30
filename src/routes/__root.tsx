import { createRootRoute, Outlet } from '@tanstack/react-router'

import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { NotFoundPage } from '@/components/error-pages'
import { SiteTabs } from '@/components/site-tabs'
import { CookieConsent } from '@/components/cookie-consent'
import { BackToTop } from '@/components/back-to-top'
import { SiteFeedback } from '@/components/site-feedback'
import { SeasonalDecor } from '@/components/seasonal-decor'
import { SecretGift } from '@/components/secret-gift'

import '../styles.css'

const siteName = '5 «В» — сайт класса'
const siteDescription =
  'Сайт 5 «В» класса: домашнее задание на завтра, всё ДЗ и новости класса'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      {
        charSet: 'utf-8',
      },
      {
        name: 'viewport',
        content: 'width=device-width, initial-scale=1',
      },
      {
        title: siteName,
      },
      {
        name: 'description',
        content: siteDescription,
      },
      {
        property: 'og:title',
        content: siteName,
      },
      {
        property: 'og:description',
        content: siteDescription,
      },
      {
        property: 'og:type',
        content: 'website',
      },
      {
        name: 'twitter:card',
        content: 'summary',
      },
      { name: 'theme-color', content: '#2f4fb3' },
    ],
    links: [
      { rel: 'manifest', href: `${import.meta.env.BASE_URL}site.webmanifest` },
      { rel: 'icon', type: 'image/svg+xml', href: `${import.meta.env.BASE_URL}favicon.svg` },
      { rel: 'icon', type: 'image/png', sizes: '512x512', href: `${import.meta.env.BASE_URL}favicon.png` },
      { rel: 'icon', type: 'image/x-icon', href: `${import.meta.env.BASE_URL}favicon.ico` },
      { rel: 'apple-touch-icon', href: `${import.meta.env.BASE_URL}favicon.png` },
      { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
      {
        rel: 'preconnect',
        href: 'https://fonts.gstatic.com',
        crossOrigin: 'anonymous',
      },
      {
        rel: 'stylesheet',
        href: 'https://fonts.googleapis.com/css2?family=Caveat:wght@600;700&family=Marck+Script&family=Nunito:wght@400;600;700;800&display=swap&subset=cyrillic',
      },
    ],
  }),
  notFoundComponent: NotFoundPage,
  component: RootLayout,
})

function RootLayout() {
  return (
    <TooltipProvider>
      <SiteTabs />
      <Outlet />
      <Toaster />
      <CookieConsent />
      <BackToTop />
      <SiteFeedback />
      <SeasonalDecor />
      <SecretGift />
    </TooltipProvider>
  )
}

