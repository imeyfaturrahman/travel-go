
'use client'

import { useEffect, useRef, useState } from 'react'
import { supabase } from '../supabase'
import { useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import { useMap } from 'react-leaflet'

import 'leaflet/dist/leaflet.css'
import 'leaflet-routing-machine/dist/leaflet-routing-machine.css'

// ======================================================
// KOMPONEN PETA LEAFLET
// ======================================================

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

// ======================================================
// HITUNG JARAK ANTAR KOORDINAT (METER)
// ======================================================

function calculateDistance(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
) {
  const R = 6371000
  const toRad = (value: number) => (value * Math.PI) / 180

  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) ** 2

  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

// ======================================================
// RUTE DRIVER MENUJU CUSTOMER
// ======================================================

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

  const lastRoutePointRef = useRef<{
    latitude: number
    longitude: number
  } | null>(null)

  const lastRouteUpdateRef = useRef(0)

  // Buat rute pertama kali.
  // Tidak bergantung pada perubahan GPS.
  useEffect(() => {
    const L = (window as any).L

    if (!L?.Routing) {
      console.warn('Leaflet Routing Machine belum tersedia.')
      return
    }

    try {
      const control = L.Routing.control({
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

      routingRef.current = control

      lastRoutePointRef.current = {
        latitude: driverLat,
        longitude: driverLng
      }

      lastRouteUpdateRef.current = Date.now()

    } catch (error) {
      console.error('Gagal membuat rute:', error)
    }

    return () => {
      if (routingRef.current) {
        try {
          map.removeControl(routingRef.current)
        } catch (error) {
          console.warn('Gagal menghapus kontrol rute:', error)
        }

        routingRef.current = null
      }
    }
  }, [map, pickupLat, pickupLng])

  // Perbarui rute jika Driver sudah berpindah cukup jauh.
  // Marker GPS tetap bergerak realtime.
  useEffect(() => {
    if (!routingRef.current || !lastRoutePointRef.current) {
      return
    }

    const distance = calculateDistance(
      lastRoutePointRef.current.latitude,
      lastRoutePointRef.current.longitude,
      driverLat,
      driverLng
    )

    const elapsed = Date.now() - lastRouteUpdateRef.current

    // Rute diperbarui jika:
    // 1. Driver berpindah minimal 100 meter.
    // 2. Sudah lewat minimal 20 detik sejak permintaan rute sebelumnya.
    if (distance >= 100 && elapsed >= 20000) {
      try {
        const L = (window as any).L

        routingRef.current.setWaypoints([
          L.latLng(driverLat, driverLng),
          L.latLng(pickupLat, pickupLng)
        ])

        lastRoutePointRef.current = {
          latitude: driverLat,
          longitude: driverLng
        }

        lastRouteUpdateRef.current = Date.now()

      } catch (error) {
        console.error('Gagal memperbarui rute:', error)
      }
    }
  }, [driverLat, driverLng, pickupLat, pickupLng])

  return null
}

// ======================================================
// PETA MENGIKUTI POSISI DRIVER
// ======================================================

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

// ======================================================
// HALAMAN PESANAN MASUK DRIVER
// ======================================================

export default function PesananMasuk() {
  const [bookings, setBookings] = useState<any[]>([])
  const [driverCurrency, setDriverCurrency] = useState('IDR')
  const [loading, setLoading] = useState(true)
  const [tracking, setTracking] = useState<string | null>(null)
  const [user, setUser] = useState<any>(null)

  // Perjalanan aktif
  const [activeTrip, setActiveTrip] = useState<any>(null)

  // Status GPS
  const [locationMessage, setLocationMessage] = useState('')

  const [lastLocation, setLastLocation] = useState<{
    latitude: number
    longitude: number
  } | null>(null)

  // Status Leaflet
  const [isClient, setIsClient] = useState(false)
  const [leafletReady, setLeafletReady] = useState(false)
  const [routingReady, setRoutingReady] = useState(false)

  // Icon marker khusus agar tidak bergantung pada gambar default Leaflet
  const [markerIcons, setMarkerIcons] = useState<any>(null)

  const watchRef = useRef<number | null>(null)

  const router = useRouter()

  // ======================================================
  // MEMUAT LEAFLET DI BROWSER
  // ======================================================

  useEffect(() => {
    setIsClient(true)
  }, [])

  useEffect(() => {
    if (!isClient || typeof window === 'undefined') return

    try {
      const L = require('leaflet')

      ;(window as any).L = L

      // Icon Driver
      const driverIcon = L.divIcon({
        className: '',
        html: `
          <div style="
            width:42px;
            height:42px;
            background:#2563eb;
            border:3px solid white;
            border-radius:50%;
            display:flex;
            align-items:center;
            justify-content:center;
            font-size:22px;
            box-shadow:0 2px 8px rgba(0,0,0,0.4);
          ">🚗</div>
        `,
        iconSize: [42, 42],
        iconAnchor: [21, 21]
      })

      // Icon lokasi Customer
      const pickupIcon = L.divIcon({
        className: '',
        html: `
          <div style="
            width:42px;
            height:42px;
            background:#dc2626;
            border:3px solid white;
            border-radius:50%;
            display:flex;
            align-items:center;
            justify-content:center;
            font-size:22px;
            box-shadow:0 2px 8px rgba(0,0,0,0.4);
          ">📍</div>
        `,
        iconSize: [42, 42],
        iconAnchor: [21, 21]
      })

      setMarkerIcons({
        driver: driverIcon,
        pickup: pickupIcon
      })

      // Peta bisa ditampilkan tanpa plugin routing.
      setLeafletReady(true)

      // Plugin rute dimuat terpisah.
      try {
        require('leaflet-routing-machine')

        setRoutingReady(true)

        console.log('Leaflet Routing Machine berhasil dimuat.')
      } catch (error) {
        console.error(
          'Plugin routing gagal dimuat. Peta tetap bisa digunakan:',
          error
        )

        setRoutingReady(false)
      }

    } catch (error) {
      console.error('Leaflet gagal dimuat:', error)
      setLeafletReady(false)
    }
  }, [isClient])

  // ======================================================
  // FORMAT MATA UANG
  // ======================================================

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: driverCurrency,
      minimumFractionDigits: 0
    }).format(Number(amount || 0))
  }

  // ======================================================
  // BIAYA ADMIN DINAMIS
  // ======================================================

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

    const rate =
      rates[driverCurrency as keyof typeof rates] || 1

    return Math.ceil(feeIDR / rate)
  }

  // ======================================================
  // AMBIL DATA PESANAN
  // ======================================================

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
            .select('*', {
              count: 'exact',
              head: true
            })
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

  // ======================================================
  // SIMPAN KOORDINAT GPS KE SUPABASE
  // ======================================================

  const saveDriverLocation = async (
    latitude: number,
    longitude: number
  ) => {
    if (!user?.id) {
      throw new Error(
        'ID Driver belum ditemukan. Silakan login ulang.'
      )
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

    setLastLocation({
      latitude,
      longitude
    })
  }

  // ======================================================
  // PESAN ERROR GPS
  // ======================================================

  const getGpsErrorMessage = (
    error: GeolocationPositionError
  ) => {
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

  // ======================================================
  // MULAI PERJALANAN DAN PELACAKAN GPS
  // ======================================================

  const startTracking = async (booking: any) => {
    if (!user?.id) {
      alert(
        'Data akun Driver belum siap. Silakan refresh halaman.'
      )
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
    setActiveTrip(null)
    setTracking(null)

    try {
      // Validasi koordinat penjemputan Customer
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
        setLocationMessage(
          'Koordinat penjemputan Customer belum tersedia.'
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

      // Simpan posisi awal ke Supabase
      await saveDriverLocation(latitude, longitude)

      // Aktifkan peta dan perjalanan
      setActiveTrip(booking)
      setTracking(booking.id)

      setLocationMessage(
        'GPS aktif. Peta menuju lokasi penjemputan ditampilkan.'
      )

      // Mulai pantau posisi Driver secara realtime
      const id = navigator.geolocation.watchPosition(
        async (newPosition) => {
          const newLatitude = newPosition.coords.latitude
          const newLongitude = newPosition.coords.longitude

          try {
            await saveDriverLocation(
              newLatitude,
              newLongitude
            )

            setLocationMessage(
              'GPS aktif. Posisi Driver berhasil diperbarui.'
            )
          } catch (error: any) {
            console.error(
              'Gagal mengirim lokasi:',
              error
            )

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
            navigator.geolocation.clearWatch(
              watchRef.current
            )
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
      console.error(
        'Gagal memulai pelacakan:',
        error
      )

      const message =
        typeof error?.code === 'number'
          ? getGpsErrorMessage(
              error as GeolocationPositionError
            )
          : error?.message ||
            'Gagal memulai pelacakan GPS.'

      setLocationMessage(message)
      setTracking(null)
      setActiveTrip(null)

      alert(`Pelacakan gagal: ${message}`)
    }
  }

  // ======================================================
  // AKHIRI PERJALANAN
  // ======================================================

  const stopTracking = () => {
    if (watchRef.current !== null) {
      navigator.geolocation.clearWatch(
        watchRef.current
      )
      watchRef.current = null
    }

    setTracking(null)
    setActiveTrip(null)

    setLocationMessage(
      'Pelacakan GPS telah dihentikan.'
    )

    alert('Pelacakan GPS dihentikan.')
  }

  // ======================================================
  // UPDATE STATUS PESANAN
  // ======================================================

  const updateStatus = async (
    id: string,
    newStatus: string
  ) => {
    const { error } = await supabase
      .from('bookings')
      .update({
        status: newStatus
      })
      .eq('id', id)

    if (error) {
      alert(`Gagal update: ${error.message}`)
    } else {
      alert(`Pesanan berhasil di-${newStatus}!`)
      fetchBookings()
    }
  }

  // ======================================================
  // TAMPILAN LOADING
  // ======================================================

  if (loading) {
    return (
      <div className="p-10 text-center text-black">
        Memuat pesanan...
      </div>
    )
  }

  // ======================================================
  // VALIDASI KOORDINAT PENJEMPUTAN
  // ======================================================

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

  // ======================================================
  // TAMPILAN UTAMA
  // ======================================================

  return (
    <div className="min-h-screen bg-gray-100 text-black p-4 md:p-10">
      <div className="max-w-4xl mx-auto">

        {/* HEADER */}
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
                Latitude:{' '}
                {lastLocation.latitude.toFixed(6)}
                <br />
                Longitude:{' '}
                {lastLocation.longitude.toFixed(6)}
              </div>
            )}

            {tracking && (
              <p className="text-xs text-green-700 font-bold mt-2">
                ● Pelacakan sedang berjalan
              </p>
            )}
          </div>
        )}

        {/* ==================================================
            PETA NAVIGASI DRIVER
        ================================================== */}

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

                  {/* PETA TIDAK MENUNGGU PLUGIN ROUTING */}
                  {isClient && leafletReady ? (
                    <MapContainer
                      key={activeTrip.id}
                      center={[
                        lastLocation.latitude,
                        lastLocation.longitude
                      ]}
                      zoom={15}
                      scrollWheelZoom={true}
                      style={{
                        height: '430px',
                        width: '100%'
                      }}
                    >
                      <TileLayer
                        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                        attribution="&copy; OpenStreetMap contributors"
                      />

                      {/* MARKER DRIVER */}
                      {markerIcons?.driver && (
                        <Marker
                          position={[
                            lastLocation.latitude,
                            lastLocation.longitude
                          ]}
                          icon={markerIcons.driver}
                        />
                      )}

                      {/* MARKER CUSTOMER */}
                      {markerIcons?.pickup && (
                        <Marker
                          position={[
                            pickupLat,
                            pickupLng
                          ]}
                          icon={markerIcons.pickup}
                        />
                      )}

                      {/* RUTE HANYA DIMUAT JIKA PLUGIN BERHASIL */}
                      {routingReady && (
                        <DriverRouting
                          driverLat={lastLocation.latitude}
                          driverLng={lastLocation.longitude}
                          pickupLat={pickupLat}
                          pickupLng={pickupLng}
                        />
                      )}

                      {/* IKUTI POSISI DRIVER */}
                      <FollowDriver
                        latitude={lastLocation.latitude}
                        longitude={lastLocation.longitude}
                      />
                    </MapContainer>
                  ) : (
                    <div className="h-[430px] flex items-center justify-center text-gray-500">
                      Memuat peta Leaflet...
                    </div>
                  )}

                </div>

                {/* KETERANGAN PETA */}
                <div className="p-4 bg-gray-50 text-sm">

                  <div className="flex flex-wrap gap-4 mb-3">
                    <span className="flex items-center gap-1">
                      🚗 Posisi Driver
                    </span>

                    <span className="flex items-center gap-1">
                      📍 Lokasi Customer
                    </span>
                  </div>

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

                  {!routingReady && (
                    <p className="text-orange-600 mt-2">
                      Plugin rute belum tersedia. Peta dan marker tetap dapat digunakan, tetapi garis rute otomatis belum ditampilkan.
                    </p>
                  )}

                </div>

              </>
            ) : (
              <div className="p-5 text-sm text-red-600">
                {!validPickup
                  ? 'Koordinat lokasi jemput Customer tidak valid.'
                  : 'Posisi GPS Driver belum tersedia. Pastikan GPS aktif dan lokasi berhasil disimpan.'}
              </div>
            )}

            {/* AKHIRI PERJALANAN */}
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

        {/* ==================================================
            DAFTAR PESANAN
        ================================================== */}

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
                    {new Date(
                      b.tanggal_mulai
                    ).toLocaleDateString('id-ID')}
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
                          Number(b.total_harga || 0) -
                            getAdminFee()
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
                          {formatCurrency(
                            b.remaining_amount
                          )}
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
                    onClick={() =>
                      router.push(`/chat/${b.id}`)
                    }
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
                        onClick={() =>
                          updateStatus(b.id, 'diterima')
                        }
                        className="flex-1 bg-green-600 text-white px-4 py-2 rounded hover:bg-green-700"
                      >
                        Terima
                      </button>

                      <button
                        onClick={() =>
                          updateStatus(b.id, 'ditolak')
                        }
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
