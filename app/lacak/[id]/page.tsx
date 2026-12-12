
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
}

type LocationMarkerType = 'pickup' | 'destination'

// =====================================================
// MENGAMANKAN URL HTML
// =====================================================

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

// =====================================================
// MARKER LOKASI PENJEMPUTAN DAN TUJUAN
// =====================================================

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
    const color = isPickup ? '#16a34a' : '#dc2626'

    const symbol = isPickup
      ? `
        <svg
          viewBox="0 0 24 24"
          width="22"
          height="22"
          fill="white"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z"/>
          <path d="M4 21c.5-4.1 3.5-6.5 8-6.5s7.5 2.4 8 6.5H4Z"/>
        </svg>
      `
      : `
        <span style="
          color:white;
          font-size:17px;
          font-weight:900;
          line-height:1;
        ">${Number(number) || 1}</span>
      `

    const html = `
      <div style="
        width:42px;
        height:50px;
        position:relative;
        display:flex;
        flex-direction:column;
        align-items:center;
        filter:drop-shadow(0 3px 4px rgba(0,0,0,.35));
      ">
        <div style="
          width:38px;
          height:38px;
          background:${color};
          border:3px solid white;
          border-radius:50% 50% 50% 0;
          transform:rotate(-45deg);
          display:flex;
          align-items:center;
          justify-content:center;
          box-sizing:border-box;
        ">
          <div style="
            transform:rotate(45deg);
            display:flex;
            align-items:center;
            justify-content:center;
            width:100%;
            height:100%;
          ">
            ${symbol}
          </div>
        </div>

        <div style="
          position:absolute;
          bottom:0;
          width:7px;
          height:7px;
          background:${color};
          border-radius:50%;
          border:1px solid white;
        "></div>
      </div>
    `

    return L.divIcon({
      html,
      className: '',
      iconSize: [42, 50],
      iconAnchor: [21, 50]
    })
  }, [type, number])

  return (
    <Marker
      position={position}
      icon={locationIcon}
    />
  )
}

// =====================================================
// MARKER DRIVER DENGAN FOTO PROFIL
// =====================================================

function DriverPhotoMarker({
  position,
  avatarUrl
}: {
  position: [number, number]
  avatarUrl: string | null
}) {
  const driverIcon = useMemo(() => {
    const L = require('leaflet')

    const safeUrl = avatarUrl ? escapeHtml(avatarUrl) : ''

    const html = safeUrl
      ? `
        <div style="
          width:54px;
          height:54px;
          border-radius:50%;
          border:4px solid white;
          box-shadow:0 2px 10px rgba(0,0,0,.45);
          background:#e5e7eb;
          overflow:hidden;
          position:relative;
        ">
          <img
            src="${safeUrl}"
            alt="Foto Driver"
            style="
              width:100%;
              height:100%;
              object-fit:cover;
              border-radius:50%;
            "
            onerror="
              this.style.display='none';
              this.nextElementSibling.style.display='flex';
            "
          />

          <div style="
            display:none;
            position:absolute;
            inset:0;
            align-items:center;
            justify-content:center;
            background:#2563eb;
            color:white;
            font-size:25px;
          ">👤</div>
        </div>
      `
      : `
        <div style="
          width:54px;
          height:54px;
          border-radius:50%;
          border:4px solid white;
          box-shadow:0 2px 10px rgba(0,0,0,.45);
          background:#2563eb;
          display:flex;
          align-items:center;
          justify-content:center;
          color:white;
          font-size:25px;
        ">👤</div>
      `

    return L.divIcon({
      html,
      className: '',
      iconSize: [54, 54],
      iconAnchor: [27, 27]
    })
  }, [avatarUrl])

  return (
    <Marker
      position={position}
      icon={driverIcon}
    />
  )
}

// =====================================================
// KOMPONEN RUTE
// =====================================================

function RoutingMachine({
  points,
  color,
  live = false
}: {
  points: RoutePoint[]
  color: string
  live?: boolean
}) {
  const map = useMap()

  const routingControlRef = useRef<any>(null)

  const lastRouteRef = useRef<{
    lat: number
    lng: number
    time: number
  } | null>(null)

  const pointsKey = points
    .map((p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`)
    .join('|')

  useEffect(() => {
    if (!map || points.length < 2) return

    const L = (window as any).L

    if (!L?.Routing) {
      console.warn('Leaflet Routing Machine belum siap.')
      return
    }

    const waypoints = points.map((p) =>
      L.latLng(p.lat, p.lng)
    )

    // Rute Driver tidak perlu dihitung ulang
    // jika pergerakan masih sangat dekat.
    if (live && lastRouteRef.current) {
      const previous = lastRouteRef.current
      const firstPoint = points[0]

      const R = 6371000

      const toRad = (value: number) =>
        value * Math.PI / 180

      const dLat = toRad(firstPoint.lat - previous.lat)
      const dLng = toRad(firstPoint.lng - previous.lng)

      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(previous.lat)) *
          Math.cos(toRad(firstPoint.lat)) *
          Math.sin(dLng / 2) ** 2

      const distance =
        R * 2 * Math.atan2(
          Math.sqrt(a),
          Math.sqrt(1 - a)
        )

      const elapsed = Date.now() - previous.time

      if (distance < 100 && elapsed < 20000) {
        return
      }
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
          styles: [
            {
              color,
              weight: 6,
              opacity: 0.85
            }
          ]
        }
      }).addTo(map)

      routingControlRef.current.on(
        'routingerror',
        (error: any) => {
          console.error('Gagal menghitung rute:', error)
        }
      )
    } else {
      routingControlRef.current.setWaypoints(waypoints)
    }

    if (live) {
      lastRouteRef.current = {
        lat: points[0].lat,
        lng: points[0].lng,
        time: Date.now()
      }
    }

  }, [map, pointsKey, color, live])

  // Hapus kontrol ketika komponen dilepas
  useEffect(() => {
    return () => {
      if (routingControlRef.current) {
        try {
          map.removeControl(routingControlRef.current)
        } catch (error) {
          console.warn('Kontrol rute sudah dilepas.')
        }

        routingControlRef.current = null
      }
    }
  }, [map])

  return null
}

// =====================================================
// MENGIKUTI POSISI DRIVER
// =====================================================

function FollowDriver({
  driverLoc
}: {
  driverLoc: any
}) {
  const map = useMap()

  useEffect(() => {
    if (driverLoc) {
      map.panTo(
        [driverLoc.lat, driverLoc.lng],
        {
          animate: true,
          duration: 1
        }
      )
    }
  }, [driverLoc, map])

  return null
}

// =====================================================
// KOMPONEN UTAMA
// =====================================================

function LacakPesananContent() {
  const params = useParams()
  const bookingId = params?.id as string

  const router = useRouter()

  const [booking, setBooking] = useState<any>(null)
  const [driverLoc, setDriverLoc] = useState<any>(null)
  const [driverPhoto, setDriverPhoto] = useState<string | null>(null)

  const [loading, setLoading] = useState(true)
  const [isClient, setIsClient] = useState(false)
  const [routingReady, setRoutingReady] = useState(false)

  const [locationMessage, setLocationMessage] = useState(
    'Menunggu lokasi Driver...'
  )

  const [lastUpdated, setLastUpdated] = useState<string | null>(null)

  useEffect(() => {
    setIsClient(true)
  }, [])

  // =====================================================
  // MEMUAT LEAFLET ROUTING MACHINE
  // =====================================================

  useEffect(() => {
    if (!isClient || typeof window === 'undefined') return

    try {
      const L = require('leaflet')

      ;(window as any).L = L

      require('leaflet-routing-machine')

      if (L.Routing) {
        setRoutingReady(true)
        console.log('Leaflet Routing Machine berhasil dimuat.')
      }

    } catch (error) {
      console.error('Gagal memuat Routing Machine:', error)
      setRoutingReady(false)
    }
  }, [isClient])

  // =====================================================
  // AMBIL DATA BOOKING DAN LOKASI DRIVER
  // =====================================================

  useEffect(() => {
    if (!bookingId) {
      setLoading(false)
      return
    }

    let active = true
    let channel: any = null

    const initTracking = async () => {
      setLoading(true)

      // 1. Ambil data booking
      const {
        data: bookingData,
        error: bookingError
      } = await supabase
        .from('bookings')
        .select('*')
        .eq('id', bookingId)
        .single()

      if (!active) return

      if (bookingError || !bookingData) {
        console.error('Gagal mengambil booking:', bookingError)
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

      // 2. Ambil foto profil Driver
      const {
        data: profileData,
        error: profileError
      } = await supabase
        .from('driver_profiles')
        .select('avatar_url')
        .eq('id', driverId)
        .maybeSingle()

      if (!active) return

      if (profileError) {
        console.error('Gagal mengambil foto Driver:', profileError)
        setDriverPhoto(null)
      } else {
        setDriverPhoto(profileData?.avatar_url || null)
      }

      // 3. Validasi koordinat Driver
      const applyLocation = (
        loc: DriverLocationPayload
      ) => {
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

        setLocationMessage(
          'Lokasi Driver berhasil diperbarui.'
        )

        const updated =
          loc.updated_at || new Date().toISOString()

        setLastUpdated(updated)
      }

      // 4. Ambil lokasi terakhir Driver
      const {
        data: locationData,
        error: locationError
      } = await supabase
        .from('driver_locations')
        .select('driver_id, latitude, longitude, updated_at')
        .eq('driver_id', driverId)
        .maybeSingle()

      if (!active) return

      if (locationData) {
        applyLocation(locationData)
      } else {
        console.log(
          'Lokasi Driver belum tersedia:',
          locationError
        )

        setLocationMessage(
          locationError
            ? `Gagal membaca lokasi: ${locationError.message}`
            : 'Driver belum mengirim lokasi GPS.'
        )
      }

      // 5. Listener GPS Realtime
      channel = supabase
        .channel(`lacak-${bookingId}-${driverId}`)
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

            const newLoc =
              payload.new as DriverLocationPayload

            if (newLoc) {
              applyLocation(newLoc)
            }
          }
        )
        .subscribe((status) => {
          console.log(
            'Status Realtime lokasi:',
            status
          )
        })

      setLoading(false)
    }

    initTracking()

    return () => {
      active = false

      if (channel) {
        supabase.removeChannel(channel)
      }
    }
  }, [bookingId])

  // =====================================================
  // VALIDASI KOORDINAT PENJEMPUTAN
  // =====================================================

  const pickup = useMemo(() => {
    if (!booking) return null

    const lat = Number(booking.lokasi_jemput_lat)
    const lng = Number(booking.lokasi_jemput_lng)

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      booking.lokasi_jemput_lat === null ||
      booking.lokasi_jemput_lng === null ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return null
    }

    return { lat, lng }
  }, [booking])

  // =====================================================
  // VALIDASI KOORDINAT TUJUAN
  // =====================================================

  const destinations = useMemo(() => {
    if (
      !booking ||
      !Array.isArray(booking.tujuan_coords)
    ) {
      return []
    }

    return booking.tujuan_coords
      .map((d: any) => ({
        lat: Number(d.lat),
        lng: Number(d.lng)
      }))
      .filter(
        (d: RoutePoint) =>
          Number.isFinite(d.lat) &&
          Number.isFinite(d.lng) &&
          d.lat >= -90 &&
          d.lat <= 90 &&
          d.lng >= -180 &&
          d.lng <= 180
      )
  }, [booking])

  // =====================================================
  // RUTE DRIVER MENUJU LOKASI JEMPUT
  // =====================================================

  const driverToPickupRoute = useMemo(() => {
    if (!driverLoc || !pickup) return []

    return [
      {
        lat: driverLoc.lat,
        lng: driverLoc.lng
      },
      {
        lat: pickup.lat,
        lng: pickup.lng
      }
    ]
  }, [driverLoc, pickup])

  // =====================================================
  // RUTE LOKASI JEMPUT MENUJU TUJUAN
  // =====================================================

  const pickupToDestinationRoute = useMemo(() => {
    if (!pickup || destinations.length === 0) return []

    return [
      {
        lat: pickup.lat,
        lng: pickup.lng
      },
      ...destinations
    ]
  }, [pickup, destinations])

  // =====================================================
  // PUSAT AWAL PETA
  // =====================================================

  const mapCenter: [number, number] = pickup
    ? [pickup.lat, pickup.lng]
    : driverLoc
      ? [driverLoc.lat, driverLoc.lng]
      : [-2.5, 118]

  // =====================================================
  // TAMPILAN LOADING
  // =====================================================

  if (loading) {
    return (
      <div className="p-10 text-center">
        Memuat peta dan lokasi Driver...
      </div>
    )
  }

  if (!booking) {
    return (
      <div className="p-10 text-center">
        Pesanan tidak ditemukan.
      </div>
    )
  }

  // =====================================================
  // TAMPILAN UTAMA
  // =====================================================

  return (
    <div className="h-screen w-full relative">

      {/* TOMBOL KEMBALI */}
      <button
        onClick={() => router.back()}
        className="
          absolute top-4 left-4 z-[1000]
          bg-white px-4 py-2 rounded-lg
          shadow-md font-bold
        "
      >
        ← Kembali
      </button>

      {/* PANEL STATUS DAN FOTO DRIVER */}
      <div
        className="
          absolute top-16 left-4 right-4
          z-[1000] bg-white p-3 rounded-lg
          shadow-md max-w-sm
        "
      >

        <div className="flex items-center gap-3">

          {driverPhoto ? (
            <img
              src={driverPhoto}
              alt="Foto Driver"
              className="
                w-12 h-12 rounded-full
                object-cover border shadow-sm
              "
              onError={(e) => {
                e.currentTarget.style.display = 'none'
              }}
            />
          ) : (
            <div
              className="
                w-12 h-12 rounded-full
                bg-blue-600 text-white
                flex items-center justify-center text-xl
              "
            >
              👤
            </div>
          )}

          <div>
            <p className="font-bold text-sm">
              Pelacakan Driver
            </p>

            <p className="text-xs text-gray-600">
              {driverPhoto
                ? 'Foto profil Driver'
                : 'Foto Driver belum tersedia'}
            </p>
          </div>
        </div>

        <div className="border-t mt-3 pt-2">

          <p className="text-xs text-gray-700">
            {locationMessage}
          </p>

          {driverLoc && (
            <p className="text-xs mt-1 text-green-700">
              Latitude: {driverLoc.lat.toFixed(6)}
              <br />
              Longitude: {driverLoc.lng.toFixed(6)}
            </p>
          )}

          {lastUpdated && (
            <p className="text-[10px] text-gray-500 mt-1">
              Pembaruan terakhir:{' '}
              {new Date(lastUpdated).toLocaleTimeString('id-ID')}
            </p>
          )}

          {!pickup && (
            <p className="text-xs text-red-600 mt-2">
              Koordinat penjemputan belum tersedia.
            </p>
          )}

          {pickup && destinations.length === 0 && (
            <p className="text-xs text-orange-600 mt-2">
              Koordinat tujuan belum tersedia.
              Rute menuju tujuan belum dapat ditampilkan.
            </p>
          )}
        </div>

        {/* LEGENDA RUTE DAN MARKER */}
        <div className="border-t mt-3 pt-3 space-y-3">

          <div className="flex items-center gap-2 text-xs">
            <span className="w-7 h-1.5 rounded bg-blue-500"></span>
            <span className="text-gray-700">
              Rute Driver → Lokasi Jemput
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="w-7 h-1.5 rounded bg-green-600"></span>
            <span className="text-gray-700">
              Rute Lokasi Jemput → Tujuan
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span
              className="
                w-7 h-7 rounded-full bg-green-600
                border-2 border-white shadow
                flex items-center justify-center text-white
              "
            >
              👤
            </span>

            <span className="text-gray-700">
              Lokasi Penjemputan
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span
              className="
                w-7 h-7 rounded-full bg-red-600
                border-2 border-white shadow
                flex items-center justify-center
                text-white font-bold
              "
            >
              1
            </span>

            <span className="text-gray-700">
              Lokasi Tujuan (nomor urutan)
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span
              className="
                w-7 h-7 rounded-full bg-blue-600
                border-2 border-white shadow
                flex items-center justify-center text-white
              "
            >
              👤
            </span>

            <span className="text-gray-700">
              Driver
            </span>
          </div>

        </div>

      </div>

      {/* PETA */}
      {isClient && (
        <MapContainer
          key={bookingId}
          center={mapCenter}
          zoom={13}
          style={{
            height: '100%',
            width: '100%',
            zIndex: 0
          }}
        >
          <TileLayer
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution="&copy; OpenStreetMap contributors"
          />

          {/* RUTE BIRU: DRIVER MENUJU CUSTOMER */}
          {routingReady &&
            driverToPickupRoute.length === 2 && (
              <RoutingMachine
                points={driverToPickupRoute}
                color="#3b82f6"
                live={true}
              />
            )}

          {/* RUTE HIJAU: CUSTOMER MENUJU TUJUAN */}
          {routingReady &&
            pickupToDestinationRoute.length >= 2 && (
              <RoutingMachine
                points={pickupToDestinationRoute}
                color="#16a34a"
                live={false}
              />
            )}

          {/* MARKER LOKASI PENJEMPUTAN */}
          {pickup && (
            <LocationIconMarker
              position={[pickup.lat, pickup.lng]}
              type="pickup"
            />
          )}

          {/* MARKER LOKASI TUJUAN DENGAN NOMOR URUT */}
          {destinations.map((d: RoutePoint, i: number) => (
            <LocationIconMarker
              key={`destination-${i}`}
              position={[d.lat, d.lng]}
              type="destination"
              number={i + 1}
            />
          ))}

          {/* MARKER DRIVER DENGAN FOTO */}
          {driverLoc && (
            <>
              <DriverPhotoMarker
                position={[driverLoc.lat, driverLoc.lng]}
                avatarUrl={driverPhoto}
              />

              <FollowDriver driverLoc={driverLoc} />
            </>
          )}

        </MapContainer>
      )}

      {/* PESAN JIKA ROUTING BELUM SIAP */}
      {!routingReady && isClient && (
        <div
          className="
            absolute bottom-4 left-4 right-4
            z-[1000] bg-orange-50
            border border-orange-200
            rounded-lg p-3 text-xs text-orange-800
          "
        >
          Peta tersedia, tetapi plugin penghitungan rute
          belum berhasil dimuat. Periksa koneksi internet
          atau muat ulang halaman.
        </div>
      )}

    </div>
  )
}

// =====================================================
// EXPORT
// =====================================================

export default function LacakPesanan() {
  return (
    <Suspense
      fallback={
        <div className="p-10 text-center">
          Memuat peta...
        </div>
      }
    >
      <LacakPesananContent />
    </Suspense>
  )
}
