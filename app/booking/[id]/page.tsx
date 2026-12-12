
'use client'

import { Suspense, useEffect, useState } from 'react'
import { supabase } from '../../supabase'
import { useRouter, useParams } from 'next/navigation'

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

  // STATE KOORDINAT GPS LOKASI PENJEMPUTAN
  const [pickupLatitude, setPickupLatitude] = useState<number | null>(null)
  const [pickupLongitude, setPickupLongitude] = useState<number | null>(null)
  const [pickupAccuracy, setPickupAccuracy] = useState<number | null>(null)
  const [gpsLoading, setGpsLoading] = useState(false)
  const [gpsPermission, setGpsPermission] = useState('Belum diperiksa')

  // STATE DURASI
  const [paketDurasi, setPaketDurasi] = useState('8')
  const [jumlahHari, setJumlahHari] = useState('1')

  // STATE TANGGAL SELESAI
  const [tanggalSelesai, setTanggalSelesai] = useState('')
  const [jamSelesai, setJamSelesai] = useState('')

  // STATE PEMBATASAN TANGGAL DAN JAM
  const [minDate, setMinDate] = useState('')
  const [minTime, setMinTime] = useState('')

  // STATE JADWAL AKTIF DRIVER
  const [driverBookings, setDriverBookings] = useState<any[]>([])

  // STATE PEMBAYARAN DP
  const [metodePembayaran, setMetodePembayaran] = useState<'full' | 'dp'>('full')
  const [persenDp, setPersenDp] = useState('30')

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
  // AMBIL KOORDINAT GPS LOKASI PENJEMPUTAN
  // =====================================================

  const getPickupLocation = () => {
    // Reset pesan sebelumnya
    setPesan('')

    // Periksa HTTPS
    if (!window.isSecureContext) {
      setGpsPermission('Tidak aman')

      setPesan(
        'GPS membutuhkan koneksi HTTPS. Silakan buka TravelGo melalui alamat https://travel-go-ifr3.vercel.app'
      )

      return
    }

    // Periksa dukungan GPS
    if (!navigator.geolocation) {
      setGpsPermission('Tidak didukung')

      setPesan(
        'Browser tidak mendukung fitur GPS. Silakan gunakan Google Chrome terbaru.'
      )

      return
    }

    if (gpsLoading) return

    setGpsLoading(true)
    setPesan('Sedang meminta izin dan mengambil koordinat GPS...')

    // PENTING:
    // getCurrentPosition dipanggil langsung dari klik tombol.
    // Jangan menunggu permissions.query terlebih dahulu karena
    // dapat menyebabkan interaksi pengguna tidak lagi aktif.

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const latitude = position.coords.latitude
        const longitude = position.coords.longitude
        const accuracy = position.coords.accuracy

        if (
          !Number.isFinite(latitude) ||
          !Number.isFinite(longitude) ||
          latitude < -90 ||
          latitude > 90 ||
          longitude < -180 ||
          longitude > 180
        ) {
          setGpsLoading(false)
          setGpsPermission('Koordinat tidak valid')
          setPesan('Koordinat GPS tidak valid. Silakan coba kembali.')
          return
        }

        setPickupLatitude(latitude)
        setPickupLongitude(longitude)
        setPickupAccuracy(accuracy)

        setGpsLoading(false)
        setGpsPermission('Diizinkan')

        setPesan(
          `GPS berhasil diambil. Akurasi sekitar ${Math.round(accuracy)} meter.`
        )

        console.log('GPS lokasi penjemputan:', {
          latitude,
          longitude,
          accuracy
        })
      },

      (error) => {
        setGpsLoading(false)

        let message = ''

        if (error.code === 1) {
          setGpsPermission('Ditolak')

          message =
            'Izin lokasi ditolak atau diblokir oleh Chrome. Buka pengaturan situs TravelGo, pilih Lokasi, lalu ubah menjadi Izinkan. Periksa juga izin lokasi aplikasi Chrome di Pengaturan Android.'
        } else if (error.code === 2) {
          setGpsPermission('Lokasi tidak tersedia')

          message =
            'Lokasi tidak tersedia. Aktifkan GPS HP, layanan lokasi Android, dan coba kembali di tempat terbuka.'
        } else if (error.code === 3) {
          setGpsPermission('Waktu habis')

          message =
            'GPS terlalu lama merespons. Pastikan GPS aktif dan coba kembali di tempat terbuka.'
        } else {
          setGpsPermission('Terjadi kesalahan')

          message =
            'Terjadi kesalahan saat mengambil koordinat GPS. Silakan coba kembali.'
        }

        setPesan(message)

        console.error('Kesalahan GPS:', {
          code: error.code,
          message: error.message
        })
      },

      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 30000
      }
    )
  }

  // =====================================================
  // JIKA ALAMAT PENJEMPUTAN DIUBAH
  // KOORDINAT HARUS DIAMBIL ULANG
  // =====================================================

  const handleLokasiChange = (value: string) => {
    setLokasiTeks(value)

    setPickupLatitude(null)
    setPickupLongitude(null)
    setPickupAccuracy(null)

    setGpsPermission('Belum diperiksa')
    setPesan('')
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

        if (sessionError) {
          console.error('Gagal mengambil sesi:', sessionError)
        }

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

        if (driverError) {
          console.error('Gagal mengambil data driver:', driverError)
        }

        setDriver(driverData)
        setDriverCurrency(driverData?.mata_uang || 'IDR')

        const { data: carsData, error: carsError } = await supabase
          .from('driver_cars')
          .select('*')
          .eq('driver_id', driverId)

        if (carsError) {
          console.error('Gagal mengambil mobil:', carsError)
        }

        if (carsData) {
          setCars(carsData)

          if (carsData.length > 0) {
            setSelectedCar(carsData[0])
          }
        }

        const today = new Date()
        const todayString =
          `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`

        const { data: bookingsData, error: bookingsError } = await supabase
          .from('bookings')
          .select('*')
          .eq('driver_id', driverId)
          .in('status', ['pending', 'diterima'])
          .gte('tanggal_selesai', todayString)

        if (bookingsError) {
          console.error('Gagal mengambil jadwal driver:', bookingsError)
        }

        if (bookingsData) {
          setDriverBookings(bookingsData)
        }
      } catch (error) {
        console.error('Kesalahan memuat form:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [driverId, router])

  // =====================================================
  // LOGIKA TANGGAL DAN JAM
  // =====================================================

  useEffect(() => {
    if (driverBookings.length === 0) {
      const today = new Date()

      setMinDate(
        `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
      )

      setMinTime('')
      return
    }

    let latestEnd = new Date(0)

    driverBookings.forEach((b) => {
      const bEnd =
        b.tanggal_selesai && b.jam_selesai
          ? new Date(`${b.tanggal_selesai}T${b.jam_selesai}`)
          : new Date(
              new Date(
                `${b.tanggal_mulai}T${b.jam_jemput || '08:00'}`
              ).getTime() +
                ((b.total_jam || 8) * 60 * 60 * 1000)
            )

      if (!isNaN(bEnd.getTime()) && bEnd > latestEnd) {
        latestEnd = bEnd
      }
    })

    if (latestEnd.getTime() === 0) return

    const cooldownEnd = new Date(
      latestEnd.getTime() + 8 * 60 * 60 * 1000
    )

    setMinDate(
      `${cooldownEnd.getFullYear()}-${String(cooldownEnd.getMonth() + 1).padStart(2, '0')}-${String(cooldownEnd.getDate()).padStart(2, '0')}`
    )

    setMinTime(
      `${String(cooldownEnd.getHours()).padStart(2, '0')}:${String(cooldownEnd.getMinutes()).padStart(2, '0')}`
    )
  }, [driverBookings])

  // =====================================================
  // OTOMATISASI TANGGAL SELESAI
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

    const [tahun, bulan, hari] = tanggalMulai.split('-').map(Number)
    const [jam, menit] = jamJemput.split(':').map(Number)

    const dateSelesai = new Date(
      new Date(tahun, bulan - 1, hari, jam, menit).getTime() +
        totalDurasiJam * 60 * 60 * 1000
    )

    setTanggalSelesai(
      `${dateSelesai.getFullYear()}-${String(dateSelesai.getMonth() + 1).padStart(2, '0')}-${String(dateSelesai.getDate()).padStart(2, '0')}`
    )

    setJamSelesai(
      `${String(dateSelesai.getHours()).padStart(2, '0')}:${String(dateSelesai.getMinutes()).padStart(2, '0')}`
    )
  }, [tanggalMulai, jamJemput, paketDurasi, jumlahHari])

  const handleJamChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const waktuDipilih = e.target.value

    if (tanggalMulai === minDate && minTime && waktuDipilih < minTime) {
      alert(
        `Pada tanggal ini, jam penjemputan minimal adalah ${minTime} (Setelah jeda 8 jam).`
      )

      setJamJemput('')
      return
    }

    setJamJemput(waktuDipilih)
  }

  // =====================================================
  // CEK KETERSEDIAAN DRIVER
  // =====================================================

  const checkAvailability = () => {
    if (!tanggalMulai || !jamJemput) return true

    const startBooking = new Date(`${tanggalMulai}T${jamJemput}:00`)

    for (const b of driverBookings) {
      const bEnd =
        b.tanggal_selesai && b.jam_selesai
          ? new Date(`${b.tanggal_selesai}T${b.jam_selesai}:00`)
          : new Date(
              new Date(
                `${b.tanggal_mulai}T${b.jam_jemput || '08:00'}:00`
              ).getTime() +
                ((b.total_jam || 8) * 60 * 60 * 1000)
            )

      if (
        startBooking <
        new Date(bEnd.getTime() + 8 * 60 * 60 * 1000)
      ) {
        return false
      }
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
  // SIMPAN BOOKING + KOORDINAT GPS
  // =====================================================

  const handleBooking = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!customer?.id) {
      return alert('Sesi Customer tidak ditemukan. Silakan login ulang.')
    }

    if (!selectedCar) {
      return alert('Pilih mobil terlebih dahulu.')
    }

    if (!lokasiTeks.trim()) {
      return alert('Isi alamat lokasi penjemputan terlebih dahulu.')
    }

    if (
      pickupLatitude === null ||
      pickupLongitude === null
    ) {
      return alert(
        'Koordinat GPS lokasi penjemputan belum diambil. Tekan tombol Ambil Koordinat GPS terlebih dahulu.'
      )
    }

    if (!checkAvailability()) {
      return alert(
        'Maaf, driver sedang ada jadwal. Harap pilih tanggal minimal 8 jam setelah jadwal selesai pesanan sebelumnya.'
      )
    }

    if (!tanggalMulai || !jamJemput || !tanggalSelesai || !jamSelesai) {
      return alert('Lengkapi tanggal dan jam penjemputan terlebih dahulu.')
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

          tujuan: tujuan,
          lokasi_jemput: lokasiTeks,

          // KOORDINAT GPS CUSTOMER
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

      // PERIKSA KOORDINAT YANG DIKEMBALIKAN SUPABASE
      if (
        data.lokasi_jemput_lat === null ||
        data.lokasi_jemput_lat === undefined ||
        data.lokasi_jemput_lng === null ||
        data.lokasi_jemput_lng === undefined
      ) {
        setPesan(
          'Booking tersimpan, tetapi koordinat lokasi tidak terbaca. Hubungi admin sebelum pembayaran.'
        )

        setSaving(false)
        return
      }

      setPesan(
        'Booking berhasil! Koordinat penjemputan sudah tersimpan. Mengarahkan ke pembayaran...'
      )

      setTimeout(() => {
        router.push(`/bayar/${data.id}`)
      }, 1000)

    } catch (error: any) {
      console.error('Kesalahan booking:', error)

      setPesan(
        `Terjadi kesalahan: ${error.message || 'Gagal menyimpan booking.'}`
      )

      setSaving(false)
    }
  }

  // =====================================================
  // TAMPILAN LOADING
  // =====================================================

  if (loading) {
    return (
      <div className="p-10 text-center">
        Memuat form...
      </div>
    )
  }

  if (!driver) {
    return (
      <div className="p-10 text-center">
        Driver tidak ditemukan.
      </div>
    )
  }

  // =====================================================
  // TAMPILAN FORM BOOKING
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
                <img
                  src={driver.avatar_url}
                  alt="Foto Driver"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-xl">
                  👤
                </div>
              )}
            </div>

            <div>
              <p className="text-xs text-gray-500">
                Driver:
              </p>

              <p className="font-bold text-blue-800">
                {driver.nama_lengkap}
              </p>
            </div>
          </div>

          {/* PILIH MOBIL */}
          <div>
            <label className="block text-sm font-bold mb-2">
              1. Pilih Mobil
            </label>

            {cars.length === 0 ? (
              <p className="text-red-500 text-sm">
                Maaf, driver ini belum mendaftarkan mobilnya.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {cars.map((car) => {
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
                          <img
                            src={car.foto_url}
                            alt={car.nama_mobil}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-4xl text-gray-300">
                            🚗
                          </div>
                        )}

                        {isDriverBooked && (
                          <div className="absolute top-2 right-2 bg-red-500 text-white text-[10px] font-bold px-2 py-1 rounded">
                            Ada Jadwal
                          </div>
                        )}
                      </div>

                      <h3 className="font-bold text-sm truncate">
                        {car.nama_mobil}
                      </h3>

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

          {/* JADWAL DRIVER */}
          {minDate && driverBookings.length > 0 && (
            <div className="bg-red-50 border border-red-200 p-3 rounded-xl text-red-700 text-xs">
              Driver ini memiliki jadwal aktif. Tanggal mulai dikunci minimal pada{' '}
              <strong>
                {new Date(minDate).toLocaleDateString('id-ID')}
              </strong>{' '}
              {minTime &&
                `dan jika memilih tanggal tersebut, jam jemput minimal jam ${minTime}`}{' '}
              (Setelah masa jeda 8 jam).
            </div>
          )}

          {/* TANGGAL DAN JAM */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

            <div>
              <label className="block text-sm font-bold mb-2">
                2. Tanggal Mulai
              </label>

              <input
                type="date"
                value={tanggalMulai}
                min={minDate}
                onChange={(e) => setTanggalMulai(e.target.value)}
                required
                className="w-full border p-3 rounded-xl focus:ring-2 focus:ring-blue-200 outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-bold mb-2">
                3. Jam Penjemputan
              </label>

              <input
                type="time"
                value={jamJemput}
                min={tanggalMulai === minDate ? minTime : undefined}
                onChange={handleJamChange}
                required
                className="w-full border p-3 rounded-xl focus:ring-2 focus:ring-blue-200 outline-none"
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
              onChange={(e) => handleLokasiChange(e.target.value)}
              placeholder="Contoh: Jl. Sudirman No. 123, Jakarta Pusat"
              required
              className="w-full border p-3 rounded-xl focus:ring-2 focus:ring-blue-200 outline-none h-20"
            />

            <p className="text-xs text-gray-500 mt-1">
              Masukkan alamat lengkap lokasi Customer yang akan dijemput.
            </p>

            {/* TOMBOL GPS */}
            <button
              type="button"
              onClick={getPickupLocation}
              disabled={gpsLoading || saving}
              className="w-full mt-3 bg-blue-600 text-white py-3 rounded-xl font-bold hover:bg-blue-700 disabled:bg-gray-400"
            >
              {gpsLoading
                ? '⏳ Sedang Mengambil Koordinat GPS...'
                : '📍 Ambil Koordinat GPS Lokasi Penjemputan'}
            </button>

            {/* STATUS IZIN GPS */}
            <div className="mt-2 text-xs text-gray-600">
              Status izin GPS: <strong>{gpsPermission}</strong>
            </div>

            {/* STATUS KOORDINAT */}
            {pickupLatitude !== null &&
              pickupLongitude !== null && (
                <div className="mt-3 bg-green-50 border border-green-200 rounded-xl p-3">

                  <p className="text-sm font-bold text-green-700">
                    ✓ Koordinat GPS berhasil diambil
                  </p>

                  <div className="text-xs text-gray-700 mt-2">
                    Latitude: {pickupLatitude.toFixed(8)}
                    <br />
                    Longitude: {pickupLongitude.toFixed(8)}
                    <br />
                    Akurasi GPS:{' '}
                    {pickupAccuracy !== null
                      ? `${Math.round(pickupAccuracy)} meter`
                      : '-'}
                  </div>

                  <p className="text-xs text-green-700 mt-2">
                    Koordinat ini akan disimpan ke booking dan digunakan Driver untuk menuju lokasi penjemputan.
                  </p>

                  <button
                    type="button"
                    onClick={getPickupLocation}
                    disabled={gpsLoading || saving}
                    className="text-xs text-blue-700 font-bold underline mt-2"
                  >
                    Ambil ulang koordinat GPS
                  </button>

                </div>
              )}

            {pickupLatitude === null &&
              pickupLongitude === null && (
                <p className="text-xs text-orange-600 mt-2">
                  ⚠️ Koordinat GPS belum diambil. Booking belum dapat dikonfirmasi.
                </p>
              )}
          </div>

          {/* TUJUAN */}
          <div>
            <label className="block text-sm font-bold mb-2">
              5. Tujuan Perjalanan
            </label>

            <input
              type="text"
              value={tujuan}
              onChange={(e) => setTujuan(e.target.value)}
              required
              placeholder="Contoh: Bandung - Lembang"
              className="w-full border p-3 rounded-xl focus:ring-2 focus:ring-blue-200 outline-none"
            />
          </div>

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
                  onChange={(e) => setJumlahHari(e.target.value)}
                  className="w-full border p-2 rounded-lg bg-white"
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                    <option key={num} value={num}>
                      {num} Hari
                    </option>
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
                  onChange={(e) => setPersenDp(e.target.value)}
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
                ⚠️ Catatan: Jika perjalanan Anda melewati waktu selesai di atas, akan dikenakan biaya tambahan sebesar{' '}
                <strong>
                  {formatCurrency(selectedCar.harga_per_jam_lebih || 0)} / jam
                </strong>.
              </p>
            </div>
          )}

          {/* TOTAL HARGA */}
          <div className="bg-gray-100 p-5 rounded-xl border border-gray-200 mt-2">

            <div className="flex justify-between items-center mb-1">
              <span className="font-bold text-gray-600">
                Total Harga:
              </span>

              <span className="text-2xl font-extrabold text-blue-600">
                {formatCurrency(calculateTotal())}
              </span>
            </div>

            {metodePembayaran === 'dp' && (
              <>
                <div className="flex justify-between items-center text-sm mt-2 border-t pt-2">
                  <span className="text-gray-600">
                    DP yang harus dibayar sekarang:
                  </span>

                  <span className="font-bold text-green-600">
                    {formatCurrency(calculateDpAmount())}
                  </span>
                </div>

                <div className="flex justify-between items-center text-sm">
                  <span className="text-gray-600">
                    Sisa dibayar cash ke Driver:
                  </span>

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
              gpsLoading ||
              cars.length === 0 ||
              !checkAvailability() ||
              pickupLatitude === null ||
              pickupLongitude === null
            }
            className="w-full bg-green-600 text-white py-4 rounded-xl font-bold text-lg hover:bg-green-700 transition shadow-lg mt-2 disabled:bg-gray-400"
          >
            {saving
              ? 'Memproses...'
              : 'Konfirmasi Booking'}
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
    <Suspense
      fallback={
        <div className="p-10 text-center">
          Memuat form...
        </div>
      }
    >
      <FormBookingContent />
    </Suspense>
  )
}
