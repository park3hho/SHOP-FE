// 홈 · 상품 목록 · 카테고리 원본 HTML — / 와 /products 를 Vercel 이 이 함수로 보낸다 (vercel.json, 2026-12-04 검색 노출).
//
// 왜: 자사몰은 화면을 브라우저에서 그리는 방식이라 홈 · 목록 · 카테고리 원본(index.html)에는 글자가 없고 제목도 전부 같았다
//     (api/product-page.js 가 상품 상세만 해결). 네이버 로봇은 자바스크립트를 거의 못 읽는다.
// 무엇: index.html 에 그 화면의 제목 · 검색 설명 · 대표 주소(canonical) · 구조화 데이터(ItemList / WebSite)를 넣고,
//       #root 안에 카테고리 링크 · 상품 링크(이름 · 가격)를 글자로 미리 넣어 보낸다.
//       손님 브라우저에서는 React 가 #root 를 그대로 덮어 그리므로 화면은 똑같다 (로봇에게만 다른 걸 주지 않는다).
// 실패하면(서버가 꺼짐 등) 기본 index.html 을 그대로 준다 → 손님 화면은 늘 뜬다.

const SITE = 'https://www.eidofood.com'
const API = 'https://api.eidofood.com/shop'
const PAGE = 48

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
const won = (n) => `${Number(n).toLocaleString('ko-KR')}원`

async function getJson(url, ms) {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), ms)
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { 'user-agent': 'eidofood-ssr' } })
    if (!r.ok) return null
    return await r.json()
  } finally {
    clearTimeout(t)
  }
}

const HOME_TITLE = 'EIDOFOOD 이도식품 | 중국 차음료 · 티백 · 간식 해외구매대행'
const HOME_DESC =
  '농부산천 차파이 · 동방수엽, 차지(CHAGEE) 티백, 루이싱 커피까지 — 중국 현지에서 마시는 그 맛 그대로, 해외구매대행으로 집 앞까지 보내 드려요. 여러 상품을 함께 주문하면 다건구매 할인, 배송비 무료.'

function itemLinks(items) {
  return `<ul>${items
    .map((x) => `<li><a href="/products/${esc(x.code)}">${esc(x.name)}</a>${x.price ? ` — ${won(x.price)}` : ''}</li>`)
    .join('')}</ul>`
}

function catLinks(cats) {
  return `<ul>${cats
    .map(
      (c) =>
        `<li><a href="/products?cat=${esc(c.code)}">${esc(c.label)}</a> (${c.count})${
          c.sub?.length
            ? `<ul>${c.sub.map((s) => `<li><a href="/products?cat=${esc(c.code)}&sub=${esc(s.code)}">${esc(s.label)}</a> (${s.count})</li>`).join('')}</ul>`
            : ''
        }</li>`,
    )
    .join('')}</ul>`
}

function itemListLd(items, name, url) {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name,
    url,
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: items.slice(0, 24).map((x, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: `${SITE}/products/${x.code}`,
        name: x.name,
        image: x.img || undefined,
      })),
    },
  }
}

function headTags({ title, desc, url, noindex, ld, img }) {
  return [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(desc)}" />`,
    noindex ? '<meta name="robots" content="noindex,follow" />' : '',
    `<link rel="canonical" href="${esc(url)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(desc)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    img ? `<meta property="og:image" content="${esc(img)}" />` : '',
    ...(ld || []).map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`),
  ]
    .filter(Boolean)
    .join('\n    ')
}

async function build(type, q) {
  const cats = (await getJson(`${API}/categories`, 3000))?.categories || []
  if (type === 'home') {
    const list = await getJson(`${API}/products?page=1&size=24`, 3500)
    const items = list?.items || []
    const total = cats.reduce((n, c) => n + (c.count || 0), 0)
    const ld = [
      {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: 'EIDOFOOD 이도식품',
        url: `${SITE}/`,
        inLanguage: 'ko-KR',
      },
    ]
    const head = headTags({ title: HOME_TITLE, desc: HOME_DESC, url: `${SITE}/`, ld, img: `${SITE}/icon-512.png` })
    const body = `<main class="ssr-home">
  <h1>EIDOFOOD 이도식품 — 중국 차음료 · 티백 · 간식 해외구매대행</h1>
  <p>${esc(HOME_DESC)}</p>
  <h2>카테고리</h2>
  ${catLinks(cats)}
  <h2>지금 많이 보는 상품${total ? ` (전체 ${total}개)` : ''}</h2>
  ${itemLinks(items)}
  <p><a href="/products">전체 상품 보기</a> · <a href="/guide">이용 안내</a> · <a href="/policy">배송 · 교환 · 환불</a></p>
</main>`
    return { head, body }
  }

  // 목록 · 카테고리
  const cat = /^[a-z]{2,20}$/.test(q.cat || '') ? q.cat : ''
  const sub = cat && /^[a-z]{2,20}$/.test(q.sub || '') ? q.sub : ''
  const page = Math.max(1, Math.min(200, parseInt(q.page || '1', 10) || 1))
  const search = String(q.q || '').trim()
  const c = cats.find((x) => x.code === cat)
  const s = c?.sub?.find((x) => x.code === sub)
  const qs = new URLSearchParams({ page: String(page), size: String(PAGE) })
  if (cat) qs.set('cat', cat)
  if (sub) qs.set('sub', sub)
  if (search) qs.set('q', search)
  const list = await getJson(`${API}/products?${qs}`, 3500)
  const items = list?.items || []
  const label = s?.label || c?.label || '전체 상품'
  const count = s?.count ?? c?.count ?? list?.total ?? 0
  const title = `${s ? `${c.label} ${s.label}` : c ? c.label : '전체 상품'} 해외구매대행${page > 1 ? ` (${page}쪽)` : ''} | EIDOFOOD 이도식품`
  const samples = items.slice(0, 3).map((x) => x.name.replace(/^\[[^\]]*\]\s*/, '').replace(/\s*\(.*$/, '')).join(' · ')
  const desc = `중국 ${label} ${count}개 — ${samples ? `${samples} 등, ` : ''}해외구매대행으로 현지 그 맛 그대로 보내 드려요. 여러 상품을 함께 주문하면 다건구매 할인, 배송비 무료.`.slice(0, 160)
  let url = `${SITE}/products`
  const params = []
  if (cat) params.push(`cat=${cat}`)
  if (sub) params.push(`sub=${sub}`)
  if (page > 1) params.push(`page=${page}`)
  if (params.length) url += `?${params.join('&')}`
  const crumbs = [
    { '@type': 'ListItem', position: 1, name: 'EIDOFOOD', item: `${SITE}/` },
    { '@type': 'ListItem', position: 2, name: '상품', item: `${SITE}/products` },
    c && { '@type': 'ListItem', position: 3, name: c.label, item: `${SITE}/products?cat=${c.code}` },
    s && { '@type': 'ListItem', position: 4, name: s.label, item: `${SITE}/products?cat=${c.code}&sub=${s.code}` },
  ].filter(Boolean)
  const ld = [itemListLd(items, label, url), { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: crumbs }]
  const head = headTags({ title, desc, url, noindex: !!search, ld, img: items[0]?.img })
  const next = list?.total > page * PAGE ? `<p><a href="/products?${[...params.filter((x) => !x.startsWith('page=')), `page=${page + 1}`].join('&')}">다음 쪽</a></p>` : ''
  const body = `<main class="ssr-list">
  <nav><a href="/">EIDOFOOD</a> › <a href="/products">상품</a>${c ? ` › <a href="/products?cat=${esc(c.code)}">${esc(c.label)}</a>` : ''}${s ? ` › ${esc(s.label)}` : ''}</nav>
  <h1>${esc(s ? `${c.label} · ${s.label}` : c ? c.label : '전체 상품')}</h1>
  <p>${esc(desc)}</p>
  ${!cat ? `<h2>카테고리</h2>${catLinks(cats)}` : ''}
  <h2>상품 ${count}개</h2>
  ${itemLinks(items)}
  ${next}
</main>`
  return { head, body }
}

export default async function handler(req, res) {
  const type = req.query.type === 'home' ? 'home' : 'list'
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'www.eidofood.com'
  let html = ''
  try {
    const r = await fetch(`https://${host}/index.html`, { headers: { 'user-agent': 'eidofood-ssr' } })
    html = await r.text()
  } catch {
    res.setHeader('Location', '/')
    return res.status(302).end()
  }
  try {
    const { head, body } = await build(type, req.query)
    html = html
      .replace(/<title>[\s\S]*?<\/title>/, '')
      .replace(/<meta name="description"[^>]*>/, '')
      .replace(/<link rel="canonical"[^>]*>/, '')
      .replace(/<meta property="og:(type|title|description|url|image)"[^>]*>\s*/g, '')
      .replace('</head>', `    ${head}\n  </head>`)
      .replace('<div id="root"></div>', `<div id="root">${body}</div>`)
  } catch {
    // 못 읽어도 기본 화면은 준다
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=86400')
  return res.send(html)
}
