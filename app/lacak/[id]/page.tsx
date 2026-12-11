
'use client'

import { Suspense, useEffect, useState, useRef } from 'react'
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

function RoutingMachine({
  start,
  destinations
}: {
  start: any
  destinations: any[]
}) {
  const map = useMap()
  const routingControlRef = useRef<any>(null)

  useEffect(() => {
    if (!map || !start || !destinations?.length) return

    const L = (window as any).L
    if (!L?.Routing) return

    if (routingControlRef.current) {
      map.removeControl(routingControlRef.current)
      routingControlRef.current = null
    }

    const waypoints = [
      L.latLng(start.lat, start.lng),
      ...destinations.map((d: any) =>
        L.latLng(Number(d.lat), Number(d.lng))
      )
    ]

    routingControlRef.current = L.Routing.control({
      waypoints,
      routeWhileDragging: false,
      addWaypoints: false,
      createMarker: () => false,
      lineOptions: {
        styles: [{ color: '#3b82f6', weight: 5 }]
      }
    }).addTo(map)

    return () => {
      if (routingControlRef.current) {
        map.removeControl(routingControlRef.current)
        routingControlRef.current = null
      }
    }
  }, [map, start, destinations])

  return null
}

// Mengikuti posisi Driver
function FollowDriver({ driverLoc }: { driverLoc: any }) {
  const map = useMap()

  useEffect(() => {
    if (driverLoc) {
      map.panTo([driverLoc.lat, driverLoc.lng], {
        animate: true,
        duration: 1
      })
    }
  }, [driverLoc, map])

  return null
}

function LacakPesananContent() {
  const params = useParams()
  const bookingId = params?.id as string
  const router = useRouter()

  const [booking, setBooking] = useState<any>(null)
  const [driverLoc, setDriverLoc] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [isClient, setIsClient] = useState(false)
  const [locationMessage, setLocationMessage] = useState(
    'Menunggu lokasi Driver...'
  )

  const lastUpdatedRef = useRef<string | null>(null)

  useEffect(() => {
    setIsClient(true)
  }, [])

  useEffect(() => {
    if (!bookingId) {
      setLoading(false)
      return
    }

    let active = true
    let channel: any = null

    const initTracking = async () => {
      setLoading(true)

      // 1. Ambil booking
      const { data: bookingData, error: bookingError } =
        await supabase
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

      // Fungsi validasi dan pemasangan koordinat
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
        lastUpdatedRef.current = loc.updated_at || new Date().toISOString()
      }

      // 2. Ambil lokasi terakhir yang tersimpan
      const { data: locationData, error: locationError } =
        await supabase
          .from('driver_locations')
          .select('driver_id, latitude, longitude, updated_at')
          .eq('driver_id', driverId)
          .maybeSingle()

      if (!active) return

      if (locationData) {
        applyLocation(locationData)
      } else {
        console.log('Lokasi Driver belum tersedia:', locationError)
        setLocationMessage(
          locationError
            ? `Gagal membaca lokasi: ${locationError.message}`
            : 'Driver belum mengirim lokasi GPS.'
        )
      }

      // 3. Pasang listener Realtime setelah driver_id diketahui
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

            const newLoc = payload.new as DriverLocationPayload

            if (newLoc) {
              applyLocation(newLoc)
            }
          }
        )
        .subscribe((status) => {
          console.log('Status Realtime lokasi:', status)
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

  // Muat Leaflet Routing Machine
  useEffect(() => {
    if (!isClient || typeof window === 'undefined') return

    const L = require('leaflet')
    ;(window as any).L = L
    require('leaflet-routing-machine')
  }, [isClient])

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

  const start = {
    lat: Number(booking.lokasi_jemput_lat) || -6.2,
    lng: Number(booking.lokasi_jemput_lng) || 106.816666
  }

  const destinations = Array.isArray(booking.tujuan_coords)
    ? booking.tujuan_coords
        .map((d: any) => ({
          lat: Number(d.lat),
          lng: Number(d.lng)
        }))
        .filter(
          (d: any) =>
            Number.isFinite(d.lat) &&
            Number.isFinite(d.lng)
        )
    : []

  return (
    <div className="h-screen w-full relative">

      <button
        onClick={() => router.back()}
        className="absolute top-4 left-4 z-[1000] bg-white px-4 py-2 rounded-lg shadow-md font-bold"
      >
        ← Kembali
      </button>

      {/* STATUS LOKASI */}
      <div className="absolute top-16 left-4 right-4 z-[1000] bg-white p-3 rounded-lg shadow-md max-w-sm">
        <p className="font-bold text-sm">
          Pelacakan Driver
        </p>

        <p className="text-xs mt-1 text-gray-700">
          {locationMessage}
        </p>

        {driverLoc && (
          <p className="text-xs mt-1 text-green-700">
            Latitude: {driverLoc.lat.toFixed(6)}
            <br />
            Longitude: {driverLoc.lng.toFixed(6)}
          </p>
        )}

        {lastUpdatedRef.current && (
          <p className="text-[10px] text-gray-500 mt-1">
            Pembaruan terakhir:{' '}
            {new Date(lastUpdatedRef.current).toLocaleTimeString('id-ID')}
          </p>
        )}
      </div>

      {isClient && (
        <MapContainer
          center={start}
          zoom={13}
          style={{
            height: '100%',
            width: '100%',
            zIndex: 0
          }}
        >
          <TileLayer
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          <RoutingMachine
            start={start}
            destinations={destinations}
          />

          <Marker position={start} />

          {destinations.map((d: any, i: number) => (
            <Marker
              key={i}
              position={[d.lat, d.lng]}
            />
          ))}

          {driverLoc && (
            <>
              <Marker
                position={[driverLoc.lat, driverLoc.lng]}
              />

              <FollowDriver driverLoc={driverLoc} />
            </>
          )}
        </MapContainer>
      )}
    </div>
  )
}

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
