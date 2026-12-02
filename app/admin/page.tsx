'use client'
import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { useRouter } from 'next/navigation'

export default function AdminPage() {
  const [drivers, setDrivers] = useState<any[]>([])
  const [bookings, setBookings] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const router = useRouter()

  // GANTI DENGAN EMAIL ANDA
  const ADMIN_EMAIL = 'imeyfaturrahman.if31@gmail.com' 

  // =====================================================
  // FUNGSI AMBIL DATA
  // =====================================================
  const fetchDrivers = async () => {
    const { data } = await supabase
      .from('driver_profiles')
      .select('*')
      .eq('is_verified', false)
    
    if (data) setDrivers(data)
  }

  const fetchBookings = async () => {
    const { data } = await supabase
      .from('bookings')
      .select(`
        *,
        driver_profiles(nama_lengkap),
        driver_cars(nama_mobil)
      `)
      .eq('payment_status', 'dp_paid')
      .order('created_at', { ascending: false })
    
    if (data) setBookings(data)
    setLoading(false)
  }

  useEffect(() => {
    const checkAdmin = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      
      if (!session || session.user.email !== ADMIN_EMAIL) {
        alert('Akses Ditolak: Anda bukan Admin!')
        router.push('/')
        return
      }
      
      fetchDrivers()
      fetchBookings()
    }
    
    checkAdmin()
  }, [router])

  // =====================================================
  // FUNGSI AKSI
  // =====================================================
  const handleVerifyDriver = async (id: string) => {
    const { error } = await supabase
      .from('driver_profiles')
      .update({ is_verified: true })
      .eq('id', id)
    
    if (error) alert(error.message)
    else {
      alert('Driver berhasil diverifikasi!')
      fetchDrivers()
    }
  }

  const handleVerifyPayment = async (bookingId: string) => {
    const { error } = await supabase
      .from('bookings')
      .update({ payment_status: 'paid_off' })
      .eq('id', bookingId)
    
    if (error) alert(error.message)
    else {
      alert('Pembayaran DP berhasil diverifikasi!')
      fetchBookings()
    }
  }

  if (loading) return <div className="p-10 text-center">Memuat data...</div>

  return (
    <div className="min-h-screen bg-gray-50 p-6 md:p-10 text-black">
      <div className="max-w-5xl mx-auto space-y-10">
        
        {/* HEADER */}
        <div className="flex justify-between items-center">
          <h1 className="text-3xl font-bold">Admin Dashboard</h1>
          <button onClick={() => router.push('/')} className="bg-gray-800 text-white px-4 py-2 rounded-lg">Kembali ke Dashboard</button>
        </div>

        {/* =====================================================
            BAGIAN 1: VERIFIKASI DRIVER (SAMA SEPERTI SEBELUMNYA)
        ===================================================== */}
        <div>
          <h2 className="text-2xl font-bold mb-4 border-b pb-2">1. Verifikasi Dokumen Driver</h2>
          {drivers.length === 0 ? (
            <div className="bg-white p-8 rounded-xl shadow-sm border text-center text-gray-500">
              Tidak ada driver yang menunggu verifikasi.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {drivers.map(driver => (
                <div key={driver.id} className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 flex flex-col md:flex-row gap-6">
                  <div className="flex flex-col items-center md:w-1/4">
                    <div className="w-24 h-24 rounded-full bg-gray-200 overflow-hidden mb-2">
                      {driver.avatar_url ? (
                        <img src={driver.avatar_url} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-3xl">👤</div>
                      )}
                    </div>
                    <h3 className="font-bold text-lg text-center">{driver.nama_lengkap}</h3>
                    <p className="text-sm text-gray-500 text-center">{driver.nomor_hp}</p>
                  </div>

                  <div className="flex-grow">
                    <p className="text-sm font-bold mb-2">Dokumen:</p>
                    <div className="grid grid-cols-3 gap-2 mb-4">
                      <div>
                        <p className="text-xs text-gray-500 mb-1">KTP</p>
                        {driver.ktp_url ? <a href={driver.ktp_url} target="_blank"><img src={driver.ktp_url} className="w-full h-20 object-cover rounded border" /></a> : <p className="text-xs text-red-500">Belum ada</p>}
                      </div>
                      <div>
                        <p className="text-xs text-gray-500 mb-1">SIM</p>
                        {driver.sim_url ? <a href={driver.sim_url} target="_blank"><img src={driver.sim_url} className="w-full h-20 object-cover rounded border" /></a> : <p className="text-xs text-red-500">Belum ada</p>}
                      </div>
                      <div>
                        <p className="text-xs text-gray-500 mb-1">STNK</p>
                        {driver.stnk_url ? <a href={driver.stnk_url} target="_blank"><img src={driver.stnk_url} className="w-full h-20 object-cover rounded border" /></a> : <p className="text-xs text-red-500">Belum ada</p>}
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <button 
                        onClick={() => handleVerifyDriver(driver.id)}
                        disabled={!driver.ktp_url || !driver.sim_url || !driver.stnk_url}
                        className="bg-green-600 text-white px-6 py-2 rounded-lg font-bold disabled:bg-gray-400"
                      >
                        ✔️ Verifikasi Driver
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* =====================================================
            BAGIAN 2: VERIFIKASI PEMBAYARAN DP (BARU)
        ===================================================== */}
        <div>
          <h2 className="text-2xl font-bold mb-4 border-b pb-2">2. Verifikasi Pembayaran DP</h2>
          {bookings.length === 0 ? (
            <div className="bg-white p-8 rounded-xl shadow-sm border text-center text-gray-500">
              Tidak ada pembayaran DP yang menunggu verifikasi.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {bookings.map(b => (
                <div key={b.id} className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 flex flex-col md:flex-row gap-6">
                  <div className="flex-grow">
                    <p className="text-sm text-gray-500 mb-1">Pesanan dari Driver: <strong>{b.driver_profiles?.nama_lengkap}</strong></p>
                    <p className="text-sm text-gray-500 mb-1">Mobil: <strong>{b.driver_cars?.nama_mobil}</strong></p>
                    <p className="text-lg font-bold text-blue-600 mb-2">DP: Rp {b.dp_amount?.toLocaleString('id-ID')}</p>
                    <p className="text-xs text-gray-500 mb-2">Status: {b.payment_status}</p>
                    
                    {b.payment_proof_url ? (
                      <div className="mb-4">
                        <p className="text-sm font-bold mb-1">Bukti Transfer:</p>
                        <a href={b.payment_proof_url} target="_blank" rel="noopener noreferrer">
                          <img src={b.payment_proof_url} alt="Bukti" className="w-48 h-32 object-contain border rounded" />
                        </a>
                      </div>
                    ) : (
                      <p className="text-sm text-red-500">Belum upload bukti.</p>
                    )}

                    <div className="flex gap-2">
                      <button 
                        onClick={() => handleVerifyPayment(b.id)}
                        className="bg-blue-600 text-white px-6 py-2 rounded-lg font-bold"
                      >
                        ✔️ Verifikasi Pembayaran DP
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

      </div>
    </div>
  )
}