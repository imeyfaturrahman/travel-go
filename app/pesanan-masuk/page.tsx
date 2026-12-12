
'use client'

import { useEffect, useRef, useState } from 'react'
import { supabase } from '../supabase'
import { useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import { useMap } from 'react-leaflet'

import 'leaflet/dist/leaflet.css'
import 'leaflet-routing-machine/dist/leaflet-routing-machine.css'

// Komponen Leaflet hanya dimuat di browser
const MapContainer = dynamic(
  () => import('react-leaflet').then((mod) => mod.MapContainer),
  { ssr: false }
)

const TileLayer = dynamic(
  () => import('react-leaflet').then((mod) => mod.TileLayer),
  { ssr: false }
)

const Marker = dynamic(
  () => import('react-leaflet').then((mod) => mod.Marker),
  { ssr: false }
)

// RUTE DRIVER MENUJU CUSTOMER
function DriverRouting({
  driverLat,
  driverLng,
  pickupLat,
  pickupLng
}: {
  driverLat: number
  driverLng: number
  pickupLat: number
  pickupLng: number
}) {
  const map = useMap()
  const routingRef = useRef<any>(null)

  useEffect(() => {
    const L = (window as any).L

    if (!L?.Routing) return

    if (routingRef.current) {
      map.removeControl(routingRef.current)
      routingRef.current = null
    }

    routingRef.current = L.Routing.control({
      waypoints: [
        L.latLng(driverLat, driverLng),
        L.latLng(pickupLat, pickupLng)
      ],
      routeWhileDragging: false,
      addWaypoints: false,
      draggableWaypoints: false,
      fitSelectedRoutes: true,
      show: false,
      collapsible: true,
      createMarker: () => false,
      lineOptions: {
        styles: [
          {
            color: '#2563eb',
            weight: 6,
            opacity: 0.85
          }
        ]
      }
    }).addTo(map)

    return () => {
      if (routingRef.current) {
        map.removeControl(routingRef.current)
        routingRef.current = null
      }
    }
  }, [map, driverLat, driverLng, pickupLat, pickupLng])

  return null
}

// PETA MENGIKUTI POSISI DRIVER
function FollowDriver({
  latitude,
  longitude
}: {
  latitude: number
  longitude: number
}) {
  const map = useMap()

  useEffect(() => {
    map.panTo([latitude, longitude], {
      animate: true,
      duration: 1
    })
  }, [latitude, longitude, map])

  return null
}

export default function PesananMasuk() {
  const [bookings, setBookings] = useState<any[]>([])
  const [driverCurrency, setDriverCurrency] = useState('IDR')
  const [loading, setLoading] = useState(true)
  const [tracking, setTracking] = useState<string | null>(null)
  const [user, setUser] = useState<any>(null)

  // Data perjalanan aktif
  const [activeTrip, setActiveTrip] = useState<any>(null)

  // Status GPS
  const [locationMessage, setLocationMessage] = useState('')
  const [lastLocation, setLastLocation] = useState<{
    latitude: number
    longitude: number
  } | null>(null)

  const [isClient, setIsClient] = useState(false)
  const [routingReady, setRoutingReady] = useState(false)

  const watchRef = useRef<number | null>(null)

  const router = useRouter()

  // Siapkan Leaflet Routing Machine
  useEffect(() => {
    setIsClient(true)
  }, [])

  useEffect(() => {
    if (!isClient || typeof window === 'undefined') return

    try {
      const L = require('leaflet')
      ;(window as any).L = L

      require('leaflet-routing-machine')

      setRoutingReady(true)
    } catch (error) {
      console.error('Gagal memuat Leaflet Routing Machine:', error)
    }
  }, [isClient])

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

    const { data: profil } = await supabase
      .from('driver_profiles')
      .select('mata_uang')
      .eq('id', session.user.id)
      .single()

    if (profil?.mata_uang) {
      setDriverCurrency(profil.mata_uang)
    }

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

  // PESAN ERROR GPS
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
  const startTracking = async (booking: any) => {
    if (!user?.id) {
      alert('Data akun Driver belum siap. Silakan refresh halaman.')
      return
    }

    if (!navigator.geolocation) {
      alert('Browser tidak mendukung fitur GPS.')
      return
    }

    if (!window.isSecureContext) {
      alert('GPS membutuhkan koneksi HTTPS.')
      return
    }

    if (watchRef.current !== null) {
      navigator.geolocation.clearWatch(watchRef.current)
      watchRef.current = null
    }

    setLocationMessage('Sedang mencari lokasi GPS...')
    setLastLocation(null)

    try {
      // Pastikan koordinat penjemputan tersedia
      const pickupLat = Number(booking.lokasi_jemput_lat)
      const pickupLng = Number(booking.lokasi_jemput_lng)

      if (
        booking.lokasi_jemput_lat === null ||
        booking.lokasi_jemput_lat === undefined ||
        booking.lokasi_jemput_lng === null ||
        booking.lokasi_jemput_lng === undefined ||
        !Number.isFinite(pickupLat) ||
        !Number.isFinite(pickupLng) ||
        pickupLat < -90 ||
        pickupLat > 90 ||
        pickupLng < -180 ||
        pickupLng > 180
      ) {
        alert(
          'Koordinat penjemputan Customer belum tersedia atau tidak valid. Periksa lokasi jemput pada pesanan.'
        )
        return
      }

      // Ambil posisi pertama Driver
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

      // Simpan lokasi awal
      await saveDriverLocation(latitude, longitude)

      // Tampilkan peta perjalanan
      setActiveTrip(booking)
      setTracking(booking.id)

      setLocationMessage(
        'GPS aktif. Rute menuju lokasi penjemputan ditampilkan.'
      )

      alert(
        'GPS berhasil diaktifkan. Peta dan rute menuju Customer sekarang ditampilkan.'
      )

      // Pantau posisi Driver secara realtime
      const id = navigator.geolocation.watchPosition(
        async (newPosition) => {
          const newLatitude = newPosition.coords.latitude
          const newLongitude = newPosition.coords.longitude

          try {
            await saveDriverLocation(newLatitude, newLongitude)

            setLocationMessage(
              'GPS aktif. Posisi Driver berhasil diperbarui.'
            )
          } catch (error: any) {
            console.error('Gagal mengirim lokasi:', error)

            setLocationMessage(
              `GPS terdeteksi, tetapi gagal dikirim: ${error.message}`
            )
          }
        },
        (error) => {
          console.error('Kesalahan GPS:', error.message)

          const message = getGpsErrorMessage(error)

          setLocationMessage(message)

          if (watchRef.current !== null) {
            navigator.geolocation.clearWatch(watchRef.current)
            watchRef.current = null
          }

          setTracking(null)
          setActiveTrip(null)

          alert(message)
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
      setActiveTrip(null)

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
    setActiveTrip(null)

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

  // Koordinat tujuan penjemputan dari booking aktif
  const pickupLat =
    activeTrip?.lokasi_jemput_lat !== null &&
    activeTrip?.lokasi_jemput_lat !== undefined
      ? Number(activeTrip.lokasi_jemput_lat)
      : NaN

  const pickupLng =
    activeTrip?.lokasi_jemput_lng !== null &&
    activeTrip?.lokasi_jemput_lng !== undefined
      ? Number(activeTrip.lokasi_jemput_lng)
      : NaN

  const validPickup =
    Number.isFinite(pickupLat) &&
    Number.isFinite(pickupLng) &&
    pickupLat >= -90 &&
    pickupLat <= 90 &&
    pickupLng >= -180 &&
    pickupLng <= 180

  return (
    <div className="min-h-screen bg-gray-100 text-black p-4 md:p-10">
      <div className="max-w-4xl mx-auto">

        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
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

        {/* PETA NAVIGASI DRIVER */}
        {activeTrip && (
          <div className="mb-6 bg-white rounded-xl shadow-md overflow-hidden border border-blue-200">

            <div className="p-4 bg-blue-600 text-white">
              <h2 className="font-bold text-lg">
                🗺️ Rute Menuju Penjemputan Customer
              </h2>

              <p className="text-sm text-blue-100 mt-1">
                Ikuti rute pada peta untuk menuju lokasi jemput.
              </p>
            </div>

            {validPickup && lastLocation ? (
              <>
                <div className="relative">
                  {isClient && routingReady ? (
                    <MapContainer
                      key={activeTrip.id}
                      center={[
                        lastLocation.latitude,
                        lastLocation.longitude
                      ]}
                      zoom={15}
                      style={{
                        height: '430px',
                        width: '100%'
                      }}
                    >
                      <TileLayer
                        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                        attribution="&copy; OpenStreetMap contributors"
                      />

                      {/* Marker posisi Driver */}
                      <Marker
                        position={[
                          lastLocation.latitude,
                          lastLocation.longitude
                        ]}
                      />

                      {/* Marker lokasi penjemputan */}
                      <Marker
                        position={[
                          pickupLat,
                          pickupLng
                        ]}
                      />

                      {/* Rute Driver menuju Customer */}
                      <DriverRouting
                        driverLat={lastLocation.latitude}
                        driverLng={lastLocation.longitude}
                        pickupLat={pickupLat}
                        pickupLng={pickupLng}
                      />

                      {/* Ikuti pergerakan GPS Driver */}
                      <FollowDriver
                        latitude={lastLocation.latitude}
                        longitude={lastLocation.longitude}
                      />
                    </MapContainer>
                  ) : (
                    <div className="h-[430px] flex items-center justify-center text-gray-500">
                      Memuat peta navigasi...
                    </div>
                  )}
                </div>

                <div className="p-4 bg-gray-50 text-sm">
                  <p className="font-bold text-blue-700">
                    Lokasi penjemputan Customer
                  </p>

                  <p className="text-gray-600 mt-1">
                    Latitude: {pickupLat.toFixed(6)}
                    <br />
                    Longitude: {pickupLng.toFixed(6)}
                  </p>

                  <p className="text-green-700 font-medium mt-2">
                    ● Posisi Driver diperbarui otomatis melalui GPS.
                  </p>
                </div>
              </>
            ) : (
              <div className="p-5 text-sm text-red-600">
                Lokasi jemput atau posisi GPS Driver belum tersedia.
                Periksa koordinat pesanan dan koneksi GPS.
              </div>
            )}

            <div className="p-4 border-t">
              <button
                onClick={stopTracking}
                className="w-full bg-red-600 text-white px-4 py-3 rounded-lg font-bold hover:bg-red-700"
              >
                ⏹️ Akhiri Perjalanan
              </button>
            </div>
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
                          onClick={() => startTracking(b)}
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
