'use client'
import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { useRouter } from 'next/navigation'

export default function PesananMasuk() {
  const [bookings, setBookings] = useState<any[]>([])
  const [driverCurrency, setDriverCurrency] = useState('IDR')
  const [loading, setLoading] = useState(true)
  const router = useRouter()

  // State untuk Pelacakan Lokasi
  const [tracking, setTracking] = useState<string | null>(null)
  const [watchId, setWatchId] = useState<number | null>(null)
  const [user, setUser] = useState<any>(null)

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: driverCurrency,
      minimumFractionDigits: 0
    }).format(amount)
  }

  // FUNGSI BIAYA ADMIN DINAMIS
  const getAdminFee = () => {
    const feeIDR = 15000;
    const rates = {
      IDR: 1,
      USD: 16000,
      MYR: 3500,
      SGD: 12000,
      EUR: 17000,
      SAR: 4200
    };
    const rate = rates[driverCurrency as keyof typeof rates] || 1;
    return Math.ceil(feeIDR / rate);
  }

  const fetchBookings = async () => {
    const { data: { session } } = await supabase.auth.getSession()
    
    if (!session) {
      router.push('/login')
      return
    }
    setUser(session.user)

    // 1. Ambil mata uang
    const { data: profil } = await supabase
      .from('driver_profiles')
      .select('mata_uang')
      .eq('id', session.user.id)
      .single()
    
    if (profil?.mata_uang) setDriverCurrency(profil.mata_uang)

    // 2. Ambil data booking
    const { data: bookingsData } = await supabase
      .from('bookings')
      .select('*')
      .eq('driver_id', session.user.id)
      .order('created_at', { ascending: false })
    
    if (bookingsData) {
      // 3. Ambil jumlah pesan belum dibaca per booking
      const updatedBookings = await Promise.all(bookingsData.map(async (b) => {
        const { count } = await supabase
          .from('messages')
          .select('*', { count: 'exact', head: true })
          .eq('booking_id', b.id)
          .eq('is_read', false)
          .neq('sender_id', session.user.id)
        
        return { ...b, unread_count: count || 0 }
      }))
      setBookings(updatedBookings)
    }
    setLoading(false)
  }

  useEffect(() => {
    fetchBookings()

    // Realtime listener untuk pesan baru
    const channel = supabase.channel('driver-chat-listener')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        () => {
          fetchBookings()
        }
      )
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [])

  // FUNGSI PELACAKAN LOKASI
  const startTracking = (bookingId: string) => {
    if (!navigator.geolocation) {
      return alert('Browser Anda tidak mendukung fitur lokasi.');
    }

    setTracking(bookingId);

    const id = navigator.geolocation.watchPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        
        const { error } = await supabase.from('driver_locations').upsert({
          driver_id: user?.id,
          latitude,
          longitude,
          updated_at: new Date().toISOString()
        }, { onConflict: 'driver_id' });

        if (error) console.error('Gagal update lokasi:', error.message);
      },
      (error) => {
        console.error('Error GPS:', error.message);
        alert('Gagal mendapatkan lokasi. Pastikan GPS aktif dan izin diberikan.');
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 5000 }
    );

    setWatchId(id);
    alert('Pelacakan dimulai! Customer dapat melihat posisi Anda.');
  };

  const stopTracking = () => {
    if (watchId !== null) {
      navigator.geolocation.clearWatch(watchId);
      setWatchId(null);
      setTracking(null);
      alert('Pelacakan dihentikan.');
    }
  };

  const updateStatus = async (id: string, newStatus: string) => {
    const { error } = await supabase
      .from('bookings')
      .update({ status: newStatus })
      .eq('id', id)

    if (error) {
      alert(`Gagal update: ${error.message}`)
    } else {
      alert(`Pesanan berhasil di-${newStatus}!`)
      fetchBookings()
    }
  }

  if (loading) return <div className="p-10 text-center text-black">Memuat pesanan...</div>

  return (
    <div className="min-h-screen bg-gray-100 text-black p-10">
      <div className="max-w-4xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-3xl font-bold">Pesanan Masuk</h1>
          <button onClick={() => { router.push('/'); router.refresh(); }} className="bg-gray-600 text-white px-4 py-2 rounded hover:bg-gray-700">
            Kembali ke Dashboard
          </button>
        </div>

        {bookings.length === 0 ? (
          <div className="bg-white p-8 rounded-lg shadow text-center text-gray-500">
            Belum ada pesanan masuk.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {bookings.map((b) => (
              <div key={b.id} className="bg-white p-6 rounded-lg shadow-md border-l-4 border-blue-500 flex flex-col md:flex-row justify-between items-center gap-4">
                <div>
                  <p className="text-sm text-gray-500 mb-1">Tujuan: <span className="font-bold text-black">{b.tujuan}</span></p>
                  <p className="text-sm text-gray-500 mb-1">Tanggal: {new Date(b.tanggal_mulai).toLocaleDateString('id-ID')} ({b.durasi_hari} hari)</p>
                  
                  {/* RINCIAN PENDAPATAN DRIVER */}
                  <div className="mt-2 bg-gray-50 p-3 rounded-lg border border-gray-200">
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-gray-600">Total Harga:</span>
                      <span className="font-bold text-gray-800">{formatCurrency(b.total_harga)}</span>
                    </div>
                    <div className="flex justify-between items-center text-sm text-red-500">
                      <span>Biaya Admin (App):</span>
                      <span className="font-bold">- {formatCurrency(getAdminFee())}</span>
                    </div>
                    <div className="flex justify-between items-center text-sm border-t pt-1 mt-1">
                      <span className="font-bold text-gray-800">Pendapatan Bersih:</span>
                      <span className="font-bold text-green-600">{formatCurrency(b.total_harga - getAdminFee())}</span>
                    </div>
                  </div>

                  {/* STATUS PEMBAYARAN & SISA TAGIHAN */}
                  <div className="mt-2">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs text-gray-500">Pembayaran:</span>
                      {b.payment_status === 'paid_off' ? (
                        <span className="bg-green-100 text-green-700 text-xs font-bold px-2 py-1 rounded">✅ Lunas DP</span>
                      ) : b.payment_status === 'dp_paid' ? (
                        <span className="bg-blue-100 text-blue-700 text-xs font-bold px-2 py-1 rounded">⏳ Menunggu Verifikasi Admin</span>
                      ) : (
                        <span className="bg-red-100 text-red-700 text-xs font-bold px-2 py-1 rounded">❌ Belum Bayar DP</span>
                      )}
                    </div>
                    {/* INFO SISA TAGIHAN */}
                    {b.dp_amount > 0 && (
                      <div className="bg-orange-50 border border-orange-200 p-2 rounded text-sm">
                        <span className="text-orange-800 font-medium">💵 Sisa yang harus ditagih ke Customer: </span>
                        <span className="font-bold text-orange-600">{formatCurrency(b.remaining_amount)}</span>
                      </div>
                    )}
                  </div>

                  <p className="text-sm mt-2">
                    Status Pesanan: 
                    <span className={`ml-2 px-2 py-1 rounded text-xs font-bold uppercase ${
                      b.status === 'pending' ? 'bg-yellow-100 text-yellow-700' :
                      b.status === 'diterima' ? 'bg-green-100 text-green-700' :
                      'bg-red-100 text-red-700'
                    }`}>
                      {b.status}
                    </span>
                  </p>
                </div>

                <div className="flex flex-col md:flex-row gap-2 w-full md:w-auto mt-4 md:mt-0">
                  {/* TOMBOL CHAT */}
                  <button 
                    onClick={() => router.push(`/chat/${b.id}`)} 
                    className="relative bg-blue-100 text-blue-700 px-4 py-2 rounded font-bold hover:bg-blue-200 flex items-center justify-center gap-1"
                  >
                    💬 Chat
                    {b.unread_count > 0 && (
                      <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full ml-1">
                        {b.unread_count}
                      </span>
                    )}
                  </button>

                  {b.status === 'pending' && (
                    <>
                      <button onClick={() => updateStatus(b.id, 'diterima')} className="flex-1 bg-green-600 text-white px-4 py-2 rounded hover:bg-green-700">
                        Terima
                      </button>
                      <button onClick={() => updateStatus(b.id, 'ditolak')} className="flex-1 bg-red-600 text-white px-4 py-2 rounded hover:bg-red-700">
                        Tolak
                      </button>
                    </>
                  )}

                  {/* TOMBOL PELACAKAN LOKASI */}
                  {b.status === 'diterima' && (
                    <div className="w-full md:w-auto">
                      {tracking === b.id ? (
                        <button 
                          onClick={stopTracking} 
                          className="w-full bg-red-600 text-white px-4 py-2 rounded font-bold hover:bg-red-700"
                        >
                          ⏹️ Akhiri Perjalanan
                        </button>
                      ) : (
                        <button 
                          onClick={() => startTracking(b.id)} 
                          className="w-full bg-green-600 text-white px-4 py-2 rounded font-bold hover:bg-green-700"
                        >
                          ▶️ Mulai Perjalanan
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}