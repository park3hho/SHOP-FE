// 해외 배송비 (예상) 줄 · 운임부담점수 — 플로팅 장바구니 미리보기 · 장바구니 · 주문서 공용
// 2026-11-27 사용자: 운임 계산 방식 · 무게 · 크기는 공개하지 않음. 무게 대신 '운임부담점수'(상품마다 정해진 점수의 합)만 보인다.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { won } from '../lib/api'

// 운임부담점수 안내 문구 (2026-11-27 사용자 지정 문구)
export const SCORE_NOTE =
  '운임부담점수는 직구 배송비를 아껴 드리기 위한 합리적인 기준이에요. 무게, 크기, 상품 인기도, 한정 판매 등을 함께 고려해 정해지며, 함께 담을수록 상품 1개당 배송비가 낮아집니다.'

export function FreightLabel({ f }) {
  return (
    <span className="fr-q" tabIndex={0}>
      해외 배송비 (예상)
      {f.data && (
        <span className="fr-tip">
          운임부담점수 {f.data.score.toLocaleString(undefined, { maximumFractionDigits: 1 })}점 기준
          <br />
          {SCORE_NOTE}
        </span>
      )}
    </span>
  )
}

export function FreightRow({ f }) {
  return (
    <>
      <FreightLabel f={f} />
      <span>{f.data ? won(f.data.fee) : f.loading ? '계산 중' : '-'}</span>
    </>
  )
}

export function FreightBar({ data }) {
  if (!data) return null
  return (
    // 운임부담점수 · 안내 문구는 '해외 배송비 (예상)' 오버레이에만 (2026-11-28 사용자: 아래에 띄울 필요 없음)
    <div className="fr-ship">
      <div className="fr-avg">
        평균 배송비 <b>{won(data.avg)}</b> <span>(상품 1개당)</span>
      </div>
      <ScoreCurve curve={data.curve} score={data.score} fee={data.fee} />
    </div>
  )
}

// 운임점수별 비용 그래프 (2026-11-30 목업 A 승인) — 높이 48px, 가로 = 운임부담점수, 세로 = 1점당 배송비.
// 점 = 지금 장바구니, 라벨 '점당 ○원'. 눈금 · 단위 없음. 곡선 값은 서버가 줌 (계산 방식은 안 내보냄).
function ScoreCurve({ curve, score, fee }) {
  const box = useRef(null)
  const [w, setW] = useState(280)
  useEffect(() => {
    if (!box.current) return
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)))
    ro.observe(box.current)
    return () => ro.disconnect()
  }, [])
  if (!curve?.length || !score) return null
  const H = 48, T = 14, B = 4, P = 2
  const x0 = curve[0][0], x1 = curve[curve.length - 1][0]
  const ys = curve.map((c) => c[1])
  const maxY = Math.max(...ys), minY = Math.min(...ys)
  const sx = (s) => P + ((Math.min(Math.max(s, x0), x1) - x0) / (x1 - x0)) * (w - 2 * P)
  const sy = (v) => T + (1 - (v - minY) / (maxY - minY || 1)) * (H - T - B)
  const d = curve.map((c, i) => `${i ? 'L' : 'M'}${sx(c[0]).toFixed(1)} ${sy(c[1]).toFixed(1)}`).join(' ')
  // 기본 점수(첫 구간) 안이면 점당 금액이 터무니없이 커서(예: 0.3점 → 점당 23,000원) '기본 운임요금'으로 (2026-11-30)
  const base = score <= x0
  const per = base ? curve[0][1] : Math.round(fee / score / 10) * 10
  const cx = sx(score), cy = sy(Math.min(Math.max(per, minY), maxY))
  return (
    <div className="fr-curve" ref={box}>
      <svg width="100%" height={H} viewBox={`0 0 ${w} ${H}`} aria-label={`운임부담점수별 비용 그래프 · ${base ? '기본 운임요금' : `점당 ${per.toLocaleString()}원`}`}>
        <path d={d} fill="none" stroke="currentColor" strokeWidth="1.4" opacity=".75" />
        <circle cx={cx} cy={cy} r="3.5" className="fr-dot" />
        <text x={Math.min(cx + 6, w - 70)} y={Math.max(cy - 6, 22)} className="fr-dot-lbl">
          {base ? '기본 운임요금' : `점당 ${per.toLocaleString()}원`}
        </text>
        <text x={w - P} y={9} textAnchor="end" className="fr-curve-lbl">
          운임부담점수별 비용 그래프
        </text>
      </svg>
    </div>
  )
}
// 상품별 운임부담점수 + 설명 말풍선 (2026-12-01 목업 승인) — 상품 상세 옵션 · 장바구니 줄 · 미리보기 줄.
// 담기 전부터 배송비 부담을 짐작하게 해서 결제 때 놀라지 않게. 말풍선은 화면 위에 띄움(스크롤 칸에 잘리지 않게).
// 다건구매 할인점수 배지 (2026-12-01) — 0~10점, 가벼운 상품일수록 높음. 말풍선 = 함께 담을 때 받는 할인 설명
export function DiscountBadge({ score }) {
  if (score == null || score <= 0) return null
  return <ScoreBadge score={score} label="다건구매 할인점수" note={`다른 상품과 함께 담으면 이 상품은 최대 약 ${Math.round(score * 10)}% 할인돼요. 함께 보내는 만큼 직구 배송비를 덜 받아서, 가벼운 상품일수록 점수가 높아요.`} />
}

export function ScoreBadge({ score, suffix = '', label = '운임부담점수', note = SCORE_NOTE }) {
  const ref = useRef(null)
  const [pos, setPos] = useState(null)
  if (score == null) return null
  const open = () => {
    const r = ref.current.getBoundingClientRect()
    setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - 288)), bottom: window.innerHeight - r.top + 6 })
  }
  return (
    <span
      ref={ref}
      className="sc-badge"
      tabIndex={0}
      onMouseEnter={open}
      onMouseLeave={() => setPos(null)}
      onFocus={open}
      onBlur={() => setPos(null)}
      onClick={(e) => (e.preventDefault(), e.stopPropagation(), pos ? setPos(null) : open())}
    >
      {label} {Number(score).toLocaleString(undefined, { maximumFractionDigits: 1 })}점{suffix}
      <i aria-hidden="true">i</i>
      {pos &&
        createPortal(
          <span className="sc-tip" style={{ left: pos.left, bottom: pos.bottom }}>
            {note}
          </span>,
          document.body,
        )}
    </span>
  )
}
// 결제 금액 줄 (2026-12-01 정가 방식) — 상품 금액(정가 합) · 다건구매 할인 · 배송비(3,000원 / 3만 원 이상 무료).
//   q = POST /cart/freight 응답 {list_total, discount, ship, total, free_from}. 없으면(계산 중) 정가 합만.
export const DISCOUNT_NOTE =
  '정가에는 해외 직구 배송비가 들어 있어요. 여러 개를 함께 담으면 배송을 한 번에 묶어 보내서, 그만큼 할인해 드려요.'

export function PriceRows({ q, listSum, loading }) {
  return (
    <>
      <dt>상품 금액</dt>
      <dd>{won(q ? q.list_total : listSum)}</dd>
      {q && q.discount > 0 && (
        <>
          <dt className="disc">
            <span className="fr-q" tabIndex={0}>
              다건구매 할인
              <span className="fr-tip">{DISCOUNT_NOTE}</span>
            </span>
          </dt>
          <dd className="disc">−{won(q.discount)}</dd>
        </>
      )}
      <dt>배송비</dt>
      <dd>{q ? (q.ship ? won(q.ship) : '무료') : loading ? '계산 중' : '-'}</dd>
    </>
  )
}

export function FreeShipNote({ q }) {
  if (!q || !q.ship) return null
  const left = q.free_from - q.amount
  return <p className="muted small free-note">{won(left)} 더 담으면 무료배송</p>
}