'use client'

import { Suspense, useEffect, useState, useRef, useMemo } from 'react'
import { supabase } from '../../supabase'
import { useParams, useRouter } from 'next/navigation'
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

interface DriverLocationPayload {
  driver_id?: string
  latitude?: number | string
  longitude?: number | string
  updated_at?: string
}

type RoutePoint = {
  lat: number
  lng: number
  urutan?: number
  nama?: string
}

type TripStatus = 'menuju_jemput' | 'sudah_jemput' | 'selesai'
type LocationMarkerType = 'pickup' | 'destination'

function normalizeTripStatus(booking: any): TripStatus {
  const raw = booking?.trip_status
  if (raw === 'sudah_jemput' || raw === 'selesai' || raw === 'menuju_jemput') {
    return raw
  }
  return 'menuju_jemput'
}

function getCurrentDestIndex(booking: any, totalDestinations: number): number {
  if (totalDestinations <= 0) return 0
  const raw =
    booking?.current_destination_index ??
    booking?.destination_index ??
    booking?.tujuan_index ??
    0
  const num = Number(raw)
  if (!Number.isFinite(num) || num < 0) return 0
  return Math.min(Math.floor(num), totalDestinations - 1)
}

function parseDestinationCoords(raw: any): RoutePoint[] {
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object'
        ? [parsed]
        : []

    return list
      .map((d: any, i: number) => ({
        urutan:
          Number.isFinite(Number(d?.urutan)) && Number(d?.urutan) > 0
            ? Number(d.urutan)
            : i + 1,
        lat: Number(d?.lat ?? d?.latitude),
        lng: Number(d?.lng ?? d?.longitude),
        nama: typeof d?.nama === 'string' && d.nama.trim() ? d.nama.trim() : `Tujuan ${i + 1}`,
        originalIndex: i
      }))
      .filter(
        (d: any) =>
          Number.isFinite(d.lat) &&
          Number.isFinite(d.lng) &&
          d.lat >= -90 &&
          d.lat <= 90 &&
          d.lng >= -180 &&
          d.lng <= 180
      )
      .sort(
        (a: any, b: any) =>
          (a.urutan || 0) - (b.urutan || 0) || a.originalIndex - b.originalIndex
      )
      .map(({ originalIndex, ...point }: any) => point)
  } catch {
    return []
  }
}

function calculateDistance(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
) {
  const R = 6371000
  const toRad = (v: number) => (v * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function buildGoogleMapsNavUrl(
  origin: { latitude: number; longitude: number },
  dest: { lat: number; lng: number },
  waypoints?: RoutePoint[]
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

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }
    return entities[char]
  })
}

function LocationIconMarker({
  position,
  type,
  number
}: {
  position: [number, number]
  type: LocationMarkerType
  number?: number
}) {
  const locationIcon = useMemo(() => {
    const L = require('leaflet')
    const isPickup = type === 'pickup'
    const color = isPickup ? '#dc2626' : '#16a34a'

    const symbol = isPickup
      ? '📍'
      : `<span style="color:white;font-size:17px;font-weight:900;line-height:1;">${Number(number) || 1}</span>`

    const html = isPickup
      ? `
        <div style="width:42px;height:42px;background:${color};border:3px solid white;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:21px;box-shadow:0 2px 8px rgba(0,0,0,.4);">${symbol}</div>
      `
      : `
        <div style="width:42px;height:50px;position:relative;display:flex;flex-direction:column;align-items:center;filter:drop-shadow(0 3px 4px rgba(0,0,0,.35));">
          <div style="width:38px;height:38px;background:${color};border:3px solid white;border-radius:50% 50% 50% 0;transform:rotate(-45deg);display:flex;align-items:center;justify-content:center;box-sizing:border-box;">
            <div style="transform:rotate(45deg);display:flex;align-items:center;justify-content:center;width:100%;height:100%;">${symbol}</div>
          </div>
          <div style="position:absolute;bottom:0;width:7px;height:7px;background:${color};border-radius:50%;border:1px solid white;"></div>
        </div>
      `

    return L.divIcon({
      html,
      className: '',
      iconSize: isPickup ? [42, 42] : [42, 50],
      iconAnchor: isPickup ? [21, 21] : [21, 50]
    })
  }, [type, number])

  return <Marker position={position} icon={locationIcon} />
}

function DriverCarMarker({
  position,
  avatarUrl
}: {
  position: [number, number]
  avatarUrl?: string | null
}) {
  const driverIcon = useMemo(() => {
    const L = require('leaflet')
    const safeTitle = avatarUrl ? escapeHtml(avatarUrl) : 'Driver'

    const html = `
      <div title="${safeTitle}" style="width:46px;height:46px;border-radius:50%;border:3px solid white;box-shadow:0 2px 10px rgba(0,0,0,.45);background:#2563eb;display:flex;align-items:center;justify-content:center;color:white;font-size:24px;">🚗</div>
    `

    return L.divIcon({
      html,
      className: '',
      iconSize: [46, 46],
      iconAnchor: [23, 23]
    })
  }, [avatarUrl])

  return <Marker position={position} icon={driverIcon} />
}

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
  destinations?: RoutePoint[]
  activeDestIndex?: number
}) {
  const map = useMap()
  const routingRef = useRef<any>(null)
  const lastRoutePointRef = useRef<{ latitude: number; longitude: number } | null>(null)
  const lastRouteUpdateRef = useRef(0)
  const lastStatusRef = useRef<TripStatus>(tripStatus)
  const lastDestIndexRef = useRef<number>(activeDestIndex)

  const activeTarget: { lat: number; lng: number } | null = useMemo(() => {
    if (tripStatus === 'selesai') return null
    if (tripStatus === 'sudah_jemput') {
      const target = destinations[activeDestIndex]
      return target ? { lat: target.lat, lng: target.lng } : null
    }
    return { lat: pickupLat, lng: pickupLng }
  }, [tripStatus, destinations, activeDestIndex, pickupLat, pickupLng])

  const targetKey = activeTarget
    ? `${tripStatus}:${activeDestIndex}:${activeTarget.lat},${activeTarget.lng}`
    : `selesai:${activeDestIndex}`

  useEffect(() => {
    const L = (window as any).L
    if (!L?.Routing || !activeTarget) return

    try {
      const control = L.Routing.control({
        waypoints: [
          L.latLng(driverLat, driverLng),
          L.latLng(activeTarget.lat, activeTarget.lng)
        ],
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
              color: tripStatus === 'sudah_jemput' ? '#16a34a' : '#2563eb',
              weight: 6,
              opacity: 0.9
            }
          ]
        }
      }).addTo(map)

      routingRef.current = control
      lastRoutePointRef.current = { latitude: driverLat, longitude: driverLng }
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
        } catch {
          // abaikan cleanup error
        }
        routingRef.current = null
      }
    }
  }, [map, tripStatus, targetKey])

  useEffect(() => {
    if (!routingRef.current || !lastRoutePointRef.current || !activeTarget) return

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
        lastRoutePointRef.current = { latitude: driverLat, longitude: driverLng }
        lastRouteUpdateRef.current = Date.now()
        lastStatusRef.current = tripStatus
        lastDestIndexRef.current = activeDestIndex
      } catch (error) {
        console.error('Gagal memperbarui rute Driver:', error)
      }
    }
  }, [driverLat, driverLng, tripStatus, targetKey, activeTarget])

  return null
}

function CustomerTripRouting({
  pickupLat,
  pickupLng,
  destinations,
  showPickup = true
}: {
  pickupLat: number
  pickupLng: number
  destinations: RoutePoint[]
  showPickup?: boolean
}) {
  const map = useMap()
  const routingRef = useRef<any>(null)

  const destinationKey = destinations
    .map((point) => `${point.urutan}:${point.lat},${point.lng}`)
    .join(';')

  useEffect(() => {
    const L = (window as any).L
    if (!L?.Routing || destinations.length === 0) return

    try {
      const orderedDestinations = [...destinations].sort(
        (a, b) => (a.urutan || 0) - (b.urutan || 0)
      )

      const waypoints = showPickup
        ? [
            L.latLng(pickupLat, pickupLng),
            ...orderedDestinations.map((point) => L.latLng(point.lat, point.lng))
          ]
        : orderedDestinations.map((point) => L.latLng(point.lat, point.lng))

      if (waypoints.length < 2) return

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
      console.error('Gagal membuat rute perjalanan Customer:', error)
    }

    return () => {
      if (routingRef.current) {
        try {
          map.removeControl(routingRef.current)
        } catch {
          // abaikan cleanup error
        }
        routingRef.current = null
      }
    }
  }, [map, pickupLat, pickupLng, destinationKey, showPickup])

  return null
}

function RoutingMachine({
  points,
  color,
  dashArray,
  live = false
}: {
  points: RoutePoint[]
  color: string
  dashArray?: string
  live?: boolean
}) {
  const map = useMap()
  const routingControlRef = useRef<any>(null)
  const lastRouteRef = useRef<{ lat: number; lng: number; time: number } | null>(null)

  const pointsKey = points
    .map((p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`)
    .join('|')

  useEffect(() => {
    if (!map || points.length < 2) return
    const L = (window as any).L
    if (!L?.Routing) return

    const waypoints = points.map((p) => L.latLng(p.lat, p.lng))

    if (live && lastRouteRef.current) {
      const previous = lastRouteRef.current
      const firstPoint = points[0]
      const distance = calculateDistance(
        previous.lat,
        previous.lng,
        firstPoint.lat,
        firstPoint.lng
      )
      const elapsed = Date.now() - previous.time

      if (distance < 100 && elapsed < 20000) return
    }

    if (!routingControlRef.current) {
      routingControlRef.current = L.Routing.control({
        waypoints,
        routeWhileDragging: false,
        addWaypoints: false,
        draggableWaypoints: false,
        fitSelectedRoutes: false,
        show: false,
        createMarker: () => false,
        lineOptions: {
          styles: [{ color, weight: 6, opacity: 0.88, dashArray }]
        }
      }).addTo(map)
    } else {
      routingControlRef.current.setWaypoints(waypoints)
    }

    if (live) {
      lastRouteRef.current = { lat: points[0].lat, lng: points[0].lng, time: Date.now() }
    }
  }, [map, pointsKey, color, dashArray, live])

  useEffect(() => {
    return () => {
      if (routingControlRef.current) {
        try {
          map.removeControl(routingControlRef.current)
        } catch {
          // abaikan cleanup error
        }
        routingControlRef.current = null
      }
    }
  }, [map])

  return null
}

function FollowDriver({ driverLoc }: { driverLoc: RoutePoint | null }) {
  const map = useMap()

  useEffect(() => {
    if (!driverLoc) return
    map.panTo([driverLoc.lat, driverLoc.lng], { animate: true, duration: 1 })
  }, [driverLoc?.lat, driverLoc?.lng, map])

  return null
}

function LacakPesananContent() {
  const params = useParams()
  const bookingId = params?.id as string
  const router = useRouter()

  const [booking, setBooking] = useState<any>(null)
  const [driverLoc, setDriverLoc] = useState<RoutePoint | null>(null)
  const [driverPhoto, setDriverPhoto] = useState<string | null>(null)

  const [loading, setLoading] = useState(true)
  const [isClient, setIsClient] = useState(false)
  const [routingReady, setRoutingReady] = useState(false)
  const [locationMessage, setLocationMessage] = useState('Menunggu lokasi Driver...')
  const [lastUpdated, setLastUpdated] = useState<string | null>(null)

  useEffect(() => {
    setIsClient(true)
  }, [])

  useEffect(() => {
    if (!isClient || typeof window === 'undefined') return
    try {
      const L = require('leaflet')
      ;(window as any).L = L
      require('leaflet-routing-machine')
      if (L.Routing) setRoutingReady(true)
    } catch (error) {
      console.error('Gagal memuat Routing Machine:', error)
      setRoutingReady(false)
    }
  }, [isClient])

  useEffect(() => {
    if (!bookingId) {
      setLoading(false)
      return
    }

    let active = true
    let locationChannel: any = null
    let bookingChannel: any = null

    const initTracking = async () => {
      setLoading(true)

      const { data: bookingData, error: bookingError } = await supabase
        .from('bookings')
        .select('*')
        .eq('id', bookingId)
        .single()

      if (!active) return
      if (bookingError || !bookingData) {
        setBooking(null)
        setLoading(false)
        return
      }

      setBooking(bookingData)
      const driverId = String(bookingData.driver_id || '')
      if (!driverId) {
        setLocationMessage('Pesanan belum memiliki Driver.')
        setLoading(false)
        return
      }

      const { data: profileData } = await supabase
        .from('driver_profiles')
        .select('avatar_url')
        .eq('id', driverId)
        .maybeSingle()

      if (!active) return
      setDriverPhoto(profileData?.avatar_url || null)

      const applyLocation = (loc: DriverLocationPayload) => {
        if (String(loc.driver_id) !== driverId) return
        const lat = Number(loc.latitude)
        const lng = Number(loc.longitude)
        if (
          !Number.isFinite(lat) ||
          !Number.isFinite(lng) ||
          lat < -90 ||
          lat > 90 ||
          lng < -180 ||
          lng > 180
        ) {
          return
        }
        setDriverLoc({ lat, lng })
        setLocationMessage('Lokasi Driver berhasil diperbarui.')
        setLastUpdated(loc.updated_at || new Date().toISOString())
      }

      const { data: locationData } = await supabase
        .from('driver_locations')
        .select('driver_id, latitude, longitude, updated_at')
        .eq('driver_id', driverId)
        .maybeSingle()

      if (!active) return
      if (locationData) {
        applyLocation(locationData)
      } else {
        setLocationMessage('Driver belum mengirim lokasi GPS.')
      }

      locationChannel = supabase
        .channel(`lacak-loc-${bookingId}-${driverId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'driver_locations',
            filter: `driver_id=eq.${driverId}`
          },
          (payload) => {
            if (!active) return
            const newLoc = payload.new as DriverLocationPayload
            if (newLoc) applyLocation(newLoc)
          }
        )
        .subscribe()

      bookingChannel = supabase
        .channel(`lacak-booking-${bookingId}`)
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'bookings',
            filter: `id=eq.${bookingId}`
          },
          (payload) => {
            if (!active || !payload.new) return
            setBooking((prev: any) => ({ ...prev, ...payload.new }))
          }
        )
        .subscribe()

      setLoading(false)
    }

    initTracking()

    return () => {
      active = false
      if (locationChannel) supabase.removeChannel(locationChannel)
      if (bookingChannel) supabase.removeChannel(bookingChannel)
    }
  }, [bookingId])

  const tripStatus = normalizeTripStatus(booking)

  const pickup = useMemo(() => {
    if (!booking) return null
    const lat = Number(booking.lokasi_jemput_lat)
    const lng = Number(booking.lokasi_jemput_lng)
    if (
      booking.lokasi_jemput_lat === null ||
      booking.lokasi_jemput_lng === null ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return null
    }
    return { lat, lng }
  }, [booking])

  const destinations = useMemo(
    () => (booking ? parseDestinationCoords(booking.tujuan_coords) : []),
    [booking]
  )

  const activeDestIndex = useMemo(
    () => getCurrentDestIndex(booking, destinations.length),
    [booking, destinations.length]
  )

  const remainingDestinations = useMemo(
    () =>
      tripStatus === 'sudah_jemput'
        ? destinations.slice(activeDestIndex)
        : tripStatus === 'selesai'
          ? []
          : destinations,
    [tripStatus, destinations, activeDestIndex]
  )

  const currentTargetDest =
    tripStatus === 'selesai' ? undefined : destinations[activeDestIndex]

  const activeDriverRoute = useMemo(() => {
    if (!driverLoc || tripStatus === 'selesai') return []
    if (tripStatus === 'menuju_jemput') {
      if (!pickup) return []
      return [driverLoc, pickup]
    }
    if (!currentTargetDest) return []
    return [driverLoc, currentTargetDest]
  }, [driverLoc, tripStatus, pickup, currentTargetDest])

  const pickupToDestinationRoute = useMemo(() => {
    if (!pickup || destinations.length === 0) return []
    return [pickup, ...destinations]
  }, [pickup, destinations])

  const gmapsUrl = useMemo(() => {
    if (tripStatus === 'selesai') return null

    if (tripStatus === 'menuju_jemput') {
      if (!driverLoc || !pickup) return null
      return buildGoogleMapsNavUrl(driverLoc, pickup)
    }

    if (remainingDestinations.length === 0) return null
    if (remainingDestinations.length === 1) {
      if (!driverLoc) return null
      return buildGoogleMapsNavUrl(driverLoc, remainingDestinations[0])
    }

    // PASTIKAN:
    // origin      = Tujuan 1 -> tampil sebagai A
    // waypoints   = Tujuan 2 -> tampil sebagai B
    // destination = Tujuan 3 -> tampil sebagai C
    const first = remainingDestinations[0]
    const last = remainingDestinations[remainingDestinations.length - 1]
    const middle = remainingDestinations.slice(1, -1)
    return buildGoogleMapsNavUrl(first, last, middle)
  }, [driverLoc, tripStatus, pickup, remainingDestinations])
  
  const mapCenter: [number, number] = driverLoc
    ? [driverLoc.lat, driverLoc.lng]
    : pickup
      ? [pickup.lat, pickup.lng]
      : [-8.65, 115.216]

  if (loading) {
    return <div className="p-10 text-center">Memuat peta dan lokasi Driver...</div>
  }

  if (!booking) {
    return <div className="p-10 text-center">Pesanan tidak ditemukan.</div>
  }

  return (
    <div className="h-screen w-full relative">
      <button
        onClick={() => router.back()}
        className="absolute top-4 left-4 z-[1000] bg-white px-4 py-2 rounded-lg shadow-md font-bold"
      >
        ← Kembali
      </button>

      <div className="absolute top-16 left-4 right-4 z-[1000] bg-white p-3 rounded-lg shadow-md max-w-sm">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-full bg-blue-600 text-white flex items-center justify-center text-xl shadow-sm">
            🚗
          </div>
          <div>
            <p className="font-bold text-sm">Pelacakan Driver</p>
            <p className="text-xs font-semibold text-blue-700">
              {tripStatus === 'menuju_jemput'
                ? '🚗 Menuju Lokasi Jemput'
                : tripStatus === 'sudah_jemput'
                  ? `🛣️ Menuju Tujuan ${activeDestIndex + 1}/${destinations.length}${
                      currentTargetDest?.nama ? ` (${currentTargetDest.nama})` : ''
                    }`
                  : '🏁 Selesai'}
            </p>
          </div>
        </div>

        <div className="border-t mt-3 pt-2">
          <p className="text-xs text-gray-700">{locationMessage}</p>
          {driverLoc && (
            <p className="text-xs mt-1 text-green-700">
              Latitude: {driverLoc.lat.toFixed(6)}
              <br />
              Longitude: {driverLoc.lng.toFixed(6)}
            </p>
          )}
          {lastUpdated && (
            <p className="text-[10px] text-gray-500 mt-1">
              Pembaruan terakhir: {new Date(lastUpdated).toLocaleTimeString('id-ID')}
            </p>
          )}
          {gmapsUrl && (
            <a
              href={gmapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-block w-full text-center bg-blue-600 text-white text-xs font-semibold py-2 rounded-lg"
            >
              Buka Google Maps
            </a>
          )}
        </div>

        <div className="border-t mt-3 pt-3 space-y-2 text-xs">
          <div className="flex items-center gap-2">
            <span
              className={`w-7 h-1.5 rounded ${
                tripStatus === 'sudah_jemput' ? 'bg-green-600' : 'bg-blue-500'
              }`}
            />
            <span>
              {tripStatus === 'menuju_jemput'
                ? 'Rute Aktif: Driver → Lokasi Jemput'
                : tripStatus === 'sudah_jemput'
                  ? `Rute Aktif: Driver → Tujuan ${activeDestIndex + 1}`
                  : 'Perjalanan Selesai'}
            </span>
          </div>
          {tripStatus === 'menuju_jemput' && pickupToDestinationRoute.length >= 2 && (
            <div className="flex items-center gap-2">
              <span className="w-7 h-1.5 rounded bg-green-600" />
              <span>Preview: Lokasi Jemput → Tujuan 1 → Seterusnya</span>
            </div>
          )}
        </div>
      </div>

      {isClient && (
        <MapContainer
          key={bookingId}
          center={mapCenter}
          zoom={13}
          style={{ height: '100%', width: '100%', zIndex: 0 }}
        >
          <TileLayer
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution="&copy; OpenStreetMap contributors"
          />

          {routingReady && pickup && driverLoc && tripStatus !== 'selesai' ? (
            <>
              <DriverRouting
                driverLat={driverLoc.lat}
                driverLng={driverLoc.lng}
                pickupLat={pickup.lat}
                pickupLng={pickup.lng}
                tripStatus={tripStatus}
                destinations={destinations}
                activeDestIndex={activeDestIndex}
              />

              {destinations.length > 0 && (
                <CustomerTripRouting
                  pickupLat={pickup.lat}
                  pickupLng={pickup.lng}
                  destinations={remainingDestinations}
                  showPickup={tripStatus === 'menuju_jemput'}
                />
              )}
            </>
          ) : (
            routingReady &&
            activeDriverRoute.length >= 2 && (
              <RoutingMachine
                points={activeDriverRoute}
                color="#2563eb"
                live={true}
              />
            )
          )}

          {tripStatus === 'menuju_jemput' && pickup && (
            <LocationIconMarker position={[pickup.lat, pickup.lng]} type="pickup" />
          )}

          {remainingDestinations.map((d: RoutePoint, i: number) => (
            <LocationIconMarker
              key={`destination-${d.urutan}-${i}`}
              position={[d.lat, d.lng]}
              type="destination"
              number={
                tripStatus === 'sudah_jemput'
                  ? activeDestIndex + i + 1
                  : d.urutan || i + 1
              }
            />
          ))}

          {driverLoc && (
            <>
              <DriverCarMarker
                position={[driverLoc.lat, driverLoc.lng]}
                avatarUrl={driverPhoto}
              />
              <FollowDriver driverLoc={driverLoc} />
            </>
          )}
        </MapContainer>
      )}

      {!routingReady && isClient && (
        <div className="absolute bottom-4 left-4 right-4 z-[1000] bg-orange-50 border border-orange-200 rounded-lg p-3 text-xs text-orange-800">
          Peta tersedia, tetapi plugin penghitungan rute belum berhasil dimuat.
        </div>
      )}
    </div>
  )
}

export default function LacakPesanan() {
  return (
    <Suspense fallback={<div className="p-10 text-center">Memuat peta...</div>}>
      <LacakPesananContent />
    </Suspense>
  )
}