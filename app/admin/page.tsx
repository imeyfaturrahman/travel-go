
'use client'

import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { useRouter } from 'next/navigation'

export default function AdminPage() {
  const [drivers, setDrivers] = useState<any[]>([])
  const [bookings, setBookings] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [verifyingDriver, setVerifyingDriver] = useState<string | null>(null)
  const [verifyingPayment, setVerifyingPayment] = useState<string | null>(null)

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

    console.log('DATA PEMBAYARAN DP:', data)

    setBookings(data || [])
  }, [])

  // =====================================================
  // MUAT ULANG SEMUA DATA
  // =====================================================
  const handleRefresh = async () => {
    setRefreshing(true)

    await Promise.all([
      fetchDrivers(),
      fetchBookings()
    ])

    setRefreshing(false)
  }

  // =====================================================
  // CEK ADMIN DAN AKTIFKAN REALTIME
  // =====================================================
  useEffect(() => {
    let active = true
    let channel: ReturnType<typeof supabase.channel> | null = null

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
        fetchBookings()
      ])

      if (!active) return

      setLoading(false)

      // REALTIME: DETEKSI PERUBAHAN DATA BOOKING
      channel = supabase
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
            await fetchBookings()
          }
        )
        .subscribe()
    }

    checkAdmin()

    return () => {
      active = false

      if (channel) {
        supabase.removeChannel(channel)
      }
    }
  }, [router, fetchDrivers, fetchBookings])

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

      await fetchBookings()

    } catch (err: any) {
      console.error('KESALAHAN PEMBAYARAN:', err)
      alert('Terjadi kesalahan: ' + err.message)

    } finally {
      setVerifyingPayment(null)
    }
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

      </div>

    </div>
  )
}
