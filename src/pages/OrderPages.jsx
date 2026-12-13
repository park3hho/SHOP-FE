import { useEffect, useMemo, useRef, useState } from 'react'

import { Agreements, emptyAgree, requiredOk } from '../components/Agreements'
import { Page } from '../components/Layout'
import { getProfile, kst, listAddresses, myOrder, PAY_METHOD, PROGRESS, useMember, won } from '../lib/api'
import { clearCart, getBuyNow, removeFromCart, setBuyNow, setQty, useCart } from '../lib/cart'
import { DiscountBadge, PriceRows } from '../components/Freight'
import { useFreight } from '../lib/freight'
import { checkPccc, createOrder, getMyCard, getOrder, getPayConfig, guestCancel, guestLookup, isGuest, payWithCard, payWithKakao, payWithNaver, payWithSavedCard } from '../lib/payments'
import { track } from '../lib/track'
import { Link, navigate } from '../lib/router'
import { GUEST_ITEMS, ORDER_ITEMS } from './agreeTexts'
import { Qty } from './ProductPages'

const sum = (lines) => lines.reduce((s, l) => s + l.price * l.qty, 0)

// 장바구니 /cart — 줄마다 선택 · 수량 · 삭제, 오른쪽 결제 예정 금액 + 주문하기
export function CartPage() {
  const items = useCart()
  const member = useMember()
  const [picked, setPicked] = useState(() => new Set(items.map((i) => i.sku)))
  useEffect(() => setPicked((s) => new Set([...s].filter((k) => items.some((i) => i.sku === k)))), [items])
  const chosen = items.filter((i) => picked.has(i.sku))
  const f = useFreight(chosen) // 해외 배송비 (예상) — 서버 스위치 켜졌을 때만
  const all = items.length > 0 && chosen.length === items.length
  const toggle = (sku) =>
    setPicked((s) => {
      const n = new Set(s)
      if (n.has(sku)) n.delete(sku)
      else n.add(sku)
      return n
    })
  const order = () => {
    setBuyNow(chosen)
    const to = '/order/checkout?buy=cart'
    navigate(member ? to : `/login?next=${encodeURIComponent(to)}`)
  }

  return (
    <Page>
      <h1 className="page-title">장바구니</h1>
      {!items.length ? (
        <div className="empty-box">
          <p>장바구니가 비어 있어요.</p>
          <Link className="btn-black inline" to="/products">
            상품 보러 가기
          </Link>
        </div>
      ) : (
        <div className="two-col">
          <div>
            <div className="cart-bar">
              <label>
                <input type="checkbox" checked={all} onChange={() => setPicked(all ? new Set() : new Set(items.map((i) => i.sku)))} /> 전체 선택 ({chosen.length}/{items.length})
              </label>
              <button className="text-btn" disabled={!chosen.length} onClick={() => removeFromCart(chosen.map((i) => i.sku))}>
                선택 삭제
              </button>
            </div>
            {items.map((i) => (
              <div className="line" key={i.sku}>
                <input type="checkbox" checked={picked.has(i.sku)} onChange={() => toggle(i.sku)} aria-label="선택" />
                <Link to={`/products/${i.code}`}>
                  <img src={i.img} alt="" />
                </Link>
                <div className="line-body">
                  <Link className="name" to={`/products/${i.code}`}>
                    {i.name}
                  </Link>
                  <div className="muted">{i.option}</div>
                  <DiscountBadge score={i.dscore} />
                  <Qty value={i.qty} onChange={(n) => setQty(i.sku, n)} onRemove={() => removeFromCart([i.sku])} />
                </div>
                <div className="line-price">
                  <b>{won(i.price * i.qty)}</b>
                  <button className="text-btn" onClick={() => removeFromCart([i.sku])}>
                    삭제
                  </button>
                </div>
              </div>
            ))}
          </div>
          <aside className="summary">
            <h2>결제 예정 금액</h2>
            <dl>
              <PriceRows q={f.on ? f.data : null} listSum={sum(chosen)} loading={f.loading} />
            </dl>
            <div className="summary-total">
              <span>합계</span>
              <b>{won(f.on && f.data ? f.data.total : sum(chosen))}</b>
            </div>
            <button className="btn-black" disabled={!chosen.length} onClick={order}>
              {chosen.length}개 주문하기
            </button>
          </aside>
        </div>
      )}
    </Page>
  )
}

const EMPTY_ADDR = { name: '', phone: '', zip: '', addr1: '', addr2: '' }

// 카카오 우편번호 — 무료, 키 없음. t1.daumcdn.net 은 2026년 말 종료 → t1.kakaocdn.net (2026-12-13, 서비스 공지)
let postcodeLoading = null
const POSTCODE_THEME = {
  bgColor: '#FFFFFF',
  searchBgColor: '#FFFFFF',
  contentBgColor: '#FFFFFF',
  pageBgColor: '#FFFFFF',
  textColor: '#111111',
  queryTextColor: '#111111',
  postcodeTextColor: '#FF4800',
  emphTextColor: '#111111',
  outlineColor: '#E4E4E4',
}
const openPostcode = (onPick) => {
  postcodeLoading ??= new Promise((resolve, reject) => {
    if (window.daum?.Postcode || window.kakao?.Postcode) return resolve()
    const s = document.createElement('script')
    s.src = 'https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js'
    s.onload = resolve
    s.onerror = () => {
      postcodeLoading = null
      reject(new Error('우편번호 찾기를 불러오지 못했어요'))
    }
    document.head.appendChild(s)
  })
  // 새 창 대신 화면 위 레이어 (모바일 · 팝업 차단에서도 동작). PC = 가운데 창, 휴대폰 = 전체 화면 (2026-12-13 재디자인)
  return postcodeLoading.then(() => {
    const Postcode = window.kakao?.Postcode || window.daum.Postcode
    const layer = document.createElement('div')
    layer.className = 'postcode-layer'
    layer.innerHTML =
      '<div class="postcode-box" role="dialog" aria-modal="true" aria-label="주소 찾기">' +
      '<div class="postcode-head"><b>주소 찾기</b><button type="button" class="postcode-close" aria-label="닫기">✕</button></div>' +
      '<p class="postcode-hint">도로명 · 지번 · 건물명으로 검색해 주세요</p>' +
      '<div class="postcode-body"></div></div>'
    const prevOverflow = document.body.style.overflow
    const onKey = (e) => e.key === 'Escape' && close()
    const close = () => {
      layer.remove()
      document.body.style.overflow = prevOverflow
      document.removeEventListener('keydown', onKey)
    }
    layer.querySelector('.postcode-close').onclick = close
    layer.onclick = (e) => e.target === layer && close()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden' // 뒤 화면이 같이 스크롤되지 않게
    document.body.appendChild(layer)
    new Postcode({
      oncomplete: (d) => {
        onPick({ zip: d.zonecode, addr1: d.roadAddress || d.jibunAddress })
        close()
      },
      width: '100%',
      height: '100%',
      theme: POSTCODE_THEME,
      hideMapBtn: true,
      hideEngBtn: true,
      focusInput: true,
    }).embed(layer.querySelector('.postcode-body'))
  })
}

export function AddressFields({ value, onChange }) {
  const set = (k) => (e) => onChange({ ...value, [k]: e.target.value })
  const detail = useRef(null)
  // 주소 고르면 상세 주소 칸으로 바로
  const find = () =>
    openPostcode((a) => {
      onChange({ ...value, ...a })
      setTimeout(() => detail.current?.focus(), 50)
    }).catch((e) => alert(e.message))
  return (
    <div className="fields">
      <label>
        받는 분
        <input value={value.name} onChange={set('name')} maxLength={30} />
      </label>
      <label>
        휴대폰
        <input value={value.phone} onChange={set('phone')} inputMode="tel" placeholder="010-0000-0000" />
      </label>
      {/* 주소 — label 안에 버튼을 두면 누른 게 우편번호 칸으로 가던 것 → 따로 둠. 칸 자체를 눌러도 검색 */}
      <div className="addr-field" role="group" aria-label="주소">
        <span className="addr-label">주소</span>
        {value.addr1 ? (
          <div className="addr-picked">
            <button type="button" className="addr-main" onClick={find}>
              <span className="addr-zip">{value.zip}</span>
              <span>{value.addr1}</span>
            </button>
            <button type="button" className="addr-change" onClick={find}>
              변경
            </button>
          </div>
        ) : (
          <button type="button" className="addr-search" onClick={find}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
              <path d="M15.5 15.5L20 20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            주소 찾기
          </button>
        )}
        <input ref={detail} value={value.addr2} onChange={set('addr2')} placeholder="상세 주소 (동 · 호수)" maxLength={100} aria-label="상세 주소" />
      </div>
    </div>
  )
}

// KCP 결제창 간편결제 — 고객이 카카오페이·네이버페이·토스페이 앱에 저장해 둔 카드로 결제 (2026-11-24)
const EASY = { kcp_kakao: 'KAKAOPAY', kcp_naver: 'NAVERPAY', kcp_toss: 'TOSSPAY' }
const payOn = (cfg, k) => (EASY[k] ? !!cfg?.easy?.enabled : !!cfg?.[k]?.enabled) // 간편결제는 KCP 가맹 설정이 켜진 뒤 (SHOP_KCP_EASY=1)

// 주문서 /order/checkout — 주문 상품 · 배송지 · 개인통관고유부호 · 결제수단 · 동의 → 결제
export function CheckoutPage() {
  const member = useMember()
  // 비회원 주문 (2026-12-03) — 로그인 화면에서 '비회원으로 주문하기'를 누른 탭. 로그인하면 회원 주문으로
  const guest = !member && isGuest()
  const AGREE = guest ? [...GUEST_ITEMS, ...ORDER_ITEMS] : ORDER_ITEMS
  const lines = useMemo(() => getBuyNow() || [], [])
  const [addrs, setAddrs] = useState([])
  const [addrId, setAddrId] = useState('new')
  const [addr, setAddr] = useState(EMPTY_ADDR)
  const [saveAddr, setSaveAddr] = useState(true)
  const [memo, setMemo] = useState('')
  const [pccc, setPccc] = useState('')
  const [savePccc, setSavePccc] = useState(true)
  const [pcccChk, setPcccChk] = useState(null) // 관세청 확인 결과 { ok, message } — 부호 · 받는 분 · 휴대폰 · 우편번호가 다 찬 뒤 자동
  const [pay, setPay] = useState('')
  const [cfg, setCfg] = useState(null)
  const [agree, setAgree] = useState(emptyAgree([...GUEST_ITEMS, ...ORDER_ITEMS])) // 구매 진행 · 제3자 제공 · 국외 이전 (모두 필수)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // 등록 카드 결제 (빌링키, 2026-11-24) — 서버 스위치가 켜져 있고 카드를 등록한 회원만
  const [saved, setSaved] = useState(null) // { card, pin_set }
  const [pin, setPin] = useState('')
  const [billOrder, setBillOrder] = useState(null) // 비밀번호를 틀려 다시 누를 때 같은 주문을 쓴다
  const f = useFreight(lines) // 해외 배송비 (예상) — 주문 만들 때 서버가 다시 계산해 합계에 넣는다

  // 통관부호 자동 확인 (관세청) — 13자리가 차고 받는 분 이름 · 휴대폰 · 우편번호가 있으면 잊지 않고 알려 준다. 못 확인해도(관세청 장애) 주문은 막지 않는다.
  useEffect(() => {
    setPcccChk(null)
    if (pccc.length !== 13 || !/^P\d{12}$/.test(pccc)) return
    if (!addr.name || !addr.phone || !addr.zip) {
      setPcccChk({ ok: null, message: '받는 분 이름 · 휴대폰 · 우편번호를 넣으면 관세청에 바로 확인해 드려요.' })
      return
    }
    let live = true
    const t = setTimeout(() => {
      checkPccc(pccc, addr.name, addr.phone, addr.zip)
        .then((r) => live && setPcccChk(r))
        .catch(() => live && setPcccChk({ ok: null, message: '지금은 관세청 확인이 안 돼요. 그대로 주문하셔도 돼요.' }))
    }, 600)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [pccc, addr.name, addr.phone, addr.zip])

  useEffect(() => {
    if (member === null && !guest) navigate(`/login?next=${encodeURIComponent('/order/checkout')}`, { replace: true })
    if (!member && !guest) return
    if (member) {
    listAddresses().then((list) => {
      setAddrs(list)
      const def = list.find((a) => a.is_default)
      if (def) {
        setAddrId(String(def.id))
        setAddr(def)
      }
    })
    getProfile().then((p) => {
      if (p.pccc) setPccc(p.pccc)
      if (!addr.name) setAddr((a) => ({ ...a, name: a.name || p.name, phone: a.phone || p.phone || '' }))
    })
    }
    getPayConfig().then((c) => {
      setCfg(c)
      setPay(c.card.enabled ? 'card' : c.kakao.enabled ? 'kakao' : c.naver.enabled ? 'naver' : '')
      if (member && c.billing?.enabled)
        getMyCard()
          .then((s) => {
            if (s.card) {
              setSaved(s)
              setPay('saved')
            }
          })
          .catch(() => {})
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member])

  if (!lines.length)
    return (
      <Page narrow>
        <h1 className="page-title">주문서</h1>
        <p className="empty">주문할 상품이 없어요.</p>
        <Link to="/cart">장바구니로</Link>
      </Page>
    )

  const total = sum(lines)
  const grand = f.on && f.data ? f.data.total : total   // 서버 견적 (주문 만들 때 다시 계산)
  const feeWait = f.on && !f.data // 배송비 계산 전에는 결제 못 함
  const submit = async () => {
    setError('')
    if (feeWait) return setError('배송비를 계산하고 있어요. 잠시 뒤 다시 눌러 주세요')
    if (!pay) return setError('결제 수단을 골라 주세요')
    if (guest && !/^01\d[-\s]?\d{3,4}[-\s]?\d{4}$/.test((addr.phone || '').trim())) return setError('휴대폰 번호를 넣어 주세요. 주문 조회에 써요')
    if (!requiredOk(AGREE, agree)) return setError('주문 동의 항목에 모두 동의해 주세요')
    if (pay === 'saved' && !saved?.pin_set) return setError('마이페이지 › 결제 카드에서 결제 비밀번호를 먼저 정해 주세요')
    if (pay === 'saved' && !/^\d{6}$/.test(pin)) return setError('결제 비밀번호 6자리를 넣어 주세요')
    setBusy(true)
    if (pay === 'saved' && billOrder) {
      try {
        const paid = await payWithSavedCard(billOrder, pin)
        if (paid?.status === 'paid') window.location.replace(`/order/complete?order=${encodeURIComponent(paid.code)}`)
      } catch (e) {
        setError(e.message)
        setPin('')
        setBusy(false)
      }
      return
    }
    track('begin_checkout', { value: grand })
    try {
      const order = await createOrder(
        lines.map((l) => ({ sku: l.sku, qty: l.qty })),
        {
          shipping: { name: addr.name, phone: addr.phone, zip: addr.zip, addr1: addr.addr1, addr2: addr.addr2 },
          pccc,
          memo,
          agree: true,
          save_address: !guest && addrId === 'new' && saveAddr,
          save_pccc: !guest && savePccc,
          ...(guest ? { guest: true, guest_agree: true } : {}),
        },
      )
      sessionStorage.setItem('shop.checkoutFrom', new URLSearchParams(window.location.search).get('buy') || '')
      sessionStorage.setItem('shop.checkoutSkus', JSON.stringify(lines.map((l) => l.sku)))
      if (pay === 'saved') {
        setBillOrder(order.code)
        const paid = await payWithSavedCard(order.code, pin)
        if (paid?.status === 'paid') window.location.replace(`/order/complete?order=${encodeURIComponent(paid.code)}`)
        return
      }
      if (pay === 'card' || EASY[pay]) {
        // PC 는 결제창이 이 화면 위에 뜨고, 끝나면 바로 주문 완료로 (휴대폰은 페이지 이동)
        const paid = await payWithCard(order.code, EASY[pay])
        if (paid?.status === 'paid') window.location.replace(`/order/complete?order=${encodeURIComponent(paid.code)}`)
        return
      } else if (pay === 'kakao') await payWithKakao(order.code)
      else await payWithNaver(order.code)
      // 결제창으로 넘어가지 못했으면 (팝업 차단 등) 다시 누를 수 있게
      setTimeout(() => setBusy(false), 6000)
    } catch (e) {
      setError(e.message)
      if (pay === 'saved') setPin('')
      setBusy(false)
    }
  }

  return (
    <Page>
      <h1 className="page-title">주문서</h1>
      <div className="two-col">
        <div className="sections">
          <section>
            <h2>주문 상품 {lines.length}개</h2>
            {lines.map((l) => (
              <div className="line compact" key={l.sku}>
                <img src={l.img} alt="" />
                <div className="line-body">
                  <div className="name">{l.name}</div>
                  <div className="muted">
                    {l.option} · {l.qty}개
                  </div>
                </div>
                <b>{won(l.price * l.qty)}</b>
              </div>
            ))}
          </section>

          <section>
            <h2>배송 정보</h2>
            {addrs.length > 0 && (
              <div className="addr-tabs">
                {addrs.map((a) => (
                  <button
                    key={a.id}
                    className={addrId === String(a.id) ? 'on' : ''}
                    onClick={() => {
                      setAddrId(String(a.id))
                      setAddr(a)
                    }}
                  >
                    {a.label || a.name}
                    {a.is_default ? ' (기본)' : ''}
                  </button>
                ))}
                <button
                  className={addrId === 'new' ? 'on' : ''}
                  onClick={() => {
                    setAddrId('new')
                    setAddr(EMPTY_ADDR)
                  }}
                >
                  새로 입력
                </button>
              </div>
            )}
            {guest && <p className="muted small">비회원 주문은 주문번호와 이 휴대폰 번호로 조회해요.</p>}
            <AddressFields value={addr} onChange={(v) => setAddr(v)} />
            {!guest && addrId === 'new' && (
              <label className="check">
                <input type="checkbox" checked={saveAddr} onChange={(e) => setSaveAddr(e.target.checked)} /> 내 배송지에 저장
              </label>
            )}
            <label className="field">
              배송 메모
              <input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="예: 문 앞에 놓아 주세요" maxLength={100} />
            </label>
          </section>

          <section>
            <h2>개인통관고유부호</h2>
            <p className="muted small">해외에서 받는 분 이름으로 통관해요. 받는 분과 같은 사람의 부호여야 해요.</p>
            <a className="btn" href="https://ecos.customs.go.kr/ecp/index.do" target="_blank" rel="noreferrer" style={{ display: 'block', textAlign: 'center', margin: '10px 0', padding: '13px 12px', background: '#000', color: '#fff', fontWeight: 700, textDecoration: 'none' }}>
              내 통관부호 찾기 · 발급하기 (관세청)
            </a>
            <p className="muted small" style={{ margin: '0 0 8px' }}>
              관세청에서 &lsquo;개인통관고유부호를 알고 싶으신가요?&rsquo; → 본인인증 → 부호 복사 → 아래에 붙여넣기. 없으면 같은 곳에서 바로 발급돼요 (무료).
            </p>
            <input className="input" value={pccc} onChange={(e) => setPccc(e.target.value.toUpperCase().replace(/[^P0-9]/g, ''))} placeholder="P로 시작하는 13자리" maxLength={13} inputMode="text" autoComplete="off" />
            {pccc.length < 13 && navigator.clipboard?.readText && (
              <button
                type="button"
                className="link small"
                style={{ margin: '6px 0 0', background: 'none', border: 0, padding: 0, textDecoration: 'underline', cursor: 'pointer' }}
                onClick={async () => {
                  try {
                    const t = ((await navigator.clipboard.readText()) || '').toUpperCase().replace(/[^P0-9]/g, '')
                    if (/^P\d{12}/.test(t)) setPccc(t.slice(0, 13))
                  } catch {
                    /* 복사한 값을 못 읽으면 직접 붙여넣기 */
                  }
                }}
              >
                복사한 통관부호 붙여넣기
              </button>
            )}
            {pccc.length === 13 && pcccChk && (
              <p className="small" style={{ margin: '6px 0 0', color: pcccChk.ok === true ? '#1a7f37' : pcccChk.ok === false ? '#c0392b' : undefined }}>
                {pcccChk.ok === true ? '✓ ' : ''}
                {pcccChk.message}
                {pcccChk.ok === false && ' 그대로 주문은 되지만 통관이 늦어질 수 있어요.'}
              </p>
            )}
            {pccc.length === 13 && !pcccChk && <p className="muted small" style={{ margin: '6px 0 0' }}>관세청에 확인하는 중…</p>}
            {!guest && (
              <label className="check">
                <input type="checkbox" checked={savePccc} onChange={(e) => setSavePccc(e.target.checked)} /> 회원정보에 저장
              </label>
            )}
          </section>

          <section>
            <h2>결제 수단</h2>
            <div className="pay-pick">
              {saved?.card && (
                <button className={pay === 'saved' ? 'on' : ''} onClick={() => setPay('saved')}>
                  등록 카드로 결제 ({saved.card.issuer || '카드'} {saved.card.last4 ? `****${saved.card.last4}` : ''})
                </button>
              )}
              {[
                ['card', '신용·체크카드'],
                ['kcp_kakao', '카카오페이'],
                ['kcp_naver', '네이버페이'],
                ['kcp_toss', '토스페이'],
                ['kakao', '카카오페이'],
                ['naver', '네이버페이'],
              ]
                .filter(([k]) => !cfg?.live || payOn(cfg, k)) // 오픈 뒤엔 못 쓰는 결제수단은 숨김
                // 간편결제는 KCP 결제창 쪽을 쓰고, 카카오페이·네이버페이 직접 연동이 열리면 그쪽만 보인다
                .filter(([k]) => (k === 'kcp_kakao' ? !cfg?.kakao?.enabled : k === 'kcp_naver' ? !cfg?.naver?.enabled : true))
                .filter(([k]) => (k === 'kakao' || k === 'naver' ? !!cfg?.[k]?.enabled : true))
                .map(([k, label]) => (
                <button key={k} className={`${pay === k ? 'on' : ''} ${k.replace('kcp_', '')}`} disabled={!payOn(cfg, k)} onClick={() => setPay(k)}>
                  {label}
                </button>
              ))}
            </div>
            {pay === 'saved' && (
              <label className="field">
                결제 비밀번호 6자리
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder={saved?.pin_set ? '●●●●●●' : '마이페이지에서 먼저 정해 주세요'}
                  disabled={!saved?.pin_set}
                />
              </label>
            )}
            {cfg && cfg[pay === 'saved' ? 'billing' : EASY[pay] ? 'card' : pay]?.test && <p className="muted small">개발 중이라 실제로 결제되지 않아요.</p>}
          </section>
        </div>

        <aside className="summary">
          <h2>결제 금액</h2>
          <dl>
            <PriceRows q={f.on ? f.data : null} listSum={total} loading={f.loading} />
          </dl>
          <div className="summary-total">
            <span>최종 결제 금액</span>
            <b>{won(grand)}</b>
          </div>
          <div className="agree">
            <Agreements items={AGREE} value={agree} onChange={(v) => (setAgree(v), setError(''))} allLabel="주문 내용 확인 · 전체 동의" />
          </div>
          {error && <p className="error">{error}</p>}
          <button className="btn-black" disabled={busy} onClick={submit}>
            {busy ? '결제창 여는 중…' : feeWait ? '배송비 계산 중…' : `${won(grand)} 결제하기`}
          </button>
        </aside>
      </div>
    </Page>
  )
}

// 주문 완료 /order/complete?order=
export function OrderCompletePage({ query }) {
  const code = query.get('order')
  const member = useMember()
  const [o, setO] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    // 장바구니에서 주문했으면 주문한 줄만 장바구니에서 뺀다
    if (sessionStorage.getItem('shop.checkoutFrom') === 'cart') {
      try {
        removeFromCart(JSON.parse(sessionStorage.getItem('shop.checkoutSkus')) || [])
      } catch {
        clearCart()
      }
    }
    sessionStorage.removeItem('shop.checkoutFrom')
    // 주문한 브라우저(token) 먼저, 안 되면 회원 주문으로 — 비회원 · 시험 상품 주문도 보이게
    getOrder(code)
      .catch(() => myOrder(code))
      .then((d) => {
        setO(d)
        // 결제 완료 기록 — 같은 주문은 이 브라우저에서 한 번만
        if (d && ['paid', 'ordered'].includes(d.status || 'paid') && !sessionStorage.getItem(`shop.tracked.${code}`)) {
          sessionStorage.setItem(`shop.tracked.${code}`, '1')
          track('purchase', { order: code, value: d.total_amount })
        }
      })
      .catch((e) => setError(e.message))
  }, [code])
  if (error)
    return (
      <Page narrow>
        <div className="done">
          <h1>주문을 찾지 못했어요</h1>
          <p className="muted">주문한 기기에서 다시 열거나, 로그인한 뒤 마이페이지에서 확인해 주세요.</p>
          <p className="muted small">
            비회원으로 주문했다면 <Link to={`/order/lookup?order=${encodeURIComponent(code || '')}`}>비회원 주문 조회</Link>
          </p>
          <div className="done-links">
            <Link className="btn-black inline" to="/my/orders">
              내 주문 보기
            </Link>
            <Link className="btn-line inline" to="/products">
              쇼핑 계속하기
            </Link>
          </div>
        </div>
      </Page>
    )
  if (!o) return <Page narrow />
  return <OrderDone o={o} guest={member === null && isGuest()} />
}

// 비회원 주문 조회 /order/lookup — 주문번호 + 주문할 때 넣은 휴대폰 (2026-12-03). 결제 완료 · 주문 접수 단계면 바로 취소
export function OrderLookupPage({ query }) {
  const [code, setCode] = useState(query?.get('order') || '')
  const [phone, setPhone] = useState('')
  const [o, setO] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [reason, setReason] = useState('단순 변심')
  if (o)
    return (
      <OrderDone o={o} guest lookup>
        {o.can_cancel && (
          <section className="od-sec">
            <h2>주문 취소</h2>
            <p className="muted small">상품 준비 전이라 바로 취소되고, 결제 금액은 전액 돌려드려요.</p>
            <select className="select" value={reason} onChange={(e) => setReason(e.target.value)}>
              {['단순 변심', '주문 실수', '배송이 오래 걸려서', '기타'].map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
            {error && <p className="error">{error}</p>}
            <button
              className="btn-line"
              disabled={busy}
              onClick={async () => {
                if (!window.confirm('이 주문을 취소할까요?')) return
                setBusy(true)
                setError('')
                try {
                  setO(await guestCancel(o.code, phone, reason))
                } catch (e) {
                  setError(e.message)
                }
                setBusy(false)
              }}
            >
              {busy ? '취소 중…' : '주문 취소하기'}
            </button>
          </section>
        )}
      </OrderDone>
    )
  return (
    <Page narrow>
      <form
        className="auth"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setError('')
          try {
            setO(await guestLookup(code.trim(), phone))
          } catch (err) {
            setError(err.message)
          }
          setBusy(false)
        }}
      >
        <h1>비회원 주문 조회</h1>
        <p className="muted small">주문 완료 화면의 주문번호와 주문할 때 넣은 휴대폰 번호를 넣어 주세요.</p>
        <input className="input" placeholder="주문번호 (SO-로 시작)" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} required autoCapitalize="characters" />
        <input className="input" placeholder="휴대폰 번호" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required />
        {error && <p className="error">{error}</p>}
        <button className="btn-black" disabled={busy}>
          {busy ? '조회 중…' : '조회하기'}
        </button>
        <p className="auth-links">
          회원이세요? <Link to="/login?next=%2Fmy%2Forders">로그인하고 내 주문 보기</Link>
        </p>
      </form>
    </Page>
  )
}

// 주문 완료 화면 — 위에서 아래로: 완료 표시 · 주문번호 / 배송 진행 / 주문 상품 / 결제 · 배송지 / 버튼
const ARRIVE_DAYS = [7, 14] // 해외직배송 안내 (상품 상세와 같은 문구)
const md = (d) => `${d.getMonth() + 1}월 ${d.getDate()}일`

function OrderDone({ o, guest = false, lookup = false, children }) {
  const paid = o.status === 'paid'
  const [copied, setCopied] = useState(false)
  const d = o.delivery
  const base = new Date(o.paid_at || o.created_at)
  const eta = ARRIVE_DAYS.map((n) => md(new Date(base.getTime() + n * 86400000)))
  const next = d && d.steps[d.level + 1]
  const ship = o.shipping
  return (
    <Page narrow>
      <div className="od">
        <section className="od-head">
          <span className={`od-mark ${paid ? '' : 'wait'}`} aria-hidden="true">
            {paid ? (
              <svg viewBox="0 0 24 24" width="28" height="28">
                <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            ) : (
              '!'
            )}
          </span>
          <p className="od-eyebrow">{paid ? 'ORDER COMPLETE' : 'ORDER'}</p>
          <h1>{paid && !lookup ? '주문이 완료됐어요' : PROGRESS[o.progress] || '주문 확인'}</h1>
          <p className="muted">
            {paid ? '주문해 주셔서 감사해요. 현지에서 상품을 준비해 보내 드릴게요.' : '결제가 끝나지 않았어요.'}
          </p>
          <button
            className="od-code"
            onClick={() => {
              navigator.clipboard?.writeText(o.code)
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            }}
          >
            주문번호 <b>{o.code}</b> <span className="muted">{copied ? '복사했어요' : '복사'}</span>
          </button>
          {o.test && <p className="od-test">개발 중이라 실제로 결제되지 않았어요</p>}
        </section>

        {paid && d && (
          <section className="od-sec">
            <div className="od-sec-head">
              <h2>배송 진행</h2>
              <span className="muted small">
                {d.level >= 7 ? '배송 완료' : `도착 예정 ${eta[0]} ~ ${eta[1]}`}
              </span>
            </div>
            <div className="od-bar" aria-label={`${d.steps.length}단계 중 ${d.level + 1}단계`}>
              {d.steps.map((s) => (
                <span key={s.key} className={s.done ? 'on' : ''} />
              ))}
            </div>
            <div className="od-now">
              <b>{d.label}</b>
              {d.steps[d.level]?.at && <span className="muted small">{kst(d.steps[d.level].at)}</span>}
            </div>
            {next && <p className="muted small">다음 단계 · {next.label}</p>}
          </section>
        )}

        <section className="od-sec">
          <div className="od-sec-head">
            <h2>주문 상품</h2>
            <span className="muted small">{o.quantity}개</span>
          </div>
          <ul className="od-items">
            {(o.items || []).map((it, i) => (
              <li key={i}>
                {it.img ? <img src={it.img} alt="" /> : <span className="od-noimg" />}
                <div>
                  <p>{it.name}</p>
                  <p className="muted small">
                    {won(it.unit_price)} · {it.qty}개
                  </p>
                </div>
                <b>{won(it.amount)}</b>
              </li>
            ))}
          </ul>
        </section>

        <section className="od-sec od-two">
          <div>
            <h2>결제 정보</h2>
            <dl className="od-kv">
              <dt>결제 수단</dt>
              <dd>{PAY_METHOD[o.provider] || '-'}</dd>
              <dt>결제 일시</dt>
              <dd>{o.paid_at ? kst(o.paid_at) : '-'}</dd>
              {o.discount > 0 && (
                <>
                  <dt>다건구매 할인</dt>
                  <dd>−{won(o.discount)}</dd>
                </>
              )}
              <dt className="od-total">결제 금액</dt>
              <dd className="od-total">{won(o.total_amount)}</dd>
            </dl>
          </div>
          <div>
            <h2>배송지</h2>
            {ship ? (
              <dl className="od-kv">
                <dt>받는 분</dt>
                <dd>{ship.name}</dd>
                <dt>주소</dt>
                <dd>
                  {ship.addr1} {ship.addr2}
                </dd>
                {ship.memo && (
                  <>
                    <dt>메모</dt>
                    <dd>{ship.memo}</dd>
                  </>
                )}
              </dl>
            ) : (
              <p className="muted small">배송이 없는 주문이에요.</p>
            )}
          </div>
        </section>

        {children}

        {guest && !lookup && (
          <p className="muted small">비회원 주문이에요. 주문번호와 휴대폰 번호로 배송 현황을 볼 수 있어요. 주문번호를 복사해 두세요.</p>
        )}
        <div className="od-links">
          {!guest ? (
            <Link className="btn-black" to={`/my/orders/${o.code}`}>
              배송 현황 보기
            </Link>
          ) : (
            !lookup && (
              <Link className="btn-black" to={`/order/lookup?order=${encodeURIComponent(o.code)}`}>
                비회원 주문 조회
              </Link>
            )
          )}
          <Link className="btn-line" to="/products">
            쇼핑 계속하기
          </Link>
        </div>
      </div>
    </Page>
  )
}
