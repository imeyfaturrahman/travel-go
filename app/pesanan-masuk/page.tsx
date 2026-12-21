'use client'

import { useEffect, useRef, useState } from 'react'
import { supabase } from '../supabase'
import { useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import { useMap } from 'react-leaflet'

import 'leaflet/dist/leaflet.css'
import 'leaflet-routing-machine/dist/leaflet-routing-machine.css'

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
// TIPE KOORDINAT TUJUAN
// ======================================================

type DestinationPoint = {
  urutan: number
  lat: number
  lng: number
  nama?: string
}

type TripStatus = 'menuju_jemput' | 'sudah_jemput' | 'selesai'

type OriginPoint =
  | { lat: number; lng: number }
  | { latitude: number; longitude: number }

function normalizeTripStatus(booking: any): TripStatus {
  const raw = booking?.trip_status
  if (raw === 'sudah_jemput' || raw === 'selesai' || raw === 'menuju_jemput') {
    return raw
  }
  return 'menuju_jemput'
}

function buildGoogleMapsNavUrl(
  origin: OriginPoint,
  dest: { lat: number; lng: number },
  waypoints?: DestinationPoint[]
) {
  const originLat = 'lat' in origin ? origin.lat : origin.latitude
  const originLng = 'lng' in origin ? origin.lng : origin.longitude

  const params = new URLSearchParams({
    api: '1',
    origin: `${originLat},${originLng}`,
    destination: `${dest.lat},${dest.lng}`,
    travelmode: 'driving'
  })

  if (waypoints && waypoints.length > 0) {
    params.set(
      'waypoints',
      waypoints.map((w) => `${w.lat},${w.lng}`).join('|')
    )
  }

  return `https://www.google.com/maps/dir/?${params.toString()}`
}

// ======================================================
// MEMBACA DAN MENGURUTKAN KOORDINAT TUJUAN
// ======================================================

function parseDestinationCoords(value: any): DestinationPoint[] {
  try {
    let coords = value

    if (typeof coords === 'string') {
      coords = JSON.parse(coords)
    }

    if (!Array.isArray(coords)) {
      if (coords && typeof coords === 'object') {
        coords = [coords]
      } else {
        return []
      }
    }

    return coords
      .map((item: any, index: number) => ({
        urutan:
          Number.isFinite(Number(item?.urutan)) && Number(item?.urutan) > 0
            ? Number(item.urutan)
            : index + 1,
        lat: Number(item?.lat ?? item?.latitude),
        lng: Number(item?.lng ?? item?.longitude),
        nama:
          typeof item?.nama === 'string' && item.nama.trim()
            ? item.nama.trim()
            : undefined,
        originalIndex: index
      }))
      .filter(
        (point: any) =>
          Number.isFinite(point.lat) &&
          Number.isFinite(point.lng) &&
          point.lat >= -90 &&
          point.lat <= 90 &&
          point.lng >= -180 &&
          point.lng <= 180
      )
      .sort(
        (a: any, b: any) =>
          a.urutan - b.urutan || a.originalIndex - b.originalIndex
      )
      .map(({ originalIndex, ...point }: any) => point)
  } catch (error) {
    console.error('Gagal membaca koordinat tujuan:', error)
    return []
  }
}

// ======================================================
// HITUNG JARAK ANTAR KOORDINAT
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
// RUTE AKTIF DRIVER (MENUJU JEMPUT / MENUJU TUJUAN)
// ======================================================

function DriverActiveRouting({
  driverLat,
  driverLng,
  tripStatus,
  pickupLat,
  pickupLng,
  destinations
}: {
  driverLat: number
  driverLng: number
  tripStatus: TripStatus
  pickupLat: number
  pickupLng: number
  destinations: DestinationPoint[]
}) {
  const map = useMap()
  const routingRef = useRef<any>(null)
  const lastRoutePointRef = useRef<{ lat: number; lng: number } | null>(null)
  const lastRouteUpdateRef = useRef(0)
  const lastStatusRef = useRef<TripStatus>(tripStatus)

  const targetKey =
    tripStatus === 'menuju_jemput'
      ? `pickup:${pickupLat},${pickupLng}`
      : `dest:${destinations.map((d) => `${d.lat},${d.lng}`).join(';')}`

  useEffect(() => {
    const L = (window as any).L
    if (!L?.Routing) return

    const targets: Array<{ lat: number; lng: number }> =
      tripStatus === 'menuju_jemput'
        ? [{ lat: pickupLat, lng: pickupLng }]
        : destinations.length > 0
          ? destinations.map((d) => ({ lat: d.lat, lng: d.lng }))
          : [{ lat: pickupLat, lng: pickupLng }]

    try {
      const control = L.Routing.control({
        waypoints: [
          L.latLng(driverLat, driverLng),
          ...targets.map((t) => L.latLng(t.lat, t.lng))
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
              color: tripStatus === 'menuju_jemput' ? '#2563eb' : '#16a34a',
              weight: 6,
              opacity: 0.92
            }
          ]
        }
      }).addTo(map)

      routingRef.current = control
      lastRoutePointRef.current = { lat: driverLat, lng: driverLng }
      lastRouteUpdateRef.current = Date.now()
      lastStatusRef.current = tripStatus
    } catch (error) {
      console.error('Gagal membuat rute aktif Driver:', error)
    }

    return () => {
      if (routingRef.current) {
        try {
          map.removeControl(routingRef.current)
        } catch {
          // abaikan error cleanup
        }
        routingRef.current = null
      }
    }
  }, [map, tripStatus, targetKey])

  useEffect(() => {
    if (!routingRef.current || !lastRoutePointRef.current) return

    const statusChanged = lastStatusRef.current !== tripStatus
    const distance = calculateDistance(
      lastRoutePointRef.current.lat,
      lastRoutePointRef.current.lng,
      driverLat,
      driverLng
    )
    const elapsed = Date.now() - lastRouteUpdateRef.current

    if (statusChanged || (distance >= 100 && elapsed >= 20000)) {
      const L = (window as any).L
      if (!L?.Routing) return

      const targets: Array<{ lat: number; lng: number }> =
        tripStatus === 'menuju_jemput'
          ? [{ lat: pickupLat, lng: pickupLng }]
          : destinations.length > 0
            ? destinations.map((d) => ({ lat: d.lat, lng: d.lng }))
            : [{ lat: pickupLat, lng: pickupLng }]

      try {
        routingRef.current.setWaypoints([
          L.latLng(driverLat, driverLng),
          ...targets.map((t) => L.latLng(t.lat, t.lng))
        ])
        lastRoutePointRef.current = { lat: driverLat, lng: driverLng }
        lastRouteUpdateRef.current = Date.now()
        lastStatusRef.current = tripStatus
      } catch (error) {
        console.error('Gagal memperbarui rute aktif Driver:', error)
      }
    }
  }, [driverLat, driverLng, tripStatus, pickupLat, pickupLng, destinations])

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
  const [updatingTrip, setUpdatingTrip] = useState(false)
  const [user, setUser] = useState<any>(null)
  const [activeTrip, setActiveTrip] = useState<any>(null)
  const [locationMessage, setLocationMessage] = useState('')

  const [lastLocation, setLastLocation] = useState<{
    latitude: number
    longitude: number
  } | null>(null)

  const [isClient, setIsClient] = useState(false)
  const [leafletReady, setLeafletReady] = useState(false)
  const [routingReady, setRoutingReady] = useState(false)
  const [markerIcons, setMarkerIcons] = useState<any>(null)

  const watchRef = useRef<number | null>(null)
  const router = useRouter()

  const fetchingRef = useRef(false)
  const fetchAgainRef = useRef(false)
  const mountedRef = useRef(true)

  useEffect(() => {
    setIsClient(true)
  }, [])

  useEffect(() => {
    if (!isClient || typeof window === 'undefined') return

    try {
      const L = require('leaflet')
      ;(window as any).L = L

      const driverIcon = L.divIcon({
        className: '',
        html: `
          <div style="
            width:42px;height:42px;background:#2563eb;border:3px solid white;
            border-radius:50%;display:flex;align-items:center;justify-content:center;
            font-size:22px;box-shadow:0 2px 8px rgba(0,0,0,0.4);
          ">🚗</div>
        `,
        iconSize: [42, 42],
        iconAnchor: [21, 21]
      })

      const pickupIcon = L.divIcon({
        className: '',
        html: `
          <div style="
            width:42px;height:42px;background:#dc2626;border:3px solid white;
            border-radius:50%;display:flex;align-items:center;justify-content:center;
            font-size:22px;box-shadow:0 2px 8px rgba(0,0,0,0.4);
          ">📍</div>
        `,
        iconSize: [42, 42],
        iconAnchor: [21, 21]
      })

      const destinationNumberIcon = (number: number) =>
        L.divIcon({
          className: '',
          html: `
            <div style="
              width:38px;height:38px;background:#16a34a;border:3px solid white;
              border-radius:50%;display:flex;align-items:center;justify-content:center;
              color:white;font-size:17px;font-weight:800;box-shadow:0 2px 8px rgba(0,0,0,0.4);
            ">${number}</div>
          `,
          iconSize: [38, 38],
          iconAnchor: [19, 19]
        })

      setMarkerIcons({
        driver: driverIcon,
        pickup: pickupIcon,
        destination: destinationNumberIcon
      })

      setLeafletReady(true)

      try {
        require('leaflet-routing-machine')
        setRoutingReady(true)
      } catch (error) {
        console.error('Plugin routing gagal dimuat:', error)
        setRoutingReady(false)
      }
    } catch (error) {
      console.error('Leaflet gagal dimuat:', error)
      setLeafletReady(false)
    }
  }, [isClient])

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: driverCurrency,
      minimumFractionDigits: 0
    }).format(Number(amount || 0))
  }

  const fetchBookings = async () => {
    if (fetchingRef.current) {
      fetchAgainRef.current = true
      return
    }

    fetchingRef.current = true

    try {
      do {
        fetchAgainRef.current = false

        const {
          data: { session }
        } = await supabase.auth.getSession()

        if (!session) {
          if (mountedRef.current) router.push('/login')
          break
        }

        if (mountedRef.current) setUser(session.user)

        const { data: profil } = await supabase
          .from('driver_profiles')
          .select('mata_uang')
          .eq('id', session.user.id)
          .maybeSingle()

        if (profil?.mata_uang && mountedRef.current) {
          setDriverCurrency(profil.mata_uang)
        }

        const { data: bookingsData, error } = await supabase
          .from('bookings')
          .select('*')
          .eq('driver_id', session.user.id)
          .eq('payment_status', 'paid_off')
          .order('created_at', { ascending: false })

        if (error) {
          console.error('Gagal mengambil booking:', error.message)
          break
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

          if (!mountedRef.current) break

          setBookings(updatedBookings)

          setActiveTrip((current: any) => {
            if (!current) return current
            return updatedBookings.find((item) => item.id === current.id) || current
          })
        }
      } while (fetchAgainRef.current && mountedRef.current)
    } catch (error) {
      console.error('Kesalahan fetch pesanan:', error)
    } finally {
      fetchingRef.current = false
      if (mountedRef.current) setLoading(false)
    }
  }

  useEffect(() => {
    mountedRef.current = true
    let chatChannel: any = null
    let bookingChannel: any = null
    let active = true

    const initRealtime = async () => {
      const {
        data: { session }
      } = await supabase.auth.getSession()

      if (!active) return
      if (!session) {
        router.push('/login')
        return
      }

      const driverId = session.user.id
      await fetchBookings()
      if (!active) return

      chatChannel = supabase
        .channel(`driver-chat-${driverId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'messages' },
          () => {
            if (active) fetchBookings()
          }
        )
        .subscribe()

      bookingChannel = supabase
        .channel(`driver-bookings-${driverId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'bookings',
            filter: `driver_id=eq.${driverId}`
          },
          () => {
            if (active) fetchBookings()
          }
        )
        .subscribe()
    }

    initRealtime()

    return () => {
      active = false
      mountedRef.current = false
      if (chatChannel) supabase.removeChannel(chatChannel)
      if (bookingChannel) supabase.removeChannel(bookingChannel)
      if (watchRef.current !== null) {
        navigator.geolocation?.clearWatch(watchRef.current)
        watchRef.current = null
      }
    }
  }, [])

  const saveDriverLocation = async (latitude: number, longitude: number) => {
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
        { onConflict: 'driver_id' }
      )

    if (error) throw new Error(error.message)
    setLastLocation({ latitude, longitude })
  }

  const getGpsErrorMessage = (error: GeolocationPositionError) => {
    if (error.code === 1) return 'Izin lokasi ditolak. Izinkan akses lokasi untuk TravelGo.'
    if (error.code === 2) return 'Lokasi tidak tersedia. Aktifkan GPS HP.'
    if (error.code === 3) return 'GPS terlalu lama merespons.'
    return error.message || 'Terjadi kesalahan saat membaca GPS.'
  }

  const startTracking = async (booking: any) => {
    if (!user?.id) return alert('Data akun Driver belum siap.')
    if (!navigator.geolocation) return alert('Browser tidak mendukung fitur GPS.')
    if (!window.isSecureContext) return alert('GPS membutuhkan koneksi HTTPS.')

    if (watchRef.current !== null) {
      navigator.geolocation.clearWatch(watchRef.current)
      watchRef.current = null
    }

    setLocationMessage('Sedang mencari lokasi GPS...')
    setLastLocation(null)
    setActiveTrip(null)
    setTracking(null)

    try {
      const pickupLat = Number(booking.lokasi_jemput_lat)
      const pickupLng = Number(booking.lokasi_jemput_lng)

      if (!Number.isFinite(pickupLat) || !Number.isFinite(pickupLng)) {
        alert('Koordinat penjemputan Customer belum tersedia atau tidak valid.')
        return
      }

      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          maximumAge: 0,
          timeout: 20000
        })
      })

      const latitude = position.coords.latitude
      const longitude = position.coords.longitude

      await saveDriverLocation(latitude, longitude)

      const normalizedBooking = {
        ...booking,
        trip_status: normalizeTripStatus(booking)
      }

      setActiveTrip(normalizedBooking)
      setTracking(booking.id)
      setLocationMessage(
        normalizedBooking.trip_status === 'sudah_jemput'
          ? 'GPS aktif. Navigasi menuju tempat tujuan.'
          : 'GPS aktif. Navigasi menuju titik jemput.'
      )

      watchRef.current = navigator.geolocation.watchPosition(
        async (newPos) => {
          try {
            await saveDriverLocation(newPos.coords.latitude, newPos.coords.longitude)
          } catch (err: any) {
            setLocationMessage(`GPS terdeteksi, gagal kirim: ${err.message}`)
          }
        },
        (error) => {
          const msg = getGpsErrorMessage(error)
          setLocationMessage(msg)
          if (watchRef.current !== null) {
            navigator.geolocation.clearWatch(watchRef.current)
            watchRef.current = null
          }
          setTracking(null)
          setActiveTrip(null)
        },
        { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 }
      )
    } catch (error: any) {
      const msg =
        typeof error?.code === 'number'
          ? getGpsErrorMessage(error as GeolocationPositionError)
          : error?.message || 'Gagal memulai pelacakan GPS.'
      setLocationMessage(msg)
      alert(`Pelacakan gagal: ${msg}`)
    }
  }

  const stopTracking = () => {
    if (watchRef.current !== null) {
      navigator.geolocation.clearWatch(watchRef.current)
      watchRef.current = null
    }
    setTracking(null)
    setActiveTrip(null)
    setLocationMessage('Pelacakan GPS telah dihentikan.')
  }

  const handleConfirmPickup = async (booking: any) => {
    setUpdatingTrip(true)
    const { data, error } = await supabase
      .from('bookings')
      .update({ trip_status: 'sudah_jemput' })
      .eq('id', booking.id)
      .select()
      .single()
    setUpdatingTrip(false)

    if (error) {
      alert(`Gagal konfirmasi jemput: ${error.message}`)
      return
    }

    const updated = { ...booking, ...data, trip_status: 'sudah_jemput' }
    setBookings((prev) => prev.map((b) => (b.id === booking.id ? updated : b)))
    if (activeTrip?.id === booking.id) {
      setActiveTrip(updated)
      setLocationMessage('Customer sudah dijemput. Navigasi dialihkan ke tempat tujuan.')
    }

    const dests = parseDestinationCoords(updated.tujuan_coords)
    if (lastLocation && dests.length > 0) {
      const firstDest = dests[0]
      const restWaypoints = dests.slice(1)
      const gmapsUrl = buildGoogleMapsNavUrl(lastLocation, firstDest, restWaypoints)
      window.open(gmapsUrl, '_blank', 'noopener,noreferrer')
    }
  }

  const updateStatus = async (id: string, newStatus: string) => {
    const patch: Record<string, any> = { status: newStatus }
    if (newStatus === 'selesai') patch.trip_status = 'selesai'

    const { error } = await supabase
      .from('bookings')
      .update(patch)
      .eq('id', id)

    if (error) {
      alert(`Gagal update: ${error.message}`)
    } else {
      if (newStatus === 'selesai' && activeTrip?.id === id) stopTracking()
      fetchBookings()
    }
  }

  if (loading) {
    return <div className="p-10 text-center text-black">Memuat pesanan...</div>
  }

  const pickupLat = Number(activeTrip?.lokasi_jemput_lat)
  const pickupLng = Number(activeTrip?.lokasi_jemput_lng)
  const validPickup =
    Number.isFinite(pickupLat) &&
    Number.isFinite(pickupLng) &&
    pickupLat >= -90 &&
    pickupLat <= 90 &&
    pickupLng >= -180 &&
    pickupLng <= 180

  const destinationPoints: DestinationPoint[] = activeTrip
    ? parseDestinationCoords(activeTrip.tujuan_coords)
    : []

  const activeTripStatus: TripStatus = activeTrip
    ? normalizeTripStatus(activeTrip)
    : 'menuju_jemput'

  const activeNavUrl =
    lastLocation && validPickup
      ? activeTripStatus === 'menuju_jemput'
        ? buildGoogleMapsNavUrl(lastLocation, { lat: pickupLat, lng: pickupLng })
        : destinationPoints.length > 0
          ? buildGoogleMapsNavUrl(
              lastLocation,
              destinationPoints[0],
              destinationPoints.slice(1)
            )
          : buildGoogleMapsNavUrl(lastLocation, { lat: pickupLat, lng: pickupLng })
      : null

  return (
    <div className="min-h-screen bg-gray-100 text-black p-4 md:p-10">
      <div className="max-w-4xl mx-auto">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
          <h1 className="text-3xl font-bold">Pesanan Masuk</h1>
          <button
            onClick={() => router.push('/')}
            className="bg-gray-600 text-white px-4 py-2 rounded hover:bg-gray-700"
          >
            Kembali ke Dashboard
          </button>
        </div>

        {locationMessage && (
          <div className="mb-5 bg-white border border-gray-200 rounded-lg p-4 shadow-sm">
            <p className="font-bold mb-1">Status Pelacakan GPS</p>
            <p className="text-sm text-gray-700">{locationMessage}</p>
            {lastLocation && (
              <div className="mt-2 text-xs text-gray-500">
                Latitude: {lastLocation.latitude.toFixed(6)} | Longitude:{' '}
                {lastLocation.longitude.toFixed(6)}
              </div>
            )}
            {tracking && (
              <p className="text-xs text-green-700 font-bold mt-2">
                ● Pelacakan sedang berjalan ({activeTripStatus})
              </p>
            )}
          </div>
        )}

        {activeTrip && (
          <div className="mb-6 bg-white rounded-xl shadow-md overflow-hidden border border-blue-200">
            <div className="p-4 bg-blue-600 text-white flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div>
                <h2 className="font-bold text-lg">🗺️ Navigasi Perjalanan</h2>
                <p className="text-sm text-blue-100 mt-1">
                  {activeTripStatus === 'menuju_jemput'
                    ? `Target aktif: Jemput (${activeTrip.lokasi_jemput || 'Lokasi Jemput'})`
                    : `Target aktif: Tujuan (${destinationPoints[0]?.nama || activeTrip.tujuan || 'Tujuan'})`}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {activeNavUrl && (
                  <a
                    href={activeNavUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-white text-blue-700 font-semibold text-sm px-3 py-2 rounded-lg"
                  >
                    Buka Google Maps
                  </a>
                )}
                {activeTripStatus === 'menuju_jemput' && (
                  <button
                    onClick={() => handleConfirmPickup(activeTrip)}
                    disabled={updatingTrip}
                    className="bg-green-500 hover:bg-green-600 text-white font-semibold text-sm px-3 py-2 rounded-lg disabled:opacity-50"
                  >
                    {updatingTrip ? 'Menyimpan...' : 'Konfirmasi Sudah Jemput'}
                  </button>
                )}
                <button
                  onClick={stopTracking}
                  className="bg-red-600 hover:bg-red-700 text-white font-semibold text-sm px-3 py-2 rounded-lg"
                >
                  Stop GPS
                </button>
              </div>
            </div>

            {validPickup && lastLocation ? (
              <div className="relative">
                {isClient && leafletReady ? (
                  <MapContainer
                    key={activeTrip.id}
                    center={[lastLocation.latitude, lastLocation.longitude]}
                    zoom={15}
                    scrollWheelZoom={true}
                    style={{ height: '430px', width: '100%' }}
                  >
                    <TileLayer
                      url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                      attribution="&copy; OpenStreetMap contributors"
                    />

                    {markerIcons?.driver && (
                      <Marker
                        position={[lastLocation.latitude, lastLocation.longitude]}
                        icon={markerIcons.driver}
                      />
                    )}

                    {markerIcons?.pickup && (
                      <Marker
                        position={[pickupLat, pickupLng]}
                        icon={markerIcons.pickup}
                      />
                    )}

                    {markerIcons?.destination &&
                      destinationPoints.map((point, index) => (
                        <Marker
                          key={`destination-${point.urutan}-${index}`}
                          position={[point.lat, point.lng]}
                          icon={markerIcons.destination(point.urutan)}
                        />
                      ))}

                    {routingReady && (
                      <DriverActiveRouting
                        driverLat={lastLocation.latitude}
                        driverLng={lastLocation.longitude}
                        tripStatus={activeTripStatus}
                        pickupLat={pickupLat}
                        pickupLng={pickupLng}
                        destinations={destinationPoints}
                      />
                    )}

                    <FollowDriver
                      latitude={lastLocation.latitude}
                      longitude={lastLocation.longitude}
                    />
                  </MapContainer>
                ) : (
                  <div className="p-8 text-center text-sm text-gray-500">
                    Memuat peta...
                  </div>
                )}
              </div>
            ) : (
              <div className="p-6 text-sm text-red-600">
                Koordinat penjemputan atau GPS driver belum tersedia.
              </div>
            )}
          </div>
        )}

        {/* DAFTAR PESANAN */}
        <div className="space-y-4">
          {bookings.length === 0 ? (
            <div className="bg-white rounded-xl p-8 text-center text-gray-500">
              Belum ada pesanan lunas yang masuk.
            </div>
          ) : (
            bookings.map((booking) => {
              const tripStatus = normalizeTripStatus(booking)

              return (
                <div
                  key={booking.id}
                  className="bg-white rounded-xl p-5 shadow-sm border border-gray-200 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs text-gray-500">
                        {booking.tanggal_mulai} • {booking.jam_jemput}
                      </p>
                      <h3 className="font-bold text-base">
                        {booking.lokasi_jemput || 'Titik Jemput'} →{' '}
                        {booking.tujuan || 'Tujuan'}
                      </h3>
                    </div>
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-blue-50 text-blue-700">
                      {tripStatus === 'menuju_jemput'
                        ? 'Menuju Jemput'
                        : tripStatus === 'sudah_jemput'
                          ? 'Sudah Jemput (Menuju Tujuan)'
                          : 'Selesai'}
                    </span>
                  </div>

                  <p className="text-sm text-gray-700">
                    Total: <strong>{formatCurrency(booking.total_harga)}</strong> •
                    Status booking: <strong>{booking.status}</strong>
                  </p>

                  <div className="flex flex-wrap gap-2 pt-2">
                    <button
                      onClick={() => startTracking(booking)}
                      className="bg-blue-600 hover:bg-blue-700 text-white text-sm px-4 py-2 rounded-lg"
                    >
                      {tracking === booking.id ? 'GPS Aktif' : 'Mulai Navigasi'}
                    </button>

                    {tripStatus === 'menuju_jemput' && (
                      <button
                        onClick={() => handleConfirmPickup(booking)}
                        disabled={updatingTrip}
                        className="bg-green-600 hover:bg-green-700 text-white text-sm px-4 py-2 rounded-lg disabled:opacity-50"
                      >
                        Konfirmasi Sudah Jemput
                      </button>
                    )}

                    {booking.status !== 'selesai' && (
                      <button
                        onClick={() => updateStatus(booking.id, 'selesai')}
                        className="bg-slate-800 hover:bg-slate-900 text-white text-sm px-4 py-2 rounded-lg"
                      >
                        Selesaikan
                      </button>
                    )}

                    <button
                      onClick={() => router.push(`/chat/${booking.id}`)}
                      className="border border-gray-300 text-sm px-4 py-2 rounded-lg hover:bg-gray-50"
                    >
                      Chat {booking.unread_count > 0 ? `(${booking.unread_count})` : ''}
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}