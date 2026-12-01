// 장바구니 — 이 브라우저 localStorage. 가격은 표시용(담을 때 값)이고, 주문할 때 서버가 다시 계산한다.
// 한 줄: { sku, code, name, option, price, img, qty }
import { useEffect, useState } from 'react'

const KEY = 'shop.cart'
export const MAX_QTY = 30 // 상품 하나에 최대 30개 (2026-12-01 사용자)
const listeners = new Set()

const read = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || []
  } catch {
    return []
  }
}
const write = (items) => {
  localStorage.setItem(KEY, JSON.stringify(items))
  listeners.forEach((l) => l(items))
}

export const getCart = read
export const addToCart = (line) => {
  const items = read()
  const found = items.find((i) => i.sku === line.sku)
  if (found) found.qty = Math.min(MAX_QTY, found.qty + line.qty)
  else items.push({ ...line, qty: Math.min(MAX_QTY, line.qty) })
  write(items)
}
export const setQty = (sku, qty) =>
  write(read().map((i) => (i.sku === sku ? { ...i, qty: Math.max(1, Math.min(MAX_QTY, qty)) } : i)))
export const removeFromCart = (skus) => write(read().filter((i) => !skus.includes(i.sku)))
export const clearCart = () => write([])

// 바로구매 — 장바구니와 따로, 주문서가 한 번 읽는다
const BUY_KEY = 'shop.buyNow'
export const setBuyNow = (lines) => sessionStorage.setItem(BUY_KEY, JSON.stringify(lines))
export const getBuyNow = () => {
  try {
    return JSON.parse(sessionStorage.getItem(BUY_KEY)) || null
  } catch {
    return null
  }
}

export function useCart() {
  const [items, setItems] = useState(read)
  useEffect(() => {
    listeners.add(setItems)
    const onStorage = (e) => e.key === KEY && setItems(read())
    window.addEventListener('storage', onStorage)
    return () => {
      listeners.delete(setItems)
      window.removeEventListener('storage', onStorage)
    }
  }, [])
  return items
}

// 가격 새로고침 (2026-11-27 배송비 별도 전환) — 담을 때 가격이라 체계가 바뀌면 예전 값이 남는다.
// 앱 켤 때 한 번: 서버 가격으로 바꾸고, 지금 안 파는 줄(예전 묶음 등)은 뺀다.
export async function refreshCart() {
  const items = read()
  if (!items.length) return
  try {
    const res = await fetch('/api/shop/cart/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ skus: items.map((i) => i.sku) }),
    })
    if (!res.ok) return
    const { prices, names = {} } = await res.json()
    // 이름 · 옵션도 서버 값으로 (중국어 · 포장 무게 · 상자 크기 뺀 표시명, 2026-11-27)
    const next = items
      .filter((i) => prices[i.sku] != null)
      .map((i) => ({ ...i, price: prices[i.sku], ...(names[i.sku] || {}) }))
    if (JSON.stringify(next) !== JSON.stringify(items)) write(next)
  } catch {
    /* 오프라인이면 그대로 */
  }
}
