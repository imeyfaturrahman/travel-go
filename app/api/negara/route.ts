
import { NextResponse } from 'next/server'

export async function GET() {
  try {
    const response = await fetch(
      'https://countriesnow.space/api/v0.1/countries/iso',
      {
        headers: { Accept: 'application/json' },
        next: { revalidate: 86400 },
        signal: AbortSignal.timeout(15000),
      }
    )

    if (!response.ok) {
      console.error('CountriesNow HTTP status:', response.status)
      return NextResponse.json(
        { error: `Penyedia daftar negara merespons HTTP ${response.status}.` },
        { status: 502 }
      )
    }

    const result = await response.json()

    if (result?.error || !Array.isArray(result?.data)) {
      console.error('Format respons CountriesNow tidak sesuai:', result?.msg)
      return NextResponse.json(
        { error: result?.msg || 'Format data negara tidak valid.' },
        { status: 502 }
      )
    }

    const countries = result.data
      .map((item: any) => ({
        name: String(item.name || '').trim(),
        code: String(item.Iso2 || item.iso2 || '')
          .trim()
          .toUpperCase(),
      }))
      .filter(
        (item: { name: string; code: string }) =>
          item.name && /^[A-Z]{2}$/.test(item.code)
      )
      .sort((a: { name: string }, b: { name: string }) =>
        a.name.localeCompare(b.name)
      )

    if (countries.length === 0) {
      return NextResponse.json(
        { error: 'Daftar negara kosong.' },
        { status: 502 }
      )
    }

    return NextResponse.json(countries, {
      status: 200,
      headers: {
        'Cache-Control':
          'public, s-maxage=86400, stale-while-revalidate=604800',
      },
    })
  } catch (error) {
    console.error('Gagal mengambil daftar negara:', error)

    return NextResponse.json(
      {
        error:
          'Server TravelGo tidak dapat terhubung ke penyedia daftar negara.',
      },
      { status: 502 }
    )
  }
}
