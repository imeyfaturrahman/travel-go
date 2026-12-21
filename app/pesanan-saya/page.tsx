'use client'

import { useEffect, useRef, useState } from 'react'
import { supabase } from '../supabase'
import { useRouter } from 'next/navigation'

type TripStatus = 'menuju_jemput' | 'sudah_jemput' | 'selesai'

function normalizeTripStatus(booking: any): TripStatus {
  const raw = booking?.trip_status
  if (raw === 'sudah_jemput' || raw === 'selesai' || raw === 'menuju_jemput') {
    return raw
  }
  return 'menuju_jemput'
}

function getCurrentDestIndex(booking: any, totalDestinations: number): number {
  if (totalDestinations <= 0) return 0
  const raw = Number(booking?.current_destination_index ?? 0)
  if (!Number.isFinite(raw) || raw < 0) return 0
  return Math.min(Math.floor(raw), totalDestinations - 1)
}

function getTripStatusLabel(status: TripStatus, destIndex?: number, totalDest?: number) {
  if (status === 'menuju_jemput') return '🚗 Driver Menuju Jemput'
  if (status === 'sudah_jemput') {
    if (typeof destIndex === 'number' && typeof totalDest === 'number' && totalDest > 0) {
      return `🛣️ Sudah Jemput (Tujuan ${Math.min(destIndex + 1, totalDest)}/${totalDest})`
    }
    return '🛣️ Sudah Jemput (Menuju Tujuan)'
  }
  return '🏁 Perjalanan Selesai'
}

function parseDestinationList(coords: any): Array<{ urutan: number; nama: string }> {
  try {
    const raw = typeof coords === 'string' ? JSON.parse(coords) : coords
    if (!Array.isArray(raw)) return []
    return raw
      .map((item: any, idx: number) => ({
        urutan: Number(item?.urutan) || idx + 1,
        nama:
          typeof item?.nama === 'string' && item.nama.trim()
            ? item.nama.trim()
            : `Tujuan ${idx + 1}`
      }))
      .sort((a, b) => a.urutan - b.urutan)
  } catch {
    return []
  }
}

export default function PesananSaya() {
  const [bookings, setBookings] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const router = useRouter()

  const [selectedBooking, setSelectedBooking] = useState<any>(null)
  const [rating, setRating] = useState(5)
  const [komentar, setKomentar] = useState('')
  const [saving, setSaving] = useState(false)
  const [isReviewMode, setIsReviewMode] = useState(false)

  const bookingsRef = useRef<any[]>([])
  const userIdRef = useRef<string | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    bookingsRef.current = bookings
  }, [bookings])

  const formatCurrency = (amount: number, currency: string = 'IDR') => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency,
      minimumFractionDigits: 0
    }).format(Number(amount || 0))
  }

  const fetchBookings = async () => {
    const {
      data: { session }
    } = await supabase.auth.getSession()

    if (!session) {
      router.push('/login')
      return
    }

    userIdRef.current = session.user.id

    const { data: bookingsData, error } = await supabase
      .from('bookings')
      .select(`
        *,
        driver_profiles(nama_lengkap, avatar_url, mata_uang),
        driver_cars(nama_mobil, plat_nomor, foto_url, kapasitas_seat, kapasitas_bagasi, fasilitas, harga_per_jam_lebih),
        reviews(id)
      `)
      .eq('customer_id', session.user.id)
      .order('created_at', { ascending: false })

    if (error) {
      console.error('Gagal mengambil pesanan customer:', error.message)
      if (mountedRef.current) setLoading(false)
      return
    }

    if (bookingsData) {
      const updatedBookings = await Promise.all(
        bookingsData.map(async (b) => {
          const { count } = await supabase
            .from('messages')
            .select('*', { count: 'exact', head: true })
            .eq('booking_id', b.id)
            .eq('is_read', false)
            .neq('sender_id', session.user.id)

          return { ...b, unread_count: count || 0 }
        })
      )

      if (!mountedRef.current) return
      setBookings(updatedBookings)

      setSelectedBooking((current: any) => {
        if (!current) return current
        return updatedBookings.find((item) => item.id === current.id) || current
      })
    }

    if (mountedRef.current) setLoading(false)
  }

  useEffect(() => {
    mountedRef.current = true
    let chatChannel: any = null
    let bookingChannel: any = null
    let active = true

    const init = async () => {
      const {
        data: { session }
      } = await supabase.auth.getSession()

      if (!active) return
      if (!session) {
        router.push('/login')
        return
      }

      const customerId = session.user.id
      userIdRef.current = customerId
      await fetchBookings()
      if (!active) return

      chatChannel = supabase
        .channel(`customer-chat-${customerId}`)
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'messages' },
          (payload: any) => {
            const isMyBooking = bookingsRef.current.some(
              (b) => b.id === payload.new?.booking_id
            )
            if (isMyBooking && active) fetchBookings()
          }
        )
        .subscribe()

      bookingChannel = supabase
        .channel(`customer-bookings-${customerId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'bookings',
            filter: `customer_id=eq.${customerId}`
          },
          () => {
            if (active) fetchBookings()
          }
        )
        .subscribe()
    }

    init()

    return () => {
      active = false
      mountedRef.current = false
      if (chatChannel) supabase.removeChannel(chatChannel)
      if (bookingChannel) supabase.removeChannel(bookingChannel)
    }
  }, [router])

  const handleKirimUlasan = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedBooking) return
    setSaving(true)

    const {
      data: { session }
    } = await supabase.auth.getSession()
    if (!session) {
      setSaving(false)
      return
    }

    const { error } = await supabase.from('reviews').insert({
      booking_id: selectedBooking.id,
      customer_id: session.user.id,
      driver_id: selectedBooking.driver_id,
      rating,
      komentar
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

  if (loading) {
    return <div className="p-10 text-center text-black">Memuat pesanan...</div>
  }

  const selectedDestinations = selectedBooking
    ? parseDestinationList(selectedBooking.tujuan_coords)
    : []
  const selectedTripStatus = selectedBooking
    ? normalizeTripStatus(selectedBooking)
    : 'menuju_jemput'
  const selectedDestIndex = selectedBooking
    ? getCurrentDestIndex(selectedBooking, selectedDestinations.length)
    : 0

  return (
    <div className="min-h-screen bg-gray-50 text-black p-6 md:p-10">
      <div className="max-w-4xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-3xl font-extrabold text-gray-800">Pesanan Saya</h1>
          <button
            onClick={() => {
              router.push('/')
              router.refresh()
            }}
            className="bg-gray-800 text-white px-4 py-2 rounded-lg hover:bg-gray-900 transition shadow-sm"
          >
            Kembali
          </button>
        </div>

        {bookings.length === 0 ? (
          <div className="bg-white p-10 rounded-2xl shadow-sm border border-gray-100 text-center text-gray-500">
            <div className="text-5xl mb-4">🎫</div>
            <p className="text-lg">Belum ada riwayat pesanan.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {bookings.map((b) => {
              const tripStatus = normalizeTripStatus(b)
              const destList = parseDestinationList(b.tujuan_coords)
              const destIdx = getCurrentDestIndex(b, destList.length)

              return (
                <div
                  key={b.id}
                  className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-4"
                >
                  <div className="flex-grow">
                    <div className="flex items-center gap-3 mb-2">
                      <div className="w-10 h-10 rounded-full bg-gray-200 overflow-hidden">
                        {b.driver_profiles?.avatar_url ? (
                          <img
                            src={b.driver_profiles.avatar_url}
                            alt="Foto Driver"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">👤</div>
                        )}
                      </div>
                      <div>
                        <p className="font-bold text-lg">
                          Driver: {b.driver_profiles?.nama_lengkap}
                        </p>
                        <p className="text-sm text-gray-500">
                          Mobil: {b.driver_cars?.nama_mobil} ({b.driver_cars?.plat_nomor})
                        </p>
                      </div>
                    </div>

                    <p className="text-sm text-gray-600">
                      Jemput: <strong>{b.lokasi_jemput || '-'}</strong>
                      {b.status === 'diterima' && tripStatus !== 'menuju_jemput' && (
                        <span className="text-xs text-emerald-700 ml-2">✓ Sudah dijemput</span>
                      )}
                    </p>
                    <p className="text-sm text-gray-600">
                      Tujuan: <strong>{b.tujuan}</strong>
                      {destList.length > 0 && (
                        <span className="text-xs text-gray-500 ml-1">
                          ({destList.length} titik)
                        </span>
                      )}
                    </p>

                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-1 rounded text-xs font-bold uppercase ${
                          b.status === 'pending'
                            ? 'bg-yellow-100 text-yellow-700'
                            : b.status === 'diterima'
                              ? 'bg-green-100 text-green-700'
                              : 'bg-red-100 text-red-700'
                        }`}
                      >
                        Pesanan: {b.status}
                      </span>

                      {b.status === 'diterima' && (
                        <span
                          className={`px-2 py-1 rounded text-xs font-bold ${
                            tripStatus === 'menuju_jemput'
                              ? 'bg-blue-100 text-blue-700'
                              : tripStatus === 'sudah_jemput'
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {getTripStatusLabel(tripStatus, destIdx, destList.length)}
                        </span>
                      )}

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

                  <div className="flex flex-col md:flex-row flex-wrap gap-2 w-full md:w-auto mt-4 md:mt-0">
                    <button
                      onClick={() => {
                        setSelectedBooking(b)
                        setIsReviewMode(false)
                      }}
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
                        className="bg-green-50 text-green-700 px-4 py-2 rounded-xl font-bold hover:bg-green-100 transition text-sm"
                      >
                        📍 Lacak Driver
                      </button>
                    )}

                    {b.status === 'diterima' && (!b.reviews || b.reviews.length === 0) && (
                      <button
                        onClick={() => {
                          setSelectedBooking(b)
                          setIsReviewMode(true)
                        }}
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
              )
            })}
          </div>
        )}

        {/* MODAL DETAIL PESANAN */}
        {selectedBooking && !isReviewMode && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
            <div className="bg-white p-6 md:p-8 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto relative">
              <button
                onClick={() => setSelectedBooking(null)}
                className="absolute top-4 right-4 text-gray-400 hover:text-black text-xl font-bold"
              >
                ✕
              </button>
              <h2 className="text-2xl font-bold mb-6 border-b pb-4">Detail Pesanan</h2>

              <div className="space-y-6">
                <div className="bg-blue-50 p-4 rounded-xl flex items-center gap-4">
                  <div className="w-14 h-14 rounded-full bg-white overflow-hidden shadow-sm border border-blue-100">
                    {selectedBooking.driver_profiles?.avatar_url ? (
                      <img
                        src={selectedBooking.driver_profiles.avatar_url}
                        alt="Foto Driver"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-2xl">👤</div>
                    )}
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider mb-1">
                      Driver Anda
                    </p>
                    <p className="font-bold text-lg text-blue-800">
                      {selectedBooking.driver_profiles?.nama_lengkap}
                    </p>
                    <p className="text-xs font-semibold text-blue-700 mt-1">
                      {getTripStatusLabel(
                        selectedTripStatus,
                        selectedDestIndex,
                        selectedDestinations.length
                      )}
                    </p>
                  </div>
                </div>

                <div className="bg-white border p-4 rounded-xl">
                  <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider mb-3">
                    Detail Mobil
                  </p>
                  <div className="flex flex-col md:flex-row gap-4">
                    <div className="w-full md:w-48 h-32 bg-gray-100 rounded-lg overflow-hidden flex-shrink-0">
                      {selectedBooking.driver_cars?.foto_url ? (
                        <img
                          src={selectedBooking.driver_cars.foto_url}
                          alt="Foto Mobil"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-4xl">🚗</div>
                      )}
                    </div>
                    <div className="flex-grow">
                      <h3 className="font-bold text-lg text-gray-800">
                        {selectedBooking.driver_cars?.nama_mobil}
                      </h3>
                      <p className="text-sm font-semibold text-gray-500 mb-2 uppercase">
                        {selectedBooking.driver_cars?.plat_nomor}
                      </p>

                      <div className="flex gap-4 text-sm text-gray-700 bg-gray-50 p-2 rounded-lg mb-2 border">
                        <span>👥 {selectedBooking.driver_cars?.kapasitas_seat || '-'} Kursi</span>
                        <span>🧳 {selectedBooking.driver_cars?.kapasitas_bagasi || '-'}</span>
                      </div>

                      <div className="text-sm text-gray-700 bg-gray-50 p-2 rounded-lg border mb-2">
                        <strong className="text-gray-500 text-xs block mb-1">Fasilitas:</strong>
                        {selectedBooking.driver_cars?.fasilitas || '-'}
                      </div>

                      {selectedBooking.driver_cars?.harga_per_jam_lebih > 0 && (
                        <div className="text-sm text-orange-700 bg-orange-50 p-2 rounded-lg border border-orange-200">
                          <strong className="text-xs block mb-1">⚠️ Biaya Tambahan / Jam:</strong>
                          {formatCurrency(
                            selectedBooking.driver_cars?.harga_per_jam_lebih,
                            selectedBooking.driver_profiles?.mata_uang
                          )}{' '}
                          / jam
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-white border p-4 rounded-xl">
                    <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider mb-2">
                      Waktu Mulai
                    </p>
                    <p className="font-bold text-gray-800">
                      {new Date(selectedBooking.tanggal_mulai).toLocaleDateString('id-ID', {
                        weekday: 'long',
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric'
                      })}
                    </p>
                    <p className="text-sm text-gray-600 mt-1">
                      Jam: {selectedBooking.jam_jemput || '-'}
                    </p>
                  </div>
                  <div className="bg-white border p-4 rounded-xl">
                    <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider mb-2">
                      Rencana Selesai
                    </p>
                    <p className="font-bold text-gray-800">
                      {selectedBooking.tanggal_selesai
                        ? new Date(selectedBooking.tanggal_selesai).toLocaleDateString('id-ID', {
                            weekday: 'long',
                            year: 'numeric',
                            month: 'long',
                            day: 'numeric'
                          })
                        : '-'}
                    </p>
                    <p className="text-sm text-gray-600 mt-1">
                      Jam: {selectedBooking.jam_selesai || '-'}
                    </p>
                  </div>
                </div>

                <div className="bg-white border p-4 rounded-xl space-y-3">
                  <div>
                    <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider mb-1">
                      Lokasi Penjemputan
                    </p>
                    <p className="font-medium bg-blue-50 p-3 rounded text-blue-800 border border-blue-100">
                      {selectedBooking.lokasi_jemput}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 font-semibold uppercase tracking-wider mb-1">
                      Tujuan Perjalanan
                    </p>
                    <p className="font-medium bg-blue-50 p-3 rounded text-blue-800 border border-blue-100">
                      {selectedBooking.tujuan}
                    </p>
                    {selectedDestinations.length > 0 && (
                      <ul className="mt-2 space-y-1 text-xs text-gray-700">
                        {selectedDestinations.map((d, idx) => {
                          const isDone =
                            selectedTripStatus === 'selesai' ||
                            (selectedTripStatus === 'sudah_jemput' && idx < selectedDestIndex)
                          const isCurrent =
                            selectedTripStatus === 'sudah_jemput' && idx === selectedDestIndex
                          return (
                            <li
                              key={d.urutan}
                              className={
                                isDone
                                  ? 'line-through text-gray-400'
                                  : isCurrent
                                    ? 'font-bold text-emerald-700'
                                    : ''
                              }
                            >
                              {d.urutan}. {d.nama}{' '}
                              {isDone ? '(Selesai)' : isCurrent ? '(Aktif)' : ''}
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </div>
                </div>

                <div className="bg-green-50 p-4 rounded-xl border border-green-200 space-y-2">
                  <div className="flex justify-between items-center">
                    <p className="font-bold text-green-800">Total Harga</p>
                    <span className="text-xl font-extrabold text-green-700">
                      {formatCurrency(
                        selectedBooking.total_harga,
                        selectedBooking.driver_profiles?.mata_uang
                      )}
                    </span>
                  </div>
                  {selectedBooking.dp_amount > 0 && (
                    <>
                      <div className="flex justify-between items-center text-sm border-t pt-2">
                        <span className="text-gray-600">DP Dibayar:</span>
                        <span className="font-bold text-blue-600">
                          {formatCurrency(
                            selectedBooking.dp_amount,
                            selectedBooking.driver_profiles?.mata_uang
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between items-center text-sm">
                        <span className="text-gray-600">Sisa Cash:</span>
                        <span className="font-bold text-orange-600">
                          {formatCurrency(
                            selectedBooking.remaining_amount,
                            selectedBooking.driver_profiles?.mata_uang
                          )}
                        </span>
                      </div>
                    </>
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
              <button
                onClick={() => setSelectedBooking(null)}
                className="absolute top-4 right-4 text-gray-400 hover:text-black"
              >
                ✕
              </button>
              <h2 className="text-xl font-bold mb-4">Beri Ulasan</h2>
              <p className="text-sm text-gray-600 mb-4">
                Bagaimana pengalaman Anda dengan driver{' '}
                <strong>{selectedBooking.driver_profiles?.nama_lengkap}</strong>?
              </p>

              <form onSubmit={handleKirimUlasan} className="flex flex-col gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Rating (1-5 Bintang)</label>
                  <input
                    type="number"
                    min="1"
                    max="5"
                    value={rating}
                    onChange={(e) => setRating(parseInt(e.target.value, 10) || 5)}
                    required
                    className="w-full border p-2 rounded focus:ring-2 focus:ring-blue-200"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Komentar (Opsional)</label>
                  <textarea
                    value={komentar}
                    onChange={(e) => setKomentar(e.target.value)}
                    className="w-full border p-2 rounded focus:ring-2 focus:ring-blue-200"
                    rows={3}
                    placeholder="Pelayanan sangat baik..."
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={saving}
                    className="flex-1 bg-blue-600 text-white py-2 rounded-lg font-bold"
                  >
                    {saving ? 'Mengirim...' : 'Kirim Ulasan'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedBooking(null)}
                    className="flex-1 bg-gray-300 py-2 rounded-lg font-bold"
                  >
                    Batal
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}