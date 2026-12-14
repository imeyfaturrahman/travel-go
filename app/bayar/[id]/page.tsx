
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

  // STATE INPUT FOTO
  const [isReplacing, setIsReplacing] = useState(false)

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
  // FUNGSI UPLOAD / GANTI BUKTI TRANSFER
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

    // =================================================
    // CEK STATUS PEMBAYARAN
    // =================================================

    if (booking.payment_status === 'paid_off') {
      alert(
        'Pembayaran sudah selesai dan diverifikasi Admin. Bukti transfer tidak dapat diganti lagi.'
      )

      input.value = ''
      return
    }

    // =================================================
    // CEK FORMAT FILE
    // =================================================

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

    // =================================================
    // CEK UKURAN FILE MAKSIMAL 5 MB
    // =================================================

    if (file.size > 5 * 1024 * 1024) {
      alert('Ukuran gambar maksimal 5 MB!')
      input.value = ''
      return
    }

    // =================================================
    // CEK APAKAH INI UPLOAD PERTAMA ATAU PENGGANTIAN
    // =================================================

    const buktiLama = booking.payment_proof_url

    const menggantiBukti = Boolean(buktiLama)

    if (menggantiBukti) {
      const konfirmasi = confirm(
        'Anda yakin ingin mengganti foto bukti transfer sebelumnya dengan foto baru? Bukti terbaru akan digunakan untuk pemeriksaan Admin.'
      )

      if (!konfirmasi) {
        input.value = ''
        return
      }
    }

    setUploading(true)
    setPesan('')
    setIsReplacing(menggantiBukti)

    try {
      // =================================================
      // 1. BUAT NAMA FILE BARU
      // =================================================

      // Setiap upload memiliki nama berbeda.
      // File sebelumnya tidak ditimpa.
      const extension =
        file.name.split('.').pop()?.toLowerCase() || 'jpg'

      const fileName =
        `${bookingId}/bukti-dp-${bookingId}-${Date.now()}.${extension}`

      // =================================================
      // 2. UPLOAD FOTO KE SUPABASE STORAGE
      // =================================================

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

      // =================================================
      // 3. AMBIL URL PUBLIK FOTO BARU
      // =================================================

      const { data: publicUrlData } = supabase
        .storage
        .from('bukti-transfer')
        .getPublicUrl(fileName)

      const publicUrl = publicUrlData?.publicUrl

      if (!publicUrl) {
        throw new Error('URL bukti transfer gagal dibuat.')
      }

      // =================================================
      // 4. UPDATE URL FOTO DI TABEL BOOKINGS
      // =================================================

      // URL lama diganti dengan URL foto terbaru.
      // Status tetap dp_paid selama belum paid_off.
      const { data: updatedBooking, error: updateError } =
        await supabase
          .from('bookings')
          .update({
            payment_proof_url: publicUrl,
            payment_status: 'dp_paid',
          })
          .eq('id', bookingId)
          .neq('payment_status', 'paid_off')
          .select(`
            *,
            driver_profiles(nama_lengkap, mata_uang),
            driver_cars(nama_mobil)
          `)
          .maybeSingle()

      if (updateError) {
        throw new Error(
          'Foto berhasil diunggah, tetapi gagal memperbarui data booking: ' +
          updateError.message
        )
      }

      if (!updatedBooking) {
        throw new Error(
          'Data booking tidak berhasil diperbarui. Pembayaran mungkin sudah diverifikasi atau izin UPDATE Supabase belum sesuai.'
        )
      }

      // =================================================
      // 5. SIMPAN DATA BOOKING TERBARU
      // =================================================

      setBooking(updatedBooking)

      // =================================================
      // 6. TAMPILKAN PESAN BERHASIL
      // =================================================

      if (menggantiBukti) {
        setPesan(
          'Foto bukti transfer berhasil diganti. Foto terbaru sudah tersimpan dan akan digunakan Admin untuk verifikasi.'
        )
      } else {
        setPesan(
          'Bukti transfer berhasil dikirim. Pembayaran sedang diverifikasi oleh Admin.'
        )
      }

      // Foto lama tetap berada di Storage.
      // Namun URL pada booking sekarang menunjuk ke foto terbaru.

    } catch (error: any) {
      console.error('Kesalahan upload bukti:', error)

      alert(
        'Gagal mengunggah bukti transfer: ' +
        (error?.message || 'Terjadi kesalahan.')
      )

      // Ambil ulang data dari database.
      // Supaya bukti yang sudah tersimpan tetap tampil.
      await fetchBooking()

    } finally {
      setUploading(false)
      setIsReplacing(false)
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
          Bukti Transfer Terakhir:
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
          ✔️ Bukti transfer terbaru tersimpan di sistem TravelGo.
        </p>

        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block mt-2 text-sm text-blue-600 font-semibold hover:underline"
        >
          Lihat foto ukuran penuh ↗
        </a>

        {/* =========================================
            TOMBOL GANTI FOTO
        ========================================= */}

        {booking.payment_status !== 'paid_off' && (
          <div className="mt-5 border-t pt-4">

            <div className="bg-orange-50 border border-orange-200 p-3 rounded-lg mb-3">
              <p className="text-sm font-bold text-orange-800">
                Salah mengunggah foto?
              </p>

              <p className="text-xs text-orange-700 mt-1">
                Anda masih dapat mengganti foto bukti transfer jika salah memilih gambar. Foto terbaru akan menggantikan bukti sebelumnya pada data booking.
              </p>
            </div>

            <label
              htmlFor="ganti-bukti-transfer"
              className={`block text-center w-full py-3 rounded-xl font-bold cursor-pointer transition ${
                uploading
                  ? 'bg-gray-400 text-white cursor-not-allowed'
                  : 'bg-orange-500 text-white hover:bg-orange-600'
              }`}
            >
              {uploading
                ? 'Mengunggah Foto Baru...'
                : '🔄 Ganti Foto Bukti Transfer'}
            </label>

            <input
              id="ganti-bukti-transfer"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/jpg"
              onChange={handleUploadBukti}
              disabled={uploading}
              className="hidden"
            />

            <p className="text-xs text-gray-500 text-center mt-2">
              Format JPG, JPEG, PNG, atau WEBP. Maksimal 5 MB.
            </p>

          </div>
        )}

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
            HATI-HATI DENGAN PENIPUAN! Jangan transfer ke rekening selain yang tercantum di atas.
            JIKA DRIVER MEMBATALKAN, MAKA CUSTAMER CHAT ADMIN DI ICON WHATSAPP DASHBOARD UNTUK DP/BIAYA YANG DITRANSFER AKAN
            DIKEMBALIKAN 1x24 JAM.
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
                  Admin telah mengonfirmasi pembayaran Anda.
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
                  Jika salah mengunggah foto, gunakan tombol Ganti Foto Bukti Transfer di atas. Admin akan memeriksa foto terbaru.
                </p>

              </div>

            )}

          </div>

        ) : (

          /* =====================================================
              FORM UPLOAD BUKTI TRANSFER PERTAMA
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

        {/* =====================================================
            STATUS UPLOAD / GANTI FOTO
        ===================================================== */}

        {uploading && (
          <div className="mt-4 text-center bg-blue-50 text-blue-700 p-3 rounded-lg">
            <p className="font-bold">
              {isReplacing
                ? 'Sedang mengganti foto bukti transfer...'
                : 'Sedang mengunggah bukti transfer...'}
            </p>

            <p className="text-xs mt-1">
              Mohon jangan menutup halaman ini.
            </p>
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
