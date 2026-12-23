'use client'

import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { useRouter } from 'next/navigation'

export default function AdminPage() {
  const [drivers, setDrivers] = useState<any[]>([])
  const [bookings, setBookings] = useState<any[]>([])
  const [allBookings, setAllBookings] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [verifyingDriver, setVerifyingDriver] = useState<string | null>(null)
  const [verifyingPayment, setVerifyingPayment] = useState<string | null>(null)
  const [updatingBooking, setUpdatingBooking] = useState<string | null>(null)

  const router = useRouter()

  const ADMIN_EMAIL = 'imeyfaturrahman.if31@gmail.com'

  // =====================================================
  // FUNGSI AMBIL DATA DRIVER
  // =====================================================
  const fetchDrivers = useCallback(async () => {
    const { data, error } = await supabase
      .from('driver_profiles')
      .select('*')
      .eq('is_verified', false)

    if (error) {
      console.error('GAGAL MENGAMBIL DATA DRIVER:', error.message)
      alert('Gagal mengambil data driver: ' + error.message)
      return
    }

    setDrivers(data || [])
  }, [])

  // =====================================================
  // FUNGSI AMBIL DATA BOOKING / PEMBAYARAN DP
  // =====================================================
  const fetchBookings = useCallback(async () => {
    const { data, error } = await supabase
      .from('bookings')
      .select(`
        *,
        driver_profiles(nama_lengkap),
        driver_cars(nama_mobil)
      `)
      .eq('payment_status', 'dp_paid')
      .order('created_at', { ascending: false })

    if (error) {
      console.error('GAGAL MENGAMBIL DATA BOOKING:', error.message)
      alert('Gagal mengambil data pembayaran: ' + error.message)
      return
    }

    setBookings(data || [])
  }, [])

  // =====================================================
  // FUNGSI AMBIL SEMUA PESANAN CUSTOMER
  // =====================================================
  const fetchAllBookings = useCallback(async () => {
    const { data, error } = await supabase
      .from('bookings')
      .select(`
        *,
        driver_profiles(nama_lengkap),
        driver_cars(nama_mobil)
      `)
      .order('created_at', { ascending: false })

    if (error) {
      console.error('GAGAL MENGAMBIL SEMUA PESANAN:', error.message)
      return
    }

    setAllBookings(data || [])
  }, [])

  // =====================================================
  // MUAT ULANG SEMUA DATA
  // =====================================================
  const handleRefresh = async () => {
    setRefreshing(true)

    await Promise.all([
      fetchDrivers(),
      fetchBookings(),
      fetchAllBookings()
    ])

    setRefreshing(false)
  }

  // =====================================================
  // CEK ADMIN DAN AKTIFKAN REALTIME
  // =====================================================
  useEffect(() => {
    let active = true
    let bookingChannel: ReturnType<typeof supabase.channel> | null = null
    let driverChannel: ReturnType<typeof supabase.channel> | null = null

    const checkAdmin = async () => {
      const {
        data: { session },
        error
      } = await supabase.auth.getSession()

      if (!active) return

      if (
        error ||
        !session ||
        session.user.email?.toLowerCase() !== ADMIN_EMAIL.toLowerCase()
      ) {
        alert('Akses Ditolak: Anda bukan Admin!')
        router.replace('/')
        setLoading(false)
        return
      }

      await Promise.all([
        fetchDrivers(),
        fetchBookings(),
        fetchAllBookings()
      ])

      if (!active) return

      setLoading(false)

      // REALTIME: DETEKSI PERUBAHAN DATA BOOKING
      bookingChannel = supabase
        .channel('admin-bookings-realtime')
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'bookings'
          },
          async () => {
            console.log('Ada perubahan data booking. Memuat ulang...')
            await Promise.all([fetchBookings(), fetchAllBookings()])
          }
        )
        .subscribe()

      // REALTIME: DETEKSI DRIVER BARU / PERUBAHAN DRIVER
      driverChannel = supabase
        .channel('admin-drivers-realtime')
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'driver_profiles'
          },
          async () => {
            console.log('Ada perubahan data driver. Memuat ulang...')
            await fetchDrivers()
          }
        )
        .subscribe()
    }

    checkAdmin()

    return () => {
      active = false

      if (bookingChannel) supabase.removeChannel(bookingChannel)
      if (driverChannel) supabase.removeChannel(driverChannel)
    }
  }, [router, fetchDrivers, fetchBookings, fetchAllBookings])

  // =====================================================
  // FUNGSI VERIFIKASI DRIVER
  // =====================================================
  const handleVerifyDriver = async (id: string) => {
    if (verifyingDriver) return

    const konfirmasi = window.confirm(
      'Apakah Anda yakin ingin memverifikasi driver ini?'
    )

    if (!konfirmasi) return

    setVerifyingDriver(id)

    try {
      const { data, error } = await supabase
        .from('driver_profiles')
        .update({
          is_verified: true
        })
        .eq('id', id)
        .eq('is_verified', false)
        .select('id, is_verified')
        .maybeSingle()

      if (error) {
        console.error('ERROR VERIFIKASI DRIVER:', error)
        alert('Gagal memverifikasi driver: ' + error.message)
        return
      }

      if (!data) {
        alert(
          'Data driver tidak berubah. Periksa kebijakan RLS, ID driver, ' +
          'atau status verifikasi driver.'
        )

        await fetchDrivers()
        return
      }

      alert('Driver berhasil diverifikasi!')

      setDrivers(prev =>
        prev.filter(driver => driver.id !== id)
      )

      await fetchDrivers()

    } catch (err: any) {
      console.error('KESALAHAN VERIFIKASI:', err)
      alert('Terjadi kesalahan: ' + err.message)

    } finally {
      setVerifyingDriver(null)
    }
  }

  // =====================================================
  // FUNGSI VERIFIKASI PEMBAYARAN DP
  // =====================================================
  const handleVerifyPayment = async (bookingId: string) => {
    if (verifyingPayment) return

    const konfirmasi = window.confirm(
      'Apakah Anda yakin ingin memverifikasi pembayaran DP ini?'
    )

    if (!konfirmasi) return

    setVerifyingPayment(bookingId)

    try {
      const { data, error } = await supabase
        .from('bookings')
        .update({
          payment_status: 'paid_off'
        })
        .eq('id', bookingId)
        .eq('payment_status', 'dp_paid')
        .select('id, payment_status')
        .maybeSingle()

      if (error) {
        console.error('ERROR VERIFIKASI PEMBAYARAN:', error)
        alert('Gagal memverifikasi pembayaran: ' + error.message)
        return
      }

      if (!data) {
        alert(
          'Status pembayaran tidak berubah. Periksa kebijakan RLS ' +
          'dan status pembayaran pada tabel bookings.'
        )

        await fetchBookings()
        return
      }

      alert('Pembayaran DP berhasil diverifikasi!')

      setBookings(prev =>
        prev.filter(booking => booking.id !== bookingId)
      )

      await Promise.all([fetchBookings(), fetchAllBookings()])

    } catch (err: any) {
      console.error('KESALAHAN PEMBAYARAN:', err)
      alert('Terjadi kesalahan: ' + err.message)

    } finally {
      setVerifyingPayment(null)
    }
  }

  // =====================================================
  // FUNGSI UBAH STATUS PESANAN (TERIMA / TOLAK)
  // =====================================================
  const handleUpdateBookingStatus = async (
    bookingId: string,
    newStatus: 'diterima' | 'ditolak' | 'pending'
  ) => {
    if (updatingBooking) return

    const konfirmasi = window.confirm(
      `Yakin ingin mengubah status pesanan menjadi "${newStatus}"?`
    )
    if (!konfirmasi) return

    setUpdatingBooking(bookingId)

    try {
      const { data, error } = await supabase
        .from('bookings')
        .update({ status: newStatus })
        .eq('id', bookingId)
        .select('id, status')
        .maybeSingle()

      if (error) {
        console.error('ERROR UBAH STATUS PESANAN:', error)
        alert('Gagal mengubah status pesanan: ' + error.message)
        return
      }

      if (!data) {
        alert('Status pesanan tidak berubah. Periksa kebijakan RLS.')
        await fetchAllBookings()
        return
      }

      alert(`Status pesanan berhasil diubah menjadi "${newStatus}".`)
      await Promise.all([fetchBookings(), fetchAllBookings()])

    } catch (err: any) {
      console.error('KESALAHAN UBAH STATUS:', err)
      alert('Terjadi kesalahan: ' + err.message)
    } finally {
      setUpdatingBooking(null)
    }
  }

  // =====================================================
  // HELPER BADGE STATUS
  // =====================================================
  const renderStatusBadge = (status: string) => {
    const s = (status || '').toLowerCase()
    let cls = 'bg-gray-100 text-gray-700'

    if (s === 'pending') cls = 'bg-yellow-100 text-yellow-800'
    if (s === 'diterima') cls = 'bg-green-100 text-green-800'
    if (s === 'ditolak') cls = 'bg-red-100 text-red-800'

    return (
      <span className={`px-2 py-1 rounded-full text-xs font-semibold ${cls}`}>
        {status || '-'}
      </span>
    )
  }

  const renderPaymentBadge = (status: string) => {
    const s = (status || '').toLowerCase()
    let cls = 'bg-gray-100 text-gray-700'

    if (s === 'unpaid') cls = 'bg-red-100 text-red-800'
    if (s === 'dp_paid') cls = 'bg-orange-100 text-orange-800'
    if (s === 'paid_off') cls = 'bg-green-100 text-green-800'

    return (
      <span className={`px-2 py-1 rounded-full text-xs font-semibold ${cls}`}>
        {status || '-'}
      </span>
    )
  }

  // =====================================================
  // TAMPILAN LOADING
  // =====================================================
  if (loading) {
    return (
      <div className="p-10 text-center">
        Memuat data...
      </div>
    )
  }

  // Filter pesanan diterima & ditolak
  const acceptedBookings = allBookings.filter(
    b => (b.status || '').toLowerCase() === 'diterima'
  )
  const rejectedBookings = allBookings.filter(
    b => (b.status || '').toLowerCase() === 'ditolak'
  )

  // =====================================================
  // TAMPILAN DASHBOARD ADMIN
  // =====================================================
  return (
    <div className="min-h-screen bg-gray-50 p-6 md:p-10 text-black">

      <div className="max-w-5xl mx-auto space-y-10">

        {/* HEADER */}
        <div className="flex flex-col md:flex-row justify-between items-center gap-4">

          <h1 className="text-3xl font-bold">
            Admin Dashboard
          </h1>

          <div className="flex gap-2">

            <button
              onClick={handleRefresh}
              disabled={refreshing}
              className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:bg-gray-400"
            >
              {refreshing ? 'Memuat...' : '🔄 Muat Ulang'}
            </button>

            <button
              onClick={() => router.push('/')}
              className="bg-gray-800 text-white px-4 py-2 rounded-lg hover:bg-gray-900"
            >
              Kembali ke Dashboard
            </button>

          </div>
        </div>

        {/* =====================================================
            BAGIAN 1: VERIFIKASI DRIVER
        ===================================================== */}
        <div>

          <h2 className="text-2xl font-bold mb-4 border-b pb-2">
            1. Verifikasi Dokumen Driver
          </h2>

          {drivers.length === 0 ? (

            <div className="bg-white p-8 rounded-xl shadow-sm border text-center text-gray-500">
              Tidak ada driver yang menunggu verifikasi.
            </div>

          ) : (

            <div className="grid grid-cols-1 gap-4">

              {drivers.map(driver => (

                <div
                  key={driver.id}
                  className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 flex flex-col md:flex-row gap-6"
                >

                  {/* PROFIL DRIVER */}
                  <div className="flex flex-col items-center md:w-1/4">

                    <div className="w-24 h-24 rounded-full bg-gray-200 overflow-hidden mb-2">

                      {driver.avatar_url ? (

                        <img
                          src={driver.avatar_url}
                          alt={driver.nama_lengkap || 'Foto driver'}
                          className="w-full h-full object-cover"
                        />

                      ) : (

                        <div className="w-full h-full flex items-center justify-center text-3xl">
                          👤
                        </div>

                      )}

                    </div>

                    <h3 className="font-bold text-lg text-center">
                      {driver.nama_lengkap}
                    </h3>

                    <p className="text-sm text-gray-500 text-center">
                      {driver.nomor_hp}
                    </p>

                  </div>

                  {/* DOKUMEN DRIVER */}
                  <div className="flex-grow">

                    <p className="text-sm font-bold mb-2">
                      Dokumen:
                    </p>

                    <div className="grid grid-cols-3 gap-2 mb-4">

                      {/* KTP */}
                      <div>

                        <p className="text-xs text-gray-500 mb-1">
                          KTP
                        </p>

                        {driver.ktp_url ? (

                          <a
                            href={driver.ktp_url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <img
                              src={driver.ktp_url}
                              alt="Dokumen KTP"
                              className="w-full h-20 object-cover rounded border"
                            />
                          </a>

                        ) : (

                          <p className="text-xs text-red-500">
                            Belum ada
                          </p>

                        )}

                      </div>

                      {/* SIM */}
                      <div>

                        <p className="text-xs text-gray-500 mb-1">
                          SIM
                        </p>

                        {driver.sim_url ? (

                          <a
                            href={driver.sim_url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <img
                              src={driver.sim_url}
                              alt="Dokumen SIM"
                              className="w-full h-20 object-cover rounded border"
                            />
                          </a>

                        ) : (

                          <p className="text-xs text-red-500">
                            Belum ada
                          </p>

                        )}

                      </div>

                      {/* STNK */}
                      <div>

                        <p className="text-xs text-gray-500 mb-1">
                          STNK
                        </p>

                        {driver.stnk_url ? (

                          <a
                            href={driver.stnk_url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <img
                              src={driver.stnk_url}
                              alt="Dokumen STNK"
                              className="w-full h-20 object-cover rounded border"
                            />
                          </a>

                        ) : (

                          <p className="text-xs text-red-500">
                            Belum ada
                          </p>

                        )}

                      </div>

                    </div>

                    {/* TOMBOL VERIFIKASI DRIVER */}
                    <div className="flex gap-2">

                      <button
                        onClick={() => handleVerifyDriver(driver.id)}
                        disabled={
                          !driver.ktp_url ||
                          !driver.sim_url ||
                          !driver.stnk_url ||
                          verifyingDriver !== null
                        }
                        className="bg-green-600 text-white px-6 py-2 rounded-lg font-bold hover:bg-green-700 transition disabled:bg-gray-400 disabled:cursor-not-allowed"
                      >
                        {verifyingDriver === driver.id
                          ? 'Memverifikasi...'
                          : '✔️ Verifikasi Driver'}
                      </button>

                    </div>

                    {(!driver.ktp_url || !driver.sim_url || !driver.stnk_url) && (

                      <p className="text-xs text-red-500 mt-2">
                        Driver harus melengkapi dokumen KTP, SIM, dan STNK.
                      </p>

                    )}

                  </div>

                </div>

              ))}

            </div>

          )}

        </div>

        {/* =====================================================
            BAGIAN 2: VERIFIKASI PEMBAYARAN DP
        ===================================================== */}
        <div>

          <h2 className="text-2xl font-bold mb-4 border-b pb-2">
            2. Verifikasi Pembayaran DP
          </h2>

          <p className="text-sm text-gray-500 mb-4">
            Daftar ini menampilkan pesanan dengan status dp_paid.
          </p>

          {bookings.length === 0 ? (

            <div className="bg-white p-8 rounded-xl shadow-sm border text-center text-gray-500">
              Tidak ada pembayaran DP yang menunggu verifikasi.
            </div>

          ) : (

            <div className="grid grid-cols-1 gap-4">

              {bookings.map(b => (

                <div
                  key={b.id}
                  className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 flex flex-col md:flex-row gap-6"
                >

                  <div className="flex-grow">

                    <p className="text-sm text-gray-500 mb-1">
                      Pesanan dari Driver:{' '}
                      <strong>
                        {b.driver_profiles?.nama_lengkap || '-'}
                      </strong>
                    </p>

                    <p className="text-sm text-gray-500 mb-1">
                      Mobil:{' '}
                      <strong>
                        {b.driver_cars?.nama_mobil || '-'}
                      </strong>
                    </p>

                    <p className="text-lg font-bold text-blue-600 mb-2">
                      DP: Rp {Number(b.dp_amount || 0).toLocaleString('id-ID')}
                    </p>

                    <p className="text-xs text-gray-500 mb-2">
                      ID Pesanan: {b.id}
                    </p>

                    <p className="text-xs text-gray-500 mb-3">
                      Status: <strong className="text-orange-600">{b.payment_status}</strong>
                    </p>

                    {/* BUKTI TRANSFER */}
                    {b.payment_proof_url ? (

                      <div className="mb-4">

                        <p className="text-sm font-bold mb-2">
                          Bukti Transfer:
                        </p>

                        <a
                          href={b.payment_proof_url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <img
                            src={b.payment_proof_url}
                            alt="Bukti transfer"
                            className="w-64 h-48 object-contain border rounded-lg bg-white"
                          />
                        </a>

                        <p className="text-xs text-green-600 mt-2">
                          Bukti transfer berhasil tersimpan.
                          Klik gambar untuk melihat ukuran penuh.
                        </p>

                      </div>

                    ) : (

                      <div className="bg-red-50 border border-red-200 text-red-600 p-3 rounded-lg mb-4">
                        <p className="text-sm font-bold">
                          ⚠️ URL bukti transfer belum tersimpan.
                        </p>
                        <p className="text-xs mt-1">
                          Periksa kembali proses upload dan kolom payment_proof_url di Supabase.
                        </p>
                      </div>

                    )}

                    {/* TOMBOL VERIFIKASI DP */}
                    <div className="flex gap-2">

                      <button
                        onClick={() => handleVerifyPayment(b.id)}
                        disabled={verifyingPayment !== null || !b.payment_proof_url}
                        className="bg-blue-600 text-white px-6 py-2 rounded-lg font-bold hover:bg-blue-700 transition disabled:bg-gray-400 disabled:cursor-not-allowed"
                      >
                        {verifyingPayment === b.id
                          ? 'Memverifikasi...'
                          : '✔️ Verifikasi Pembayaran DP'}
                      </button>

                    </div>

                  </div>

                </div>

              ))}

            </div>

          )}

        </div>

        {/* =====================================================
            BAGIAN 3: SEMUA PESANAN DARI CUSTOMER
        ===================================================== */}
        <div>

          <h2 className="text-2xl font-bold mb-4 border-b pb-2">
            3. Semua Pesanan dari Customer
          </h2>

          <p className="text-sm text-gray-500 mb-4">
            Total pesanan: <strong>{allBookings.length}</strong>
          </p>

          {allBookings.length === 0 ? (

            <div className="bg-white p-8 rounded-xl shadow-sm border text-center text-gray-500">
              Belum ada pesanan dari customer.
            </div>

          ) : (

            <div className="grid grid-cols-1 gap-4">

              {allBookings.map(b => (

                <div
                  key={b.id}
                  className="bg-white p-6 rounded-xl shadow-sm border border-gray-100"
                >

                  <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">

                    <div className="flex-grow space-y-1">

                      <p className="text-sm text-gray-500">
                        ID Pesanan: <strong>{b.id}</strong>
                      </p>

                      <p className="text-sm">
                        Customer ID: <strong>{b.customer_id || '-'}</strong>
                      </p>

                      <p className="text-sm">
                        Driver: <strong>{b.driver_profiles?.nama_lengkap || '-'}</strong>
                      </p>

                      <p className="text-sm">
                        Mobil: <strong>{b.driver_cars?.nama_mobil || '-'}</strong>
                      </p>

                      <p className="text-sm">
                        Tujuan: <strong>{b.tujuan || '-'}</strong>
                      </p>

                      <p className="text-sm">
                        Jadwal: <strong>{b.tanggal_mulai} {b.jam_jemput}</strong>
                        {' → '}
                        <strong>{b.tanggal_selesai} {b.jam_selesai}</strong>
                      </p>

                      <p className="text-sm">
                        Total: <strong>Rp {Number(b.total_harga || 0).toLocaleString('id-ID')}</strong>
                      </p>

                      <div className="flex flex-wrap gap-2 pt-2">
                        {renderStatusBadge(b.status)}
                        {renderPaymentBadge(b.payment_status)}
                      </div>

                    </div>

                    <div className="flex flex-col gap-2 md:w-56">

                      {b.status !== 'diterima' && (
                        <button
                          onClick={() => handleUpdateBookingStatus(b.id, 'diterima')}
                          disabled={updatingBooking !== null}
                          className="bg-green-600 text-white px-4 py-2 rounded-lg text-sm font-bold hover:bg-green-700 disabled:bg-gray-400"
                        >
                          {updatingBooking === b.id ? 'Memproses...' : '✔️ Terima'}
                        </button>
                      )}

                      {b.status !== 'ditolak' && (
                        <button
                          onClick={() => handleUpdateBookingStatus(b.id, 'ditolak')}
                          disabled={updatingBooking !== null}
                          className="bg-red-600 text-white px-4 py-2 rounded-lg text-sm font-bold hover:bg-red-700 disabled:bg-gray-400"
                        >
                          {updatingBooking === b.id ? 'Memproses...' : '✖️ Tolak'}
                        </button>
                      )}

                      {b.status !== 'pending' && (
                        <button
                          onClick={() => handleUpdateBookingStatus(b.id, 'pending')}
                          disabled={updatingBooking !== null}
                          className="bg-gray-200 text-gray-800 px-4 py-2 rounded-lg text-sm font-bold hover:bg-gray-300 disabled:bg-gray-100"
                        >
                          ↺ Kembalikan ke Pending
                        </button>
                      )}

                    </div>

                  </div>

                </div>

              ))}

            </div>

          )}

        </div>

        {/* =====================================================
            BAGIAN 4: PESANAN DITERIMA & DITOLAK
        ===================================================== */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

          {/* PESANAN DITERIMA */}
          <div>

            <h2 className="text-xl font-bold mb-4 border-b pb-2 text-green-700">
              4. Pesanan Diterima ({acceptedBookings.length})
            </h2>

            {acceptedBookings.length === 0 ? (
              <div className="bg-white p-6 rounded-xl shadow-sm border text-center text-gray-500 text-sm">
                Belum ada pesanan yang diterima.
              </div>
            ) : (
              <div className="space-y-3">
                {acceptedBookings.map(b => (
                  <div
                    key={b.id}
                    className="bg-white p-4 rounded-xl shadow-sm border border-green-100"
                  >
                    <p className="text-xs text-gray-500">ID: {b.id}</p>
                    <p className="text-sm mt-1">
                      Driver: <strong>{b.driver_profiles?.nama_lengkap || '-'}</strong>
                    </p>
                    <p className="text-sm">
                      Tujuan: <strong>{b.tujuan || '-'}</strong>
                    </p>
                    <p className="text-sm">
                      Jadwal: <strong>{b.tanggal_mulai} {b.jam_jemput}</strong>
                    </p>
                    <p className="text-sm">
                      Total: <strong>Rp {Number(b.total_harga || 0).toLocaleString('id-ID')}</strong>
                    </p>
                    <div className="mt-2 flex gap-2">
                      {renderStatusBadge(b.status)}
                      {renderPaymentBadge(b.payment_status)}
                    </div>
                  </div>
                ))}
              </div>
            )}

          </div>

          {/* PESANAN DITOLAK */}
          <div>

            <h2 className="text-xl font-bold mb-4 border-b pb-2 text-red-700">
              5. Pesanan Ditolak ({rejectedBookings.length})
            </h2>

            {rejectedBookings.length === 0 ? (
              <div className="bg-white p-6 rounded-xl shadow-sm border text-center text-gray-500 text-sm">
                Belum ada pesanan yang ditolak.
              </div>
            ) : (
              <div className="space-y-3">
                {rejectedBookings.map(b => (
                  <div
                    key={b.id}
                    className="bg-white p-4 rounded-xl shadow-sm border border-red-100"
                  >
                    <p className="text-xs text-gray-500">ID: {b.id}</p>
                    <p className="text-sm mt-1">
                      Driver: <strong>{b.driver_profiles?.nama_lengkap || '-'}</strong>
                    </p>
                    <p className="text-sm">
                      Tujuan: <strong>{b.tujuan || '-'}</strong>
                    </p>
                    <p className="text-sm">
                      Jadwal: <strong>{b.tanggal_mulai} {b.jam_jemput}</strong>
                    </p>
                    <p className="text-sm">
                      Total: <strong>Rp {Number(b.total_harga || 0).toLocaleString('id-ID')}</strong>
                    </p>
                    <div className="mt-2 flex gap-2">
                      {renderStatusBadge(b.status)}
                      {renderPaymentBadge(b.payment_status)}
                    </div>
                  </div>
                ))}
              </div>
            )}

          </div>

        </div>

      </div>

    </div>
  )
}