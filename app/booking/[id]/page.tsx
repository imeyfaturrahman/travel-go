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

type SearchResult = {
  place_id: number
  display_name: string
  lat: string
  lon: string
  name?: string
}

async function reverseGeocodePlaceName(lat: number, lng: number): Promise<string> {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
      { headers: { 'Accept-Language': 'id' } }
    )
    if (!res.ok) throw new Error('geocode failed')
    const data = await res.json()

    const building =
      data.name ||
      data.address?.building ||
      data.address?.amenity ||
      data.address?.mall ||
      data.address?.shop ||
      data.address?.office

    const road = data.address?.road || data.address?.suburb || ''
    if (building && road) return `${building}, ${road}`
    return building || data.display_name || `${lat.toFixed(6)}, ${lng.toFixed(6)}`
  } catch {
    return `${lat.toFixed(6)}, ${lng.toFixed(6)}`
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
  const [lokasiTeks, setLokasiTeks] = useState('')
  const [lokasiManualEdited, setLokasiManualEdited] = useState(false)

  // KOORDINAT PENJEMPUTAN
  const [pickupLatitude, setPickupLatitude] = useState<number | null>(null)
  const [pickupLongitude, setPickupLongitude] = useState<number | null>(null)

  // MULTI TITIK TUJUAN
  const [destinationPoints, setDestinationPoints] = useState<DestinationPoint[]>([
    { urutan: 1, lat: null, lng: null, nama: 'Tujuan 1' }
  ])

  // STATE PETA
  const [showPickupMap, setShowPickupMap] = useState(false)
  const [mapType, setMapType] = useState<MapType>('pickup')
  const [mapTargetIndex, setMapTargetIndex] = useState(0)
  const [mapLoading, setMapLoading] = useState(false)
  const [geocodeLoading, setGeocodeLoading] = useState(false)
  const [mapDraftLatitude, setMapDraftLatitude] = useState<number | null>(null)
  const [mapDraftLongitude, setMapDraftLongitude] = useState<number | null>(null)
  const [mapDraftPlaceName, setMapDraftPlaceName] = useState('')

  // STATE PENCARIAN LOKASI DI PETA
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<SearchResult[]>([])
  const [searchLoading, setSearchLoading] = useState(false)
  const [showSearchResults, setShowSearchResults] = useState(false)

  const mapContainerRef = useRef<HTMLDivElement | null>(null)
  const leafletMapRef = useRef<any>(null)
  const leafletMarkerRef = useRef<any>(null)
  const geocodeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const searchRequestIdRef = useRef(0)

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
  // REVERSE GEOCODE DEBOUNCED
  // =====================================================

  const scheduleGeocode = (lat: number, lng: number) => {
    if (geocodeTimerRef.current) clearTimeout(geocodeTimerRef.current)
    setGeocodeLoading(true)
    geocodeTimerRef.current = setTimeout(async () => {
      const name = await reverseGeocodePlaceName(lat, lng)
      setMapDraftPlaceName(name)
      setGeocodeLoading(false)
    }, 500)
  }

  // =====================================================
  // PENCARIAN LOKASI (NOMINATIM SEARCH)
  // =====================================================

  const searchPlaces = (query: string) => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current)

    const trimmed = query.trim()
    if (trimmed.length < 3) {
      setSearchResults([])
      setShowSearchResults(false)
      setSearchLoading(false)
      return
    }

    setSearchLoading(true)
    setShowSearchResults(true)

    searchTimerRef.current = setTimeout(async () => {
      const requestId = ++searchRequestIdRef.current
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
            trimmed
          )}&limit=6&addressdetails=1&accept-language=id`,
          { headers: { 'Accept-Language': 'id' } }
        )
        if (!res.ok) throw new Error('search failed')
        const data: SearchResult[] = await res.json()

        if (requestId !== searchRequestIdRef.current) return

        setSearchResults(Array.isArray(data) ? data : [])
        setSearchLoading(false)
      } catch {
        if (requestId !== searchRequestIdRef.current) return
        setSearchResults([])
        setSearchLoading(false)
      }
    }, 450)
  }

  const handleSearchInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value
    setSearchQuery(value)
    searchPlaces(value)
  }

  const selectSearchResult = (result: SearchResult) => {
    const lat = Number(result.lat)
    const lng = Number(result.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return

    const pickedName =
      result.name || result.display_name || `${lat.toFixed(6)}, ${lng.toFixed(6)}`

    setMapDraftLatitude(lat)
    setMapDraftLongitude(lng)
    setMapDraftPlaceName(pickedName)

    setSearchQuery(pickedName)
    setSearchResults([])
    setShowSearchResults(false)

    // Pindahkan peta & marker ke titik hasil pencarian
    const map = leafletMapRef.current
    if (map) {
      map.setView([lat, lng], 16)

      const marker = leafletMarkerRef.current
      if (marker) {
        marker.setLatLng([lat, lng])
        if (marker.openPopup) marker.openPopup()
      }
    }
  }

  // =====================================================
  // BUKA PETA PENJEMPUTAN
  // =====================================================

  const openPickupMap = async () => {
    setPesan('')
    setMapType('pickup')
    setSearchQuery('')
    setSearchResults([])
    setShowSearchResults(false)

    if (pickupLatitude !== null && pickupLongitude !== null) {
      setMapDraftLatitude(pickupLatitude)
      setMapDraftLongitude(pickupLongitude)
      setMapDraftPlaceName(lokasiTeks)
      setSearchQuery(lokasiTeks)
      setShowPickupMap(true)
      return
    }

    try {
      const gps = await getCurrentGPS()
      setMapDraftLatitude(gps.lat)
      setMapDraftLongitude(gps.lng)
      setShowPickupMap(true)
      scheduleGeocode(gps.lat, gps.lng)
    } catch (error: any) {
      setMapDraftLatitude(null)
      setMapDraftLongitude(null)
      setMapDraftPlaceName('')
      setPesan(error.message || 'GPS tidak berhasil didapatkan. Pilih titik secara manual di peta.')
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
    setSearchQuery('')
    setSearchResults([])
    setShowSearchResults(false)

    if (point.lat !== null && point.lng !== null) {
      setMapDraftLatitude(point.lat)
      setMapDraftLongitude(point.lng)
      setMapDraftPlaceName(point.nama)
      setSearchQuery(point.nama)
      setShowPickupMap(true)
      return
    }

    try {
      const gps = await getCurrentGPS()
      setMapDraftLatitude(gps.lat)
      setMapDraftLongitude(gps.lng)
      setShowPickupMap(true)
      scheduleGeocode(gps.lat, gps.lng)
    } catch {
      setMapDraftLatitude(pickupLatitude)
      setMapDraftLongitude(pickupLongitude)
      setMapDraftPlaceName('')
      setShowPickupMap(true)
    }
  }

  // =====================================================
  // MULTI TITIK TUJUAN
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

  const removeDestinationPoint = (index: number) => {
    setDestinationPoints(previous =>
      previous
        .filter((_, i) => i !== index)
        .map((point, i) => ({ ...point, urutan: i + 1 }))
    )
    setPesan('')
  }

  const updateDestinationName = (index: number, value: string) => {
    setDestinationPoints(previous =>
      previous.map((point, i) =>
        i === index ? { ...point, nama: value } : point
      )
    )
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

        const hasSelectedPoint =
          mapDraftLatitude !== null && mapDraftLongitude !== null

        const initialCenter: [number, number] = hasSelectedPoint
          ? [mapDraftLatitude!, mapDraftLongitude!]
          : [-8.65, 115.216]

        map = L.map(mapContainerRef.current, {
          center: initialCenter,
          zoom: hasSelectedPoint ? 16 : 12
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
          scheduleGeocode(lat, lng)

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
              scheduleGeocode(position.lat, position.lng)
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
      if (geocodeTimerRef.current) clearTimeout(geocodeTimerRef.current)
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

    const fallbackName = `${mapDraftLatitude.toFixed(6)}, ${mapDraftLongitude.toFixed(6)}`
    const resolvedName = (mapDraftPlaceName || '').trim() || fallbackName

    if (mapType === 'pickup') {
      setPickupLatitude(mapDraftLatitude)
      setPickupLongitude(mapDraftLongitude)

      // Otomatis tulis ke Lokasi Penjemputan
      setLokasiTeks(resolvedName)
      setLokasiManualEdited(true)

      setPesan(`Titik jemput tersimpan: ${resolvedName}`)
    } else {
      // Otomatis tulis ke Titik Tujuan (1,2,3,4,5,...)
      setDestinationPoints(previous =>
        previous.map((point, index) =>
          index === mapTargetIndex
            ? {
                ...point,
                lat: mapDraftLatitude,
                lng: mapDraftLongitude,
                nama: resolvedName
              }
            : point
        )
      )

      // Jika ini tujuan pertama dan ringkasan tujuan masih kosong, isi otomatis
      if (mapTargetIndex === 0 && !tujuan.trim()) {
        setTujuan(resolvedName)
      }

      setPesan(`Titik tujuan ${mapTargetIndex + 1} tersimpan: ${resolvedName}`)
    }

    setShowPickupMap(false)
  }

  // =====================================================
  // LOGIKA JADWAL DRIVER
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

  const isDateBooked = (dateString: string) => {
    return driverBookings.some(booking => {
      const startDate = booking.tanggal_mulai
      let endDate = booking.tanggal_selesai

      if (!startDate) return false

      if (!endDate) {
        const end = getBookingEnd(booking)
        if (Number.isNaN(end.getTime())) return false
        endDate = getLocalDateString(end)
      }

      return dateString >= startDate && dateString <= endDate
    })
  }

  const availableDates: string[] = []
  if (minDate) {
    const startDate = new Date(`${minDate}T00:00:00`)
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
  // FETCH DATA AWAL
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

        const { data: driverData } = await supabase
          .from('driver_profiles')
          .select('*')
          .eq('id', driverId)
          .single()

        setDriver(driverData)
        setDriverCurrency(driverData?.mata_uang || 'IDR')

        const { data: carsData } = await supabase
          .from('driver_cars')
          .select('*')
          .eq('driver_id', driverId)

        if (carsData) {
          setCars(carsData)
          if (carsData.length > 0) setSelectedCar(carsData[0])
        }

        const todayString = getLocalDateString()

        const { data: bookingsData } = await supabase
          .from('bookings')
          .select('*')
          .eq('driver_id', driverId)
          .in('status', ['pending', 'diterima'])
          .or(`tanggal_selesai.gte.${todayString},tanggal_selesai.is.null`)

        setDriverBookings(bookingsData || [])
      } catch (error) {
        console.error('Kesalahan memuat form:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [driverId, router])

  useEffect(() => {
    setMinDate(getLocalDateString())
  }, [])

  useEffect(() => {
    if (!tanggalMulai) {
      setMinTime('')
      return
    }

    if (tanggalMulai === getLocalDateString()) {
      const now = new Date()
      setMinTime(
        `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
      )
    } else {
      setMinTime('')
    }
  }, [tanggalMulai])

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
          : 24 * parseInt(jumlahHari || '1', 10)

    const start = parseLocalDateTime(tanggalMulai, jamJemput)
    if (!start) return

    const dateSelesai = new Date(start.getTime() + totalDurasiJam * 60 * 60 * 1000)
    setTanggalSelesai(getLocalDateString(dateSelesai))
    setJamSelesai(
      `${String(dateSelesai.getHours()).padStart(2, '0')}:${String(dateSelesai.getMinutes()).padStart(2, '0')}`
    )
  }, [tanggalMulai, jamJemput, paketDurasi, jumlahHari])

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current)
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
    }
  }, [])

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

  const checkAvailability = () => {
    if (!tanggalMulai || !jamJemput || !tanggalSelesai || !jamSelesai) return true

    const startBooking = parseLocalDateTime(tanggalMulai, jamJemput)
    const endBooking = parseLocalDateTime(tanggalSelesai, jamSelesai)
    if (!startBooking || !endBooking || endBooking <= startBooking) return false
    if (isDateBooked(tanggalMulai)) return false

    const newBookingCooldownEnd = new Date(endBooking.getTime() + 8 * 60 * 60 * 1000)

    for (const booking of driverBookings) {
      const existingStart = getBookingStart(booking)
      const existingEnd = getBookingEnd(booking)
      if (Number.isNaN(existingStart.getTime()) || Number.isNaN(existingEnd.getTime())) continue

      const existingCooldownEnd = new Date(existingEnd.getTime() + 8 * 60 * 60 * 1000)
      const bentrok = startBooking < existingCooldownEnd && newBookingCooldownEnd > existingStart
      if (bentrok) return false
    }

    return true
  }

  const calculateTotal = () => {
    if (!selectedCar) return 0
    if (paketDurasi === '8') return selectedCar.harga_paket_8jam || 0
    if (paketDurasi === '12') return selectedCar.harga_paket_12jam || 0
    return (selectedCar.harga_paket_harian || 0) * parseInt(jumlahHari || '1', 10)
  }

  const dpPct = Math.max(0, Math.min(100, parseInt(persenDp || '30', 10) || 0))
  const calculateDpAmount = () => (calculateTotal() * dpPct) / 100
  const calculateRemaining = () => calculateTotal() - calculateDpAmount()

  // =====================================================
  // SIMPAN BOOKING
  // =====================================================

  const handleBooking = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    if (!customer?.id) return alert('Sesi Customer tidak ditemukan. Silakan login ulang.')
    if (!selectedCar) return alert('Pilih mobil terlebih dahulu.')
    if (pickupLatitude === null || pickupLongitude === null) {
      return alert('Tentukan titik lokasi penjemputan melalui peta terlebih dahulu.')
    }
    if (!tujuan.trim()) return alert('Isi keterangan tujuan perjalanan terlebih dahulu.')

    const invalidDestination = destinationPoints.find(
      point => point.lat === null || point.lng === null
    )
    if (invalidDestination) {
      return alert(`Titik tujuan nomor ${invalidDestination.urutan} belum dipilih di peta.`)
    }

    if (!tanggalMulai || !jamJemput || !tanggalSelesai || !jamSelesai) {
      return alert('Lengkapi tanggal dan jam penjemputan terlebih dahulu.')
    }

    if (isDateBooked(tanggalMulai)) {
      return alert('Tanggal yang dipilih sudah memiliki booking.')
    }

    if (!checkAvailability()) {
      return alert('Jadwal driver bentrok atau masih dalam masa jeda 8 jam.')
    }

    setSaving(true)
    setPesan('Sedang menyimpan booking...')

    try {
      const totalHarga = calculateTotal()
      const dpAmount = metodePembayaran === 'dp' ? calculateDpAmount() : totalHarga
      const remainingAmount = metodePembayaran === 'dp' ? calculateRemaining() : 0
      const totalJam =
        paketDurasi === 'harian'
          ? 24 * parseInt(jumlahHari || '1', 10)
          : parseInt(paketDurasi, 10)

      const tujuanCoords = destinationPoints.map((point, index) => ({
        urutan: index + 1,
        lat: Number(point.lat),
        lng: Number(point.lng),
        nama: point.nama.trim() || `Tujuan ${index + 1}`
      }))

      const lokasiJemputFinal =
        lokasiTeks.trim() ||
        `${pickupLatitude.toFixed(6)}, ${pickupLongitude.toFixed(6)}`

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
          durasi_hari: paketDurasi === 'harian' ? parseInt(jumlahHari, 10) : 1,
          total_jam: totalJam,
          total_harga: totalHarga,
          dp_amount: dpAmount,
          remaining_amount: remainingAmount,
          admin_fee: getAdminFee(),
          payment_status: 'unpaid',
          status: 'pending',
          trip_status: 'menuju_jemput'
        })
        .select()
        .single()

      if (error) {
        setPesan(`Gagal booking: ${error.message}`)
        setSaving(false)
        return
      }

      setPesan('Booking berhasil! Mengarahkan ke pembayaran...')
      redirectTimerRef.current = setTimeout(() => {
        router.push(`/bayar/${data.id}`)
      }, 1000)
    } catch (error: any) {
      setPesan(`Terjadi kesalahan: ${error.message || 'Gagal menyimpan booking.'}`)
      setSaving(false)
    }
  }

  if (loading) return <div className="p-10 text-center">Memuat form...</div>
  if (!driver) return <div className="p-10 text-center">Driver tidak ditemukan.</div>

  return (
    <div className="min-h-screen bg-gray-50 p-6 md:p-10 text-black">
      <div className="max-w-2xl mx-auto bg-white p-6 md:p-8 rounded-2xl shadow-sm border border-gray-100">
        <h1 className="text-2xl font-bold mb-6 border-b pb-4">Form Booking Travel</h1>

        <form onSubmit={handleBooking} className="flex flex-col gap-5">
          {/* INFO DRIVER */}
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
              <p className="text-red-500 text-sm">Driver ini belum mendaftarkan mobil.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {cars.map(car => (
                  <div
                    key={car.id}
                    onClick={() => setSelectedCar(car)}
                    className={`border p-3 rounded-xl cursor-pointer transition flex flex-col ${
                      selectedCar?.id === car.id
                        ? 'border-blue-500 bg-blue-50 ring-1 ring-blue-500'
                        : 'hover:border-blue-300 bg-white'
                    }`}
                  >
                    <div className="w-full h-32 bg-gray-100 rounded-lg overflow-hidden mb-2">
                      {car.foto_url ? (
                        <img src={car.foto_url} alt={car.nama_mobil} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-4xl text-gray-300">🚗</div>
                      )}
                    </div>
                    <h3 className="font-bold text-sm truncate">{car.nama_mobil}</h3>
                    <p className="text-xs text-gray-500 mt-1">
                      👥 {car.kapasitas_seat} Kursi | 🧳 {car.kapasitas_bagasi}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* JADWAL & DURASI */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold mb-1">2. Tanggal Mulai</label>
              <select
                value={tanggalMulai}
                onChange={e => setTanggalMulai(e.target.value)}
                className="w-full border rounded-lg p-2.5 text-sm"
                required
              >
                <option value="">Pilih tanggal tersedia</option>
                {availableDates.map(d => (
                  <option key={d} value={d}>{formatDateOption(d)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-bold mb-1">Jam Jemput</label>
              <input
                type="time"
                value={jamJemput}
                min={minTime || undefined}
                onChange={handleJamChange}
                className="w-full border rounded-lg p-2.5 text-sm"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold mb-1">Paket Durasi</label>
              <select
                value={paketDurasi}
                onChange={e => setPaketDurasi(e.target.value)}
                className="w-full border rounded-lg p-2.5 text-sm"
              >
                <option value="8">Paket 8 Jam</option>
                <option value="12">Paket 12 Jam</option>
                <option value="harian">Paket Harian (24 Jam)</option>
              </select>
            </div>
            {paketDurasi === 'harian' && (
              <div>
                <label className="block text-sm font-bold mb-1">Jumlah Hari</label>
                <input
                  type="number"
                  min={1}
                  value={jumlahHari}
                  onChange={e => setJumlahHari(e.target.value)}
                  className="w-full border rounded-lg p-2.5 text-sm"
                />
              </div>
            )}
          </div>

          {tanggalSelesai && (
            <p className="text-xs text-gray-600 bg-gray-50 p-2.5 rounded-lg">
              Estimasi selesai: <strong>{tanggalSelesai}</strong> pukul <strong>{jamSelesai}</strong>
            </p>
          )}

          {/* TITIK JEMPUT */}
          <div className="space-y-2 border p-4 rounded-xl">
            <div className="flex items-center justify-between">
              <label className="text-sm font-bold">3. Lokasi Penjemputan</label>
              <button
                type="button"
                onClick={openPickupMap}
                className="text-xs bg-blue-600 text-white px-3 py-1.5 rounded-lg"
              >
                Pilih di Peta
              </button>
            </div>
            <input
              type="text"
              placeholder="Nama gedung / alamat jemput"
              value={lokasiTeks}
              onChange={e => {
                setLokasiTeks(e.target.value)
                setLokasiManualEdited(true)
                setPesan('')
              }}
              className="w-full border rounded-lg p-2.5 text-sm"
            />
            {pickupLatitude !== null && pickupLongitude !== null && (
              <p className="text-xs text-gray-500">
                Koordinat: {pickupLatitude.toFixed(6)}, {pickupLongitude.toFixed(6)}
              </p>
            )}
          </div>

          {/* KETERANGAN & MULTI TITIK TUJUAN */}
          <div className="space-y-3 border p-4 rounded-xl">
            <div className="flex items-center justify-between">
              <label className="text-sm font-bold">4. Titik Tujuan Perjalanan</label>
              <button
                type="button"
                onClick={addDestinationPoint}
                className="text-xs border border-blue-600 text-blue-600 px-3 py-1.5 rounded-lg"
              >
                + Tambah Tujuan
              </button>
            </div>

            <input
              type="text"
              placeholder="Ringkasan tujuan (mis. Wisata Pantai & Kuliner)"
              value={tujuan}
              onChange={e => {
                setTujuan(e.target.value)
                setPesan('')
              }}
              className="w-full border rounded-lg p-2.5 text-sm"
              required
            />

            {destinationPoints.map((point, index) => (
              <div key={point.urutan} className="flex flex-col md:flex-row gap-2 items-stretch md:items-center">
                <input
                  type="text"
                  value={point.nama}
                  onChange={e => updateDestinationName(index, e.target.value)}
                  className="flex-1 border rounded-lg p-2 text-sm"
                  placeholder={`Nama gedung tujuan ${index + 1}`}
                />
                <button
                  type="button"
                  onClick={() => openDestinationMap(index)}
                  className="text-xs bg-slate-800 text-white px-3 py-2 rounded-lg"
                >
                  {point.lat !== null ? 'Ubah Pin' : 'Pilih Pin'}
                </button>
                {destinationPoints.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeDestinationPoint(index)}
                    className="text-xs text-red-600 px-2 py-2"
                  >
                    Hapus
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* PEMBAYARAN */}
          <div className="border p-4 rounded-xl space-y-2 text-sm">
            <label className="block font-bold">5. Metode Pembayaran</label>
            <div className="flex gap-4">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  checked={metodePembayaran === 'full'}
                  onChange={() => setMetodePembayaran('full')}
                />
                Bayar Penuh
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  checked={metodePembayaran === 'dp'}
                  onChange={() => setMetodePembayaran('dp')}
                />
                DP
              </label>
            </div>
            {metodePembayaran === 'dp' && (
              <input
                type="number"
                min={10}
                max={90}
                value={persenDp}
                onChange={e => setPersenDp(e.target.value)}
                className="w-28 border rounded-lg p-2 text-sm"
              />
            )}
            <p className="font-semibold">Total: {formatCurrency(calculateTotal())}</p>
            {metodePembayaran === 'dp' && (
              <p className="text-xs text-gray-600">
                DP: {formatCurrency(calculateDpAmount())} | Sisa: {formatCurrency(calculateRemaining())}
              </p>
            )}
          </div>

          {pesan && (
            <div className="bg-amber-50 border border-amber-200 text-amber-900 text-sm p-3 rounded-xl">
              {pesan}
            </div>
          )}

          <button
            type="submit"
            disabled={saving || !selectedCar}
            className="w-full bg-green-600 text-white font-semibold py-3 rounded-xl disabled:opacity-50"
          >
            {saving ? 'Menyimpan...' : 'Konfirmasi & Lanjut Pembayaran'}
          </button>
        </form>
      </div>

      {/* MODAL PETA LEAFLET */}
      {showPickupMap && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-xl rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-base">
                {mapType === 'pickup'
                  ? 'Pilih Lokasi Penjemputan'
                  : `Pilih Lokasi Tujuan ${mapTargetIndex + 1}`}
              </h2>
              <button
                type="button"
                onClick={() => setShowPickupMap(false)}
                className="text-sm text-gray-500"
              >
                Tutup
              </button>
            </div>

            {/* KOLOM PENCARIAN LOKASI */}
            <div className="relative">
              <input
                type="text"
                value={searchQuery}
                onChange={handleSearchInputChange}
                placeholder="Cari lokasi / gedung / alamat..."
                className="w-full border rounded-lg p-2.5 text-sm pr-10"
              />
              {searchLoading && (
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-400">
                  Mencari...
                </span>
              )}

              {showSearchResults && searchResults.length > 0 && (
                <div className="absolute z-50 mt-1 w-full bg-white border rounded-lg shadow-lg max-h-56 overflow-y-auto">
                  {searchResults.map(result => (
                    <button
                      key={result.place_id}
                      type="button"
                      onClick={() => selectSearchResult(result)}
                      className="w-full text-left px-3 py-2 text-xs hover:bg-blue-50 border-b last:border-b-0"
                    >
                      <span className="font-medium text-gray-800">
                        {result.name || result.display_name}
                      </span>
                      {result.name && result.display_name !== result.name && (
                        <span className="block text-gray-500 truncate">
                          {result.display_name}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}

              {showSearchResults && !searchLoading && searchResults.length === 0 && searchQuery.trim().length >= 3 && (
                <div className="absolute z-50 mt-1 w-full bg-white border rounded-lg shadow-lg px-3 py-2 text-xs text-gray-500">
                  Lokasi tidak ditemukan.
                </div>
              )}
            </div>

            <div className="relative h-[360px] w-full rounded-xl overflow-hidden border">
              <div ref={mapContainerRef} className="h-full w-full" />
              {mapLoading && (
                <div className="absolute inset-0 bg-white/80 flex items-center justify-center text-sm">
                  Memuat peta...
                </div>
              )}
            </div>

            <div className="text-xs bg-gray-50 p-2.5 rounded-lg space-y-1">
              <p className="font-semibold">
                {geocodeLoading
                  ? 'Mencari nama gedung/lokasi...'
                  : mapDraftPlaceName || 'Klik peta atau geser pin'}
              </p>
              {mapDraftLatitude !== null && mapDraftLongitude !== null && (
                <p className="text-gray-500">
                  {mapDraftLatitude.toFixed(6)}, {mapDraftLongitude.toFixed(6)}
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPickupMap(false)}
                className="px-4 py-2 rounded-lg border text-sm"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={confirmMapLocation}
                className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium"
              >
                Gunakan Titik Ini
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default function FormBookingPage() {
  return (
    <Suspense fallback={<div className="p-10 text-center">Memuat...</div>}>
      <FormBookingContent />
    </Suspense>
  )
}