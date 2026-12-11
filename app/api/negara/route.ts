import { NextResponse } from 'next/server'

// Proxy server-side untuk daftar negara REST Countries.
// Browser hanya mengakses domain TravelGo sendiri: /api/negara.
export async function GET() {
  try {
    const response = await fetch(
      'https://restcountries.com/v3.1/all?fields=name,cca2',
      { next: { revalidate: 86400 } }
    )

    if (!response.ok) {
      return NextResponse.json(
        { error: `Penyedia daftar negara merespons HTTP ${response.status}.` },
        { status: 502 }
      )
    }

    const result = await response.json()
    const countries = result
      .map((item: any) => ({
        name: item.name?.common || '',
        code: item.cca2 || '',
      }))
      .filter((item: { name: string; code: string }) => item.name && item.code)
      .sort((a: { name: string }, b: { name: string }) =>
        a.name.localeCompare(b.name)
      )

    return NextResponse.json(countries, {
      status: 200,
      headers: {
        'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800',
      },
    })
  } catch (error) {
    console.error('Gagal mengambil daftar negara:', error)
    return NextResponse.json(
      { error: 'Server TravelGo gagal mengambil daftar negara. Silakan coba lagi.' },
      { status: 502 }
    )
  }
}
