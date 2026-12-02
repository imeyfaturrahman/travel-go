import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const next = searchParams.get('next') ?? '/'

  if (code) {
    const cookieStore = await cookies()
    
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() { 
            return cookieStore.getAll() 
          },
          setAll(cookiesToSet) {
            try {
              cookiesToSet.forEach(({ name, value, options }) =>
                cookieStore.set(name, value, options)
              )
            } catch { 
              // Abaikan error jika dipanggil dari Server Component
            }
          },
        },
      }
    )

    // 1. Tukar kode OAuth menjadi sesi login
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    
    if (!error) {
      // 2. Ambil data user yang baru saja login
      const { data: { user } } = await supabase.auth.getUser()
      
      // 3. Cek apakah user sudah punya role (Customer/Driver)
      // Jika belum punya (misal baru daftar pakai Google), arahkan ke halaman pilih role
      if (user && !user.user_metadata?.role) {
        return NextResponse.redirect(`${origin}/pilih-role`)
      }

      // 4. Jika sudah punya role, arahkan ke halaman tujuan (Dashboard)
      return NextResponse.redirect(`${origin}${next}`)
    } else {
      // Jika gagal menukar kode, catat error di terminal
      console.log("ERROR DARI SUPABASE:", error.message)
    }
  }

  // Jika tidak ada kode atau terjadi error, kembalikan ke halaman login
  return NextResponse.redirect(`${origin}/login?error=auth`)
}