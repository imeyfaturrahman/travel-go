'use client'
import { useState, useEffect } from 'react'
import { supabase } from '../supabase'
import { useRouter } from 'next/navigation'

export default function PilihRole() {
  const [loading, setLoading] = useState(false)
  const [user, setUser] = useState<any>(null)
  const router = useRouter()

  useEffect(() => {
    // Cek user yang login
    const checkUser = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        router.push('/login')
        return
      }
      // Jika ternyata dia SUDAH punya role, langsung lempar ke dashboard
      if (session.user.user_metadata?.role) {
        router.push('/')
        return
      }
      setUser(session.user)
    }
    checkUser()
  }, [router])

  const handlePilihRole = async (role: string) => {
    setLoading(true)
    // Update data user di Supabase Auth
    const { error } = await supabase.auth.updateUser({
      data: { role: role }
    })

    if (error) {
      alert('Gagal menyimpan role: ' + error.message)
      setLoading(false)
    } else {
      // Jika berhasil, arahkan ke dashboard
      router.push('/')
      router.refresh() // Refresh agar data role terbaru terbaca
    }
  }

  if (!user) return <div className="p-10 text-center text-black">Memuat data akun...</div>

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-6 text-black">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl p-8 border border-gray-100 text-center">
        <h1 className="text-2xl font-bold text-gray-800 mb-2">Satu Langkah Lagi!</h1>
        <p className="text-gray-500 mb-8">Halo, {user.email}. Anda ingin mendaftar sebagai apa?</p>

        <div className="flex flex-col gap-4">
          <button 
            onClick={() => handlePilihRole('customer')} 
            disabled={loading}
            className="w-full bg-blue-50 border-2 border-blue-200 text-blue-700 py-4 rounded-xl font-bold hover:bg-blue-100 transition flex flex-col items-center gap-2 disabled:opacity-50"
          >
            <span className="text-3xl">🧳</span>
            Customer (Pencari Travel)
          </button>
          
          <button 
            onClick={() => handlePilihRole('driver')} 
            disabled={loading}
            className="w-full bg-green-50 border-2 border-green-200 text-green-700 py-4 rounded-xl font-bold hover:bg-green-100 transition flex flex-col items-center gap-2 disabled:opacity-50"
          >
            <span className="text-3xl">🚗</span>
            Driver (Penyedia Jasa)
          </button>
        </div>
      </div>
    </div>
  )
}