'use client'

import { Suspense, useEffect, useState } from 'react'
import { supabase } from '../../supabase'
import { useParams, useRouter } from 'next/navigation'

function ProfilDriverPublikContent() {
  const params = useParams()
  const driverId = params?.id as string
  const router = useRouter()
  const [driver, setDriver] = useState<any>(null)
  const [reviews, setReviews] = useState<any[]>([])
  const [cars, setCars] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  // Fungsi Format Mata Uang Dinamis
  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: driver?.mata_uang || 'IDR',
      minimumFractionDigits: 0
    }).format(amount)
  }

  useEffect(() => {
    if (!driverId) return

    const fetchData = async () => {
      // 1. Ambil data profil driver
      const { data: driverData } = await supabase
        .from('driver_profiles')
        .select('*')
        .eq('id', driverId)
        .single()
      
      // 2. Ambil data mobil milik driver ini
      const { data: carsData } = await supabase
        .from('driver_cars')
        .select('*')
        .eq('driver_id', driverId)

      // 3. Ambil ulasan TANPA data email (Agar tidak diblokir RLS)
      const { data: reviewsData, error: reviewsError } = await supabase
        .from('reviews')
        .select('*')
        .eq('driver_id', driverId)
        .order('created_at', { ascending: false })

      if (reviewsError) console.error("Gagal mengambil ulasan:", reviewsError)

      setDriver(driverData)
      setCars(carsData || [])
      setReviews(reviewsData || [])
      setLoading(false)
    }
    fetchData()
  }, [driverId])

  // Fungsi menyamarkan ID Customer (Pengganti Email)
  const maskCustomerId = (id: string) => {
    if (!id) return 'Customer Anonim'
    // Menampilkan 4 huruf pertama dari ID
    return `Customer ${id.substring(0, 4)}***`
  }

  if (loading) return <div className="p-10 text-center">Memuat profil...</div>
  if (!driver) return <div className="p-10 text-center">Driver tidak ditemukan.</div>

  return (
    <div className="min-h-screen bg-gray-50 p-6 md:p-10 text-black">
      <div className="max-w-4xl mx-auto">
        <button onClick={() => router.back()} className="mb-6 text-blue-600 hover:underline font-semibold">← Kembali</button>
        
        {/* Kartu Profil Utama Driver */}
        <div className="bg-white p-6 md:p-8 rounded-2xl shadow-sm border border-gray-100 mb-8 flex flex-col md:flex-row items-center gap-6">
          <div className="w-32 h-32 rounded-full bg-gray-200 overflow-hidden flex-shrink-0 border-4 border-blue-50">
            {driver.avatar_url ? (
              <img src={driver.avatar_url} alt={driver.nama_lengkap} className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-5xl">👤</div>
            )}
          </div>
          <div className="text-center md:text-left flex-grow">
            <h1 className="text-3xl font-extrabold capitalize text-gray-800">{driver.nama_lengkap}</h1>
            <p className="text-gray-500 mt-1 flex items-center justify-center md:justify-start gap-1">
              📍 {driver.kabupaten_kota}, {driver.provinsi}, {driver.negara}
            </p>
            <div className="flex items-center justify-center md:justify-start gap-2 mt-3 bg-yellow-50 w-max mx-auto md:mx-0 px-3 py-1 rounded-lg border border-yellow-100">
              <span className="text-yellow-500 text-xl">⭐</span>
              <span className="font-bold text-lg text-yellow-700">{Number(driver.rating_avg || 0).toFixed(1)}</span>
              <span className="text-sm text-yellow-600">({driver.total_ulasan || 0} ulasan)</span>
            </div>
          </div>
          <div className="w-full md:w-auto">
            <button 
              onClick={() => router.push(`/booking/${driver.id}`)}
              className="w-full bg-blue-600 text-white py-3 px-8 rounded-xl font-bold hover:bg-blue-700 transition shadow-md">
              Booking Driver Ini
            </button>
          </div>
        </div>

        {/* BAGIAN DAFTAR MOBIL */}
        <h2 className="text-2xl font-bold mb-4 text-gray-800">Armada Mobil Tersedia</h2>
        {cars.length === 0 ? (
          <div className="bg-white p-6 rounded-xl shadow-sm border text-gray-500 mb-8">
            Driver ini belum mendaftarkan mobilnya.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-10">
            {cars.map((car) => (
              <div key={car.id} className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden flex flex-col">
                <div className="h-48 bg-gray-100 w-full relative">
                  {car.foto_url ? (
                    <img src={car.foto_url} alt={car.nama_mobil} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-6xl text-gray-300">🚗</div>
                  )}
                </div>
                <div className="p-5 flex-grow">
                  <h3 className="font-bold text-xl text-gray-800">{car.nama_mobil}</h3>
                  <p className="text-sm font-semibold text-gray-500 mb-3 uppercase tracking-wider">{car.plat_nomor}</p>
                  
                  <div className="flex gap-4 text-sm text-gray-600 mb-4 bg-gray-50 p-3 rounded-lg">
                    <span className="flex items-center gap-1">👥 {car.kapasitas_seat} Kursi</span>
                    <span className="flex items-center gap-1">🧳 {car.kapasitas_bagasi}</span>
                  </div>

                  <p className="text-sm text-gray-700 mb-4">
                    <strong className="block mb-1">Fasilitas:</strong>
                    {car.fasilitas || '-'}
                  </p>
                  
                  {/* FORMAT HARGA DINAMIS */}
                  <div className="grid grid-cols-2 gap-2 text-sm border-t pt-3 mt-auto">
                    <div>
                      <span className="block text-gray-500 text-xs">8 Jam</span>
                      <span className="font-bold text-gray-800">{formatCurrency(car.harga_paket_8jam || 0)}</span>
                    </div>
                    <div>
                      <span className="block text-gray-500 text-xs">12 Jam</span>
                      <span className="font-bold text-gray-800">{formatCurrency(car.harga_paket_12jam || 0)}</span>
                    </div>
                    {car.harga_paket_harian > 0 && (
                      <div>
                        <span className="block text-gray-500 text-xs">Harian (24 Jam)</span>
                        <span className="font-bold text-green-600">{formatCurrency(car.harga_paket_harian || 0)}</span>
                      </div>
                    )}
                    <div>
                      <span className="block text-gray-500 text-xs">Kelebihan / Jam</span>
                      <span className="font-bold text-orange-600">{formatCurrency(car.harga_per_jam_lebih || 0)}</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* BAGIAN ULASAN CUSTOMER */}
        <h2 className="text-2xl font-bold mb-4 text-gray-800">Ulasan dari Customer</h2>
        {reviews.length === 0 ? (
          <div className="bg-white p-8 rounded-xl shadow-sm border text-gray-500 text-center">
            Belum ada ulasan untuk driver ini.
          </div>
        ) : (
          <div className="space-y-4">
            {reviews.map((review) => (
              <div key={review.id} className="bg-white p-5 rounded-xl shadow-sm border border-gray-100">
                <div className="flex justify-between items-start mb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-yellow-500 text-lg">{'⭐'.repeat(review.rating)}</span>
                    <span className="text-sm font-medium text-gray-400">
                      {new Date(review.created_at).toLocaleDateString('id-ID', { year: 'numeric', month: 'long', day: 'numeric' })}
                    </span>
                  </div>
                  {/* TAMPILKAN ID CUSTOMER YANG DISAMARKAN */}
                  <span className="text-xs font-bold text-gray-600 bg-gray-100 px-3 py-1 rounded-md">
                    {maskCustomerId(review.customer_id)}
                  </span>
                </div>
                <p className="text-gray-700 leading-relaxed">{review.komentar || 'Tidak ada komentar.'}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export default function ProfilDriverPublik() {
  return (
    <Suspense fallback={<div className="p-10 text-center">Memuat profil...</div>}>
      <ProfilDriverPublikContent />
    </Suspense>
  )
}