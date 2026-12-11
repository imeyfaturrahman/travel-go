
import { NextResponse } from 'next/server'

type RouteContext = {
  params: Promise<{ path: string[] }>
}

export async function GET(
  request: Request,
  context: RouteContext
) {
  try {
    // Ambil parameter dari Next.js
    const routeParams = await context.params

    // Ambil parameter langsung dari URL sebagai cadangan
    const url = new URL(request.url)
    const urlPath = url.pathname
      .replace(/^\/api\/wilayah\/?/, '')
      .split('/')
      .filter(Boolean)

    // Gunakan parameter URL jika tersedia
    const path =
      urlPath.length > 0
        ? urlPath
        : routeParams.path || []

    if (path.length < 1 || path.length > 2) {
      return NextResponse.json(
        {
          error: 'Parameter wilayah tidak valid.',
          receivedPath: path,
        },
        { status: 400 }
      )
    }

    const resource = path[0]
    const rawCode = path[1] || ''

    const allowedResources = [
      'provinces',
      'regencies',
      'districts',
      'villages',
    ]

    if (!allowedResources.includes(resource)) {
      return NextResponse.json(
        {
          error: 'Jenis data wilayah tidak diizinkan.',
          receivedResource: resource,
          receivedPath: path,
        },
        { status: 400 }
      )
    }

    // Endpoint provinsi tidak membutuhkan kode
    if (resource === 'provinces' && rawCode) {
      return NextResponse.json(
        {
          error: 'Parameter provinsi tidak diperlukan.',
          receivedCode: rawCode,
        },
        { status: 400 }
      )
    }

    // Hilangkan akhiran .json
    const cleanCode = rawCode
      .replace(/\.json$/i, '')
      .trim()

    // Validasi kode wilayah tanpa Regex
    if (resource !== 'provinces') {
      const parts = cleanCode.split('.')

      const validCode =
        cleanCode.length > 0 &&
        parts.length > 0 &&
        parts.every((part) => {
          return (
            part.length > 0 &&
            [...part].every((char) =>
              char >= '0' && char <= '9'
            )
          )
        })

      if (!validCode) {
        return NextResponse.json(
          {
            error: 'Kode wilayah tidak valid.',
            receivedPath: path,
            receivedResource: resource,
            receivedCode: rawCode,
            cleanedCode: cleanCode,
          },
          { status: 400 }
        )
      }
    }

    // Buat alamat API sumber
    let upstreamUrl = ''

    if (resource === 'provinces') {
      upstreamUrl =
        'https://wilayah.id/api/provinces.json'
    } else {
      upstreamUrl =
        `https://wilayah.id/api/${resource}/${cleanCode}.json`
    }

    // Ambil data dari wilayah.id
    const upstreamResponse = await fetch(upstreamUrl, {
      headers: {
        Accept: 'application/json',
      },
      next: {
        revalidate: 86400,
      },
    })

    if (!upstreamResponse.ok) {
      return NextResponse.json(
        {
          error: 'Gagal mengambil data dari penyedia wilayah.',
          upstreamStatus: upstreamResponse.status,
          upstreamUrl,
        },
        { status: 502 }
      )
    }

    const data = await upstreamResponse.json()

    return NextResponse.json(data, {
      status: 200,
      headers: {
        'Cache-Control':
          'public, s-maxage=86400, stale-while-revalidate=604800',
      },
    })

  } catch (error) {
    console.error('API WILAYAH ERROR:', error)

    return NextResponse.json(
      {
        error:
          'Server TravelGo gagal mengambil data wilayah.',
        detail:
          error instanceof Error
            ? error.message
            : 'Kesalahan tidak diketahui.',
      },
      { status: 502 }
    )
  }
}
