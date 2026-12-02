import { useEffect } from 'react'

import App from './App.jsx'
import FloatingCart from './components/FloatingCart'
import { refreshCart } from './lib/cart'
import { Footer, Header } from './components/Layout'
import { match, useLocation } from './lib/router'
import { setCanonical } from './lib/meta'
import { trackPage } from './lib/track'
import { LoginPage, SignupPage, SocialSignupPage } from './pages/AuthPages'
import { GuidePage, PolicyPage, PrivacyPage, StoryPage, TermsPage } from './pages/InfoPages'
import {
  MyAddressesPage,
  MyCardPage,
  MyHomePage,
  MyOrderPage,
  MyOrdersPage,
  MyPasswordPage,
  MyProfilePage,
} from './pages/MyPages'
import { CartPage, CheckoutPage, OrderCompletePage, OrderLookupPage } from './pages/OrderPages'
import { ProductDetailPage, ProductListPage } from './pages/ProductPages'
import PayPages from './pay/PayPages.jsx'
import './shop.css'

// 경로 → 화면. 목록은 docs/shop-pages.md
export default function Root() {
  const { path } = useLocation()
  return (
    <>
      <Routes />
      <FloatingCart path={path} />
    </>
  )
}

function Routes() {
  const { path, query } = useLocation()
  // 방문 기록 — 화면이 바뀔 때마다 한 번 (자사 분석도구). 결제 돌아오는 주소(/pay/…)는 세지 않는다
  // 상품 목록은 분류(?cat=…)만 바꿔도 화면이 바뀌므로 한 번 더 센다 (2026-11-25 — 분류만 누르면 방문 기록이 안 남던 것)
  const listQs = path === '/products' ? query.toString() : ''
  useEffect(() => {
    if (!path.startsWith('/pay')) trackPage(listQs ? `${path}?${listQs}` : path)
  }, [path, listQs])
  useEffect(() => {
    refreshCart() // 장바구니 가격 새로고침 (2026-11-27)
  }, [])
  useEffect(() => setCanonical(path, query), [path, query])
  let m
  // 메인 = Today (기획 큐레이션). Story 는 MKT 팀 글이 올라갈 자리 (지금은 준비 중 화면)
  if (path === '/') return <App Header={Header} Footer={Footer} />
  if (path === '/story') return <StoryPage />
  if (path.startsWith('/pay')) return <PayPages />
  if (path === '/products') return <ProductListPage query={query} />
  if ((m = match('/products/:code', path))) return <ProductDetailPage key={m.code} code={m.code} />
  if (path === '/cart') return <CartPage />
  if (path === '/order/checkout') return <CheckoutPage />
  if (path === '/order/complete') return <OrderCompletePage query={query} />
  if (path === '/order/lookup') return <OrderLookupPage query={query} />
  if (path === '/login') return <LoginPage query={query} />
  if (path === '/signup') return <SignupPage query={query} />
  if (path === '/signup/social') return <SocialSignupPage />
  if (path === '/my') return <MyHomePage />
  if (path === '/my/orders') return <MyOrdersPage />
  if ((m = match('/my/orders/:code', path))) return <MyOrderPage key={m.code} code={m.code} />
  if (path === '/my/addresses') return <MyAddressesPage />
  if (path === '/my/profile') return <MyProfilePage />
  if (path === '/my/password') return <MyPasswordPage />
  if (path === '/my/card') return <MyCardPage />
  if (path === '/terms') return <TermsPage />
  if (path === '/privacy') return <PrivacyPage />
  if (path === '/guide') return <GuidePage />
  if (path === '/policy') return <PolicyPage />
  return (
    <>
      <Header />
      <main className="page narrow">
        <h1 className="page-title">페이지를 찾을 수 없어요</h1>
        <a href="/">홈으로</a>
      </main>
      <Footer />
    </>
  )
}
