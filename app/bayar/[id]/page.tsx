
'use client'

import { Suspense, useEffect, useState, useCallback } from 'react'
import { supabase } from '../../supabase'
import { useParams, useRouter } from 'next/navigation'

function BayarDPContent() {
  const params = useParams()
  const bookingId = params?.id as string
  const router = useRouter()

  const [booking, setBooking] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [pesan, setPesan] = useState('')

  const formatCurrency = (
    amount: number,
    currency: string = 'IDR'
  ) => {
    try {
      return new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: currency || 'IDR',
        minimumFractionDigits: 0,
      }).format(amount || 0)
    } catch {
      return `${currency || 'IDR'} ${amount || 0}`
    }
  }

  // =====================================================
  // FUNGSI AMBIL DATA BOOKING DARI SUPABASE
  // =====================================================
  const fetchBooking = useCallback(async () => {
    if (!bookingId) {
      setLoading(false)
      return
    }

    setLoading(true)

    try {
      const { data, error } = await supabase
        .from('bookings')
        .select(`
          *,
          driver_profiles(nama_lengkap, mata_uang),
          driver_cars(nama_mobil)
        `)
        .eq('id', bookingId)
        .single()

      if (error) {
        throw error
      }

      if (data) {
        // Ambil seluruh data termasuk payment_proof_url
        setBooking(data)
      } else {
        setBooking(null)
      }
    } catch (error: any) {
      console.error('Gagal mengambil data booking:', error)
      setBooking(null)
    } finally {
      setLoading(false)
    }
  }, [bookingId])

  // =====================================================
  // LOAD DATA SAAT HALAMAN DIBUKA
  // =====================================================
  useEffect(() => {
    fetchBooking()
  }, [fetchBooking])

  // =====================================================
  // FUNGSI UPLOAD BUKTI TRANSFER
  // =====================================================
  const handleUploadBukti = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const input = e.target
    const file = input.files?.[0]

    if (!file || !bookingId) return

    if (!booking) {
      alert('Data booking belum tersedia.')
      input.value = ''
      return
    }

    // Cegah upload ulang jika bukti sudah tersimpan
    if (
      booking.payment_proof_url ||
      booking.payment_status === 'dp_paid' ||
      booking.payment_status === 'paid_off'
    ) {
      alert('Bukti transfer sudah tersimpan. Tidak perlu upload ulang.')
      input.value = ''
      return
    }

    // Hanya menerima file gambar
    const allowedTypes = [
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/jpg',
    ]

    if (!allowedTypes.includes(file.type)) {
      alert('Format file harus JPG, JPEG, PNG, atau WEBP.')
      input.value = ''
      return
    }

    // Maksimal 5 MB
    if (file.size > 5 * 1024 * 1024) {
      alert('Ukuran gambar maksimal 5 MB!')
      input.value = ''
      return
    }

    setUploading(true)
    setPesan('')

    try {
      // 1. Buat nama file unik
      // File lama tidak akan ditimpa
      const extension =
        file.name.split('.').pop()?.toLowerCase() || 'jpg'

      const fileName =
        `${bookingId}/bukti-dp-${bookingId}-${Date.now()}.${extension}`

      // 2. Upload ke Supabase Storage
      const { error: uploadError } = await supabase
        .storage
        .from('bukti-transfer')
        .upload(fileName, file, {
          cacheControl: '3600',
          upsert: false,
          contentType: file.type,
        })

      if (uploadError) {
        throw uploadError
      }

      // 3. Ambil URL publik
      const { data: publicUrlData } = supabase
        .storage
        .from('bukti-transfer')
        .getPublicUrl(fileName)

      const publicUrl = publicUrlData?.publicUrl

      if (!publicUrl) {
        throw new Error('URL bukti transfer gagal dibuat.')
      }

      // 4. Simpan URL dan status ke database
      const { data: updatedBooking, error: updateError } =
        await supabase
          .from('bookings')
          .update({
            payment_proof_url: publicUrl,
            payment_status: 'dp_paid',
          })
          .eq('id', bookingId)
          .select(`
            *,
            driver_profiles(nama_lengkap, mata_uang),
            driver_cars(nama_mobil)
          `)
          .maybeSingle()

      if (updateError) {
        throw new Error(
          'File berhasil diunggah, tetapi gagal menyimpan URL ke booking: ' +
          updateError.message
        )
      }

      if (!updatedBooking) {
        throw new Error(
          'File berhasil diunggah, tetapi data booking tidak berhasil diperbarui. Periksa izin UPDATE pada tabel bookings.'
        )
      }

      // 5. Simpan data terbaru ke state
      setBooking(updatedBooking)

      setPesan(
        'Bukti transfer berhasil dikirim. Pembayaran sedang diverifikasi oleh Admin.'
      )

      // Tidak menghapus file dan tidak pindah halaman

    } catch (error: any) {
      console.error('Kesalahan upload bukti:', error)

      alert(
        'Gagal mengunggah bukti transfer: ' +
        (error?.message || 'Terjadi kesalahan.')
      )

      // Ambil ulang data dari database
      // untuk memastikan bukti yang sudah tersimpan tetap muncul
      await fetchBooking()

    } finally {
      setUploading(false)
      input.value = ''
    }
  }

  // =====================================================
  // PREVIEW BUKTI TRANSFER
  // =====================================================
  const renderBuktiTransfer = () => {
    const url = booking?.payment_proof_url

    if (!url) return null

    return (
      <div className="mt-5 bg-white p-4 rounded-xl border">
        <p className="text-sm font-bold text-gray-700 mb-3">
          Bukti Transfer yang Telah Dikirim:
        </p>

        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="block"
        >
          <img
            src={url}
            alt="Bukti transfer pembayaran DP"
            className="w-full max-h-72 object-contain rounded-lg border bg-gray-50 p-2"
          />
        </a>

        <p className="text-xs text-green-600 mt-3">
          ✔️ Bukti transfer tersimpan di sistem TravelGo.
        </p>

        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block mt-2 text-sm text-blue-600 font-semibold hover:underline"
        >
          Lihat foto ukuran penuh ↗
        </a>
      </div>
    )
  }

  // =====================================================
  // TAMPILAN LOADING
  // =====================================================
  if (loading) {
    return (
      <div className="p-10 text-center">
        Memuat data pembayaran...
      </div>
    )
  }

  if (!booking) {
    return (
      <div className="p-10 text-center">
        <p className="mb-4">Pesanan tidak ditemukan.</p>

        <button
          onClick={() => router.push('/pesanan-saya')}
          className="bg-gray-800 text-white px-5 py-2 rounded-lg"
        >
          Kembali
        </button>
      </div>
    )
  }

  // =====================================================
  // STATUS PEMBAYARAN
  // =====================================================

  // URL bukti juga diperiksa supaya bukti tetap muncul
  // meskipun status pembayaran belum sesuai.
  const buktiSudahDikirim =
    Boolean(booking.payment_proof_url) ||
    booking.payment_status === 'dp_paid' ||
    booking.payment_status === 'paid_off'

  const pembayaranSelesai =
    booking.payment_status === 'paid_off'

  // =====================================================
  // TAMPILAN UTAMA
  // =====================================================
  return (
    <div className="min-h-screen bg-gray-50 p-6 md:p-10 text-black">

      <div className="max-w-md mx-auto bg-white p-6 md:p-8 rounded-2xl shadow-sm border border-gray-100">

        {/* JUDUL */}
        <h1 className="text-2xl font-bold mb-6 border-b pb-4 text-center">
          Pembayaran DP
        </h1>

        {/* INFORMASI TOTAL DP */}
        <div className="bg-blue-50 p-4 rounded-xl mb-6 text-center">

          <p className="text-sm text-gray-600">
            Total DP yang harus dibayar:
          </p>

          <p className="text-3xl font-extrabold text-blue-600 mt-1">
            {formatCurrency(
              booking.dp_amount,
              booking.driver_profiles?.mata_uang
            )}
          </p>

          <p className="text-xs text-gray-500 mt-2">
            Pesanan: {booking.driver_cars?.nama_mobil}
            {' '}({booking.driver_profiles?.nama_lengkap})
          </p>

        </div>

        {/* INFORMASI REKENING */}
        <div className="bg-yellow-50 p-4 rounded-xl border border-yellow-200 mb-6">

          <h3 className="font-bold text-gray-800 mb-2">
            Silakan Transfer ke:
          </h3>

          <div className="space-y-1 text-sm">
            <p>
              <strong>Bank:</strong> (BELUM ADA)
            </p>

            <p>
              <strong>No. Rekening:</strong> (BELUM ADA)
            </p>

            <p>
              <strong>Atas Nama:</strong> MASIH TAHAP PERKEMBANGAN
            </p>

            <p>
              <strong>KONFIRMASI CEPAT:</strong> SILAHKAN CHAT ADMIN
            </p>
          </div>

          <p className="text-xs text-red-500 mt-3 font-medium">
            *Pastikan nominal transfer sesuai dengan Total DP di atas.
            HATI-HATI TRANSAKSI DI LUAR WEBSITE. RISIKO DITANGGUNG CUSTOMER.
            JIKA DRIVER MEMBATALKAN, MAKA DP/BIAYA YANG DITRANSFER AKAN
            DIKEMBALIKAN OLEH ADMIN.
          </p>

        </div>

        {/* =====================================================
            JIKA BUKTI SUDAH DIUNGGAH
        ===================================================== */}
        {buktiSudahDikirim ? (

          <div className="text-center bg-green-50 p-5 rounded-xl border border-green-200">

            {pembayaranSelesai ? (

              <>
                <div className="text-4xl mb-3">
                  ✅
                </div>

                <p className="text-green-700 font-bold text-lg mb-2">
                  Pembayaran Telah Diverifikasi
                </p>

                <p className="text-sm text-gray-600">
                  Admin telah mengonfirmasi pembayaran DP Anda.
                </p>
              </>

            ) : (

              <>
                <div className="text-4xl mb-3">
                  🕒
                </div>

                <p className="text-yellow-700 font-bold text-lg mb-2">
                  Sedang Diverifikasi oleh Admin
                </p>

                <p className="text-sm text-gray-600">
                  Bukti transfer Anda sudah diterima dan tersimpan.
                  Silakan menunggu proses pemeriksaan oleh Admin TravelGo.
                </p>
              </>

            )}

            {/* FOTO BUKTI TRANSFER */}
            {renderBuktiTransfer()}

            {!pembayaranSelesai && (

              <div className="mt-4 bg-yellow-100 border border-yellow-200 rounded-lg p-3">

                <p className="text-sm text-yellow-800 font-medium">
                  Mohon tidak mengunggah bukti pembayaran berulang kali.
                  Admin akan memeriksa bukti transfer yang sudah Anda kirim.
                </p>

              </div>

            )}

          </div>

        ) : (

          /* =====================================================
              FORM UPLOAD BUKTI TRANSFER
          ===================================================== */
          <div>

            <label className="block text-sm font-bold mb-2">
              Unggah Bukti Transfer
            </label>

            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/jpg"
              onChange={handleUploadBukti}
              disabled={uploading}
              className="w-full border p-2 rounded-xl bg-gray-50 mb-4 disabled:opacity-50"
            />

            <p className="text-xs text-gray-500 mb-3">
              Format gambar JPG, JPEG, PNG, atau WEBP.
              Maksimal ukuran 5 MB.
            </p>

            {uploading && (

              <div className="text-center bg-blue-50 text-blue-600 p-3 rounded-lg">

                <p className="font-medium">
                  Sedang mengunggah bukti transfer...
                </p>

                <p className="text-xs mt-1">
                  Mohon jangan menutup halaman ini.
                </p>

              </div>

            )}

          </div>

        )}

        {/* PESAN HASIL UPLOAD */}
        {pesan && (

          <p className="mt-4 text-center font-medium text-green-700 bg-green-50 p-3 rounded-lg">
            {pesan}
          </p>

        )}

        {/* TOMBOL KEMBALI */}
        <button
          onClick={() => router.push('/pesanan-saya')}
          disabled={uploading}
          className="w-full mt-6 bg-gray-800 text-white py-3 rounded-xl font-bold hover:bg-gray-900 transition disabled:opacity-50"
        >
          Kembali ke Pesanan Saya
        </button>

      </div>

    </div>
  )
}

// =====================================================
// EXPORT HALAMAN
// =====================================================
export default function BayarDP() {
  return (
    <Suspense
      fallback={
        <div className="p-10 text-center">
          Memuat data pembayaran...
        </div>
      }
    >
      <BayarDPContent />
    </Suspense>
  )
}
