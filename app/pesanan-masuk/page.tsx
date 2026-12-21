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
// RUTE DRIVER MENUJU CUSTOMER / TUJUAN
// GARIS BIRU (JEMPUT) / HIJAU (TUJUAN)
// ======================================================

function DriverRouting({
  driverLat,
  driverLng,
  pickupLat,
  pickupLng,
  tripStatus = 'menuju_jemput',
  destinations = []
}: {
  driverLat: number
  driverLng: number
  pickupLat: number
  pickupLng: number
  tripStatus?: TripStatus
  destinations?: DestinationPoint[]
}) {
  const map = useMap()
  const routingRef = useRef<any>(null)

  const lastRoutePointRef = useRef<{
    latitude: number
    longitude: number
  } | null>(null)

  const lastRouteUpdateRef = useRef(0)
  const lastStatusRef = useRef<TripStatus>(tripStatus)

  const targets: Array<{ lat: number; lng: number }> =
    tripStatus === 'sudah_jemput' && destinations.length > 0
      ? destinations.map((d) => ({ lat: d.lat, lng: d.lng }))
      : [{ lat: pickupLat, lng: pickupLng }]

  const targetKey = targets.map((t) => `${t.lat},${t.lng}`).join(';')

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

    const statusChanged = lastStatusRef.current !== tripStatus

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
          ...targets.map((t) => L.latLng(t.lat, t.lng))
        ])

        lastRoutePointRef.current = {
          latitude: driverLat,
          longitude: driverLng
        }

        lastRouteUpdateRef.current = Date.now()
        lastStatusRef.current = tripStatus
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
  destinations
}: {
  pickupLat: number
  pickupLng: number
  destinations: DestinationPoint[]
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

      const waypoints = [
        L.latLng(pickupLat, pickupLng),
        ...orderedDestinations.map((point) =>
          L.latLng(point.lat, point.lng)
        )
      ]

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
  }, [map, pickupLat, pickupLng, destinationKey])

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

  // Mencegah beberapa proses fetch berjalan bersamaan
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
  // TIDAK PERLU REFRESH HALAMAN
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

      // Ambil data awal
      await fetchBookings()

      if (!active) return

      // ================================================
      // REALTIME CHAT
      // ================================================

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

      // ================================================
      // REALTIME BOOKING
      // MEMANTAU VERIFIKASI ADMIN
      // ================================================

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
        trip_status: normalizeTripStatus(booking)
      }

      setActiveTrip(normalizedBooking)
      setTracking(booking.id)

      setLocationMessage(
        destinations.length > 0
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
  // KONFIRMASI SUDAH JEMPUT -> PINDAH KE TUJUAN
  // ======================================================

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
      const gmapsUrl = buildGoogleMapsNavUrl(
        lastLocation,
        dests[0],
        dests.slice(1)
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
      if (newStatus === 'selesai' && activeTrip?.id === id) stopTracking()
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
  // KOORDINAT TUJUAN CUSTOMER
  // ======================================================

  const destinationPoints: DestinationPoint[] =
    activeTrip
      ? parseDestinationCoords(activeTrip.tujuan_coords)
      : []

  const validDestinations = destinationPoints.length > 0

  const activeTripStatus: TripStatus = activeTrip
    ? normalizeTripStatus(activeTrip)
    : 'menuju_jemput'

  const activeNavUrl =
    lastLocation && validPickup
      ? activeTripStatus === 'menuju_jemput'
        ? buildGoogleMapsNavUrl(lastLocation, { lat: pickupLat, lng: pickupLng })
        : validDestinations
          ? buildGoogleMapsNavUrl(
              lastLocation,
              destinationPoints[0],
              destinationPoints.slice(1)
            )
          : buildGoogleMapsNavUrl(lastLocation, { lat: pickupLat, lng: pickupLng })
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
                ● Pelacakan sedang berjalan ({activeTripStatus})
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
                    : 'Customer sudah dijemput. Navigasi aktif menuju titik tujuan.'}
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

                      {/* MARKER PENJEMPUTAN */}
                      {markerIcons?.pickup && (
                        <Marker
                          position={[
                            pickupLat,
                            pickupLng
                          ]}
                          icon={markerIcons.pickup}
                        />
                      )}

                      {/* MARKER TUJUAN BERNOMOR */}
                      {validDestinations &&
                        markerIcons?.destination &&
                        destinationPoints.map((point, index) => (
                          <Marker
                            key={`destination-${point.urutan}-${index}`}
                            position={[
                              point.lat,
                              point.lng
                            ]}
                            icon={markerIcons.destination(
                              point.urutan
                            )}
                          />
                        ))}

                      {/* RUTE DRIVER KE PENJEMPUTAN / TUJUAN */}
                      {routingReady && (
                        <DriverRouting
                          driverLat={lastLocation.latitude}
                          driverLng={lastLocation.longitude}
                          pickupLat={pickupLat}
                          pickupLng={pickupLng}
                          tripStatus={activeTripStatus}
                          destinations={destinationPoints}
                        />
                      )}

                      {/* RUTE PENJEMPUTAN KE SEMUA TUJUAN */}
                      {routingReady && validDestinations && (
                        <CustomerTripRouting
                          pickupLat={pickupLat}
                          pickupLng={pickupLng}
                          destinations={destinationPoints}
                        />
                      )}

                      {/* IKUTI POSISI DRIVER */}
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
              </>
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
                    Biaya Admin: <strong>{formatCurrency(getAdminFee())}</strong> •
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