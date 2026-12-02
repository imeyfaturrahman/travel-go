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

  const fetchData = async () => {
    setLoading(true)
    
    // 1. Ambil HANYA driver yang sudah terverifikasi
    const { data: driversData } = await supabase
      .from('driver_profiles')
      .select('*')
      .eq('is_verified', true) // <-- FILTER VERIFIKASI
    
    // 2. Ambil data booking (Hanya yang tanggal selesainya hari ini atau di masa depan)
    const today = new Date().toISOString().split('T')[0]
    const { data: bookingsData } = await supabase
      .from('bookings')
      .select('*')
      .in('status', ['pending', 'diterima'])
      .gte('tanggal_selesai', today)

    if (driversData) {
      setDrivers(driversData)
      setFilteredDrivers(driversData)
      const negaras = Array.from(new Set(driversData.map(d => d.negara).filter(Boolean)))
      setNegaraList(negaras as string[])
    }
    
    if (bookingsData) setBookings(bookingsData)
    
    setLoading(false)
  }

  useEffect(() => {
    fetchData()
  }, [])

  // Filter Logic (Sama seperti sebelumnya)
  const handleNegaraChange = (negara: string) => {
    setSelectedNegara(negara); setSelectedProvinsi(''); setSelectedKota('')
    if (!negara) { setProvinsiList([]); setKotaList([]); setFilteredDrivers(drivers); return }
    const driversInNegara = drivers.filter(d => d.negara === negara)
    setProvinsiList(Array.from(new Set(driversInNegara.map(d => d.provinsi).filter(Boolean))) as string[])
    setKotaList([]); setFilteredDrivers(driversInNegara)
  }

  const handleProvinsiChange = (provinsi: string) => {
    setSelectedProvinsi(provinsi); setSelectedKota('')
    if (!provinsi) { setKotaList([]); setFilteredDrivers(drivers.filter(d => d.negara === selectedNegara)); return }
    const driversInProvinsi = drivers.filter(d => d.negara === selectedNegara && d.provinsi === provinsi)
    setKotaList(Array.from(new Set(driversInProvinsi.map(d => d.kabupaten_kota).filter(Boolean))) as string[])
    setFilteredDrivers(driversInProvinsi)
  }

  const handleKotaChange = (kota: string) => {
    setSelectedKota(kota)
    if (!kota) { setFilteredDrivers(drivers.filter(d => d.negara === selectedNegara && d.provinsi === selectedProvinsi)); return }
    setFilteredDrivers(drivers.filter(d => d.negara === selectedNegara && d.provinsi === selectedProvinsi && d.kabupaten_kota === kota))
  }

  const resetFilter = () => {
    setSelectedNegara(''); setSelectedProvinsi(''); setSelectedKota('')
    setProvinsiList([]); setKotaList([]); setFilteredDrivers(drivers)
  }

  // FUNGSI CEK KETERSEDIAAN (Sama seperti sebelumnya)
  const getDriverStatus = (driverId: string) => {
    const driverBookings = bookings.filter(b => b.driver_id === driverId)
    
    if (driverBookings.length === 0) {
      return { isAvailable: true, selesaiDate: null }
    }

    let latestEnd = new Date(0)
    
    driverBookings.forEach(b => {
      let bEnd
      if (b.tanggal_selesai && b.jam_selesai) {
        bEnd = new Date(`${b.tanggal_selesai}T${b.jam_selesai}`)
      } else {
        const bStart = new Date(`${b.tanggal_mulai}T${b.jam_jemput || '08:00'}`)
        bEnd = new Date(bStart.getTime() + ((b.total_jam || 8) * 60 * 60 * 1000))
      }
      if (!isNaN(bEnd.getTime()) && bEnd > latestEnd) latestEnd = bEnd
    })

    // Tambah jeda 8 jam
    const cooldownEnd = new Date(latestEnd.getTime() + (8 * 60 * 60 * 1000))
    const now = new Date()

    if (now > cooldownEnd) {
      return { isAvailable: true, selesaiDate: null }
    }

    const dateStr = cooldownEnd.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
    const timeStr = cooldownEnd.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })

    return { 
      isAvailable: false, 
      selesaiDate: `${dateStr} jam ${timeStr}` 
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 text-black p-6 md:p-10">
      <div className="max-w-5xl mx-auto">
        
        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-center mb-8 gap-4">
          <div>
            <h1 className="text-3xl font-extrabold text-gray-800">Cari Driver Travel</h1>
            <p className="text-gray-500 mt-1">Temukan driver terbaik di wilayah Anda.</p>
          </div>
          <button onClick={() => router.push('/')} className="bg-gray-800 text-white px-4 py-2 rounded-lg hover:bg-gray-900 transition shadow-sm">
            ⬅ Kembali ke Dashboard
          </button>
        </div>

        {/* Filter */}
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 mb-8">
          <div className="flex flex-col md:flex-row gap-4 items-end">
            <div className="flex-1 w-full">
              <label className="block text-sm font-bold mb-2">1. Pilih Negara</label>
              <select value={selectedNegara} onChange={(e) => handleNegaraChange(e.target.value)} className="w-full border p-3 rounded-xl focus:ring-2 focus:ring-blue-200 outline-none bg-gray-50">
                <option value="">Semua Negara</option>
                {negaraList.map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
            <div className="flex-1 w-full">
              <label className={`block text-sm font-bold mb-2 ${!selectedNegara && 'text-gray-400'}`}>2. Pilih Provinsi</label>
              <select value={selectedProvinsi} onChange={(e) => handleProvinsiChange(e.target.value)} disabled={!selectedNegara} className="w-full border p-3 rounded-xl focus:ring-2 focus:ring-blue-200 outline-none bg-gray-50 disabled:opacity-50">
                <option value="">Semua Provinsi</option>
                {provinsiList.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div className="flex-1 w-full">
              <label className={`block text-sm font-bold mb-2 ${!selectedProvinsi && 'text-gray-400'}`}>3. Pilih Kota</label>
              <select value={selectedKota} onChange={(e) => handleKotaChange(e.target.value)} disabled={!selectedProvinsi} className="w-full border p-3 rounded-xl focus:ring-2 focus:ring-blue-200 outline-none bg-gray-50 disabled:opacity-50">
                <option value="">Semua Kota</option>
                {kotaList.map(k => <option key={k} value={k}>{k}</option>)}
              </select>
            </div>
            <button onClick={resetFilter} className="bg-red-50 text-red-600 px-4 py-3 rounded-xl font-bold hover:bg-red-100 transition w-full md:w-auto">Reset</button>
          </div>
        </div>

        {/* DAFTAR DRIVER */}
        {loading ? (
          <div className="text-center py-20 text-gray-500 font-medium">Mencari driver terbaik...</div>
        ) : filteredDrivers.length === 0 ? (
          <div className="bg-white p-10 rounded-2xl shadow-sm border border-gray-100 text-center text-gray-500">
            <div className="text-5xl mb-4">🚗</div>
            <p className="text-lg">Tidak ada driver terverifikasi yang ditemukan di wilayah ini.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredDrivers.map((driver) => {
              const status = getDriverStatus(driver.id);

              return (
                <div key={driver.id} className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden hover:shadow-lg transition duration-300 flex flex-col">
                  <div className="p-6 flex-grow">
                    
                    <div className="flex items-center gap-4 mb-4">
                      <div className="w-16 h-16 rounded-full bg-gray-200 overflow-hidden flex-shrink-0 border-2 border-blue-100">
                        {driver.avatar_url ? (
                          <img src={driver.avatar_url} alt={driver.nama_lengkap} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-2xl">👤</div>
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
                          <span className="text-yellow-500 text-sm">⭐</span>
                          <span className="font-bold text-sm">{Number(driver.rating_avg || 0).toFixed(1)}</span>
                          <span className="text-xs text-gray-500">({driver.total_ulasan || 0} ulasan)</span>
                        </div>
                        {/* Badge Terverifikasi */}
                        {driver.is_verified && (
                          <span className="inline-block mt-1 bg-green-100 text-green-700 text-[10px] font-bold px-2 py-0.5 rounded flex items-center gap-1 w-max">
                            ✔️ Terverifikasi
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="bg-gray-50 rounded-xl p-3 mb-4 text-sm text-gray-700">
                      <p className="flex items-start gap-2">
                        <span className="text-blue-500">📍</span>
                        <span>
                          {driver.kabupaten_kota}, {driver.provinsi}<br/>
                          <span className="text-xs text-gray-500">{driver.negara}</span>
                        </span>
                      </p>
                    </div>

                    <div className="text-center">
                      {/* Tombol Booking Tetap Bisa Diklik */}
                      <button 
                        onClick={() => router.push(`/booking/${driver.id}`)}
                        className="w-full bg-blue-600 text-white py-3 rounded-xl font-bold hover:bg-blue-700 transition shadow-md"
                      >
                        Booking Driver
                      </button>
                      
                      {/* Keterangan Tour (Hanya Tampil Jika Sibuk) */}
                      {!status.isAvailable && status.selesaiDate && (
                        <p className="text-xs text-red-500 mt-2 font-medium">
                          *Masih ada tour sampai {status.selesaiDate}
                        </p>
                      )}

                      <button 
                        onClick={() => router.push(`/driver/${driver.id}`)}
                        className="w-full mt-2 bg-white border border-gray-300 text-gray-700 py-2 rounded-xl font-bold hover:bg-gray-50 transition">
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