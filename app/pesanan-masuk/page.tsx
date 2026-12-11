
'use client'

import { useEffect, useRef, useState } from 'react'
import { supabase } from '../supabase'
import { useRouter } from 'next/navigation'

export default function PesananMasuk() {
  const [bookings, setBookings] = useState<any[]>([])
  const [driverCurrency, setDriverCurrency] = useState('IDR')
  const [loading, setLoading] = useState(true)
  const [tracking, setTracking] = useState<string | null>(null)
  const [user, setUser] = useState<any>(null)

  // Status GPS
  const [locationMessage, setLocationMessage] = useState('')
  const [lastLocation, setLastLocation] = useState<{
    latitude: number
    longitude: number
  } | null>(null)

  // Simpan ID GPS watcher agar mudah dihentikan
  const watchRef = useRef<number | null>(null)

  const router = useRouter()

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: driverCurrency,
      minimumFractionDigits: 0
    }).format(Number(amount || 0))
  }

  // BIAYA ADMIN DINAMIS
  const getAdminFee = () => {
    const feeIDR = 15000

    const rates = {
      IDR: 1,
      USD: 16000,
      MYR: 3500,
      SGD: 12000,
      EUR: 17000,
      SAR: 4200
    }

    const rate = rates[driverCurrency as keyof typeof rates] || 1
    return Math.ceil(feeIDR / rate)
  }

  // AMBIL DATA PESANAN
  const fetchBookings = async () => {
    const {
      data: { session }
    } = await supabase.auth.getSession()

    if (!session) {
      router.push('/login')
      return
    }

    setUser(session.user)

    // Ambil mata uang driver
    const { data: profil } = await supabase
      .from('driver_profiles')
      .select('mata_uang')
      .eq('id', session.user.id)
      .single()

    if (profil?.mata_uang) {
      setDriverCurrency(profil.mata_uang)
    }

    // Ambil booking
    const { data: bookingsData, error } = await supabase
      .from('bookings')
      .select('*')
      .eq('driver_id', session.user.id)
      .order('created_at', { ascending: false })

    if (error) {
      console.error('Gagal mengambil booking:', error.message)
      setLoading(false)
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

          return {
            ...b,
            unread_count: count || 0
          }
        })
      )

      setBookings(updatedBookings)
    }

    setLoading(false)
  }

  useEffect(() => {
    fetchBookings()

    // Realtime pesan baru
    const channel = supabase
      .channel('driver-chat-listener')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages'
        },
        () => {
          fetchBookings()
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)

      if (watchRef.current !== null) {
        navigator.geolocation?.clearWatch(watchRef.current)
        watchRef.current = null
      }
    }
  }, [])

  // SIMPAN KOORDINAT GPS KE SUPABASE
  const saveDriverLocation = async (
    latitude: number,
    longitude: number
  ) => {
    if (!user?.id) {
      throw new Error('ID Driver belum ditemukan. Silakan login ulang.')
    }

    const { error } = await supabase
      .from('driver_locations')
      .upsert(
        {
          driver_id: user.id,
          latitude,
          longitude,
          updated_at: new Date().toISOString()
        },
        {
          onConflict: 'driver_id'
        }
      )

    if (error) {
      console.error('Gagal menyimpan GPS:', error)
      throw new Error(error.message)
    }

    setLastLocation({ latitude, longitude })
  }

  // PESAN ERROR GPS YANG LEBIH JELAS
  const getGpsErrorMessage = (error: GeolocationPositionError) => {
    if (error.code === 1) {
      return 'Izin lokasi ditolak. Izinkan akses lokasi untuk website TravelGo.'
    }

    if (error.code === 2) {
      return 'Lokasi tidak tersedia. Aktifkan GPS atau layanan lokasi HP.'
    }

    if (error.code === 3) {
      return 'GPS terlalu lama merespons. Coba pindah ke tempat terbuka.'
    }

    return error.message || 'Terjadi kesalahan saat membaca GPS.'
  }

  // MULAI PERJALANAN DAN PELACAKAN GPS
  const startTracking = async (bookingId: string) => {
    if (!user?.id) {
      alert('Data akun Driver belum siap. Silakan refresh halaman.')
      return
    }

    if (!navigator.geolocation) {
      alert('Browser tidak mendukung fitur GPS.')
      return
    }

    // GPS browser memerlukan HTTPS atau localhost
    if (!window.isSecureContext) {
      alert('GPS membutuhkan koneksi HTTPS. Buka TravelGo melalui alamat HTTPS.')
      return
    }

    // Hentikan watcher lama jika masih aktif
    if (watchRef.current !== null) {
      navigator.geolocation.clearWatch(watchRef.current)
      watchRef.current = null
    }

    setLocationMessage('Sedang mencari lokasi GPS...')
    setLastLocation(null)

    try {
      // Ambil lokasi pertama sebelum mengaktifkan tracking
      const position = await new Promise<GeolocationPosition>(
        (resolve, reject) => {
          navigator.geolocation.getCurrentPosition(
            resolve,
            reject,
            {
              enableHighAccuracy: true,
              maximumAge: 0,
              timeout: 20000
            }
          )
        }
      )

      const latitude = position.coords.latitude
      const longitude = position.coords.longitude

      // Simpan lokasi pertama ke Supabase
      await saveDriverLocation(latitude, longitude)

      // Setelah lokasi berhasil disimpan, aktifkan tracking
      setTracking(bookingId)
      setLocationMessage('GPS aktif. Lokasi berhasil dikirim ke TravelGo.')

      alert(
        'GPS berhasil ditemukan dan lokasi berhasil dikirim. Customer dapat mulai melihat posisi Anda.'
      )

      // Pantau perubahan posisi secara terus-menerus
      const id = navigator.geolocation.watchPosition(
        async (newPosition) => {
          const newLatitude = newPosition.coords.latitude
          const newLongitude = newPosition.coords.longitude

          try {
            await saveDriverLocation(newLatitude, newLongitude)

            setLocationMessage(
              'GPS aktif. Lokasi terakhir berhasil diperbarui.'
            )
          } catch (error: any) {
            console.error('Gagal mengirim lokasi:', error)
            setLocationMessage(
              `GPS terdeteksi, tetapi gagal dikirim ke server: ${error.message}`
            )
          }
        },
        (error) => {
          console.error('Kesalahan GPS:', error.message)

          setLocationMessage(getGpsErrorMessage(error))

          if (watchRef.current !== null) {
            navigator.geolocation.clearWatch(watchRef.current)
            watchRef.current = null
          }

          setTracking(null)
          alert(getGpsErrorMessage(error))
        },
        {
          enableHighAccuracy: true,
          maximumAge: 3000,
          timeout: 20000
        }
      )

      watchRef.current = id

    } catch (error: any) {
      console.error('Gagal memulai pelacakan:', error)

      const message =
        typeof error?.code === 'number'
          ? getGpsErrorMessage(error as GeolocationPositionError)
          : error?.message || 'Gagal memulai pelacakan GPS.'

      setLocationMessage(message)
      setTracking(null)

      alert(`Pelacakan gagal: ${message}`)
    }
  }

  // AKHIRI PERJALANAN
  const stopTracking = () => {
    if (watchRef.current !== null) {
      navigator.geolocation.clearWatch(watchRef.current)
      watchRef.current = null
    }

    setTracking(null)
    setLocationMessage('Pelacakan GPS telah dihentikan.')

    alert('Pelacakan GPS dihentikan.')
  }

  // UPDATE STATUS PESANAN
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

  if (loading) {
    return (
      <div className="p-10 text-center text-black">
        Memuat pesanan...
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-100 text-black p-10">
      <div className="max-w-4xl mx-auto">

        <div className="flex justify-between items-center mb-8">
          <h1 className="text-3xl font-bold">
            Pesanan Masuk
          </h1>

          <button
            onClick={() => {
              router.push('/')
              router.refresh()
            }}
            className="bg-gray-600 text-white px-4 py-2 rounded hover:bg-gray-700"
          >
            Kembali ke Dashboard
          </button>
        </div>

        {/* STATUS GPS */}
        {locationMessage && (
          <div className="mb-5 bg-white border border-gray-200 rounded-lg p-4 shadow-sm">
            <p className="font-bold mb-1">
              Status Pelacakan GPS
            </p>

            <p className="text-sm text-gray-700">
              {locationMessage}
            </p>

            {lastLocation && (
              <div className="mt-2 text-xs text-gray-500">
                Latitude: {lastLocation.latitude.toFixed(6)}
                <br />
                Longitude: {lastLocation.longitude.toFixed(6)}
              </div>
            )}

            {tracking && (
              <p className="text-xs text-green-700 font-bold mt-2">
                ● Pelacakan sedang berjalan
              </p>
            )}
          </div>
        )}

        {bookings.length === 0 ? (
          <div className="bg-white p-8 rounded-lg shadow text-center text-gray-500">
            Belum ada pesanan masuk.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">

            {bookings.map((b) => (
              <div
                key={b.id}
                className="bg-white p-6 rounded-lg shadow-md border-l-4 border-blue-500 flex flex-col md:flex-row justify-between items-center gap-4"
              >
                <div className="w-full">

                  <p className="text-sm text-gray-500 mb-1">
                    Tujuan:{' '}
                    <span className="font-bold text-black">
                      {b.tujuan}
                    </span>
                  </p>

                  <p className="text-sm text-gray-500 mb-1">
                    Tanggal:{' '}
                    {new Date(b.tanggal_mulai).toLocaleDateString('id-ID')}
                    {' '}({b.durasi_hari} hari)
                  </p>

                  {/* RINCIAN PENDAPATAN */}
                  <div className="mt-2 bg-gray-50 p-3 rounded-lg border border-gray-200">

                    <div className="flex justify-between items-center text-sm">
                      <span className="text-gray-600">
                        Total Harga:
                      </span>

                      <span className="font-bold text-gray-800">
                        {formatCurrency(b.total_harga)}
                      </span>
                    </div>

                    <div className="flex justify-between items-center text-sm text-red-500">
                      <span>Biaya Admin (App):</span>

                      <span className="font-bold">
                        - {formatCurrency(getAdminFee())}
                      </span>
                    </div>

                    <div className="flex justify-between items-center text-sm border-t pt-1 mt-1">
                      <span className="font-bold text-gray-800">
                        Pendapatan Bersih:
                      </span>

                      <span className="font-bold text-green-600">
                        {formatCurrency(
                          Number(b.total_harga || 0) - getAdminFee()
                        )}
                      </span>
                    </div>

                  </div>

                  {/* STATUS PEMBAYARAN */}
                  <div className="mt-2">

                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs text-gray-500">
                        Pembayaran:
                      </span>

                      {b.payment_status === 'paid_off' ? (
                        <span className="bg-green-100 text-green-700 text-xs font-bold px-2 py-1 rounded">
                          ✅ Lunas DP
                        </span>
                      ) : b.payment_status === 'dp_paid' ? (
                        <span className="bg-blue-100 text-blue-700 text-xs font-bold px-2 py-1 rounded">
                          ⏳ Menunggu Verifikasi Admin
                        </span>
                      ) : (
                        <span className="bg-red-100 text-red-700 text-xs font-bold px-2 py-1 rounded">
                          ❌ Belum Bayar DP
                        </span>
                      )}
                    </div>

                    {/* SISA TAGIHAN */}
                    {b.dp_amount > 0 && (
                      <div className="bg-orange-50 border border-orange-200 p-2 rounded text-sm">
                        <span className="text-orange-800 font-medium">
                          💵 Sisa yang harus ditagih ke Customer:{' '}
                        </span>

                        <span className="font-bold text-orange-600">
                          {formatCurrency(b.remaining_amount)}
                        </span>
                      </div>
                    )}

                  </div>

                  {/* STATUS PESANAN */}
                  <p className="text-sm mt-2">
                    Status Pesanan:

                    <span
                      className={`ml-2 px-2 py-1 rounded text-xs font-bold uppercase ${
                        b.status === 'pending'
                          ? 'bg-yellow-100 text-yellow-700'
                          : b.status === 'diterima'
                          ? 'bg-green-100 text-green-700'
                          : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {b.status}
                    </span>
                  </p>

                </div>

                {/* TOMBOL AKSI */}
                <div className="flex flex-col md:flex-row gap-2 w-full md:w-auto mt-4 md:mt-0">

                  {/* CHAT */}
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

                  {/* TERIMA / TOLAK */}
                  {b.status === 'pending' && (
                    <>
                      <button
                        onClick={() => updateStatus(b.id, 'diterima')}
                        className="flex-1 bg-green-600 text-white px-4 py-2 rounded hover:bg-green-700"
                      >
                        Terima
                      </button>

                      <button
                        onClick={() => updateStatus(b.id, 'ditolak')}
                        className="flex-1 bg-red-600 text-white px-4 py-2 rounded hover:bg-red-700"
                      >
                        Tolak
                      </button>
                    </>
                  )}

                  {/* PELACAKAN GPS */}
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
                          disabled={tracking !== null}
                          className="w-full bg-green-600 text-white px-4 py-2 rounded font-bold hover:bg-green-700 disabled:bg-gray-400"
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
