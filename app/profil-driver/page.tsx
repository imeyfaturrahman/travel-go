'use client'
import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { useRouter } from 'next/navigation'

export default function ProfilDriver() {
  const [user, setUser] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [savingProfile, setSavingProfile] = useState(false)
  const [pesan, setPesan] = useState('')
  const router = useRouter()

  // State Profil
  const [namaLengkap, setNamaLengkap] = useState('')
  const [nomorHp, setNomorHp] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [mataUang, setMataUang] = useState('IDR')
  
  // State Alamat
  const [negara, setNegara] = useState('Indonesia')
  const [provinsi, setProvinsi] = useState('')
  const [kabupaten, setKabupaten] = useState('')
  const [kecamatan, setKecamatan] = useState('')
  const [desa, setDesa] = useState('')
  const [alamatLengkap, setAlamatLengkap] = useState('')
  
  // State Verifikasi Dokumen
  const [ktpUrl, setKtpUrl] = useState('')
  const [simUrl, setSimUrl] = useState('')
  const [stnkUrl, setStnkUrl] = useState('')
  const [isVerified, setIsVerified] = useState(false)
  const [uploadingDoc, setUploadingDoc] = useState(false)

  // State Daftar Mobil & Bookingan Aktif
  const [cars, setCars] = useState<any[]>([])
  const [activeBookingCars, setActiveBookingCars] = useState<string[]>([])
  
  // State Form Mobil (Tambah/Edit)
  const [showCarForm, setShowCarForm] = useState(false)
  const [editCarId, setEditCarId] = useState<string | null>(null)
  const [carName, setCarName] = useState('')
  const [carPlate, setCarPlate] = useState('')
  const [carPrice8, setCarPrice8] = useState('')
  const [carPrice12, setCarPrice12] = useState('')
  const [carPriceDaily, setCarPriceDaily] = useState('')
  const [carPriceExtra, setCarPriceExtra] = useState('')
  const [carSeat, setCarSeat] = useState('4')
  const [carBagasi, setCarBagasi] = useState('')
  const [carFasilitas, setCarFasilitas] = useState('')
  const [carPhoto, setCarPhoto] = useState<File | null>(null)
  const [existingCarPhoto, setExistingCarPhoto] = useState('')

  // Fungsi Format Harga (Menyesuaikan Mata Uang Driver)
  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: mataUang,
      minimumFractionDigits: 0
    }).format(amount)
  }

  useEffect(() => {
    fetchData()
  }, [])

  const fetchData = async () => {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) return router.push('/login')
    setUser(session.user)

    const { data: profil } = await supabase.from('driver_profiles').select('*').eq('id', session.user.id).single()
    if (profil) {
      setNamaLengkap(profil.nama_lengkap || '')
      setNomorHp(profil.nomor_hp || '')
      setAvatarUrl(profil.avatar_url || '')
      setMataUang(profil.mata_uang || 'IDR')
      setNegara(profil.negara || 'Indonesia')
      setProvinsi(profil.provinsi || '')
      setKabupaten(profil.kabupaten_kota || '')
      setKecamatan(profil.kecamatan || '')
      setDesa(profil.desa || '')
      setAlamatLengkap(profil.alamat_lengkap || '')
      
      // Verifikasi Dokumen
      setKtpUrl(profil.ktp_url || '')
      setSimUrl(profil.sim_url || '')
      setStnkUrl(profil.stnk_url || '')
      setIsVerified(profil.is_verified || false)
    }

    const { data: mobil } = await supabase.from('driver_cars').select('*').eq('driver_id', session.user.id).order('created_at', { ascending: true })
    if (mobil) setCars(mobil)

    const { data: bookings } = await supabase.from('bookings').select('car_id').eq('driver_id', session.user.id).in('status', ['pending', 'diterima'])
    if (bookings) {
      const activeIds = bookings.map(b => b.car_id).filter(id => id)
      setActiveBookingCars(activeIds)
    }

    setLoading(false)
  }

  const handleUploadAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setSavingProfile(true)
    const fileName = `avatar-${user.id}-${Math.random()}.${file.name.split('.').pop()}`
    await supabase.storage.from('avatars').upload(fileName, file)
    const { data } = supabase.storage.from('avatars').getPublicUrl(fileName)
    setAvatarUrl(data.publicUrl)
    await supabase.from('driver_profiles').update({ avatar_url: data.publicUrl }).eq('id', user.id)
    setSavingProfile(false)
  }

  const handleUploadDoc = async (e: React.ChangeEvent<HTMLInputElement>, type: 'ktp' | 'sim' | 'stnk') => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadingDoc(true)

    const fileName = `doc-${type}-${user.id}-${Date.now()}.${file.name.split('.').pop()}`
    const { error } = await supabase.storage.from('documents').upload(fileName, file)
    
    if (error) {
      alert('Gagal upload: ' + error.message)
      setUploadingDoc(false)
      return
    }

    const { data } = supabase.storage.from('documents').getPublicUrl(fileName)
    
    const updateData = { [`${type}_url`]: data.publicUrl }
    await supabase.from('driver_profiles').update(updateData).eq('id', user.id)

    if (type === 'ktp') setKtpUrl(data.publicUrl)
    if (type === 'sim') setSimUrl(data.publicUrl)
    if (type === 'stnk') setStnkUrl(data.publicUrl)

    alert(`Dokumen ${type.toUpperCase()} berhasil diunggah! Menunggu verifikasi Admin.`)
    setUploadingDoc(false)
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingProfile(true)
    await supabase.from('driver_profiles').upsert({
      id: user.id,
      nama_lengkap: namaLengkap,
      nomor_hp: nomorHp,
      avatar_url: avatarUrl,
      mata_uang: mataUang,
      negara: negara,
      provinsi: provinsi,
      kabupaten_kota: kabupaten,
      kecamatan: kecamatan,
      desa: desa,
      alamat_lengkap: alamatLengkap
    })
    setPesan('Profil dan Alamat berhasil disimpan!')
    setSavingProfile(false)
  }

  // --- FUNGSI CRUD MOBIL ---
  const resetCarForm = () => {
    setShowCarForm(false)
    setEditCarId(null)
    setCarName(''); setCarPlate(''); setCarPrice8(''); setCarPrice12(''); setCarPriceDaily(''); setCarPriceExtra('');
    setCarSeat('4'); setCarBagasi(''); setCarFasilitas(''); setCarPhoto(null); setExistingCarPhoto('');
  }

  const handleEditClick = (car: any) => {
    setEditCarId(car.id)
    setCarName(car.nama_mobil)
    setCarPlate(car.plat_nomor)
    setCarPrice8(car.harga_paket_8jam.toString())
    setCarPrice12(car.harga_paket_12jam.toString())
    setCarPriceDaily(car.harga_paket_harian?.toString() || '')
    setCarPriceExtra(car.harga_per_jam_lebih.toString())
    setCarSeat(car.kapasitas_seat?.toString() || '4')
    setCarBagasi(car.kapasitas_bagasi || '')
    setCarFasilitas(car.fasilitas || '')
    setExistingCarPhoto(car.foto_url || '')
    setCarPhoto(null)
    setShowCarForm(true)
  }

  const handleDeleteCar = async (id: string) => {
    if (!confirm('Apakah Anda yakin ingin menghapus mobil ini?')) return
    const { error } = await supabase.from('driver_cars').delete().eq('id', id)
    if (error) alert(error.message)
    else fetchData()
  }

  const handleSaveCar = async (e: React.FormEvent) => {
    e.preventDefault()
    let fotoUrl = existingCarPhoto
    
    if (carPhoto) {
      const fileName = `car-${user.id}-${Math.random()}.${carPhoto.name.split('.').pop()}`
      const { error: uploadError } = await supabase.storage.from('cars').upload(fileName, carPhoto)
      if (uploadError) return alert('Gagal upload foto: ' + uploadError.message)
      const { data } = await supabase.storage.from('cars').getPublicUrl(fileName)
      fotoUrl = data.publicUrl
    }

    const carData = {
      driver_id: user.id,
      nama_mobil: carName,
      plat_nomor: carPlate,
      foto_url: fotoUrl,
      harga_paket_8jam: parseInt(carPrice8),
      harga_paket_12jam: parseInt(carPrice12),
      harga_paket_harian: parseInt(carPriceDaily) || 0,
      harga_per_jam_lebih: parseInt(carPriceExtra),
      kapasitas_seat: parseInt(carSeat),
      kapasitas_bagasi: carBagasi,
      fasilitas: carFasilitas
    }

    let error
    if (editCarId) {
      const { error: err } = await supabase.from('driver_cars').update(carData).eq('id', editCarId)
      error = err
    } else {
      const { error: err } = await supabase.from('driver_cars').insert(carData)
      error = err
    }

    if (error) alert(error.message)
    else {
      alert(editCarId ? 'Mobil berhasil diubah!' : 'Mobil berhasil ditambahkan!')
      resetCarForm()
      fetchData()
    }
  }

  if (loading) return <div className="p-10 text-center">Memuat profil...</div>

  return (
    <div className="min-h-screen bg-gray-50 p-6 md:p-10 text-black">
      <div className="max-w-4xl mx-auto space-y-8">
        
        <div className="flex justify-between items-center">
          <h1 className="text-3xl font-extrabold">Kelola Profil & Armada</h1>
          <button onClick={() => router.push('/')} className="bg-gray-800 text-white px-4 py-2 rounded-lg">Kembali</button>
        </div>

        {/* SECTION 1: PROFIL & ALAMAT */}
        <div className="bg-white p-6 rounded-2xl shadow-sm border">
          <h2 className="text-xl font-bold mb-4">1. Profil Driver & Alamat</h2>
          <form onSubmit={handleSaveProfile} className="space-y-6">
            
            <div className="flex items-center gap-4 border-b pb-4">
              <div className="w-24 h-24 rounded-full bg-gray-200 overflow-hidden flex items-center justify-center border">
                {avatarUrl ? <img src={avatarUrl} className="w-full h-full object-cover" /> : <span className="text-4xl">👤</span>}
              </div>
              <div>
                <label className="cursor-pointer bg-blue-50 text-blue-600 px-4 py-2 rounded-lg font-semibold hover:bg-blue-100 transition">
                  Upload Foto Wajah
                  <input type="file" accept="image/*" className="hidden" onChange={handleUploadAvatar} disabled={savingProfile} />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1">Nama Lengkap</label>
                <input type="text" value={namaLengkap} onChange={(e) => setNamaLengkap(e.target.value)} required className="w-full border p-2 rounded" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Nomor HP</label>
                <input type="text" value={nomorHp} onChange={(e) => setNomorHp(e.target.value)} required className="w-full border p-2 rounded" />
              </div>
              
              <div>
                <label className="block text-sm font-medium mb-1">Mata Uang</label>
                <select value={mataUang} onChange={(e) => setMataUang(e.target.value)} className="w-full border p-2 rounded bg-white">
                  <option value="IDR">IDR (Rupiah Indonesia)</option>
                  <option value="USD">USD (Dolar Amerika)</option>
                  <option value="MYR">MYR (Ringgit Malaysia)</option>
                  <option value="SGD">SGD (Dolar Singapura)</option>
                  <option value="EUR">EUR (Euro)</option>
                  <option value="SAR">SAR (Riyal Saudi)</option>
                </select>
              </div>
            </div>

            {/* BAGIAN ALAMAT LENGKAP */}
            <div className="bg-gray-50 p-4 rounded-xl border border-gray-200">
              <h3 className="font-bold text-gray-700 mb-3">Alamat Domisili (Saat Ini)</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Negara</label>
                  <input type="text" value={negara} onChange={(e) => setNegara(e.target.value)} required className="w-full border p-2 rounded" />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Provinsi</label>
                  <input type="text" value={provinsi} onChange={(e) => setProvinsi(e.target.value)} required placeholder="Cth: Jawa Barat" className="w-full border p-2 rounded" />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Kabupaten / Kota</label>
                  <input type="text" value={kabupaten} onChange={(e) => setKabupaten(e.target.value)} required placeholder="Cth: Kota Bandung" className="w-full border p-2 rounded" />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Kecamatan</label>
                  <input type="text" value={kecamatan} onChange={(e) => setKecamatan(e.target.value)} required placeholder="Cth: Coblong" className="w-full border p-2 rounded" />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Desa / Kelurahan</label>
                  <input type="text" value={desa} onChange={(e) => setDesa(e.target.value)} required placeholder="Cth: Dago" className="w-full border p-2 rounded" />
                </div>
              </div>
              <div className="mt-4">
                <label className="block text-sm font-medium mb-1">Alamat Lengkap (Jalan, RT/RW, Patokan)</label>
                <textarea value={alamatLengkap} onChange={(e) => setAlamatLengkap(e.target.value)} required placeholder="Cth: Jl. Ir. H. Juanda No. 100, RT 01/RW 02, Dekat Kampus ITB" className="w-full border p-2 rounded h-20" />
              </div>
            </div>

            {/* BAGIAN VERIFIKASI DOKUMEN */}
            <div className="bg-yellow-50 p-4 rounded-xl border border-yellow-200 mt-4">
              <h3 className="font-bold text-gray-700 mb-3 flex items-center gap-2">
                📄 Verifikasi Dokumen
                {isVerified ? (
                  <span className="bg-green-100 text-green-700 text-xs px-2 py-1 rounded">✔️ Terverifikasi</span>
                ) : (
                  <span className="bg-red-100 text-red-700 text-xs px-2 py-1 rounded">❌ Belum Terverifikasi</span>
                )}
              </h3>
              
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* KTP */}
                <div className="bg-white p-3 rounded-lg border">
                  <p className="text-sm font-bold mb-2">Foto KTP</p>
                  <input type="file" accept="image/*" onChange={(e) => handleUploadDoc(e, 'ktp')} disabled={uploadingDoc} className="w-full text-xs mb-2" />
                  {ktpUrl && <img src={ktpUrl} alt="KTP" className="w-full h-24 object-cover rounded border" />}
                </div>
                
                {/* SIM */}
                <div className="bg-white p-3 rounded-lg border">
                  <p className="text-sm font-bold mb-2">Foto SIM A/C</p>
                  <input type="file" accept="image/*" onChange={(e) => handleUploadDoc(e, 'sim')} disabled={uploadingDoc} className="w-full text-xs mb-2" />
                  {simUrl && <img src={simUrl} alt="SIM" className="w-full h-24 object-cover rounded border" />}
                </div>
                
                {/* STNK */}
                <div className="bg-white p-3 rounded-lg border">
                  <p className="text-sm font-bold mb-2">Foto STNK</p>
                  <input type="file" accept="image/*" onChange={(e) => handleUploadDoc(e, 'stnk')} disabled={uploadingDoc} className="w-full text-xs mb-2" />
                  {stnkUrl && <img src={stnkUrl} alt="STNK" className="w-full h-24 object-cover rounded border" />}
                </div>
              </div>
              <p className="text-xs text-gray-500 mt-2">*Pastikan foto terlihat jelas. Verifikasi akan dilakukan oleh Admin.</p>
            </div>

            <button type="submit" disabled={savingProfile} className="bg-blue-600 text-white py-2 px-6 rounded-lg font-bold">
              {savingProfile ? 'Menyimpan...' : 'Simpan Profil & Alamat'}
            </button>
            {pesan && <p className="text-sm text-green-600">{pesan}</p>}
          </form>
        </div>

        {/* SECTION 2: ARMADA MOBIL (Sama seperti sebelumnya) */}
        <div className="bg-white p-6 rounded-2xl shadow-sm border">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-xl font-bold">2. Daftar Mobil Anda ({cars.length})</h2>
            {!showCarForm && (
              <button onClick={() => { resetCarForm(); setShowCarForm(true); }} className="bg-green-600 text-white px-4 py-2 rounded-lg font-bold">
                + Tambah Mobil
              </button>
            )}
          </div>

          {showCarForm && (
            <div className="bg-gray-50 p-6 rounded-xl border border-blue-200 mb-8">
              <h3 className="font-bold text-lg mb-4 text-blue-800">{editCarId ? 'Edit Data Mobil' : 'Tambah Mobil Baru'}</h3>
              <form onSubmit={handleSaveCar} className="space-y-4">
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-1">Nama Mobil / Tipe</label>
                    <input type="text" placeholder="Cth: Toyota Avanza 2022" value={carName} onChange={e => setCarName(e.target.value)} required className="w-full border p-2 rounded" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Plat Nomor</label>
                    <input type="text" placeholder="Cth: B 1234 XYZ" value={carPlate} onChange={e => setCarPlate(e.target.value)} required className="w-full border p-2 rounded" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Kapasitas Kursi (Seat)</label>
                    <input type="number" placeholder="Cth: 6" value={carSeat} onChange={e => setCarSeat(e.target.value)} required className="w-full border p-2 rounded" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Kapasitas Bagasi</label>
                    <input type="text" placeholder="Cth: Maksimal 3 Koper / 50KG" value={carBagasi} onChange={e => setCarBagasi(e.target.value)} required className="w-full border p-2 rounded" />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-1">Harga Paket 8 Jam ({mataUang})</label>
                    <input type="number" placeholder="Cth: 500000" value={carPrice8} onChange={e => setCarPrice8(e.target.value)} required className="w-full border p-2 rounded" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Harga Paket 12 Jam ({mataUang})</label>
                    <input type="number" placeholder="Cth: 700000" value={carPrice12} onChange={e => setCarPrice12(e.target.value)} required className="w-full border p-2 rounded" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Harga Paket Harian (24 Jam) - {mataUang}</label>
                    <input type="number" placeholder="Cth: 1000000" value={carPriceDaily} onChange={e => setCarPriceDaily(e.target.value)} className="w-full border p-2 rounded" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Biaya Kelebihan / Jam ({mataUang})</label>
                    <input type="number" placeholder="Cth: 50000" value={carPriceExtra} onChange={e => setCarPriceExtra(e.target.value)} required className="w-full border p-2 rounded" />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1">Fasilitas Mobil (Pisahkan dengan koma)</label>
                  <textarea placeholder="Cth: AC, Audio, Driver Ramah, BBM Termasuk" value={carFasilitas} onChange={e => setCarFasilitas(e.target.value)} required className="w-full border p-2 rounded" rows={2} />
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1">Foto Mobil {editCarId && '(Biarkan kosong jika tidak ingin ganti foto)'}</label>
                  <input type="file" accept="image/*" onChange={(e) => setCarPhoto(e.target.files?.[0] || null)} className="w-full border p-2 rounded bg-white" />
                </div>

                <div className="flex gap-2 mt-4">
                  <button type="submit" className="bg-blue-600 text-white px-6 py-2 rounded-lg font-bold">
                    {editCarId ? 'Simpan Perubahan' : 'Tambah Mobil'}
                  </button>
                  <button type="button" onClick={resetCarForm} className="bg-gray-300 text-gray-800 px-6 py-2 rounded-lg font-bold">Batal</button>
                </div>
              </form>
            </div>
          )}

          <div className="space-y-4">
            {cars.map(car => {
              const isBooked = activeBookingCars.includes(car.id);
              
              return (
                <div key={car.id} className={`border p-4 rounded-xl flex flex-col md:flex-row gap-4 ${isBooked ? 'bg-gray-50 border-gray-200' : 'bg-white'}`}>
                  <div className="w-full md:w-48 h-32 bg-gray-100 rounded-lg overflow-hidden flex-shrink-0">
                    {car.foto_url ? <img src={car.foto_url} alt={car.nama_mobil} className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-4xl">🚗</div>}
                  </div>
                  
                  <div className="flex-grow">
                    <div className="flex justify-between items-start">
                      <div>
                        <h3 className="font-bold text-lg">{car.nama_mobil} ({car.plat_nomor})</h3>
                        <p className="text-sm text-gray-600 mt-1">👥 {car.kapasitas_seat} Kursi | 🧳 {car.kapasitas_bagasi}</p>
                      </div>
                      
                      {!isBooked ? (
                        <div className="flex gap-2">
                          <button onClick={() => handleEditClick(car)} className="text-sm bg-yellow-100 text-yellow-700 px-3 py-1 rounded">Edit</button>
                          <button onClick={() => handleDeleteCar(car.id)} className="text-sm bg-red-100 text-red-700 px-3 py-1 rounded">Hapus</button>
                        </div>
                      ) : (
                        <span className="text-xs bg-red-100 text-red-600 px-2 py-1 rounded font-bold">🔒 Sedang Dibooking</span>
                      )}
                    </div>

                    <div className="bg-blue-50/50 p-2 rounded mt-2 text-sm text-gray-700">
                      <strong>Fasilitas:</strong> {car.fasilitas || '-'}
                    </div>
                    
                    <div className="text-sm text-gray-800 mt-2 flex flex-wrap gap-x-4">
                      <span>8 Jam: <strong>{formatCurrency(car.harga_paket_8jam)}</strong></span>
                      <span>12 Jam: <strong>{formatCurrency(car.harga_paket_12jam)}</strong></span>
                      {car.harga_paket_harian > 0 && (
                        <span className="text-green-600">Harian: <strong>{formatCurrency(car.harga_paket_harian)}</strong></span>
                      )}
                      <span className="text-orange-600">Kelebihan: <strong>{formatCurrency(car.harga_per_jam_lebih)}/jam</strong></span>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

      </div>
    </div>
  )
}