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

  const formatCurrency = (amount: number, currency: string = 'IDR') => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: currency || 'IDR',
      minimumFractionDigits: 0
    }).format(amount || 0)
  }

  const fetchBooking = useCallback(async () => {
    if (!bookingId) {
      setLoading(false)
      return
    }

    const { data } = await supabase
      .from('bookings')
      .select(`
        *,
        driver_profiles(nama_lengkap, mata_uang),
        driver_cars(nama_mobil)
      `)
      .eq('id', bookingId)
      .single()

    if (data) setBooking(data)
    setLoading(false)
  }, [bookingId])

  useEffect(() => {
    fetchBooking()
  }, [fetchBooking])

  const handleUploadBukti = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !bookingId) return
    setUploading(true)

    const fileName = `bukti-dp-${bookingId}-${Date.now()}.${file.name.split('.').pop()}`
    const { error: uploadError } = await supabase.storage.from('bukti-transfer').upload(fileName, file)

    if (uploadError) {
      alert('Gagal upload bukti: ' + uploadError.message)
      setUploading(false)
      return
    }

    const { data } = supabase.storage.from('bukti-transfer').getPublicUrl(fileName)

    const { error } = await supabase
      .from('bookings')
      .update({
        payment_proof_url: data.publicUrl,
        payment_status: 'dp_paid'
      })
      .eq('id', bookingId)

    if (error) {
      alert('Gagal update status: ' + error.message)
      setUploading(false)
    } else {
      setPesan('Bukti transfer berhasil diunggah! Mengarahkan ke halaman Pesanan Saya...')
      setTimeout(() => {
        router.push('/pesanan-saya')
      }, 1500)
    }
  }

  if (loading) return <div className="p-10 text-center">Memuat data pembayaran...</div>
  if (!booking) return <div className="p-10 text-center">Pesanan tidak ditemukan.</div>

  return (
    <div className="min-h-screen bg-gray-50 p-6 md:p-10 text-black">
      <div className="max-w-md mx-auto bg-white p-6 md:p-8 rounded-2xl shadow-sm border border-gray-100">

        <h1 className="text-2xl font-bold mb-6 border-b pb-4 text-center">Pembayaran DP</h1>

        <div className="bg-blue-50 p-4 rounded-xl mb-6 text-center">
          <p className="text-sm text-gray-600">Total DP yang harus dibayar:</p>
          <p className="text-3xl font-extrabold text-blue-600 mt-1">
            {formatCurrency(booking.dp_amount, booking.driver_profiles?.mata_uang)}
          </p>
          <p className="text-xs text-gray-500 mt-2">
            Pesanan: {booking.driver_cars?.nama_mobil} ({booking.driver_profiles?.nama_lengkap})
          </p>
        </div>

        <div className="bg-yellow-50 p-4 rounded-xl border border-yellow-200 mb-6">
          <h3 className="font-bold text-gray-800 mb-2">Silakan Transfer ke:</h3>
          <div className="space-y-1 text-sm">
            <p><strong>Bank:</strong> BCA (Contoh)</p>
            <p><strong>No. Rekening:</strong> 1234567890</p>
            <p><strong>Atas Nama:</strong> PT TravelGo Indonesia</p>
          </div>
          <p className="text-xs text-red-500 mt-3 font-medium">
            *Pastikan nominal transfer sesuai dengan Total DP di atas.
          </p>
        </div>

        {booking.payment_status === 'dp_paid' || booking.payment_status === 'paid_off' ? (
          <div className="text-center bg-green-50 p-4 rounded-xl border border-green-200">
            <p className="text-green-700 font-bold mb-2">✅ Bukti Transfer Telah Diunggah</p>
            <p className="text-sm text-gray-600 mb-3">Menunggu verifikasi dari Admin.</p>
            {booking.payment_proof_url && (
              <img src={booking.payment_proof_url} alt="Bukti" className="w-full max-h-48 object-contain rounded border bg-white mt-2" />
            )}
          </div>
        ) : (
          <div>
            <label className="block text-sm font-bold mb-2">Unggah Bukti Transfer</label>
            <input
              type="file"
              accept="image/*"
              onChange={handleUploadBukti}
              disabled={uploading}
              className="w-full border p-2 rounded-xl bg-gray-50 mb-4"
            />
            {uploading && <p className="text-blue-500 text-sm">Sedang mengunggah...</p>}
          </div>
        )}

        {pesan && <p className="mt-4 text-center font-medium text-green-600 bg-green-50 p-3 rounded-lg">{pesan}</p>}

        <button
          onClick={() => router.push('/pesanan-saya')}
          className="w-full mt-6 bg-gray-800 text-white py-3 rounded-xl font-bold hover:bg-gray-900 transition"
        >
          Kembali ke Pesanan Saya
        </button>
      </div>
    </div>
  )
}

export default function BayarDP() {
  return (
    <Suspense fallback={<div className="p-10 text-center">Memuat data pembayaran...</div>}>
      <BayarDPContent />
    </Suspense>
  )
}