'use client'
import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { useRouter } from 'next/navigation'

export default function PesananSaya() {
  const [bookings, setBookings] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const router = useRouter()

  const [selectedBooking, setSelectedBooking] = useState<any>(null)
  const [rating, setRating] = useState(5)
  const [komentar, setKomentar] = useState('')
  const [saving, setSaving] = useState(false)
  const [isReviewMode, setIsReviewMode] = useState(false)

  const formatCurrency = (amount: number, currency: string = 'IDR') => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: currency,
      minimumFractionDigits: 0
    }).format(amount)
  }

  const fetchBookings = async () => {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) return router.push('/login')

    const { data: bookingsData } = await supabase
      .from('bookings')
      .select(`
        *,
        driver_profiles(nama_lengkap, avatar_url, mata_uang),
        driver_cars(nama_mobil, plat_nomor, foto_url, kapasitas_seat, kapasitas_bagasi, fasilitas, harga_per_jam_lebih),
        reviews(id)
      `)
      .eq('customer_id', session.user.id)
      .order('created_at', { ascending: false })
    
    if (bookingsData) {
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

    const channel = supabase.channel('customer-chat-listener')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (payload) => {
          const isMyBooking = bookings.some(b => b.id === payload.new.booking_id)
          if (isMyBooking) {
            fetchBookings()
          }
        }
      )
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [bookings])

  const handleKirimUlasan = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)

    const { data: { session } } = await supabase.auth.getSession()
    if (!session) return

    const { error } = await supabase.from('reviews').insert({
      booking_id: selectedBooking.id,
      customer_id: session.user.id,
      driver_id: selectedBooking.driver_id,
      rating: rating,
      komentar: komentar
    })

    if (error) {
      alert('Gagal mengirim ulasan: ' + error.message)
    } else {
      alert('Terima kasih! Ulasan berhasil dikirim.')
      setIsReviewMode(false)
      setKomentar('')
      setSelectedBooking(null)
      fetchBookings()
    }
    setSaving(false)
  }

  if (loading) return <div className="p-10 text-center text-black">Memuat pesanan...</div>

  return (
    <div className="min-h-screen bg-gray-50 text-black p-6 md:p-10">
      <div className="max-w-4xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-3xl font-extrabold text-gray-800">Pesanan Saya</h1>
          <button onClick={() => { router.push('/'); router.refresh(); }} className="bg-gray-800 text-white px-4 py-2 rounded-lg hover:bg-gray-900 transition shadow-sm">Kembali</button>
        </div>

        {bookings.length === 0 ? (
          <div className="bg-white p-10 rounded-2xl shadow-sm border border-gray-100 text-center text-gray-500">
            <div className="text-5xl mb-4">🎫</div>
            <p className="text-lg">Belum ada riwayat pesanan.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {bookings.map((b) => (
              <div key={b.id} className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex flex-col md:flex-row justify-between items-center gap-4">
                <div className="flex-grow">
                  <div className="flex items-center gap-3 mb-2">
                    <div className="w-10 h-10 rounded-full bg-gray-200 overflow-hidden">
                      {b.driver_profiles?.avatar_url ? (
                        <img src={b.driver_profiles.avatar_url} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">👤</div>
                      )}
                    </div>
                    <div>
                      <p className="font-bold text-lg">Driver: {b.driver_profiles?.nama_lengkap}</p>
                      <p className="text-sm text-gray-500">Mobil: {b.driver_cars?.nama_mobil} ({b.driver_cars?.plat_nomor})</p>
                    </div>
                  </div>
                  <p className="text-sm text-gray-600">Tujuan: {b.tujuan}</p>
                  
                  {/* BADGE STATUS PESANAN & PEMBAYARAN */}
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className={`px-2 py-1 rounded text-xs font-bold uppercase ${
                      b.status === 'pending' ? 'bg-yellow-100 text-yellow-700' :
                      b.status === 'diterima' ? 'bg-green-100 text-green-700' :
                      'bg-red-100 text-red-700'
                    }`}>
                      Pesanan: {b.status}
                    </span>
                    
                    {/* LOGIKA STATUS PEMBAYARAN (URUTAN PENTING) */}
                    {b.payment_status === 'dp_paid' ? (
                      <span className="bg-blue-100 text-blue-700 text-xs font-bold px-2 py-1 rounded animate-pulse">
                        ⏳ Menunggu Verifikasi Admin
                      </span>
                    ) : b.payment_status === 'paid_off' ? (
                      <span className="bg-green-100 text-green-700 text-xs font-bold px-2 py-1 rounded">
                        ✅ Pembayaran DP Lunas
                      </span>
                    ) : b.dp_amount > 0 ? (
                      <span className="bg-red-100 text-red-700 text-xs font-bold px-2 py-1 rounded">
                        ❌ Belum Bayar DP
                      </span>
                    ) : null}
                  </div>
                </div>
                
                <div className="flex flex-col md:flex-row gap-2 w-full md:w-auto mt-4 md:mt-0">
                  <button 
                    onClick={() => { setSelectedBooking(b); setIsReviewMode(false); }} 
                    className="bg-gray-100 text-gray-700 px-4 py-2 rounded-xl font-bold hover:bg-gray-200 transition text-sm"
                  >
                    Lihat Detail
                  </button>

                  <button 
                    onClick={() => router.push(`/chat/${b.id}`)} 
                    className="relative bg-blue-50 text-blue-600 px-4 py-2 rounded-xl font-bold hover:bg-blue-100 transition text-sm flex items-center justify-center gap-1"
                  >
                    💬 Chat
                    {b.unread_count > 0 && (
                      <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full ml-1">
                        {b.unread_count}
                      </span>
                    )}
                  </button>

                  {b.payment_status === 'unpaid' && b.dp_amount > 0 && (
                    <button 
                      onClick={() => router.push(`/bayar/${b.id}`)} 
                      className="bg-blue-600 text-white px-4 py-2 rounded-xl font-bold hover:bg-blue-700 transition text-sm animate-pulse"
                    >
                      💳 Bayar DP
                    </button>
                  )}

                  {b.status === 'diterima' && (
                    <button 
                      onClick={() => router.push(`/lacak/${b.id}`)} 
                      className="bg-green-50 text-green-600 px-4 py-2 rounded-xl font-bold hover:bg-green-100 transition text-sm"
                    >
                      📍 Lacak Driver
                    </button>
                  )}

                  {b.status === 'diterima' && (!b.reviews || b.reviews.length === 0) && (
                    <button 
                      onClick={() => { setSelectedBooking(b); setIsReviewMode(true); }} 
                      className="bg-yellow-500 text-white px-4 py-2 rounded-xl font-bold hover:bg-yellow-600 transition text-sm"
                    >
                      ⭐ Beri Ulasan
                    </button>
                  )}
                  
                  {b.reviews && b.reviews.length > 0 && (
                    <span className="text-green-600 font-bold text-sm flex items-center justify-center gap-1">
                      ✔️ Sudah Diulas
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* MODAL DETAIL PESANAN */}
        {selectedBooking && !isReviewMode && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
            <div className="bg-white p-6 md:p-8 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto relative">
              <button onClick={() => setSelectedBooking(null)} className="absolute top-4 right-4 text-gray-400 hover:text-black text-xl font-bold">✕</button>
              <h2 className="text-2xl font-bold mb-6 border-b pb-4">Detail Pesanan</h2>
              
              <div className="space-y-6">
                <div className="bg-blue-50 p-4 rounded-xl flex items-center gap-4">
                  <div className="w-14 h-14 rounded-full bg-white overflow-hidden shadow-sm border border-blue-100">
                    {selectedBooking.driver_profiles?.avatar_url ? (
                      <img src={selectedBooking.driver_profiles.avatar_url} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-2xl">👤</div>
                    )}
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider mb-1">Driver Anda</p>
                    <p className="font-bold text-lg text-blue-800">{selectedBooking.driver_profiles?.nama_lengkap}</p>
                  </div>
                </div>

                <div className="bg-white border p-4 rounded-xl">
                  <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider mb-3">Detail Mobil</p>
                  <div className="flex flex-col md:flex-row gap-4">
                    <div className="w-full md:w-48 h-32 bg-gray-100 rounded-lg overflow-hidden flex-shrink-0">
                      {selectedBooking.driver_cars?.foto_url ? (
                        <img src={selectedBooking.driver_cars.foto_url} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-4xl">🚗</div>
                      )}
                    </div>
                    <div className="flex-grow">
                      <h3 className="font-bold text-lg text-gray-800">{selectedBooking.driver_cars?.nama_mobil}</h3>
                      <p className="text-sm font-semibold text-gray-500 mb-2 uppercase">{selectedBooking.driver_cars?.plat_nomor}</p>
                      
                      <div className="flex gap-4 text-sm text-gray-700 bg-gray-50 p-2 rounded-lg mb-2 border">
                        <span className="flex items-center gap-1">👥 {selectedBooking.driver_cars?.kapasitas_seat || '-'} Kursi</span>
                        <span className="flex items-center gap-1">🧳 {selectedBooking.driver_cars?.kapasitas_bagasi || '-'}</span>
                      </div>
                      
                      <div className="text-sm text-gray-700 bg-gray-50 p-2 rounded-lg border mb-2">
                        <strong className="text-gray-500 text-xs block mb-1">Fasilitas:</strong>
                        {selectedBooking.driver_cars?.fasilitas || '-'}
                      </div>

                      {selectedBooking.driver_cars?.harga_per_jam_lebih > 0 && (
                        <div className="text-sm text-orange-700 bg-orange-50 p-2 rounded-lg border border-orange-200">
                          <strong className="text-xs block mb-1">⚠️ Biaya Tambahan / Jam:</strong>
                          {formatCurrency(selectedBooking.driver_cars?.harga_per_jam_lebih, selectedBooking.driver_profiles?.mata_uang)} / jam
                          <span className="block text-[11px] text-orange-600 mt-1 italic">*Berlaku jika perjalanan melebihi jam selesai yang ditentukan.</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-white border p-4 rounded-xl">
                    <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider mb-2">Waktu Mulai</p>
                    <p className="font-bold text-gray-800">{new Date(selectedBooking.tanggal_mulai).toLocaleDateString('id-ID', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
                    <p className="text-sm text-gray-600 mt-1">Jam: {selectedBooking.jam_jemput || '-'}</p>
                  </div>
                  <div className="bg-white border p-4 rounded-xl">
                    <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider mb-2">Rencana Selesai</p>
                    <p className="font-bold text-gray-800">{selectedBooking.tanggal_selesai ? new Date(selectedBooking.tanggal_selesai).toLocaleDateString('id-ID', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) : '-'}</p>
                    <p className="text-sm text-gray-600 mt-1">Jam: {selectedBooking.jam_selesai || '-'}</p>
                  </div>
                </div>

                <div className="bg-white border p-4 rounded-xl space-y-3">
                  <div>
                    <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider mb-1">Lokasi Penjemputan</p>
                    <p className="font-medium bg-blue-50 p-3 rounded text-blue-800 border border-blue-100">{selectedBooking.lokasi_jemput}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider mb-1">Tujuan Perjalanan</p>
                    <p className="font-medium bg-blue-50 p-3 rounded text-blue-800 border border-blue-100">{selectedBooking.tujuan}</p>
                  </div>
                </div>

                {/* RINCIAN PEMBAYARAN & STATUS */}
                <div className="bg-green-50 p-4 rounded-xl border border-green-200 space-y-2">
                  <div className="flex justify-between items-center">
                    <p className="font-bold text-green-800">Total Harga</p>
                    <span className="text-xl font-extrabold text-green-700">
                      {formatCurrency(selectedBooking.total_harga, selectedBooking.driver_profiles?.mata_uang)}
                    </span>
                  </div>
                  {selectedBooking.dp_amount > 0 && (
                    <>
                      <div className="flex justify-between items-center text-sm border-t pt-2">
                        <span className="text-gray-600">DP Dibayar:</span>
                        <span className="font-bold text-blue-600">{formatCurrency(selectedBooking.dp_amount, selectedBooking.driver_profiles?.mata_uang)}</span>
                      </div>
                      <div className="flex justify-between items-center text-sm">
                        <span className="text-gray-600">Sisa Cash:</span>
                        <span className="font-bold text-orange-600">{formatCurrency(selectedBooking.remaining_amount, selectedBooking.driver_profiles?.mata_uang)}</span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between items-center text-xs text-green-600 border-t pt-2">
                    <span>Status Pembayaran:</span>
                    <span className="font-bold uppercase">
                      {selectedBooking.payment_status === 'dp_paid' ? '⏳ Menunggu Verifikasi Admin' :
                       selectedBooking.payment_status === 'paid_off' ? '✅ Lunas DP' :
                       '❌ Belum Bayar'}
                    </span>
                  </div>
                  {selectedBooking.payment_status === 'dp_paid' && (
                    <p className="text-xs text-blue-600 bg-blue-50 p-2 rounded mt-2">
                      Bukti pembayaran Anda sedang ditinjau oleh Admin. Pesanan akan diproses setelah diverifikasi.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* MODAL FORM ULASAN */}
        {selectedBooking && isReviewMode && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
            <div className="bg-white p-6 rounded-2xl max-w-md w-full relative">
              <button onClick={() => setSelectedBooking(null)} className="absolute top-4 right-4 text-gray-400 hover:text-black">✕</button>
              <h2 className="text-xl font-bold mb-4">Beri Ulasan</h2>
              <p className="text-sm text-gray-600 mb-4">Bagaimana pengalaman Anda dengan driver <strong>{selectedBooking.driver_profiles?.nama_lengkap}</strong>?</p>
              
              <form onSubmit={handleKirimUlasan} className="flex flex-col gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Rating (1-5 Bintang)</label>
                  <input type="number" min="1" max="5" value={rating} onChange={(e) => setRating(parseInt(e.target.value))} required className="w-full border p-2 rounded focus:ring-2 focus:ring-blue-200" />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Komentar (Opsional)</label>
                  <textarea value={komentar} onChange={(e) => setKomentar(e.target.value)} className="w-full border p-2 rounded focus:ring-2 focus:ring-blue-200" rows={3} placeholder="Pelayanan sangat baik..." />
                </div>
                <div className="flex gap-2">
                  <button type="submit" disabled={saving} className="flex-1 bg-blue-600 text-white py-2 rounded-lg font-bold">
                    {saving ? 'Mengirim...' : 'Kirim Ulasan'}
                  </button>
                  <button type="button" onClick={() => setSelectedBooking(null)} className="flex-1 bg-gray-300 py-2 rounded-lg font-bold">Batal</button>
                </div>
              </form>
            </div>
          </div>
        )}

      </div>
    </div>
  )
}