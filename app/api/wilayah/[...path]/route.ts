import { NextResponse } from 'next/server'

type RouteContext = {
  params: { path: string[] } | Promise<{ path: string[] }>
}

// Proxy server-side untuk API wilayah.id.
// Browser hanya mengakses domain TravelGo sendiri: /api/wilayah/...
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { path } = await context.params
    const allowedResources = new Set(['provinces', 'regencies', 'districts', 'villages'])

    if (!Array.isArray(path) || path.length < 1 || path.length > 2) {
      return NextResponse.json({ error: 'Parameter wilayah tidak valid.' }, { status: 400 })
    }

    const [resource, code] = path

    if (!allowedResources.has(resource)) {
      return NextResponse.json({ error: 'Jenis data wilayah tidak diizinkan.' }, { status: 400 })
    }

    if (resource === 'provinces' && code) {
      return NextResponse.json({ error: 'Parameter provinsi tidak diperlukan.' }, { status: 400 })
    }

    if (resource !== 'provinces' && (!code || !/^\\d+(\\.\\d+)*$/.test(code))) {
      return NextResponse.json({ error: 'Kode wilayah tidak valid.' }, { status: 400 })
    }

    const upstreamUrl = resource === 'provinces'
      ? 'https://wilayah.id/api/provinces.json'
      : `https://wilayah.id/api/${resource}/${encodeURIComponent(code!)}.json`

    const upstreamResponse = await fetch(upstreamUrl, {
      headers: { Accept: 'application/json' },
      next: { revalidate: 86400 },
    })

    if (!upstreamResponse.ok) {
      return NextResponse.json(
        { error: `Penyedia data wilayah merespons HTTP ${upstreamResponse.status}.` },
        { status: 502 }
      )
    }

    const data = await upstreamResponse.json()

    return NextResponse.json(data, {
      status: 200,
      headers: {
        'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800',
      },
    })
  } catch (error) {
    console.error('Proxy wilayah gagal:', error)
    return NextResponse.json(
      { error: 'Server TravelGo tidak berhasil mengambil data wilayah. Silakan coba lagi.' },
      { status: 502 }
    )
  }
}
