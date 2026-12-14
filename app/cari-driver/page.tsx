
'use client'

import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { useRouter } from 'next/navigation'

export default function CariDriver() {
  const [drivers, setDrivers] = useState<any[]>([])
  const [filteredDrivers, setFilteredDrivers] = useState<any[]>([])
  const [bookings, setBookings] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const router = useRouter()

  // State Filter
  const [selectedNegara, setSelectedNegara] = useState('')
  const [selectedProvinsi, setSelectedProvinsi] = useState('')
  const [selectedKota, setSelectedKota] = useState('')
  const [negaraList, setNegaraList] = useState<string[]>([])
  const [provinsiList, setProvinsiList] = useState<string[]>([])
  const [kotaList, setKotaList] = useState<string[]>([])

  // Tanggal lokal, menghindari perbedaan tanggal UTC
  const getLocalDateString = () => {
    const now = new Date()
    const year = now.getFullYear()
    const month = String(now.getMonth() + 1).padStart(2, '0')
    const day = String(now.getDate()).padStart(2, '0')

    return `${year}-${month}-${day}`
  }

  // Parsing tanggal dan jam menggunakan waktu lokal
  const parseLocalDateTime = (date: string, time: string) => {
    if (!date) return null

    const [year, month, day] = date.split('-').map(Number)
    const [hour, minute] = (time || '08:00').split(':').map(Number)

    if (
      !year ||
      !month ||
      !day ||
      Number.isNaN(hour) ||
      Number.isNaN(minute)
    ) {
      return null
    }

    const result = new Date(
      year,
      month - 1,
      day,
      hour,
      minute,
      0,
      0
    )

    return Number.isNaN(result.getTime()) ? null : result
  }

  const formatDateTime = (date: Date) => {
    return date.toLocaleString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  const fetchData = async () => {
    setLoading(true)

    try {
      // 1. Ambil hanya driver yang sudah terverifikasi
      const { data: driversData, error: driversError } = await supabase
        .from('driver_profiles')
        .select('*')
        .eq('is_verified', true)

      if (driversError) {
        console.error('Gagal mengambil data driver:', driversError)
        setDrivers([])
        setFilteredDrivers([])
        setNegaraList([])
        return
      }

      // 2. Ambil booking aktif yang tanggal selesainya hari ini atau setelahnya
      const today = getLocalDateString()

      const { data: bookingsData, error: bookingsError } = await supabase
        .from('bookings')
        .select('*')
        .in('status', ['pending', 'diterima'])
        .gte('tanggal_selesai', today)

      if (bookingsError) {
        console.error('Gagal mengambil data booking:', bookingsError)
      }

      const validDrivers = driversData || []
      const validBookings = bookingsData || []

      setDrivers(validDrivers)
      setFilteredDrivers(validDrivers)
      setBookings(validBookings)

      // 3. Daftar negara
      const negaras = Array.from(
        new Set(
          validDrivers
            .map(d => d.negara)
            .filter(Boolean)
        )
      )

      setNegaraList(negaras as string[])

    } catch (error) {
      console.error('Terjadi kesalahan mengambil data:', error)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchData()
  }, [])

  // FILTER NEGARA
  const handleNegaraChange = (negara: string) => {
    setSelectedNegara(negara)
    setSelectedProvinsi('')
    setSelectedKota('')

    if (!negara) {
      setProvinsiList([])
      setKotaList([])
      setFilteredDrivers(drivers)
      return
    }

    const driversInNegara = drivers.filter(
      d => d.negara === negara
    )

    setProvinsiList(
      Array.from(
        new Set(
          driversInNegara
            .map(d => d.provinsi)
            .filter(Boolean)
        )
      ) as string[]
    )

    setKotaList([])
    setFilteredDrivers(driversInNegara)
  }

  // FILTER PROVINSI
  const handleProvinsiChange = (provinsi: string) => {
    setSelectedProvinsi(provinsi)
    setSelectedKota('')

    if (!provinsi) {
      setKotaList([])

      setFilteredDrivers(
        drivers.filter(d => d.negara === selectedNegara)
      )

      return
    }

    const driversInProvinsi = drivers.filter(
      d =>
        d.negara === selectedNegara &&
        d.provinsi === provinsi
    )

    setKotaList(
      Array.from(
        new Set(
          driversInProvinsi
            .map(d => d.kabupaten_kota)
            .filter(Boolean)
        )
      ) as string[]
    )

    setFilteredDrivers(driversInProvinsi)
  }

  // FILTER KOTA
  const handleKotaChange = (kota: string) => {
    setSelectedKota(kota)

    if (!kota) {
      setFilteredDrivers(
        drivers.filter(
          d =>
            d.negara === selectedNegara &&
            d.provinsi === selectedProvinsi
        )
      )

      return
    }

    setFilteredDrivers(
      drivers.filter(
        d =>
          d.negara === selectedNegara &&
          d.provinsi === selectedProvinsi &&
          d.kabupaten_kota === kota
      )
    )
  }

  // RESET FILTER
  const resetFilter = () => {
    setSelectedNegara('')
    setSelectedProvinsi('')
    setSelectedKota('')
    setProvinsiList([])
    setKotaList([])
    setFilteredDrivers(drivers)
  }

  // Menghitung waktu mulai dan selesai booking
  const getBookingInterval = (booking: any) => {
    const start = parseLocalDateTime(
      booking.tanggal_mulai,
      booking.jam_jemput || '08:00'
    )

    if (!start) return null

    let end: Date | null = null

    if (booking.tanggal_selesai && booking.jam_selesai) {
      end = parseLocalDateTime(
        booking.tanggal_selesai,
        booking.jam_selesai
      )
    }

    // Jika tanggal/jam selesai tidak tersedia,
    // hitung berdasarkan total_jam.
    if (!end || end <= start) {
      const totalJam = Number(booking.total_jam || 8)

      end = new Date(
        start.getTime() + totalJam * 60 * 60 * 1000
      )
    }

    // Jeda 8 jam setelah booking selesai
    const cooldownEnd = new Date(
      end.getTime() + 8 * 60 * 60 * 1000
    )

    return {
      start,
      end,
      cooldownEnd
    }
  }

  // STATUS JADWAL DRIVER
  // Tidak lagi menganggap driver sibuk untuk semua tanggal.
  // Hanya menampilkan jadwal terdekat sebagai informasi.
  const getDriverStatus = (driverId: string) => {
    const now = new Date()

    const driverBookings = bookings
      .filter(b => b.driver_id === driverId)
      .map(booking => {
        const interval = getBookingInterval(booking)

        if (!interval) return null

        return {
          booking,
          ...interval
        }
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .filter(item => item.cooldownEnd > now)
      .sort(
        (a, b) => a.start.getTime() - b.start.getTime()
      )

    if (driverBookings.length === 0) {
      return {
        hasSchedule: false,
        nextSchedule: null,
        cooldownEnd: null
      }
    }

    const next = driverBookings[0]

    return {
      hasSchedule: true,
      nextSchedule: {
        start: next.start,
        end: next.end
      },
      cooldownEnd: next.cooldownEnd
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 text-black p-6 md:p-10">
      <div className="max-w-5xl mx-auto">

        {/* HEADER */}
        <div className="flex flex-col md:flex-row justify-between items-center mb-8 gap-4">
          <div>
            <h1 className="text-3xl font-extrabold text-gray-800">
              Cari Driver Travel
            </h1>

            <p className="text-gray-500 mt-1">
              Temukan driver terbaik di wilayah Anda.
            </p>
          </div>

          <button
            onClick={() => router.push('/')}
            className="bg-gray-800 text-white px-4 py-2 rounded-lg hover:bg-gray-900 transition shadow-sm"
          >
            ⬅ Kembali ke Dashboard
          </button>
        </div>

        {/* FILTER */}
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 mb-8">
          <div className="flex flex-col md:flex-row gap-4 items-end">

            <div className="flex-1 w-full">
              <label className="block text-sm font-bold mb-2">
                1. Pilih Negara
              </label>

              <select
                value={selectedNegara}
                onChange={(e) => handleNegaraChange(e.target.value)}
                className="w-full border p-3 rounded-xl focus:ring-2 focus:ring-blue-200 outline-none bg-gray-50"
              >
                <option value="">Semua Negara</option>

                {negaraList.map(n => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1 w-full">
              <label
                className={`block text-sm font-bold mb-2 ${
                  !selectedNegara ? 'text-gray-400' : ''
                }`}
              >
                2. Pilih Provinsi
              </label>

              <select
                value={selectedProvinsi}
                onChange={(e) => handleProvinsiChange(e.target.value)}
                disabled={!selectedNegara}
                className="w-full border p-3 rounded-xl focus:ring-2 focus:ring-blue-200 outline-none bg-gray-50 disabled:opacity-50"
              >
                <option value="">Semua Provinsi</option>

                {provinsiList.map(p => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1 w-full">
              <label
                className={`block text-sm font-bold mb-2 ${
                  !selectedProvinsi ? 'text-gray-400' : ''
                }`}
              >
                3. Pilih Kota
              </label>

              <select
                value={selectedKota}
                onChange={(e) => handleKotaChange(e.target.value)}
                disabled={!selectedProvinsi}
                className="w-full border p-3 rounded-xl focus:ring-2 focus:ring-blue-200 outline-none bg-gray-50 disabled:opacity-50"
              >
                <option value="">Semua Kota</option>

                {kotaList.map(k => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </div>

            <button
              onClick={resetFilter}
              className="bg-red-50 text-red-600 px-4 py-3 rounded-xl font-bold hover:bg-red-100 transition w-full md:w-auto"
            >
              Reset
            </button>
          </div>
        </div>

        {/* KETERANGAN JADWAL */}
        <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 mb-6 text-sm text-blue-800">
          <p className="font-bold mb-1">
            Informasi ketersediaan driver
          </p>

          <p>
            Jadwal booking hanya membatasi waktu yang bertabrakan
            dengan booking lain dan jeda istirahat 8 jam setelah
            perjalanan selesai. Tanggal sebelum jadwal booking
            tetap dapat dipilih selama tidak bertabrakan dengan
            jadwal lainnya.
          </p>
        </div>

        {/* DAFTAR DRIVER */}
        {loading ? (
          <div className="text-center py-20 text-gray-500 font-medium">
            Mencari driver terbaik...
          </div>
        ) : filteredDrivers.length === 0 ? (
          <div className="bg-white p-10 rounded-2xl shadow-sm border border-gray-100 text-center text-gray-500">
            <div className="text-5xl mb-4">🚗</div>

            <p className="text-lg">
              Tidak ada driver terverifikasi yang ditemukan di wilayah ini.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredDrivers.map((driver) => {
              const status = getDriverStatus(driver.id)

              return (
                <div
                  key={driver.id}
                  className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden hover:shadow-lg transition duration-300 flex flex-col"
                >
                  <div className="p-6 flex-grow">

                    {/* PROFIL DRIVER */}
                    <div className="flex items-center gap-4 mb-4">
                      <div className="w-16 h-16 rounded-full bg-gray-200 overflow-hidden flex-shrink-0 border-2 border-blue-100">
                        {driver.avatar_url ? (
                          <img
                            src={driver.avatar_url}
                            alt={driver.nama_lengkap || 'Foto driver'}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-2xl">
                            👤
                          </div>
                        )}
                      </div>

                      <div>
                        <h2
                          onClick={() => router.push(`/driver/${driver.id}`)}
                          className="text-xl font-bold text-gray-800 capitalize cursor-pointer hover:text-blue-600"
                        >
                          {driver.nama_lengkap}
                        </h2>

                        <div className="flex items-center gap-1 mt-1">
                          <span className="text-yellow-500 text-sm">
                            ⭐
                          </span>

                          <span className="font-bold text-sm">
                            {Number(driver.rating_avg || 0).toFixed(1)}
                          </span>

                          <span className="text-xs text-gray-500">
                            ({driver.total_ulasan || 0} ulasan)
                          </span>
                        </div>

                        {/* BADGE TERVERIFIKASI */}
                        {driver.is_verified && (
                          <span className="inline-block mt-1 bg-green-100 text-green-700 text-[10px] font-bold px-2 py-0.5 rounded flex items-center gap-1 w-max">
                            ✔️ Terverifikasi
                          </span>
                        )}
                      </div>
                    </div>

                    {/* LOKASI */}
                    <div className="bg-gray-50 rounded-xl p-3 mb-4 text-sm text-gray-700">
                      <p className="flex items-start gap-2">
                        <span className="text-blue-500">📍</span>

                        <span>
                          {driver.kabupaten_kota}, {driver.provinsi}
                          <br />

                          <span className="text-xs text-gray-500">
                            {driver.negara}
                          </span>
                        </span>
                      </p>
                    </div>

                    {/* TOMBOL BOOKING */}
                    <div className="text-center">
                      <button
                        onClick={() => router.push(`/booking/${driver.id}`)}
                        className="w-full bg-blue-600 text-white py-3 rounded-xl font-bold hover:bg-blue-700 transition shadow-md"
                      >
                        Booking Driver
                      </button>

                      {/* INFORMASI JADWAL TERDEKAT */}
                      {status.hasSchedule && status.nextSchedule && (
                        <div className="text-xs text-orange-600 mt-3 bg-orange-50 border border-orange-100 rounded-lg p-3 text-left">
                          <p className="font-bold mb-1">
                            📅 Memiliki jadwal booking
                          </p>

                          <p>
                            Mulai: {formatDateTime(status.nextSchedule.start)}
                          </p>

                          <p>
                            Selesai: {formatDateTime(status.nextSchedule.end)}
                          </p>

                          <p className="mt-2 text-orange-700">
                            Tanggal lain tetap dapat dibooking
                            selama tidak bertabrakan dengan jadwal
                            dan jeda istirahat driver.
                          </p>
                        </div>
                      )}

                      {/* LIHAT ULASAN */}
                      <button
                        onClick={() => router.push(`/driver/${driver.id}`)}
                        className="w-full mt-2 bg-white border border-gray-300 text-gray-700 py-2 rounded-xl font-bold hover:bg-gray-50 transition"
                      >
                        Lihat Ulasan
                      </button>
                    </div>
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
