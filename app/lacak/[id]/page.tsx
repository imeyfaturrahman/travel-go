'use client'

import { Suspense, useEffect, useState, useRef } from 'react'
import { supabase } from '../../supabase'
import { useParams, useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import { useMap } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import 'leaflet-routing-machine/dist/leaflet-routing-machine.css'

const MapContainer = dynamic(() => import('react-leaflet').then((mod) => mod.MapContainer), { ssr: false })
const TileLayer = dynamic(() => import('react-leaflet').then((mod) => mod.TileLayer), { ssr: false })
const Marker = dynamic(() => import('react-leaflet').then((mod) => mod.Marker), { ssr: false })

interface DriverLocationPayload {
  driver_id?: string | number
  latitude?: number | string
  longitude?: number | string
}

function RoutingMachine({ start, destinations }: { start: any, destinations: any[] }) {
  const map = useMap()
  const routingControlRef = useRef<any>(null)

  useEffect(() => {
    if (!map || !start || !destinations || destinations.length === 0) return

    const L = (window as any).L
    if (!L || !L.Routing) return

    if (routingControlRef.current) {
      map.removeControl(routingControlRef.current)
      routingControlRef.current = null
    }

    const waypoints = [
      L.latLng(start.lat, start.lng),
      ...destinations.map((d: any) => L.latLng(d.lat, d.lng))
    ]

    routingControlRef.current = L.Routing.control({
      waypoints: waypoints,
      routeWhileDragging: false,
      addWaypoints: false,
      createMarker: () => false,
      lineOptions: { styles: [{ color: '#3b82f6', weight: 5 }] }
    }).addTo(map)

    return () => {
      if (routingControlRef.current && map) {
        map.removeControl(routingControlRef.current)
        routingControlRef.current = null
      }
    }
  }, [map, start, destinations])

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

  useEffect(() => {
    setIsClient(true)

    if (!bookingId) {
      setLoading(false)
      return
    }

    // 1. Ambil detail booking
    const fetchBooking = async () => {
      const { data } = await supabase.from('bookings').select('*').eq('id', bookingId).single()
      if (data) setBooking(data)
      setLoading(false)
    }
    fetchBooking()

    // 2. Listener Lokasi Driver
    const channel = supabase.channel(`lacak-${bookingId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'driver_locations' }, (payload) => {
        const newLoc = payload.new as DriverLocationPayload | null
        if (newLoc && booking && newLoc.driver_id === booking.driver_id) {
          const lat = Number(newLoc.latitude)
          const lng = Number(newLoc.longitude)
          if (!Number.isNaN(lat) && !Number.isNaN(lng)) {
            setDriverLoc({ lat, lng })
          }
        }
      })
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [bookingId, booking])

  // 3. Muat Library Leaflet Routing Machine secara dinamis setelah client siap
  useEffect(() => {
    if (isClient && typeof window !== 'undefined') {
      const L = require('leaflet')
      ;(window as any).L = L
      require('leaflet-routing-machine')
    }
  }, [isClient])

  if (loading) return <div className="p-10 text-center">Memuat peta...</div>
  if (!booking) return <div className="p-10 text-center">Pesanan tidak ditemukan.</div>

  const start = {
    lat: booking.lokasi_jemput_lat || -6.200000,
    lng: booking.lokasi_jemput_lng || 106.816666
  }
  const destinations = booking.tujuan_coords || []

  return (
    <div className="h-screen w-full relative">
      <button
        onClick={() => router.back()}
        className="absolute top-4 left-4 z-50 bg-white px-4 py-2 rounded-lg shadow-md font-bold"
      >
        ← Kembali
      </button>

      {isClient && (
        <MapContainer center={start} zoom={10} style={{ height: '100%', width: '100%', zIndex: 0 }}>
          <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />

          {/* Rute Perjalanan */}
          <RoutingMachine start={start} destinations={destinations} />

          {/* Marker Lokasi Jemput */}
          <Marker position={start} />

          {/* Marker Tujuan */}
          {destinations.map((d: any, i: number) => (
            <Marker key={i} position={d} />
          ))}

          {/* Marker Posisi Driver (Real-time) */}
          {driverLoc && <Marker position={driverLoc} />}
        </MapContainer>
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