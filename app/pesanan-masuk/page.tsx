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
// TIPE KOORDINAT TUJUAN & STATUS PERJALANAN
// ======================================================

type DestinationPoint = {
  urutan: number
  lat: number
  lng: number
  nama?: string
}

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

function formatBookingDate(dateStr?: string | null): string {
  if (!dateStr) return '-'
  const parts = String(dateStr).split('-').map(Number)
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    const dt = new Date(parts[0], parts[1] - 1, parts[2])
    return dt.toLocaleDateString('id-ID', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    })
  }
  const parsed = new Date(dateStr)
  return Number.isNaN(parsed.getTime())
    ? String(dateStr)
    : parsed.toLocaleDateString('id-ID')
}

function formatPickupTimeLabel(booking: any): string {
  const jam = booking?.jam_jemput ? String(booking.jam_jemput).slice(0, 5) : ''
  const jamSelesai = booking?.jam_selesai ? String(booking.jam_selesai).slice(0, 5) : ''
  if (jam && jamSelesai) return `${jam} – ${jamSelesai} WIB/WITA`
  if (jam) return `${jam}`
  return '-'
}

function formatPickupLocationLabel(booking: any): string {
  const teks =
    typeof booking?.lokasi_jemput === 'string' && booking.lokasi_jemput.trim()
      ? booking.lokasi_jemput.trim()
      : ''
  const lat = Number(booking?.lokasi_jemput_lat)
  const lng = Number(booking?.lokasi_jemput_lng)
  const hasCoords =
    booking?.lokasi_jemput_lat !== null &&
    booking?.lokasi_jemput_lat !== undefined &&
    booking?.lokasi_jemput_lng !== null &&
    booking?.lokasi_jemput_lng !== undefined &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)

  if (teks && hasCoords) {
    return `${teks} (${lat.toFixed(6)}, ${lng.toFixed(6)})`
  }
  if (teks) return teks
  if (hasCoords) return `${lat.toFixed(6)}, ${lng.toFixed(6)}`
  return 'Belum dicantumkan'
}

function buildGoogleMapsNavUrl(
  origin: { latitude: number; longitude: number },
  dest: { lat: number; lng: number },
  waypoints?: DestinationPoint[]
) {
  const params = new URLSearchParams({
    api: '1',
    origin: `${origin.latitude},${origin.longitude}`,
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
          Number.isFinite(Number(item?.urutan)) &&
          Number(item?.urutan) > 0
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
          a.urutan - b.urutan ||
          a.originalIndex - b.originalIndex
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
// RUTE DRIVER MENUJU CUSTOMER / TUJUAN AKTIF
// GARIS BIRU (JEMPUT) / HIJAU (TUJUAN)
// ======================================================

function DriverRouting({
  driverLat,
  driverLng,
  pickupLat,
  pickupLng,
  tripStatus = 'menuju_jemput',
  destinations = [],
  activeDestIndex = 0
}: {
  driverLat: number
  driverLng: number
  pickupLat: number
  pickupLng: number
  tripStatus?: TripStatus
  destinations?: DestinationPoint[]
  activeDestIndex?: number
}) {
  const map = useMap()
  const routingRef = useRef<any>(null)

  const lastRoutePointRef = useRef<{
    latitude: number
    longitude: number
  } | null>(null)

  const lastRouteUpdateRef = useRef(0)
  const lastStatusRef = useRef<TripStatus>(tripStatus)
  const lastDestIndexRef = useRef<number>(activeDestIndex)

  const activeTarget: { lat: number; lng: number } =
    tripStatus === 'sudah_jemput' && destinations[activeDestIndex]
      ? {
          lat: destinations[activeDestIndex].lat,
          lng: destinations[activeDestIndex].lng
        }
      : { lat: pickupLat, lng: pickupLng }

  const targetKey = `${tripStatus}:${activeDestIndex}:${activeTarget.lat},${activeTarget.lng}`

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
          L.latLng(activeTarget.lat, activeTarget.lng)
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
              color: tripStatus === 'sudah_jemput' ? '#16a34a' : '#2563eb',
              weight: 6,
              opacity: 0.9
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
      lastStatusRef.current = tripStatus
      lastDestIndexRef.current = activeDestIndex
    } catch (error) {
      console.error('Gagal membuat rute Driver:', error)
    }

    return () => {
      if (routingRef.current) {
        try {
          map.removeControl(routingRef.current)
        } catch (error) {
          console.warn('Gagal menghapus rute Driver:', error)
        }

        routingRef.current = null
      }
    }
  }, [map, pickupLat, pickupLng, tripStatus, targetKey])

  useEffect(() => {
    if (!routingRef.current || !lastRoutePointRef.current) {
      return
    }

    const statusChanged =
      lastStatusRef.current !== tripStatus ||
      lastDestIndexRef.current !== activeDestIndex

    const distance = calculateDistance(
      lastRoutePointRef.current.latitude,
      lastRoutePointRef.current.longitude,
      driverLat,
      driverLng
    )

    const elapsed = Date.now() - lastRouteUpdateRef.current

    if (statusChanged || (distance >= 100 && elapsed >= 20000)) {
      try {
        const L = (window as any).L

        routingRef.current.setWaypoints([
          L.latLng(driverLat, driverLng),
          L.latLng(activeTarget.lat, activeTarget.lng)
        ])

        lastRoutePointRef.current = {
          latitude: driverLat,
          longitude: driverLng
        }

        lastRouteUpdateRef.current = Date.now()
        lastStatusRef.current = tripStatus
        lastDestIndexRef.current = activeDestIndex
      } catch (error) {
        console.error('Gagal memperbarui rute Driver:', error)
      }
    }
  }, [driverLat, driverLng, pickupLat, pickupLng, tripStatus, targetKey])

  return null
}

// ======================================================
// RUTE CUSTOMER DARI PENJEMPUTAN KE SEMUA TUJUAN
// GARIS HIJAU PUTUS-PUTUS
// ======================================================

function CustomerTripRouting({
  pickupLat,
  pickupLng,
  destinations,
  showPickup = true
}: {
  pickupLat: number
  pickupLng: number
  destinations: DestinationPoint[]
  showPickup?: boolean
}) {
  const map = useMap()
  const routingRef = useRef<any>(null)

  const destinationKey = destinations
    .map(
      (point) =>
        `${point.urutan}:${point.lat},${point.lng}`
    )
    .join(';')

  useEffect(() => {
    const L = (window as any).L

    if (!L?.Routing || destinations.length === 0) {
      return
    }

    try {
      const orderedDestinations = [...destinations].sort(
        (a, b) => a.urutan - b.urutan
      )

      const waypoints = showPickup
        ? [
            L.latLng(pickupLat, pickupLng),
            ...orderedDestinations.map((point) =>
              L.latLng(point.lat, point.lng)
            )
          ]
        : orderedDestinations.map((point) =>
            L.latLng(point.lat, point.lng)
          )

      if (waypoints.length < 2) {
        return
      }

      const control = L.Routing.control({
        waypoints,
        routeWhileDragging: false,
        addWaypoints: false,
        draggableWaypoints: false,
        fitSelectedRoutes: false,
        show: false,
        collapsible: true,
        createMarker: () => false,
        lineOptions: {
          styles: [
            {
              color: '#16a34a',
              weight: 6,
              opacity: 0.85,
              dashArray: '10, 8'
            }
          ]
        }
      }).addTo(map)

      routingRef.current = control
    } catch (error) {
      console.error(
        'Gagal membuat rute perjalanan Customer:',
        error
      )
    }

    return () => {
      if (routingRef.current) {
        try {
          map.removeControl(routingRef.current)
        } catch (error) {
          console.warn(
            'Gagal menghapus rute Customer:',
            error
          )
        }

        routingRef.current = null
      }
    }
  }, [map, pickupLat, pickupLng, destinationKey, showPickup])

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

      const destinationNumberIcon = (number: number) =>
        L.divIcon({
          className: '',
          html: `
            <div style="
              width:38px;
              height:38px;
              background:#16a34a;
              border:3px solid white;
              border-radius:50%;
              display:flex;
              align-items:center;
              justify-content:center;
              color:white;
              font-size:17px;
              font-weight:800;
              box-shadow:0 2px 8px rgba(0,0,0,0.4);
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
  // HANYA PESANAN YANG SUDAH DIVERIFIKASI ADMIN
  // ======================================================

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
          data: { session },
          error: sessionError
        } = await supabase.auth.getSession()

        if (sessionError) {
          console.error('Gagal mengambil session:', sessionError.message)
        }

        if (!session) {
          if (mountedRef.current) {
            router.push('/login')
          }
          break
        }

        if (mountedRef.current) {
          setUser(session.user)
        }

        const { data: profil, error: profilError } = await supabase
          .from('driver_profiles')
          .select('mata_uang')
          .eq('id', session.user.id)
          .maybeSingle()

        if (profilError) {
          console.error(
            'Gagal mengambil profil Driver:',
            profilError.message
          )
        }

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
          console.error(
            'Gagal mengambil booking:',
            error.message
          )
          break
        }

        if (bookingsData) {
          const updatedBookings = await Promise.all(
            bookingsData.map(async (b) => {
              const { count, error: messageError } = await supabase
                .from('messages')
                .select('*', {
                  count: 'exact',
                  head: true
                })
                .eq('booking_id', b.id)
                .eq('is_read', false)
                .neq('sender_id', session.user.id)

              if (messageError) {
                console.error(
                  'Gagal mengambil notifikasi chat:',
                  messageError.message
                )
              }

              return {
                ...b,
                unread_count: count || 0
              }
            })
          )

          if (!mountedRef.current) break

          setBookings(updatedBookings)

          setActiveTrip((current: any) => {
            if (!current) return current

            const updated = updatedBookings.find(
              (item) => item.id === current.id
            )

            return updated || current
          })
        }
      } while (fetchAgainRef.current && mountedRef.current)
    } catch (error) {
      console.error('Kesalahan fetch pesanan:', error)
    } finally {
      fetchingRef.current = false

      if (mountedRef.current) {
        setLoading(false)
      }
    }
  }

  // ======================================================
  // REALTIME PESANAN DAN CHAT
  // ======================================================

  useEffect(() => {
    mountedRef.current = true

    let chatChannel: any = null
    let bookingChannel: any = null
    let active = true

    const initRealtime = async () => {
      const {
        data: { session },
        error
      } = await supabase.auth.getSession()

      if (!active) return

      if (error) {
        console.error('Gagal memeriksa login:', error.message)
      }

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
          {
            event: '*',
            schema: 'public',
            table: 'messages'
          },
          (payload: any) => {
            console.log(
              'Perubahan chat:',
              payload.eventType
            )

            if (active) {
              fetchBookings()
            }
          }
        )
        .subscribe((status: string) => {
          console.log('Realtime Chat:', status)
        })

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
          (payload: any) => {
            console.log(
              'Perubahan pesanan diterima:',
              payload.eventType,
              payload.new
            )

            if (active) {
              fetchBookings()
            }
          }
        )
        .subscribe((status: string) => {
          console.log('Realtime Pesanan:', status)
        })
    }

    initRealtime()

    return () => {
      active = false
      mountedRef.current = false

      if (chatChannel) {
        supabase.removeChannel(chatChannel)
      }

      if (bookingChannel) {
        supabase.removeChannel(bookingChannel)
      }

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
        'Data akun Driver belum siap. Silakan login ulang.'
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

      const destinations = parseDestinationCoords(
        booking.tujuan_coords
      )
      const destIndex = getCurrentDestIndex(booking, destinations.length)

      if (destinations.length === 0) {
        console.warn(
          'Koordinat tujuan belum tersedia. Rute Driver menuju penjemputan tetap dapat digunakan.'
        )
      }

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

      await saveDriverLocation(latitude, longitude)

      const normalizedBooking = {
        ...booking,
        trip_status: normalizeTripStatus(booking),
        current_destination_index: destIndex
      }

      setActiveTrip(normalizedBooking)
      setTracking(booking.id)

      setLocationMessage(
        normalizedBooking.trip_status === 'sudah_jemput' && destinations[destIndex]
          ? `GPS aktif. Navigasi ke Tujuan ${destIndex + 1} (${destinations[destIndex].nama || 'Lokasi Tujuan'}).`
          : destinations.length > 0
            ? `GPS aktif. ${destinations.length} titik tujuan Customer berhasil dimuat.`
            : 'GPS aktif. Rute menuju penjemputan ditampilkan. Koordinat tujuan belum tersedia.'
      )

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
      console.error('Gagal memulai pelacakan:', error)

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
  // KONFIRMASI SUDAH JEMPUT -> PINDAH NAVIGASI KE TUJUAN 1
  // ======================================================

  const handleConfirmPickup = async (booking: any) => {
    setUpdatingTrip(true)

    const patch: Record<string, any> = {
      trip_status: 'sudah_jemput',
      current_destination_index: 0
    }

    const { data, error } = await supabase
      .from('bookings')
      .update(patch)
      .eq('id', booking.id)
      .select()
      .maybeSingle()

    setUpdatingTrip(false)

    if (error && !error.message.includes('current_destination_index')) {
      alert(`Gagal konfirmasi jemput: ${error.message}`)
      return
    }

    const updated = {
      ...booking,
      ...(data || {}),
      trip_status: 'sudah_jemput',
      current_destination_index: 0
    }
    setBookings((prev) =>
      prev.map((b) => (b.id === booking.id ? updated : b))
    )

    if (activeTrip?.id === booking.id) {
      setActiveTrip(updated)
      setLocationMessage(
        'Customer sudah dijemput. Titik jemput dihapus, navigasi dialihkan ke Tujuan 1.'
      )
    }

    const dests = parseDestinationCoords(updated.tujuan_coords)
    if (lastLocation && dests.length > 0) {
      const gmapsUrl = buildGoogleMapsNavUrl(
        lastLocation,
        dests[0],
        dests.slice(1)
      )
      window.open(gmapsUrl, '_blank', 'noopener,noreferrer')
    }
  }

  // ======================================================
  // SAMPAI TUJUAN -> HAPUS ICON TUJUAN & LANJUT BERIKUTNYA
  // ======================================================

  const handleArriveDestination = async (booking: any) => {
    const dests = parseDestinationCoords(booking.tujuan_coords)
    const currentIdx = getCurrentDestIndex(booking, dests.length)
    const nextIdx = currentIdx + 1
    const isLastDest = nextIdx >= dests.length

    setUpdatingTrip(true)

    const patch: Record<string, any> = isLastDest
      ? { status: 'selesai', trip_status: 'selesai' }
      : { current_destination_index: nextIdx }

    const { data, error } = await supabase
      .from('bookings')
      .update(patch)
      .eq('id', booking.id)
      .select()
      .maybeSingle()

    setUpdatingTrip(false)

    if (error && !error.message.includes('current_destination_index')) {
      alert(`Gagal update tujuan: ${error.message}`)
      return
    }

    const updated = {
      ...booking,
      ...(data || {}),
      ...patch
    }

    setBookings((prev) =>
      prev.map((b) => (b.id === booking.id ? updated : b))
    )

    if (isLastDest) {
      setLocationMessage('Semua lokasi tujuan telah selesai.')
      if (activeTrip?.id === booking.id) {
        stopTracking()
      }
      return
    }

    if (activeTrip?.id === booking.id) {
      setActiveTrip(updated)
      setLocationMessage(
        `Tujuan ${currentIdx + 1} selesai & dihapus. Navigasi pindah ke Tujuan ${nextIdx + 1}.`
      )
    }

    if (lastLocation && dests[nextIdx]) {
      const gmapsUrl = buildGoogleMapsNavUrl(
        lastLocation,
        dests[nextIdx],
        dests.slice(nextIdx + 1)
      )
      window.open(gmapsUrl, '_blank', 'noopener,noreferrer')
    }
  }

  // ======================================================
  // UPDATE STATUS PESANAN
  // ======================================================

  const updateStatus = async (
    id: string,
    newStatus: string
  ) => {
    const patch: Record<string, any> = { status: newStatus }
    if (newStatus === 'selesai') patch.trip_status = 'selesai'

    const { error } = await supabase
      .from('bookings')
      .update(patch)
      .eq('id', id)

    if (error) {
      alert(`Gagal update: ${error.message}`)
    } else {
      alert(`Pesanan berhasil di-${newStatus}!`)
      if (newStatus === 'selesai' && activeTrip?.id === id) {
        stopTracking()
      }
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

  const destinationPoints: DestinationPoint[] =
    activeTrip
      ? parseDestinationCoords(activeTrip.tujuan_coords)
      : []

  const validDestinations = destinationPoints.length > 0

  const activeTripStatus: TripStatus = activeTrip
    ? normalizeTripStatus(activeTrip)
    : 'menuju_jemput'

  const activeDestIndex = getCurrentDestIndex(
    activeTrip,
    destinationPoints.length
  )

  const remainingDestinations =
    activeTripStatus === 'sudah_jemput'
      ? destinationPoints.slice(activeDestIndex)
      : destinationPoints

  const currentTargetDest = destinationPoints[activeDestIndex]

  const activeNavUrl =
    lastLocation && validPickup
      ? activeTripStatus === 'menuju_jemput'
        ? buildGoogleMapsNavUrl(lastLocation, {
            lat: pickupLat,
            lng: pickupLng
          })
        : currentTargetDest
          ? buildGoogleMapsNavUrl(
              lastLocation,
              currentTargetDest,
              destinationPoints.slice(activeDestIndex + 1)
            )
          : null
      : null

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
            onClick={() => router.push('/')}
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
                ● Pelacakan sedang berjalan ({activeTripStatus}
                {activeTripStatus === 'sudah_jemput' && destinationPoints.length > 0
                  ? ` • Tujuan ${activeDestIndex + 1}/${destinationPoints.length}`
                  : ''}
                )
              </p>
            )}
          </div>
        )}

        {/* PETA NAVIGASI */}
        {activeTrip && (
          <div className="mb-6 bg-white rounded-xl shadow-md overflow-hidden border border-blue-200">

            <div className="p-4 bg-blue-600 text-white flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div>
                <h2 className="font-bold text-lg">
                  🗺️ Navigasi Perjalanan
                </h2>

                <p className="text-sm text-blue-100 mt-1">
                  {activeTripStatus === 'menuju_jemput'
                    ? 'Peta menampilkan rute Driver menuju Customer dan rute Customer melalui semua titik tujuan secara berurutan.'
                    : currentTargetDest
                      ? `Customer sudah dijemput. Navigasi aktif ke Tujuan ${activeDestIndex + 1} dari ${destinationPoints.length} (${currentTargetDest.nama || 'Tujuan'}).`
                      : 'Semua tujuan selesai.'}
                </p>

                <p className="text-xs text-blue-50 mt-1.5">
                  📍 Jemput: <strong>{formatPickupLocationLabel(activeTrip)}</strong> • 🕒 Jam: <strong>{formatPickupTimeLabel(activeTrip)}</strong>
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
                    {updatingTrip
                      ? 'Menyimpan...'
                      : 'Konfirmasi Sudah Jemput'}
                  </button>
                )}

                {activeTripStatus === 'sudah_jemput' && destinationPoints.length > 0 && (
                  <button
                    onClick={() => handleArriveDestination(activeTrip)}
                    disabled={updatingTrip}
                    className="bg-emerald-500 hover:bg-emerald-600 text-white font-semibold text-sm px-3 py-2 rounded-lg disabled:opacity-50"
                  >
                    {activeDestIndex + 1 >= destinationPoints.length
                      ? 'Sampai Tujuan Terakhir (Selesai)'
                      : `Sampai Tujuan ${activeDestIndex + 1} → Lanjut`}
                  </button>
                )}
              </div>
            </div>

            {validPickup && lastLocation ? (
              <>
                <div className="relative">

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

                      {markerIcons?.driver && (
                        <Marker
                          position={[
                            lastLocation.latitude,
                            lastLocation.longitude
                          ]}
                          icon={markerIcons.driver}
                        />
                      )}

                      {activeTripStatus === 'menuju_jemput' && markerIcons?.pickup && (
                        <Marker
                          position={[
                            pickupLat,
                            pickupLng
                          ]}
                          icon={markerIcons.pickup}
                        />
                      )}

                      {validDestinations &&
                        markerIcons?.destination &&
                        remainingDestinations.map((point, index) => (
                          <Marker
                            key={`remaining-dest-${point.urutan}-${index}`}
                            position={[
                              point.lat,
                              point.lng
                            ]}
                            icon={markerIcons.destination(
                              activeDestIndex + index + 1
                            )}
                          />
                        ))}

                      {routingReady && (
                        <DriverRouting
                          driverLat={lastLocation.latitude}
                          driverLng={lastLocation.longitude}
                          pickupLat={pickupLat}
                          pickupLng={pickupLng}
                          tripStatus={activeTripStatus}
                          destinations={destinationPoints}
                          activeDestIndex={activeDestIndex}
                        />
                      )}

                      {routingReady && validDestinations && (
                        <CustomerTripRouting
                          pickupLat={pickupLat}
                          pickupLng={pickupLng}
                          destinations={remainingDestinations}
                          showPickup={activeTripStatus === 'menuju_jemput'}
                        />
                      )}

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

                  <p className="font-bold mb-3">
                    Keterangan Peta
                  </p>

                  <div className="flex flex-wrap gap-4 mb-4">
                    <span className="flex items-center gap-1">
                      🚗 Posisi Driver
                    </span>

                    {activeTripStatus === 'menuju_jemput' && (
                      <span className="flex items-center gap-1">
                        📍 Penjemputan Customer
                      </span>
                    )}

                    <span className="flex items-center gap-1">
                      <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-green-600 text-white text-xs font-bold">
                        {activeDestIndex + 1}
                      </span>
                      Titik tujuan bernomor
                    </span>
                  </div>

                  <div className="border-t pt-3">
                    <p className="font-bold text-blue-700">
                      Rute 1: Driver menuju penjemputan / tujuan aktif
                    </p>

                    <p className="text-gray-600 mt-1">
                      {activeTripStatus === 'menuju_jemput'
                        ? 'Garis biru menunjukkan jalur dari posisi GPS Driver menuju lokasi penjemputan Customer.'
                        : `Garis hijau solid menunjukkan jalur navigasi aktif Driver menuju Tujuan ${activeDestIndex + 1}.`}
                    </p>

                    <p className="font-bold text-green-700 mt-3">
                      Rute 2: Penjemputan menuju semua tujuan
                    </p>

                    {validDestinations ? (
                      <div className="text-gray-600 mt-1">
                        <p className="mb-2">
                          Titik penjemputan:{' '}
                          <strong>{formatPickupLocationLabel(activeTrip)}</strong>
                          <br />
                          <span className="text-xs text-gray-500">
                            Waktu jemput: {formatBookingDate(activeTrip.tanggal_mulai)} • {formatPickupTimeLabel(activeTrip)}
                          </span>
                        </p>

                        <div className="space-y-2">
                          {remainingDestinations.map((point, idx) => {
                            const nomor = activeDestIndex + idx + 1
                            return (
                              <div
                                key={`${point.urutan}-${idx}`}
                                className="flex items-start gap-2"
                              >
                                <span className="inline-flex flex-shrink-0 items-center justify-center w-6 h-6 rounded-full bg-green-600 text-white text-xs font-bold">
                                  {nomor}
                                </span>

                                <div>
                                  <p className="font-semibold text-gray-800">
                                    {point.nama ||
                                      `Tujuan ${nomor}`}
                                  </p>

                                  <p className="text-xs text-gray-500">
                                    {point.lat.toFixed(6)},{' '}
                                    {point.lng.toFixed(6)}
                                  </p>
                                </div>
                              </div>
                            )
                          })}
                        </div>

                        <p className="mt-3">
                          Garis hijau putus-putus menunjukkan
                          rute menuju setiap tujuan yang tersisa
                          sesuai nomor urutnya.
                        </p>
                      </div>
                    ) : (
                      <p className="text-orange-600 mt-1">
                        Koordinat tujuan belum tersedia pada pesanan ini.
                        Rute Driver menuju penjemputan tetap dapat digunakan.
                      </p>
                    )}
                  </div>

                  <p className="text-green-700 font-medium mt-3">
                    ● Posisi Driver diperbarui otomatis melalui GPS.
                  </p>

                  {!routingReady && (
                    <p className="text-orange-600 mt-2">
                      Plugin rute belum tersedia. Peta dan marker
                      tetap dapat digunakan, tetapi garis rute otomatis
                      belum ditampilkan.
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

        {/* DAFTAR PESANAN */}
        {bookings.length === 0 ? (
          <div className="bg-white p-8 rounded-lg shadow text-center text-gray-500">
            Belum ada pesanan masuk.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">

            {bookings.map((b) => {
              const bookingDestinations =
                parseDestinationCoords(b.tujuan_coords)
              const tripStatus = normalizeTripStatus(b)
              const destIdx = getCurrentDestIndex(b, bookingDestinations.length)

              return (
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
                      Titik Jemput:{' '}
                      <span className="font-semibold text-black">
                        {formatPickupLocationLabel(b)}
                      </span>
                    </p>

                    <p className="text-sm text-gray-500 mb-1">
                      Tanggal &amp; Jam:{' '}
                      <span className="font-semibold text-black">
                        {formatBookingDate(b.tanggal_mulai)}
                      </span>{' '}
                      •{' '}
                      <span className="font-semibold text-blue-700">
                        {formatPickupTimeLabel(b)}
                      </span>{' '}
                      ({b.durasi_hari} hari{b.total_jam ? `, ${b.total_jam} jam` : ''})
                    </p>

                    {/* STATUS DAN DAFTAR KOORDINAT TUJUAN */}
                    <div className="mt-2 text-xs">
                      {bookingDestinations.length > 0 ? (
                        <div className="text-green-700 font-medium">
                          <p>
                            ✓ {bookingDestinations.length} titik tujuan tersedia
                          </p>

                          <div className="mt-2 space-y-1">
                            {bookingDestinations.map((point) => (
                              <p key={point.urutan}>
                                Tujuan {point.urutan}:{' '}
                                {point.nama || 'Nama tujuan tidak tersedia'}
                              </p>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <span className="text-orange-600 font-medium">
                          ⚠ Koordinat tujuan belum tersedia
                        </span>
                      )}
                    </div>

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

                      {b.status === 'diterima' && (
                        <span className="ml-2 px-2 py-1 rounded text-xs font-semibold bg-blue-100 text-blue-700">
                          {tripStatus === 'menuju_jemput'
                            ? 'Menuju Jemput'
                            : tripStatus === 'sudah_jemput'
                              ? `Tujuan ${Math.min(destIdx + 1, bookingDestinations.length)}/${bookingDestinations.length}`
                              : 'Selesai'}
                        </span>
                      )}
                    </p>

                  </div>

                  {/* TOMBOL AKSI */}
                  <div className="flex flex-col md:flex-row flex-wrap gap-2 w-full md:w-auto mt-4 md:mt-0">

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

                    {/* PELACAKAN GPS & KONFIRMASI JEMPUT / TUJUAN */}
                    {b.status === 'diterima' && (
                      <div className="w-full md:w-auto flex flex-col gap-2">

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

                        {tripStatus === 'menuju_jemput' && (
                          <button
                            onClick={() => handleConfirmPickup(b)}
                            disabled={updatingTrip}
                            className="w-full bg-blue-600 text-white px-4 py-2 rounded font-bold hover:bg-blue-700 disabled:opacity-50"
                          >
                            {updatingTrip
                              ? 'Menyimpan...'
                              : '✓ Konfirmasi Sudah Jemput'}
                          </button>
                        )}

                        {tripStatus === 'sudah_jemput' && bookingDestinations.length > 0 && (
                          <button
                            onClick={() => handleArriveDestination(b)}
                            disabled={updatingTrip}
                            className="w-full bg-emerald-600 text-white px-4 py-2 rounded font-bold hover:bg-emerald-700 disabled:opacity-50"
                          >
                            {destIdx + 1 >= bookingDestinations.length
                              ? '✓ Selesai Tujuan Terakhir'
                              : `✓ Sampai Tujuan ${destIdx + 1}`}
                          </button>
                        )}

                      </div>
                    )}

                  </div>
                </div>
              )
            })}

          </div>
        )}

      </div>
    </div>
  )
}