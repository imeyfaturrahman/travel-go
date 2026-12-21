'use client'

import {
  Suspense,
  useEffect,
  useState,
  useRef,
  type FormEvent,
  type ChangeEvent
} from 'react'
import { supabase } from '../../supabase'
import { useRouter, useParams } from 'next/navigation'

type MapType = 'pickup' | 'destination'

type DestinationPoint = {
  urutan: number
  lat: number | null
  lng: number | null
  nama: string
}

type PlaceSuggestion = {
  place_id: string | number
  display_name: string
  lat: string
  lon: string
  name?: string
}

function formatShortPlaceName(item: PlaceSuggestion): string {
  const parts = (item.display_name || '')
    .split(',')
    .map(p => p.trim())
    .filter(Boolean)

  if (item.name && parts.length > 0 && parts[0].toLowerCase() !== item.name.toLowerCase()) {
    return `${item.name}, ${parts.slice(0, 2).join(', ')}`
  }
  return parts.slice(0, 3).join(', ') || item.display_name
}

function buildTripSummaryFromPoints(points: DestinationPoint[]): string {
  const names = points
    .map(p => {
      const cleaned = (p.nama || '').trim()
      if (!cleaned || /^tujuan\s+\d+$/i.test(cleaned)) return null
      return cleaned
    })
    .filter((n): n is string => Boolean(n))

  if (names.length === 0) return ''
  if (names.length === 1) return names[0]
  return `${names[0]} & ${names.slice(1).join(', ')}`
}

async function searchPlacesNominatim(query: string): Promise<PlaceSuggestion[]> {
  const trimmed = query.trim()
  if (trimmed.length < 2) return []

  try {
    const params = new URLSearchParams({
      format: 'json',
      q: trimmed,
      limit: '6',
      addressdetails: '1'
    })
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?${params.toString()}`,
      { headers: { 'Accept-Language': 'id' } }
    )
    if (!res.ok) return []
    const data = await res.json()
    return Array.isArray(data) ? data : []
  } catch {
    return []
  }
}

function FormBookingContent() {
  const params = useParams()
  const driverId = params.id as string
  const router = useRouter()

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [pesan, setPesan] = useState('')

  const [driver, setDriver] = useState<any>(null)
  const [driverCurrency, setDriverCurrency] = useState('IDR')
  const [customer, setCustomer] = useState<any>(null)
  const [cars, setCars] = useState<any[]>([])

  // STATE FORM
  const [selectedCar, setSelectedCar] = useState<any>(null)
  const [tanggalMulai, setTanggalMulai] = useState('')
  const [jamJemput, setJamJemput] = useState('')
  const [tujuan, setTujuan] = useState('')
  const [tujuanManualEdited, setTujuanManualEdited] = useState(false)
  const [lokasiTeks, setLokasiTeks] = useState('')
  const [lokasiManualEdited, setLokasiManualEdited] = useState(false)

  // KOORDINAT PENJEMPUTAN
  const [pickupLatitude, setPickupLatitude] = useState<number | null>(null)
  const [pickupLongitude, setPickupLongitude] = useState<number | null>(null)

  // MULTI TITIK TUJUAN
  const [destinationPoints, setDestinationPoints] = useState<DestinationPoint[]>([
    { urutan: 1, lat: null, lng: null, nama: 'Tujuan 1' }
  ])

  // STATE PETA & PENCARIAN LOKASI
  const [showPickupMap, setShowPickupMap] = useState(false)
  const [mapType, setMapType] = useState<MapType>('pickup')
  const [mapTargetIndex, setMapTargetIndex] = useState(0)
  const [mapLoading, setMapLoading] = useState(false)
  const [mapDraftLatitude, setMapDraftLatitude] = useState<number | null>(null)
  const [mapDraftLongitude, setMapDraftLongitude] = useState<number | null>(null)
  const [mapDraftPlaceName, setMapDraftPlaceName] = useState('')

  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<PlaceSuggestion[]>([])
  const [searchLoading, setSearchLoading] = useState(false)
  const [showSearchDropdown, setShowSearchDropdown] = useState(false)

  const mapContainerRef = useRef<HTMLDivElement | null>(null)
  const leafletMapRef = useRef<any>(null)
  const leafletMarkerRef = useRef<any>(null)
  const leafletIconRef = useRef<any>(null)
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // STATE DURASI
  const [paketDurasi, setPaketDurasi] = useState('8')
  const [jumlahHari, setJumlahHari] = useState('1')

  // STATE TANGGAL SELESAI
  const [tanggalSelesai, setTanggalSelesai] = useState('')
  const [jamSelesai, setJamSelesai] = useState('')

  // BATAS TANGGAL
  const [minDate, setMinDate] = useState('')
  const [minTime, setMinTime] = useState('')

  // JADWAL DRIVER
  const [driverBookings, setDriverBookings] = useState<any[]>([])

  // PEMBAYARAN DP
  const [metodePembayaran, setMetodePembayaran] = useState<'full' | 'dp'>('full')
  const [persenDp, setPersenDp] = useState('30')

  // =====================================================
  // HELPER TANGGAL LOKAL
  // =====================================================

  const getLocalDateString = (date: Date = new Date()) => {
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }

  const parseLocalDateTime = (date: string, time: string) => {
    if (!date) return null

    const [year, month, day] = date.split('-').map(Number)
    const [hour, minute] = (time || '08:00').split(':').map(Number)

    if (
      !year || !month || !day ||
      Number.isNaN(hour) || Number.isNaN(minute)
    ) return null

    const result = new Date(year, month - 1, day, hour, minute, 0, 0)
    return Number.isNaN(result.getTime()) ? null : result
  }

  // =====================================================
  // VALIDASI TITIK TUJUAN
  // =====================================================

  const allDestinationsValid =
    destinationPoints.length > 0 &&
    destinationPoints.every(point =>
      point.lat !== null &&
      point.lng !== null &&
      Number.isFinite(Number(point.lat)) &&
      Number.isFinite(Number(point.lng)) &&
      Number(point.lat) >= -90 &&
      Number(point.lat) <= 90 &&
      Number(point.lng) >= -180 &&
      Number(point.lng) <= 180
    )

  // =====================================================
  // GPS CUSTOMER
  // =====================================================

  const getCurrentGPS = (): Promise<{ lat: number; lng: number }> => {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('Browser tidak mendukung GPS.'))
        return
      }

      navigator.geolocation.getCurrentPosition(
        position => resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude
        }),
        error => {
          let message = 'Gagal mendapatkan lokasi GPS.'

          if (error.code === error.PERMISSION_DENIED) {
            message = 'Izin lokasi ditolak. Aktifkan izin lokasi pada browser Anda.'
          } else if (error.code === error.POSITION_UNAVAILABLE) {
            message = 'Lokasi GPS tidak tersedia. Pastikan layanan lokasi perangkat aktif.'
          } else if (error.code === error.TIMEOUT) {
            message = 'Pengambilan GPS terlalu lama. Silakan coba kembali.'
          }

          reject(new Error(message))
        },
        {
          enableHighAccuracy: true,
          timeout: 20000,
          maximumAge: 10000
        }
      )
    })
  }

  // =====================================================
  // FORMAT MATA UANG
  // =====================================================

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: driverCurrency,
      minimumFractionDigits: 0
    }).format(amount)
  }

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

  // =====================================================
  // PENCARIAN LOKASI DI DALAM PETA (DEBOUNCED)
  // =====================================================

  const handleSearchQueryChange = (value: string) => {
    setSearchQuery(value)
    setShowSearchDropdown(true)

    if (searchTimerRef.current) clearTimeout(searchTimerRef.current)

    if (value.trim().length < 2) {
      setSearchResults([])
      setSearchLoading(false)
      return
    }

    setSearchLoading(true)
    searchTimerRef.current = setTimeout(async () => {
      const results = await searchPlacesNominatim(value)
      setSearchResults(results)
      setSearchLoading(false)
    }, 350)
  }

  const applyDraftToForm = (
    lat: number,
    lng: number,
    placeName: string,
    type: MapType,
    targetIdx: number
  ) => {
    const fallbackName =
      type === 'pickup'
        ? `Titik jemput dari peta (${lat.toFixed(8)}, ${lng.toFixed(8)})`
        : `Tujuan ${targetIdx + 1}`
    const resolvedName = (placeName || '').trim() || fallbackName

    if (type === 'pickup') {
      setPickupLatitude(lat)
      setPickupLongitude(lng)
      setLokasiTeks(resolvedName)
      setLokasiManualEdited(false)
      setPesan('Titik penjemputan berhasil dipilih dan disimpan.')
    } else {
      setDestinationPoints(previous => {
        const next = previous.map((point, index) =>
          index === targetIdx
            ? {
                ...point,
                lat,
                lng,
                nama: resolvedName
              }
            : point
        )
        if (!tujuanManualEdited || !tujuan.trim()) {
          const summary = buildTripSummaryFromPoints(next)
          if (summary) setTujuan(summary)
        }
        return next
      })
      setPesan(`Titik tujuan ${targetIdx + 1} berhasil dipilih dari peta.`)
    }
  }

  const handleSelectSearchSuggestion = async (suggestion: PlaceSuggestion) => {
    const lat = Number(suggestion.lat)
    const lng = Number(suggestion.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return

    const placeName = formatShortPlaceName(suggestion)
    setSearchQuery(placeName)
    setShowSearchDropdown(false)
    setSearchResults([])
    setMapDraftLatitude(lat)
    setMapDraftLongitude(lng)
    setMapDraftPlaceName(placeName)

    const map = leafletMapRef.current
    if (map) {
      map.setView([lat, lng], 16)
      try {
        const L = (await import('leaflet')).default
        const markerLabel =
          mapType === 'pickup'
            ? 'Lokasi Penjemputan Customer'
            : `Lokasi Tujuan ${mapTargetIndex + 1}`

        if (!leafletMarkerRef.current) {
          const marker = L.marker([lat, lng], {
            icon: leafletIconRef.current,
            draggable: true
          }).addTo(map)
          marker.bindPopup(markerLabel).openPopup()
          marker.on('dragend', () => {
            const position = marker.getLatLng()
            setMapDraftLatitude(position.lat)
            setMapDraftLongitude(position.lng)
          })
          leafletMarkerRef.current = marker
        } else {
          leafletMarkerRef.current.setLatLng([lat, lng])
          leafletMarkerRef.current.bindPopup(markerLabel).openPopup()
        }
      } catch {
        // abaikan jika gagal memperbarui marker langsung
      }
    }

    // Langsung isi otomatis ke form sesuai tipe peta
    applyDraftToForm(lat, lng, placeName, mapType, mapTargetIndex)
  }

  // =====================================================
  // BUKA PETA PENJEMPUTAN
  // =====================================================

  const openPickupMap = async () => {
    setPesan('')
    setMapType('pickup')
    setSearchResults([])
    setShowSearchDropdown(false)
    setMapDraftPlaceName(lokasiTeks)
    setSearchQuery(lokasiTeks)

    try {
      const gps = await getCurrentGPS()
      setMapDraftLatitude(gps.lat)
      setMapDraftLongitude(gps.lng)
      setShowPickupMap(true)
    } catch (error: any) {
      console.error('GPS penjemputan:', error)
      setMapDraftLatitude(pickupLatitude)
      setMapDraftLongitude(pickupLongitude)
      setPesan(error.message || 'GPS tidak berhasil didapatkan. Anda tetap dapat memilih lokasi secara manual.')
      setShowPickupMap(true)
    }
  }

  // =====================================================
  // BUKA PETA TUJUAN
  // =====================================================

  const openDestinationMap = async (index: number) => {
    const point = destinationPoints[index]
    if (!point) return

    setPesan('')
    setMapType('destination')
    setMapTargetIndex(index)
    setSearchResults([])
    setShowSearchDropdown(false)

    const initialName = /^tujuan\s+\d+$/i.test(point.nama.trim()) ? '' : point.nama
    setMapDraftPlaceName(point.nama)
    setSearchQuery(initialName)

    try {
      const gps = await getCurrentGPS()
      setMapDraftLatitude(gps.lat)
      setMapDraftLongitude(gps.lng)
      setShowPickupMap(true)
    } catch (error: any) {
      console.error('GPS tujuan:', error)
      setMapDraftLatitude(point.lat)
      setMapDraftLongitude(point.lng)
      setPesan(error.message || 'GPS tidak berhasil didapatkan. Anda tetap dapat memilih lokasi secara manual.')
      setShowPickupMap(true)
    }
  }

  // =====================================================
  // TAMBAH TITIK TUJUAN
  // =====================================================

  const addDestinationPoint = () => {
    setDestinationPoints(previous => [
      ...previous,
      {
        urutan: previous.length + 1,
        lat: null,
        lng: null,
        nama: `Tujuan ${previous.length + 1}`
      }
    ])
    setPesan('')
  }

  // =====================================================
  // HAPUS TITIK TUJUAN
  // =====================================================

  const removeDestinationPoint = (index: number) => {
    setDestinationPoints(previous => {
      const next = previous
        .filter((_, i) => i !== index)
        .map((point, i) => ({ ...point, urutan: i + 1 }))

      if (!tujuanManualEdited) {
        setTujuan(buildTripSummaryFromPoints(next))
      }
      return next
    })
    setPesan('')
  }

  // =====================================================
  // UBAH NAMA TUJUAN
  // =====================================================

  const updateDestinationName = (index: number, value: string) => {
    setDestinationPoints(previous => {
      const next = previous.map((point, i) =>
        i === index ? { ...point, nama: value } : point
      )
      if (!tujuanManualEdited) {
        setTujuan(buildTripSummaryFromPoints(next))
      }
      return next
    })
  }

  // =====================================================
  // INISIALISASI PETA LEAFLET
  // =====================================================

  useEffect(() => {
    if (!showPickupMap || !mapContainerRef.current) return

    let cancelled = false
    let map: any = null
    let marker: any = null

    const initializeMap = async () => {
      try {
        setMapLoading(true)

        if (!document.querySelector('#travelgo-leaflet-css')) {
          const link = document.createElement('link')
          link.id = 'travelgo-leaflet-css'
          link.rel = 'stylesheet'
          link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'
          document.head.appendChild(link)
        }

        const leafletModule = await import('leaflet')
        const L = leafletModule.default

        if (cancelled || !mapContainerRef.current) return

        const locationIcon = L.icon({
          iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
          iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
          shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
          iconSize: [25, 41],
          iconAnchor: [12, 41],
          popupAnchor: [1, -34],
          shadowSize: [41, 41]
        })

        leafletIconRef.current = locationIcon

        const hasSelectedPoint =
          mapDraftLatitude !== null && mapDraftLongitude !== null

        const initialCenter: [number, number] = hasSelectedPoint
          ? [mapDraftLatitude!, mapDraftLongitude!]
          : [-2.5, 118]

        map = L.map(mapContainerRef.current, {
          center: initialCenter,
          zoom: hasSelectedPoint ? 16 : 5
        })

        leafletMapRef.current = map

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors',
          maxZoom: 19
        }).addTo(map)

        const markerLabel = mapType === 'pickup'
          ? 'Lokasi Penjemputan Customer'
          : `Lokasi Tujuan ${mapTargetIndex + 1}`

        const updateMarker = (lat: number, lng: number) => {
          if (!map) return

          setMapDraftLatitude(lat)
          setMapDraftLongitude(lng)

          if (!marker) {
            marker = L.marker([lat, lng], {
              icon: locationIcon,
              draggable: true
            }).addTo(map)

            marker.bindPopup(markerLabel).openPopup()

            marker.on('dragend', () => {
              const position = marker.getLatLng()
              setMapDraftLatitude(position.lat)
              setMapDraftLongitude(position.lng)
            })

            leafletMarkerRef.current = marker
          } else {
            marker.setLatLng([lat, lng])
          }
        }

        if (hasSelectedPoint) {
          updateMarker(mapDraftLatitude!, mapDraftLongitude!)
        }

        map.on('click', (event: any) => {
          updateMarker(event.latlng.lat, event.latlng.lng)
        })

        requestAnimationFrame(() => {
          if (!cancelled && map) map.invalidateSize()
        })

        setMapLoading(false)
      } catch (error) {
        console.error('Gagal memuat peta:', error)
        setMapLoading(false)
        setPesan('Peta gagal dimuat. Periksa koneksi internet dan coba kembali.')
      }
    }

    initializeMap()

    return () => {
      cancelled = true
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
      if (map) map.remove()
      leafletMapRef.current = null
      leafletMarkerRef.current = null
    }
  }, [showPickupMap, mapType, mapTargetIndex])

  // =====================================================
  // KONFIRMASI TITIK PETA
  // =====================================================

  const confirmMapLocation = () => {
    if (mapDraftLatitude === null || mapDraftLongitude === null) {
      alert('Silakan ketuk peta terlebih dahulu untuk menentukan titik lokasi.')
      return
    }

    if (
      !Number.isFinite(mapDraftLatitude) ||
      !Number.isFinite(mapDraftLongitude) ||
      mapDraftLatitude < -90 ||
      mapDraftLatitude > 90 ||
      mapDraftLongitude < -180 ||
      mapDraftLongitude > 180
    ) {
      alert('Koordinat lokasi tidak valid.')
      return
    }

    if (mapType === 'pickup') {
      const resolvedName =
        (mapDraftPlaceName || searchQuery || '').trim() ||
        (lokasiTeks.trim()
          ? lokasiTeks
          : `Titik jemput dari peta (${mapDraftLatitude.toFixed(8)}, ${mapDraftLongitude.toFixed(8)})`)

      setPickupLatitude(mapDraftLatitude)
      setPickupLongitude(mapDraftLongitude)
      setLokasiTeks(resolvedName)
      setLokasiManualEdited(false)
      setPesan('Titik penjemputan berhasil dipilih dan disimpan.')
    } else {
      const resolvedName = (mapDraftPlaceName || searchQuery || '').trim()

      setDestinationPoints(previous => {
        const next = previous.map((point, index) =>
          index === mapTargetIndex
            ? {
                ...point,
                lat: mapDraftLatitude,
                lng: mapDraftLongitude,
                nama: resolvedName || point.nama
              }
            : point
        )
        if (!tujuanManualEdited || !tujuan.trim()) {
          const summary = buildTripSummaryFromPoints(next)
          if (summary) setTujuan(summary)
        }
        return next
      })

      setPesan(`Titik tujuan ${mapTargetIndex + 1} berhasil dipilih dari peta.`)
    }

    setShowPickupMap(false)
  }

  const handleLokasiChange = (value: string) => {
    setLokasiTeks(value)
    setLokasiManualEdited(true)
    setPesan('')
  }

  const handleTujuanChange = (value: string) => {
    setTujuan(value)
    setTujuanManualEdited(true)
    setPesan('')
  }

  // =====================================================
  // HITUNG WAKTU BOOKING LAMA
  // =====================================================

  const getBookingStart = (booking: any): Date => {
    return parseLocalDateTime(
      booking.tanggal_mulai,
      booking.jam_jemput || '08:00'
    ) || new Date(NaN)
  }

  const getBookingEnd = (booking: any): Date => {
    const start = getBookingStart(booking)

    if (booking.tanggal_selesai && booking.jam_selesai) {
      const end = parseLocalDateTime(
        booking.tanggal_selesai,
        booking.jam_selesai
      )

      if (end && end > start) return end
    }

    const totalJam = Number(booking.total_jam) || 8

    return new Date(start.getTime() + totalJam * 60 * 60 * 1000)
  }

  // =====================================================
  // CEK TANGGAL SUDAH DIPAKAI BOOKING ATAU BELUM
  // TANGGAL MULAI DAN TANGGAL SELESAI SAMA-SAMA DIBLOKIR
  // =====================================================

  const isDateBooked = (dateString: string) => {
    return driverBookings.some(booking => {
      const startDate = booking.tanggal_mulai
      let endDate = booking.tanggal_selesai

      if (!startDate) return false

      if (!endDate) {
        const start = getBookingStart(booking)
        const end = getBookingEnd(booking)
        if (Number.isNaN(end.getTime())) return false
        endDate = getLocalDateString(end)
      }

      // Termasuk tanggal mulai dan tanggal selesai.
      return dateString >= startDate && dateString <= endDate
    })
  }

  // =====================================================
  // DAFTAR TANGGAL TERSEDIA
  // TANGGAL BOOKING TIDAK DIMASUKKAN KE PILIHAN
  // =====================================================

  const availableDates: string[] = []

  if (minDate) {
    const startDate = new Date(`${minDate}T00:00:00`)

    // Menyediakan pilihan tanggal sampai 365 hari ke depan.
    for (let i = 0; i <= 365; i++) {
      const candidate = new Date(startDate)
      candidate.setDate(startDate.getDate() + i)

      const dateString = getLocalDateString(candidate)

      if (!isDateBooked(dateString)) {
        availableDates.push(dateString)
      }
    }
  }

  const formatDateOption = (dateString: string) => {
    const date = new Date(`${dateString}T00:00:00`)

    return date.toLocaleDateString('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    })
  }

  // =====================================================
  // AMBIL DATA DRIVER DAN CUSTOMER
  // =====================================================

  useEffect(() => {
    const fetchData = async () => {
      try {
        const {
          data: { session },
          error: sessionError
        } = await supabase.auth.getSession()

        if (sessionError) console.error('Gagal mengambil sesi:', sessionError)

        if (!session) {
          router.push('/login')
          return
        }

        setCustomer(session.user)

        const { data: driverData, error: driverError } = await supabase
          .from('driver_profiles')
          .select('*')
          .eq('id', driverId)
          .single()

        if (driverError) console.error('Gagal mengambil data driver:', driverError)

        setDriver(driverData)
        setDriverCurrency(driverData?.mata_uang || 'IDR')

        const { data: carsData, error: carsError } = await supabase
          .from('driver_cars')
          .select('*')
          .eq('driver_id', driverId)

        if (carsError) console.error('Gagal mengambil mobil:', carsError)

        if (carsData) {
          setCars(carsData)
          if (carsData.length > 0) setSelectedCar(carsData[0])
        }

        const todayString = getLocalDateString()

        const { data: bookingsData, error: bookingsError } = await supabase
          .from('bookings')
          .select('*')
          .eq('driver_id', driverId)
          .in('status', ['pending', 'diterima'])
          .gte('tanggal_selesai', todayString)

        if (bookingsError) {
          console.error('Gagal mengambil jadwal driver:', bookingsError)
        }

        setDriverBookings(bookingsData || [])
      } catch (error) {
        console.error('Kesalahan memuat form:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [driverId, router])

  // =====================================================
  // TANGGAL MINIMUM DAN JAM MINIMUM HARI INI
  // =====================================================

  useEffect(() => {
    setMinDate(getLocalDateString())
  }, [])

  useEffect(() => {
    if (!tanggalMulai) {
      setMinTime('')
      return
    }

    const todayString = getLocalDateString()

    if (tanggalMulai === todayString) {
      const now = new Date()
      setMinTime(
        `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
      )
    } else {
      // Jam untuk tanggal lain tidak dibatasi oleh jam hari ini.
      // Benturan booking diperiksa melalui checkAvailability().
      setMinTime('')
    }
  }, [tanggalMulai])

  // =====================================================
  // OTOMATISASI TANGGAL DAN JAM SELESAI
  // =====================================================

  useEffect(() => {
    if (!tanggalMulai || !jamJemput) {
      setTanggalSelesai('')
      setJamSelesai('')
      return
    }

    const totalDurasiJam =
      paketDurasi === '8'
        ? 8
        : paketDurasi === '12'
          ? 12
          : 24 * parseInt(jumlahHari || '1')

    const start = parseLocalDateTime(tanggalMulai, jamJemput)

    if (!start) {
      setTanggalSelesai('')
      setJamSelesai('')
      return
    }

    const dateSelesai = new Date(
      start.getTime() + totalDurasiJam * 60 * 60 * 1000
    )

    setTanggalSelesai(getLocalDateString(dateSelesai))

    setJamSelesai(
      `${String(dateSelesai.getHours()).padStart(2, '0')}:${String(dateSelesai.getMinutes()).padStart(2, '0')}`
    )
  }, [tanggalMulai, jamJemput, paketDurasi, jumlahHari])

  // =====================================================
  // VALIDASI JAM PENJEMPUTAN
  // =====================================================

  const handleJamChange = (e: ChangeEvent<HTMLInputElement>) => {
    const waktuDipilih = e.target.value

    if (
      tanggalMulai === getLocalDateString() &&
      minTime &&
      waktuDipilih < minTime
    ) {
      alert(`Jam penjemputan minimal adalah ${minTime} pada hari ini.`)
      setJamJemput('')
      return
    }

    setJamJemput(waktuDipilih)
    setPesan('')
  }

  // =====================================================
  // CEK KETERSEDIAAN RENTANG BOOKING
  // =====================================================

  const checkAvailability = () => {
    if (!tanggalMulai || !jamJemput || !tanggalSelesai || !jamSelesai) {
      return true
    }

    const startBooking = parseLocalDateTime(tanggalMulai, jamJemput)
    const endBooking = parseLocalDateTime(tanggalSelesai, jamSelesai)

    if (
      !startBooking ||
      !endBooking ||
      endBooking <= startBooking
    ) {
      return false
    }

    // Tanggal mulai yang sudah terpakai tidak boleh dipilih.
    if (isDateBooked(tanggalMulai)) return false

    const newBookingCooldownEnd = new Date(
      endBooking.getTime() + 8 * 60 * 60 * 1000
    )

    for (const booking of driverBookings) {
      const existingStart = getBookingStart(booking)
      const existingEnd = getBookingEnd(booking)

      if (
        Number.isNaN(existingStart.getTime()) ||
        Number.isNaN(existingEnd.getTime())
      ) continue

      const existingCooldownEnd = new Date(
        existingEnd.getTime() + 8 * 60 * 60 * 1000
      )

      // Booking baru tidak boleh masuk ke jadwal lama
      // atau masa jeda 8 jam setelah booking lama.
      // Jeda booking baru juga harus selesai sebelum jadwal berikutnya.
      const bentrok =
        startBooking < existingCooldownEnd &&
        newBookingCooldownEnd > existingStart

      if (bentrok) return false
    }

    return true
  }

  // =====================================================
  // HITUNG HARGA
  // =====================================================

  const calculateTotal = () => {
    if (!selectedCar) return 0

    let total = 0

    if (paketDurasi === '8') {
      total = selectedCar.harga_paket_8jam || 0
    } else if (paketDurasi === '12') {
      total = selectedCar.harga_paket_12jam || 0
    } else if (paketDurasi === 'harian') {
      total =
        (selectedCar.harga_paket_harian || 0) *
        parseInt(jumlahHari || '1')
    }

    return total
  }

  const calculateDpAmount = () => {
    return (calculateTotal() * parseInt(persenDp)) / 100
  }

  const calculateRemaining = () => {
    return calculateTotal() - calculateDpAmount()
  }

  // =====================================================
  // SIMPAN BOOKING
  // =====================================================

  const handleBooking = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    if (!customer?.id) {
      return alert('Sesi Customer tidak ditemukan. Silakan login ulang.')
    }

    if (!selectedCar) return alert('Pilih mobil terlebih dahulu.')

    if (pickupLatitude === null || pickupLongitude === null) {
      return alert('Tentukan titik lokasi penjemputan melalui peta terlebih dahulu.')
    }

    if (
      !Number.isFinite(pickupLatitude) ||
      !Number.isFinite(pickupLongitude) ||
      pickupLatitude < -90 ||
      pickupLatitude > 90 ||
      pickupLongitude < -180 ||
      pickupLongitude > 180
    ) {
      return alert('Koordinat penjemputan tidak valid.')
    }

    if (!tujuan.trim()) {
      return alert('Isi keterangan tujuan perjalanan terlebih dahulu.')
    }

    if (destinationPoints.length === 0) {
      return alert('Tambahkan minimal satu titik tujuan perjalanan.')
    }

    const invalidDestination = destinationPoints.find(point =>
      point.lat === null ||
      point.lng === null ||
      !Number.isFinite(Number(point.lat)) ||
      !Number.isFinite(Number(point.lng)) ||
      Number(point.lat) < -90 ||
      Number(point.lat) > 90 ||
      Number(point.lng) < -180 ||
      Number(point.lng) > 180
    )

    if (invalidDestination) {
      return alert(
        `Titik tujuan nomor ${invalidDestination.urutan} belum dipilih melalui peta atau koordinatnya tidak valid.`
      )
    }

    if (!tanggalMulai || !jamJemput || !tanggalSelesai || !jamSelesai) {
      return alert('Lengkapi tanggal dan jam penjemputan terlebih dahulu.')
    }

    // Validasi ulang tanggal mulai dan benturan sebelum insert.
    if (isDateBooked(tanggalMulai)) {
      return alert(
        'Tanggal yang dipilih sudah memiliki booking. Silakan pilih tanggal lain.'
      )
    }

    if (!checkAvailability()) {
      return alert(
        'Maaf, jadwal driver bentrok atau masih dalam masa jeda 8 jam. Silakan pilih tanggal atau jam lainnya.'
      )
    }

    setSaving(true)
    setPesan('Sedang menyimpan booking...')

    try {
      const totalHarga = calculateTotal()

      const dpAmount =
        metodePembayaran === 'dp'
          ? calculateDpAmount()
          : totalHarga

      const remainingAmount =
        metodePembayaran === 'dp'
          ? calculateRemaining()
          : 0

      const totalJam =
        paketDurasi === 'harian'
          ? 24 * parseInt(jumlahHari || '1')
          : parseInt(paketDurasi)

      const tujuanCoords = destinationPoints.map((point, index) => ({
        urutan: index + 1,
        lat: Number(point.lat),
        lng: Number(point.lng),
        nama: point.nama.trim() || `Tujuan ${index + 1}`
      }))

      const lokasiJemputFinal =
        lokasiTeks.trim() ||
        `Titik jemput dari peta (${pickupLatitude}, ${pickupLongitude})`

      const { data, error } = await supabase
        .from('bookings')
        .insert({
          customer_id: customer.id,
          driver_id: driverId,
          car_id: selectedCar.id,

          tanggal_mulai: tanggalMulai,
          jam_jemput: jamJemput,
          tanggal_selesai: tanggalSelesai,
          jam_selesai: jamSelesai,

          tujuan,
          tujuan_coords: tujuanCoords,

          lokasi_jemput: lokasiJemputFinal,
          lokasi_jemput_lat: pickupLatitude,
          lokasi_jemput_lng: pickupLongitude,

          durasi_hari:
            paketDurasi === 'harian'
              ? parseInt(jumlahHari)
              : 1,

          total_jam: totalJam,
          total_harga: totalHarga,
          dp_amount: dpAmount,
          remaining_amount: remainingAmount,
          admin_fee: getAdminFee(),
          payment_status: 'unpaid',
          status: 'pending'
        })
        .select()
        .single()

      if (error) {
        console.error('Gagal menyimpan booking:', error)
        setPesan(`Gagal booking: ${error.message}`)
        setSaving(false)
        return
      }

      const savedPickup =
        data.lokasi_jemput_lat !== null &&
        data.lokasi_jemput_lat !== undefined &&
        data.lokasi_jemput_lng !== null &&
        data.lokasi_jemput_lng !== undefined

      let savedDestinations = false

      if (Array.isArray(data.tujuan_coords)) {
        savedDestinations =
          data.tujuan_coords.length === destinationPoints.length &&
          data.tujuan_coords.every((point: any, index: number) =>
            Number(point.urutan) === index + 1 &&
            Number.isFinite(Number(point.lat)) &&
            Number.isFinite(Number(point.lng))
          )
      }

      if (!savedPickup || !savedDestinations) {
        setPesan(
          'Booking tersimpan, tetapi koordinat jemput atau salah satu tujuan tidak terbaca. Hubungi admin sebelum pembayaran.'
        )
        setSaving(false)
        return
      }

      setPesan(
        `Booking berhasil! ${tujuanCoords.length} titik tujuan dan koordinat penjemputan sudah tersimpan. Mengarahkan ke pembayaran...`
      )

      setTimeout(() => {
        router.push(`/bayar/${data.id}`)
      }, 1000)

    } catch (error: any) {
      console.error('Kesalahan booking:', error)
      setPesan(`Terjadi kesalahan: ${error.message || 'Gagal menyimpan booking.'}`)
      setSaving(false)
    }
  }

  // =====================================================
  // LOADING
  // =====================================================

  if (loading) {
    return <div className="p-10 text-center">Memuat form...</div>
  }

  if (!driver) {
    return <div className="p-10 text-center">Driver tidak ditemukan.</div>
  }

  // =====================================================
  // TAMPILAN FORM
  // =====================================================

  return (
    <div className="min-h-screen bg-gray-50 p-6 md:p-10 text-black">
      <div className="max-w-2xl mx-auto bg-white p-6 md:p-8 rounded-2xl shadow-sm border border-gray-100">

        <h1 className="text-2xl font-bold mb-6 border-b pb-4">
          Form Booking Travel
        </h1>

        <form onSubmit={handleBooking} className="flex flex-col gap-5">

          {/* INFORMASI DRIVER */}
          <div className="bg-blue-50 p-4 rounded-xl flex items-center gap-4">
            <div className="w-12 h-12 rounded-full bg-white overflow-hidden shadow-sm">
              {driver.avatar_url ? (
                <img src={driver.avatar_url} alt="Foto Driver" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-xl">👤</div>
              )}
            </div>

            <div>
              <p className="text-xs text-gray-500">Driver:</p>
              <p className="font-bold text-blue-800">{driver.nama_lengkap}</p>
            </div>
          </div>

          {/* PILIH MOBIL */}
          <div>
            <label className="block text-sm font-bold mb-2">1. Pilih Mobil</label>

            {cars.length === 0 ? (
              <p className="text-red-500 text-sm">
                Maaf, driver ini belum mendaftarkan mobilnya.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {cars.map(car => {
                  const isDriverBooked = driverBookings.length > 0

                  return (
                    <div
                      key={car.id}
                      onClick={() => setSelectedCar(car)}
                      className={`border p-3 rounded-xl cursor-pointer transition flex flex-col ${
                        selectedCar?.id === car.id
                          ? 'border-blue-500 bg-blue-50 ring-1 ring-blue-500'
                          : 'hover:border-blue-300 bg-white'
                      }`}
                    >
                      <div className="w-full h-32 bg-gray-100 rounded-lg overflow-hidden mb-2 relative">
                        {car.foto_url ? (
                          <img src={car.foto_url} alt={car.nama_mobil} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-4xl text-gray-300">🚗</div>
                        )}

                        {isDriverBooked && (
                          <div className="absolute top-2 right-2 bg-red-500 text-white text-[10px] font-bold px-2 py-1 rounded">
                            Ada Jadwal
                          </div>
                        )}
                      </div>

                      <h3 className="font-bold text-sm truncate">{car.nama_mobil}</h3>

                      <p className="text-xs text-gray-500 mt-1">
                        👥 {car.kapasitas_seat} Kursi | 🧳 {car.kapasitas_bagasi}
                      </p>

                      <div className="mt-2 bg-gray-50 p-2 rounded text-[11px] text-gray-600 border border-gray-100 flex-grow">
                        <strong>Fasilitas:</strong> {car.fasilitas || '-'}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* INFORMASI JADWAL */}
          {driverBookings.length > 0 && (
            <div className="bg-blue-50 border border-blue-200 p-3 rounded-xl text-blue-800 text-xs">
              <p className="font-bold mb-1">Informasi Ketersediaan Driver</p>
              <p>
                Tanggal mulai dan tanggal selesai dari booking yang sudah ada
                tidak dapat dipilih. Tanggal kosong tetap tersedia. Sistem juga
                memeriksa benturan jam dan menerapkan jeda 8 jam setelah perjalanan.
              </p>
            </div>
          )}

          {/* TANGGAL DAN JAM */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold mb-2">
                2. Tanggal Mulai
              </label>

              <select
                value={tanggalMulai}
                onChange={e => {
                  setTanggalMulai(e.target.value)
                  setJamJemput('')
                  setPesan('')
                }}
                required
                className="w-full border p-3 rounded-xl focus:ring-2 focus:ring-blue-200 outline-none bg-white"
              >
                <option value="">-- Pilih Tanggal Tersedia --</option>

                {availableDates.map(date => (
                  <option key={date} value={date}>
                    {formatDateOption(date)}
                  </option>
                ))}
              </select>

              {availableDates.length === 0 && (
                <p className="text-xs text-red-600 mt-2">
                  Tidak ada tanggal tersedia dalam periode pilihan.
                </p>
              )}

              <p className="text-xs text-gray-500 mt-2">
                Tanggal yang sudah memiliki booking, termasuk tanggal selesai,
                otomatis tidak ditampilkan.
              </p>
            </div>

            <div>
              <label className="block text-sm font-bold mb-2">
                3. Jam Penjemputan
              </label>

              <input
                type="time"
                value={jamJemput}
                min={tanggalMulai === getLocalDateString() ? minTime || undefined : undefined}
                onChange={handleJamChange}
                required
                disabled={!tanggalMulai}
                className="w-full border p-3 rounded-xl focus:ring-2 focus:ring-blue-200 outline-none disabled:bg-gray-100"
              />
            </div>
          </div>

          {/* LOKASI PENJEMPUTAN */}
          <div>
            <label className="block text-sm font-bold mb-2">
              4. Lokasi Penjemputan
            </label>

            <textarea
              value={lokasiTeks}
              onChange={e => handleLokasiChange(e.target.value)}
              placeholder="Opsional: ketik alamat atau keterangan tambahan lokasi penjemputan"
              className="w-full border p-3 rounded-xl focus:ring-2 focus:ring-blue-200 outline-none h-20"
            />

            <p className="text-xs text-gray-500 mt-1">
              Alamat teks bersifat opsional. Anda cukup memilih titik penjemputan
              melalui peta. Anda juga dapat menambahkan alamat atau keterangan
              agar Driver lebih mudah menemukan lokasi.
            </p>

            <button
              type="button"
              onClick={openPickupMap}
              disabled={saving}
              className="w-full mt-3 bg-blue-600 text-white py-3 rounded-xl font-bold hover:bg-blue-700 disabled:bg-gray-400"
            >
              📍 Pilih Titik Jemput di Peta (GPS Otomatis)
            </button>

            {pickupLatitude !== null && pickupLongitude !== null && (
              <div className="mt-3 bg-green-50 border border-green-200 rounded-xl p-3">
                <p className="text-sm font-bold text-green-700">
                  ✓ Titik penjemputan berhasil dipilih dan tersimpan
                </p>

                <div className="text-xs text-gray-700 mt-2">
                  Latitude: {pickupLatitude.toFixed(8)}
                  <br />
                  Longitude: {pickupLongitude.toFixed(8)}
                </div>

                <button
                  type="button"
                  onClick={openPickupMap}
                  disabled={saving}
                  className="text-xs text-blue-700 font-bold underline mt-2"
                >
                  Ubah titik lokasi
                </button>
              </div>
            )}

            {pickupLatitude === null && pickupLongitude === null && (
              <p className="text-xs text-orange-600 mt-2">
                ⚠️ Titik jemput belum dipilih. Peta akan diarahkan ke GPS Customer,
                lalu pilih titik jemput secara manual.
              </p>
            )}
          </div>

          {/* MULTI TUJUAN */}
          <div>
            <label className="block text-sm font-bold mb-2">
              5. Tujuan Perjalanan
            </label>

            <input
              type="text"
              value={tujuan}
              onChange={e => handleTujuanChange(e.target.value)}
              required
              placeholder="Contoh: Wisata Bali - Ubud - Kintamani"
              className="w-full border p-3 rounded-xl focus:ring-2 focus:ring-blue-200 outline-none"
            />

            <p className="text-xs text-gray-500 mt-1">
              Masukkan keterangan umum perjalanan, kemudian tambahkan titik-titik
              tujuan di bawah ini.
            </p>

            <div className="mt-4 flex items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-sm">Daftar Titik Tujuan</h3>
                <p className="text-xs text-gray-500">
                  Driver akan mengikuti urutan titik ini.
                </p>
              </div>

              <button
                type="button"
                onClick={addDestinationPoint}
                disabled={saving}
                className="bg-green-600 text-white px-4 py-2 rounded-lg text-sm font-bold hover:bg-green-700 disabled:bg-gray-400"
              >
                + Tambah Tujuan
              </button>
            </div>

            <div className="flex flex-col gap-3 mt-3">
              {destinationPoints.map((point, index) => (
                <div key={index} className="border border-gray-200 rounded-xl p-3 bg-gray-50">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-full bg-green-600 text-white flex items-center justify-center font-bold text-sm">
                        {index + 1}
                      </div>
                      <span className="font-bold text-sm">
                        Titik Tujuan {index + 1}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => removeDestinationPoint(index)}
                      disabled={saving || destinationPoints.length === 1}
                      className="text-xs font-bold text-red-600 border border-red-200 bg-white px-3 py-2 rounded-lg hover:bg-red-50 disabled:opacity-50"
                    >
                      Hapus
                    </button>
                  </div>

                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    Nama atau keterangan lokasi
                  </label>

                  <input
                    type="text"
                    value={point.nama}
                    onChange={e => updateDestinationName(index, e.target.value)}
                    placeholder={`Nama tujuan ${index + 1}`}
                    disabled={saving}
                    className="w-full border p-3 rounded-lg bg-white text-sm outline-none focus:ring-2 focus:ring-green-200"
                  />

                  <button
                    type="button"
                    onClick={() => openDestinationMap(index)}
                    disabled={saving}
                    className="w-full mt-3 bg-green-600 text-white py-3 rounded-xl font-bold hover:bg-green-700 disabled:bg-gray-400"
                  >
                    📍 {point.lat !== null && point.lng !== null
                      ? `Ubah Titik Tujuan ${index + 1} di Peta (GPS)`
                      : `Pilih Titik Tujuan ${index + 1} di Peta (GPS)`}
                  </button>

                  {point.lat !== null && point.lng !== null ? (
                    <div className="mt-3 bg-green-50 border border-green-200 rounded-lg p-3">
                      <p className="text-xs font-bold text-green-700">
                        ✓ Koordinat tujuan {index + 1} berhasil dipilih
                      </p>

                      <div className="text-xs text-gray-700 mt-2">
                        Latitude: {point.lat.toFixed(8)}
                        <br />
                        Longitude: {point.lng.toFixed(8)}
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-orange-600 mt-2">
                      ⚠️ Titik tujuan ini belum dipilih. Peta akan diarahkan ke
                      GPS Customer, lalu pilih titik tujuan secara manual.
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div className={`mt-3 p-3 rounded-xl border text-xs ${
              allDestinationsValid
                ? 'bg-green-50 border-green-200 text-green-700'
                : 'bg-orange-50 border-orange-200 text-orange-700'
            }`}>
              {allDestinationsValid
                ? `✓ Semua ${destinationPoints.length} titik tujuan sudah memiliki koordinat.`
                : `⚠️ ${destinationPoints.filter(point => point.lat === null || point.lng === null).length} titik tujuan belum dipilih di peta.`}
            </div>
          </div>

          {/* MODAL PETA + PENCARIAN LOKASI */}
          {showPickupMap && (
            <div className="fixed inset-0 z-[9999] bg-black/60 flex items-center justify-center p-3 md:p-6">
              <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl overflow-hidden">
                <div className="p-4 border-b flex items-center justify-between">
                  <div>
                    <h2 className="font-bold text-lg">
                      {mapType === 'pickup'
                        ? 'Pilih Titik Penjemputan'
                        : `Pilih Titik Tujuan ${mapTargetIndex + 1}`}
                    </h2>

                    <p className="text-xs text-gray-500 mt-1">
                      Ketik nama lokasi untuk memilih otomatis, atau ketuk peta
                      dan geser pin untuk memilih titik yang tepat.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowPickupMap(false)}
                    className="text-gray-500 text-2xl font-bold px-2"
                  >
                    ×
                  </button>
                </div>

                <div className="p-3">
                  <div className="bg-blue-50 text-blue-800 p-3 rounded-lg text-xs mb-3">
                    📍 {mapType === 'pickup'
                      ? 'Pilih lokasi rumah, hotel, bandara, terminal, atau titik penjemputan.'
                      : `Pilih lokasi untuk titik tujuan nomor ${mapTargetIndex + 1}.`}
                    {' '}GPS hanya digunakan untuk mengarahkan peta ke lokasi Customer.
                    Titik yang disimpan adalah lokasi yang dipilih secara manual.
                  </div>

                  {/* KOLOM CARI LOKASI OTOMATIS */}
                  <div className="relative mb-3">
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={e => handleSearchQueryChange(e.target.value)}
                      onFocus={() => {
                        if (searchResults.length > 0) setShowSearchDropdown(true)
                      }}
                      placeholder={
                        mapType === 'pickup'
                          ? 'Ketik nama tempat / alamat penjemputan...'
                          : `Ketik nama tempat / alamat Titik Tujuan ${mapTargetIndex + 1}...`
                      }
                      className="w-full border border-gray-300 rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-blue-200"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('')
                          setSearchResults([])
                          setShowSearchDropdown(false)
                        }}
                        className="absolute right-3 top-2.5 text-xs text-gray-400 hover:text-black"
                      >
                        ✕
                      </button>
                    )}

                    {showSearchDropdown && (searchLoading || searchResults.length > 0) && (
                      <div className="absolute z-[1000] mt-1 w-full bg-white border border-gray-200 rounded-xl shadow-lg max-h-56 overflow-y-auto divide-y">
                        {searchLoading ? (
                          <div className="p-3 text-xs text-gray-500">Mencari lokasi...</div>
                        ) : (
                          searchResults.map(item => (
                            <button
                              key={item.place_id}
                              type="button"
                              onClick={() => handleSelectSearchSuggestion(item)}
                              className="w-full text-left p-3 hover:bg-blue-50 transition text-xs"
                            >
                              <p className="font-semibold text-gray-900">
                                {formatShortPlaceName(item)}
                              </p>
                              <p className="text-gray-500 line-clamp-1 mt-0.5">
                                {item.display_name}
                              </p>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>

                  <div
                    ref={mapContainerRef}
                    className="w-full rounded-xl border border-gray-300"
                    style={{ height: '420px', minHeight: '300px', zIndex: 1 }}
                  />

                  {mapLoading && (
                    <p className="text-center text-sm text-blue-600 mt-3">
                      Memuat peta...
                    </p>
                  )}

                  {mapDraftLatitude !== null && mapDraftLongitude !== null && (
                    <div className="mt-3 bg-gray-50 border rounded-lg p-3 text-xs">
                      <strong className="text-green-700">Titik yang dipilih:</strong>

                      {mapDraftPlaceName && (
                        <div className="mt-1 font-medium text-gray-800">
                          {mapDraftPlaceName}
                        </div>
                      )}

                      <div className="mt-1">
                        Latitude: {mapDraftLatitude.toFixed(8)}
                        <br />
                        Longitude: {mapDraftLongitude.toFixed(8)}
                      </div>

                      <p className="text-gray-500 mt-2">
                        Geser pin atau ketuk lokasi lain jika posisi belum tepat.
                      </p>
                    </div>
                  )}

                  {mapDraftLatitude === null && mapDraftLongitude === null && (
                    <p className="text-xs text-orange-600 mt-3">
                      GPS belum tersedia dan belum ada titik dipilih. Ketuk lokasi
                      pada peta untuk memasang pin secara manual.
                    </p>
                  )}

                  <div className="grid grid-cols-2 gap-3 mt-4">
                    <button
                      type="button"
                      onClick={() => setShowPickupMap(false)}
                      className="py-3 rounded-xl border border-gray-300 font-bold text-gray-600"
                    >
                      Batal
                    </button>

                    <button
                      type="button"
                      onClick={confirmMapLocation}
                      disabled={
                        mapLoading ||
                        mapDraftLatitude === null ||
                        mapDraftLongitude === null
                      }
                      className="py-3 rounded-xl bg-green-600 text-white font-bold hover:bg-green-700 disabled:bg-gray-400"
                    >
                      ✓ Gunakan Lokasi Ini
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* DURASI SEWA */}
          <div>
            <label className="block text-sm font-bold mb-2">
              6. Durasi Sewa
            </label>

            <div className="flex gap-2 mb-3">
              <button
                type="button"
                onClick={() => setPaketDurasi('8')}
                className={`flex-1 py-2 rounded-lg font-bold border ${
                  paketDurasi === '8'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-gray-600'
                }`}
              >
                8 Jam
              </button>

              <button
                type="button"
                onClick={() => setPaketDurasi('12')}
                className={`flex-1 py-2 rounded-lg font-bold border ${
                  paketDurasi === '12'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-gray-600'
                }`}
              >
                12 Jam
              </button>

              {selectedCar?.harga_paket_harian > 0 && (
                <button
                  type="button"
                  onClick={() => setPaketDurasi('harian')}
                  className={`flex-1 py-2 rounded-lg font-bold border ${
                    paketDurasi === 'harian'
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-gray-600'
                  }`}
                >
                  Harian (24 Jam)
                </button>
              )}
            </div>

            {paketDurasi === 'harian' && selectedCar && (
              <div className="bg-blue-50 p-4 rounded-xl border border-blue-200 mt-2">
                <label className="block text-sm font-medium mb-1 text-blue-800">
                  Berapa Hari?
                </label>

                <select
                  value={jumlahHari}
                  onChange={e => setJumlahHari(e.target.value)}
                  className="w-full border p-2 rounded-lg bg-white"
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(num => (
                    <option key={num} value={num}>{num} Hari</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* RENCANA SELESAI */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-gray-50 p-4 rounded-xl border border-dashed border-gray-400">
            <div className="md:col-span-2 mb-1">
              <label className="block text-sm font-bold text-gray-700">
                Rencana Selesai (Otomatis)
              </label>
            </div>

            <div>
              <label className="block text-sm font-medium mb-1 text-gray-500">
                Tanggal Selesai
              </label>

              <input
                type="date"
                value={tanggalSelesai}
                readOnly
                className="w-full border p-2 rounded-lg bg-gray-200 text-gray-600 cursor-not-allowed"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-1 text-gray-500">
                Jam Selesai
              </label>

              <input
                type="time"
                value={jamSelesai}
                readOnly
                className="w-full border p-2 rounded-lg bg-gray-200 text-gray-600 cursor-not-allowed"
              />
            </div>
          </div>

          {/* METODE PEMBAYARAN */}
          <div>
            <label className="block text-sm font-bold mb-2">
              7. Metode Pembayaran
            </label>

            <div className="flex gap-2 mb-3">
              <button
                type="button"
                onClick={() => setMetodePembayaran('full')}
                className={`flex-1 py-2 rounded-lg font-bold border ${
                  metodePembayaran === 'full'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-gray-600'
                }`}
              >
                Bayar Full
              </button>

              <button
                type="button"
                onClick={() => setMetodePembayaran('dp')}
                className={`flex-1 py-2 rounded-lg font-bold border ${
                  metodePembayaran === 'dp'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-gray-600'
                }`}
              >
                Bayar DP (Uang Muka)
              </button>
            </div>

            {metodePembayaran === 'dp' && (
              <div className="bg-blue-50 p-4 rounded-xl border border-blue-200 mt-2">
                <label className="block text-sm font-medium mb-1 text-blue-800">
                  Pilih Persentase DP
                </label>

                <select
                  value={persenDp}
                  onChange={e => setPersenDp(e.target.value)}
                  className="w-full border p-2 rounded-lg bg-white"
                >
                  <option value="30">DP 30%</option>
                  <option value="50">DP 50%</option>
                </select>

                <p className="text-xs text-gray-600 mt-2">
                  Sisa pembayaran dilakukan secara tunai (cash) kepada Driver saat perjalanan.
                </p>
              </div>
            )}
          </div>

          {/* BIAYA TAMBAHAN */}
          {selectedCar && (
            <div className="bg-orange-50 border border-orange-200 p-4 rounded-xl text-sm">
              <p className="text-orange-800 font-medium">
                ⚠️ Catatan: Jika perjalanan Anda melewati waktu selesai di atas,
                akan dikenakan biaya tambahan sebesar{' '}
                <strong>
                  {formatCurrency(selectedCar.harga_per_jam_lebih || 0)} / jam
                </strong>.
              </p>
            </div>
          )}

          {/* TOTAL HARGA */}
          <div className="bg-gray-100 p-5 rounded-xl border border-gray-200 mt-2">
            <div className="flex justify-between items-center mb-1">
              <span className="font-bold text-gray-600">Total Harga:</span>

              <span className="text-2xl font-extrabold text-blue-600">
                {formatCurrency(calculateTotal())}
              </span>
            </div>

            {metodePembayaran === 'dp' && (
              <>
                <div className="flex justify-between items-center text-sm mt-2 border-t pt-2">
                  <span className="text-gray-600">DP yang harus dibayar sekarang:</span>
                  <span className="font-bold text-green-600">
                    {formatCurrency(calculateDpAmount())}
                  </span>
                </div>

                <div className="flex justify-between items-center text-sm">
                  <span className="text-gray-600">Sisa dibayar cash ke Driver:</span>
                  <span className="font-bold text-orange-600">
                    {formatCurrency(calculateRemaining())}
                  </span>
                </div>
              </>
            )}
          </div>

          {/* TOMBOL BOOKING */}
          <button
            type="submit"
            disabled={
              saving ||
              mapLoading ||
              showPickupMap ||
              cars.length === 0 ||
              !tanggalMulai ||
              !jamJemput ||
              !checkAvailability() ||
              pickupLatitude === null ||
              pickupLongitude === null ||
              !allDestinationsValid
            }
            className="w-full bg-green-600 text-white py-4 rounded-xl font-bold text-lg hover:bg-green-700 transition shadow-lg mt-2 disabled:bg-gray-400"
          >
            {saving ? 'Memproses...' : 'Konfirmasi Booking'}
          </button>

          <button
            type="button"
            onClick={() => router.push('/cari-driver')}
            className="text-gray-500 text-sm hover:underline"
          >
            Batal
          </button>
        </form>

        {/* PESAN STATUS */}
        {pesan && (
          <div className={`mt-4 text-center font-medium p-3 rounded-lg text-sm ${
            pesan.toLowerCase().includes('berhasil')
              ? 'text-green-700 bg-green-50'
              : pesan.toLowerCase().includes('menyimpan')
                ? 'text-blue-700 bg-blue-50'
                : 'text-red-700 bg-red-50'
          }`}>
            {pesan}
          </div>
        )}
      </div>
    </div>
  )
}

export default function FormBooking() {
  return (
    <Suspense fallback={<div className="p-10 text-center">Memuat form...</div>}>
      <FormBookingContent />
    </Suspense>
  )
}