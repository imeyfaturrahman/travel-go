'use client'

import { useEffect, useState } from 'react'

type WilayahOption = { code: string; name: string }
type CountryOption = { name: string; code: string }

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

  // Data pilihan alamat bertingkat
  const [daftarNegara, setDaftarNegara] = useState<CountryOption[]>([])
  const [daftarProvinsi, setDaftarProvinsi] = useState<WilayahOption[]>([])
  const [daftarKabupaten, setDaftarKabupaten] = useState<WilayahOption[]>([])
  const [daftarKecamatan, setDaftarKecamatan] = useState<WilayahOption[]>([])
  const [daftarDesa, setDaftarDesa] = useState<WilayahOption[]>([])
  const [kodeProvinsi, setKodeProvinsi] = useState('')
  const [kodeKabupaten, setKodeKabupaten] = useState('')
  const [kodeKecamatan, setKodeKecamatan] = useState('')
  const [loadingNegara, setLoadingNegara] = useState(false)
  const [loadingProvinsi, setLoadingProvinsi] = useState(false)
  const [loadingKabupaten, setLoadingKabupaten] = useState(false)
  const [loadingKecamatan, setLoadingKecamatan] = useState(false)
  const [loadingDesa, setLoadingDesa] = useState(false)
  const [alamatLookupError, setAlamatLookupError] = useState('')

  // State Verifikasi Dokumen
  const [ktpUrl, setKtpUrl] = useState('')
  const [simUrl, setSimUrl] = useState('')
  const [isVerified, setIsVerified] = useState(false)
  const [uploadingDoc, setUploadingDoc] = useState(false)

  // Label dokumen berdasarkan negara
  const isIndonesia = negara === 'Indonesia'

  const identityDocumentLabel = isIndonesia
    ? 'Foto KTP'
    : 'Identity Document (Passport / National ID / Residence Permit)'

  const drivingDocumentLabel = isIndonesia
    ? 'Foto SIM A/C'
    : 'Driving Licence'

  const documentAccept =
    'image/jpeg,image/png,image/webp,image/jpg,application/pdf'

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

  // Memuat daftar negara melalui API Route server TravelGo.
  const loadCountries = async () => {
    setLoadingNegara(true)

    try {
      const response = await fetch('/api/negara', {
        cache: 'no-store',
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data?.error || 'Gagal mengambil daftar negara.')
      }

      const options: CountryOption[] = (
        Array.isArray(data) ? data : []
      )
        .map((item: any) => ({
          name: item.name || '',
          code: item.code || '',
        }))
        .filter(
          (item: CountryOption) => item.name && item.code
        )
        .sort((a: CountryOption, b: CountryOption) =>
          a.name.localeCompare(b.name)
        )

      if (options.length === 0) {
        throw new Error(
          'Daftar negara kosong atau format data tidak sesuai.'
        )
      }

      setDaftarNegara(options)
    } catch (error) {
      console.error('Gagal memuat daftar negara:', error)

      setAlamatLookupError(
        error instanceof Error
          ? error.message
          : 'Daftar negara gagal dimuat.'
      )
    } finally {
      setLoadingNegara(false)
    }
  }

  // Indonesia menggunakan data wilayah administratif lengkap dari wilayah.id.
  const loadIndonesiaProvinces = async () => {
    setLoadingProvinsi(true)
    setAlamatLookupError('')

    try {
      const response = await fetch('/api/wilayah/provinces', {
        cache: 'no-store',
      })

      if (!response.ok) {
        throw new Error('Gagal mengambil data provinsi Indonesia.')
      }

      const result = await response.json()
      setDaftarProvinsi(result.data || [])
    } catch (error) {
      console.error(error)
      setAlamatLookupError(
        'Data provinsi Indonesia gagal dimuat. Silakan coba lagi.'
      )
    } finally {
      setLoadingProvinsi(false)
    }
  }

  const loadIndonesiaRegencies = async (provinceCode: string) => {
    if (!provinceCode) return

    setLoadingKabupaten(true)

    try {
      const response = await fetch(
        `/api/wilayah/regencies/${encodeURIComponent(provinceCode)}`,
        { cache: 'no-store' }
      )

      if (!response.ok) {
        throw new Error('Gagal mengambil data kabupaten/kota.')
      }

      const result = await response.json()
      setDaftarKabupaten(result.data || [])
    } catch (error) {
      console.error(error)
      setAlamatLookupError(
        'Data kabupaten/kota gagal dimuat. Silakan pilih ulang provinsi.'
      )
    } finally {
      setLoadingKabupaten(false)
    }
  }

  const loadIndonesiaDistricts = async (regencyCode: string) => {
    if (!regencyCode) return

    setLoadingKecamatan(true)

    try {
      const response = await fetch(
        `/api/wilayah/districts/${encodeURIComponent(regencyCode)}`,
        { cache: 'no-store' }
      )

      if (!response.ok) {
        throw new Error('Gagal mengambil data kecamatan.')
      }

      const result = await response.json()
      setDaftarKecamatan(result.data || [])
    } catch (error) {
      console.error(error)
      setAlamatLookupError(
        'Data kecamatan gagal dimuat. Silakan pilih ulang kabupaten/kota.'
      )
    } finally {
      setLoadingKecamatan(false)
    }
  }

  const loadIndonesiaVillages = async (districtCode: string) => {
    if (!districtCode) return

    setLoadingDesa(true)

    try {
      const response = await fetch(
        `/api/wilayah/villages/${encodeURIComponent(districtCode)}`,
        { cache: 'no-store' }
      )

      if (!response.ok) {
        throw new Error('Gagal mengambil data desa/kelurahan.')
      }

      const result = await response.json()
      setDaftarDesa(result.data || [])
    } catch (error) {
      console.error(error)
      setAlamatLookupError(
        'Data desa/kelurahan gagal dimuat. Silakan pilih ulang kecamatan.'
      )
    } finally {
      setLoadingDesa(false)
    }
  }

  // Negara lain: CountriesNow menyediakan pilihan negara bagian/provinsi dan kota.
  // Data distrik/desa tidak tersedia secara seragam untuk semua negara.
  const loadInternationalStates = async (countryName: string) => {
    setLoadingProvinsi(true)
    setAlamatLookupError('')

    try {
      const response = await fetch(
        'https://countriesnow.space/api/v0.1/countries/states',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ country: countryName }),
        }
      )

      const result = await response.json()

      if (!response.ok || result.error) {
        throw new Error(
          result.msg || 'Data provinsi/state tidak tersedia.'
        )
      }

      const options: WilayahOption[] = (
        result.data?.states || []
      ).map((item: any, index: number) => ({
        code: item.state_code || `${index}-${item.name}`,
        name: item.name,
      }))

      setDaftarProvinsi(options)
    } catch (error) {
      console.error(error)
      setDaftarProvinsi([])
      setAlamatLookupError(
        'Data provinsi/state untuk negara ini belum tersedia dari penyedia data.'
      )
    } finally {
      setLoadingProvinsi(false)
    }
  }

  const loadInternationalCities = async (
    countryName: string,
    stateName: string
  ) => {
    setLoadingKabupaten(true)
    setAlamatLookupError('')

    try {
      const response = await fetch(
        'https://countriesnow.space/api/v0.1/countries/state/cities',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            country: countryName,
            state: stateName,
          }),
        }
      )

      const result = await response.json()

      if (!response.ok || result.error) {
        throw new Error(result.msg || 'Data kota tidak tersedia.')
      }

      const options: WilayahOption[] = (
        result.data || []
      ).map((name: string, index: number) => ({
        code: `${index}-${name}`,
        name,
      }))

      setDaftarKabupaten(options)
    } catch (error) {
      console.error(error)
      setDaftarKabupaten([])
      setAlamatLookupError(
        'Data kota untuk pilihan wilayah ini belum tersedia.'
      )
    } finally {
      setLoadingKabupaten(false)
    }
  }

  const handleCountryChange = (countryName: string) => {
    setNegara(countryName)
    setProvinsi('')
    setKabupaten('')
    setKecamatan('')
    setDesa('')
    setKodeProvinsi('')
    setKodeKabupaten('')
    setKodeKecamatan('')
    setDaftarProvinsi([])
    setDaftarKabupaten([])
    setDaftarKecamatan([])
    setDaftarDesa([])
    setAlamatLookupError('')
  }

  const handleProvinceChange = (value: string) => {
    const selected = daftarProvinsi.find(
      (item) => item.name === value
    )

    setProvinsi(value)
    setKabupaten('')
    setKecamatan('')
    setDesa('')
    setKodeProvinsi(selected?.code || '')
    setKodeKabupaten('')
    setKodeKecamatan('')
    setDaftarKabupaten([])
    setDaftarKecamatan([])
    setDaftarDesa([])

    if (negara === 'Indonesia' && selected?.code) {
      loadIndonesiaRegencies(selected.code)
    } else if (negara !== 'Indonesia' && value) {
      loadInternationalCities(negara, value)
    }
  }

  const handleRegencyChange = (value: string) => {
    const selected = daftarKabupaten.find(
      (item) => item.name === value
    )

    setKabupaten(value)
    setKecamatan('')
    setDesa('')
    setKodeKabupaten(selected?.code || '')
    setKodeKecamatan('')
    setDaftarKecamatan([])
    setDaftarDesa([])

    if (negara === 'Indonesia' && selected?.code) {
      loadIndonesiaDistricts(selected.code)
    }
  }

  const handleDistrictChange = (value: string) => {
    const selected = daftarKecamatan.find(
      (item) => item.name === value
    )

    setKecamatan(value)
    setDesa('')
    setKodeKecamatan(selected?.code || '')
    setDaftarDesa([])

    if (selected?.code) {
      loadIndonesiaVillages(selected.code)
    }
  }

  useEffect(() => {
    loadCountries()
  }, [])

  useEffect(() => {
    if (!negara) return

    setDaftarProvinsi([])
    setDaftarKabupaten([])
    setDaftarKecamatan([])
    setDaftarDesa([])

    if (negara === 'Indonesia') {
      loadIndonesiaProvinces()
    } else {
      loadInternationalStates(negara)
    }
  }, [negara])

  // Fungsi Format Harga (Menyesuaikan Mata Uang Driver)
  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: mataUang,
      minimumFractionDigits: 0,
    }).format(amount)
  }

  useEffect(() => {
    fetchData()
  }, [])

  const restoreSavedAddressOptions = async (profil: any) => {
    const savedCountry = profil.negara || 'Indonesia'
    const savedProvince = profil.provinsi || ''
    const savedRegency = profil.kabupaten_kota || ''
    const savedDistrict = profil.kecamatan || ''

    try {
      if (savedCountry === 'Indonesia') {
        const provincesResponse = await fetch('/api/wilayah/provinces')
        const provincesResult = await provincesResponse.json()
        const provinceOptions: WilayahOption[] =
          provincesResult.data || []

        setDaftarProvinsi(provinceOptions)

        const province = provinceOptions.find(
          (item) => item.name === savedProvince
        )

        if (!province) return

        setKodeProvinsi(province.code)

        const regenciesResponse = await fetch(
          `/api/wilayah/regencies/${encodeURIComponent(province.code)}`
        )

        const regenciesResult = await regenciesResponse.json()
        const regencyOptions: WilayahOption[] =
          regenciesResult.data || []

        setDaftarKabupaten(regencyOptions)

        const regency = regencyOptions.find(
          (item) => item.name === savedRegency
        )

        if (!regency) return

        setKodeKabupaten(regency.code)

        const districtsResponse = await fetch(
          `/api/wilayah/districts/${encodeURIComponent(regency.code)}`
        )

        const districtsResult = await districtsResponse.json()
        const districtOptions: WilayahOption[] =
          districtsResult.data || []

        setDaftarKecamatan(districtOptions)

        const district = districtOptions.find(
          (item) => item.name === savedDistrict
        )

        if (!district) return

        setKodeKecamatan(district.code)

        const villagesResponse = await fetch(
          `/api/wilayah/villages/${encodeURIComponent(district.code)}`
        )

        const villagesResult = await villagesResponse.json()
        setDaftarDesa(villagesResult.data || [])
      } else {
        const statesResponse = await fetch(
          'https://countriesnow.space/api/v0.1/countries/states',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ country: savedCountry }),
          }
        )

        const statesResult = await statesResponse.json()

        const stateOptions: WilayahOption[] = (
          statesResult.data?.states || []
        ).map((item: any, index: number) => ({
          code: item.state_code || `${index}-${item.name}`,
          name: item.name,
        }))

        setDaftarProvinsi(stateOptions)

        if (savedProvince) {
          const citiesResponse = await fetch(
            'https://countriesnow.space/api/v0.1/countries/state/cities',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                country: savedCountry,
                state: savedProvince,
              }),
            }
          )

          const citiesResult = await citiesResponse.json()

          setDaftarKabupaten(
            (citiesResult.data || []).map(
              (name: string, index: number) => ({
                code: `${index}-${name}`,
                name,
              })
            )
          )
        }
      }
    } catch (error) {
      console.error(
        'Gagal memuat kembali pilihan alamat tersimpan:',
        error
      )
    }
  }

  // Mengambil profil, dokumen, mobil, dan booking dari Supabase.
  const fetchData = async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession()

    if (!session) {
      return router.push('/login')
    }

    setUser(session.user)

    const { data: profil, error: profileError } = await supabase
      .from('driver_profiles')
      .select('*')
      .eq('id', session.user.id)
      .maybeSingle()

    if (profileError) {
      console.error('Gagal mengambil profil driver:', profileError)
    }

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

      // URL KTP dan SIM selalu diambil dari database.
      // Inilah yang membuat dokumen tetap tampil setelah refresh.
      setKtpUrl(profil.ktp_url || '')
      setSimUrl(profil.sim_url || '')
      setIsVerified(profil.is_verified || false)

      restoreSavedAddressOptions(profil)
    }

    const { data: mobil } = await supabase
      .from('driver_cars')
      .select('*')
      .eq('driver_id', session.user.id)
      .order('created_at', { ascending: true })

    if (mobil) {
      setCars(mobil)
    }

    const { data: bookings } = await supabase
      .from('bookings')
      .select('car_id')
      .eq('driver_id', session.user.id)
      .in('status', ['pending', 'diterima'])

    if (bookings) {
      const activeIds = bookings
        .map((b) => b.car_id)
        .filter((id) => id)

      setActiveBookingCars(activeIds)
    }

    setLoading(false)
  }

  const handleUploadAvatar = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const input = e.target
    const file = input.files?.[0]

    if (!file) return

    if (!user) {
      alert('Silakan login kembali.')
      input.value = ''
      return
    }

    setSavingProfile(true)

    try {
      const extension =
        file.name.split('.').pop()?.toLowerCase() || 'jpg'

      const fileName = `avatar-${user.id}-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2)}.${extension}`

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(fileName, file, {
          cacheControl: '3600',
          upsert: false,
          contentType: file.type,
        })

      if (uploadError) {
        throw uploadError
      }

      const { data } = supabase.storage
        .from('avatars')
        .getPublicUrl(fileName)

      const newAvatarUrl = data.publicUrl

      const { error: updateError } = await supabase
        .from('driver_profiles')
        .update({ avatar_url: newAvatarUrl })
        .eq('id', user.id)

      if (updateError) {
        throw updateError
      }

      setAvatarUrl(newAvatarUrl)
      alert('Foto profil berhasil disimpan!')
    } catch (error: any) {
      alert('Gagal upload foto: ' + error.message)
    } finally {
      setSavingProfile(false)
      input.value = ''
    }
  }

  // Upload dokumen KTP dan SIM.
  // File lama tidak dihapus dan tidak ditimpa.
  // Jika upload baru gagal, URL lama tetap dipertahankan.
  const handleUploadDoc = async (
    e: React.ChangeEvent<HTMLInputElement>,
    type: 'ktp' | 'sim'
  ) => {
    const input = e.target
    const file = input.files?.[0]

    if (!file) return

    if (!user) {
      alert('Silakan login kembali.')
      input.value = ''
      return
    }

    const allowedTypes = [
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/webp',
      'application/pdf',
    ]

    if (!allowedTypes.includes(file.type)) {
      alert(
        isIndonesia
          ? 'Format file harus JPG, PNG, WEBP, atau PDF.'
          : 'File format must be JPG, PNG, WEBP, or PDF.'
      )
      input.value = ''
      return
    }

    // Batas ukuran file 10 MB.
    if (file.size > 10 * 1024 * 1024) {
      alert(
        isIndonesia
          ? 'Ukuran file maksimal 10 MB.'
          : 'Maximum file size is 10 MB.'
      )
      input.value = ''
      return
    }

    // Simpan URL sebelumnya agar tetap tersedia jika upload gagal.
    const previousUrl = type === 'ktp' ? ktpUrl : simUrl

    setUploadingDoc(true)

    try {
      const extension =
        file.name.split('.').pop()?.toLowerCase() || 'jpg'

      // Nama unik agar file lama tidak tertimpa.
      const fileName = `doc-${type}-${user.id}-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2)}.${extension}`

      // Upload file baru ke bucket documents.
      const { error: uploadError } = await supabase.storage
        .from('documents')
        .upload(fileName, file, {
          cacheControl: '3600',
          upsert: false,
          contentType: file.type,
        })

      if (uploadError) {
        throw uploadError
      }

      const { data } = supabase.storage
        .from('documents')
        .getPublicUrl(fileName)

      const newUrl = data.publicUrl

      if (!newUrl) {
        throw new Error('URL dokumen gagal dibuat.')
      }

      // Simpan URL baru ke kolom yang sesuai.
      const updateData =
        type === 'ktp'
          ? { ktp_url: newUrl }
          : { sim_url: newUrl }

      const { error: updateError } = await supabase
        .from('driver_profiles')
        .update(updateData)
        .eq('id', user.id)

      if (updateError) {
        // URL sebelumnya tidak diubah jika penyimpanan database gagal.
        if (type === 'ktp') {
          setKtpUrl(previousUrl)
        } else {
          setSimUrl(previousUrl)
        }

        throw updateError
      }

      // Tampilkan URL baru setelah database berhasil diperbarui.
      if (type === 'ktp') {
        setKtpUrl(newUrl)
      } else {
        setSimUrl(newUrl)
      }

      alert(
        isIndonesia
          ? `Dokumen ${type.toUpperCase()} berhasil disimpan! Menunggu verifikasi Admin.`
          : `${type === 'ktp' ? 'Identity document' : 'Driving licence'} saved successfully! Waiting for Admin verification.`
      )
    } catch (error: any) {
      alert(
        (isIndonesia
          ? 'Gagal upload dokumen: '
          : 'Document upload failed: ') +
          (error?.message || 'Terjadi kesalahan.')
      )
    } finally {
      setUploadingDoc(false)
      input.value = ''
    }
  }

  // Menampilkan preview gambar atau tautan PDF.
  const renderDocumentPreview = (
    url: string,
    alt: string
  ) => {
    if (!url) return null

    let isPdf = false

    try {
      const pathname = new URL(url).pathname.toLowerCase()
      isPdf = pathname.endsWith('.pdf')
    } catch {
      isPdf = url.split('?')[0].toLowerCase().endsWith('.pdf')
    }

    if (isPdf) {
      return (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 flex items-center gap-2 rounded-lg border bg-gray-50 p-3 text-sm font-semibold text-blue-700 hover:bg-blue-50"
        >
          📄 {isIndonesia ? 'Lihat dokumen PDF' : 'View PDF document'}
          <span className="ml-auto">↗</span>
        </a>
      )
    }

    return (
      <a href={url} target="_blank" rel="noopener noreferrer">
        <img
          src={url}
          alt={alt}
          className="mt-2 h-32 w-full rounded-lg border object-contain bg-gray-50"
        />
      </a>
    )
  }

  const handleSaveProfile = async (
    e: React.FormEvent
  ) => {
    e.preventDefault()

    if (!user) {
      alert('Silakan login kembali.')
      return
    }

    setSavingProfile(true)

    try {
      // Tidak memasukkan ktp_url atau sim_url di sini.
      // Jadi proses simpan profil tidak akan menghapus URL dokumen.
      const { error } = await supabase
        .from('driver_profiles')
        .upsert({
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
          alamat_lengkap: alamatLengkap,
        })

      if (error) {
        throw error
      }

      // Sinkronkan ke tabel profiles agar admin bisa memantau No HP & tipe user
      const { error: profileSyncError } = await supabase
        .from('profiles')
        .upsert({
          id: user.id,
          email: user.email,
          phone: nomorHp,
          user_type: 'driver',
        }, { onConflict: 'id' })

      if (profileSyncError) {
        console.error('Gagal sinkron profiles:', profileSyncError.message)
      }

      setPesan('Profil dan Alamat berhasil disimpan!')
    } catch (error: any) {
      alert('Gagal menyimpan profil: ' + error.message)
    } finally {
      setSavingProfile(false)
    }
  }

  // --- FUNGSI CRUD MOBIL ---
  const resetCarForm = () => {
    setShowCarForm(false)
    setEditCarId(null)
    setCarName('')
    setCarPlate('')
    setCarPrice8('')
    setCarPrice12('')
    setCarPriceDaily('')
    setCarPriceExtra('')
    setCarSeat('4')
    setCarBagasi('')
    setCarFasilitas('')
    setCarPhoto(null)
    setExistingCarPhoto('')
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
    if (!confirm('Apakah Anda yakin ingin menghapus mobil ini?')) {
      return
    }

    const { error } = await supabase
      .from('driver_cars')
      .delete()
      .eq('id', id)

    if (error) {
      alert(error.message)
    } else {
      fetchData()
    }
  }

  const handleSaveCar = async (
    e: React.FormEvent
  ) => {
    e.preventDefault()

    if (!user) {
      alert('Silakan login kembali.')
      return
    }

    let fotoUrl = existingCarPhoto

    if (carPhoto) {
      const extension =
        carPhoto.name.split('.').pop()?.toLowerCase() || 'jpg'

      const fileName = `car-${user.id}-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2)}.${extension}`

      const { error: uploadError } = await supabase.storage
        .from('cars')
        .upload(fileName, carPhoto, {
          cacheControl: '3600',
          upsert: false,
          contentType: carPhoto.type,
        })

      if (uploadError) {
        return alert('Gagal upload foto: ' + uploadError.message)
      }

      const { data } = supabase.storage
        .from('cars')
        .getPublicUrl(fileName)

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
      fasilitas: carFasilitas,
    }

    let error

    if (editCarId) {
      const { error: err } = await supabase
        .from('driver_cars')
        .update(carData)
        .eq('id', editCarId)

      error = err
    } else {
      const { error: err } = await supabase
        .from('driver_cars')
        .insert(carData)

      error = err
    }

    if (error) {
      alert(error.message)
    } else {
      alert(
        editCarId
          ? 'Mobil berhasil diubah!'
          : 'Mobil berhasil ditambahkan!'
      )

      resetCarForm()
      fetchData()
    }
  }

  if (loading) {
    return (
      <div className="p-10 text-center">
        Memuat profil...
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 p-6 md:p-10 text-black">
      <div className="max-w-4xl mx-auto space-y-8">

        <div className="flex justify-between items-center">
          <h1 className="text-3xl font-extrabold">
            Kelola Profil & Armada
          </h1>

          <button
            onClick={() => router.push('/')}
            className="bg-gray-800 text-white px-4 py-2 rounded-lg"
          >
            Kembali
          </button>
        </div>

        {/* SECTION 1: PROFIL & ALAMAT */}
        <div className="bg-white p-6 rounded-2xl shadow-sm border">
          <h2 className="text-xl font-bold mb-4">
            1. Profil Driver & Alamat
          </h2>

          <form
            onSubmit={handleSaveProfile}
            className="space-y-6"
          >

            <div className="flex items-center gap-4 border-b pb-4">
              <div className="w-24 h-24 rounded-full bg-gray-200 overflow-hidden flex items-center justify-center border">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    className="w-full h-full object-cover"
                    alt="Foto profil"
                  />
                ) : (
                  <span className="text-4xl">👤</span>
                )}
              </div>

              <div>
                <label className="cursor-pointer bg-blue-50 text-blue-600 px-4 py-2 rounded-lg font-semibold hover:bg-blue-100 transition">
                  Upload Foto Wajah

                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleUploadAvatar}
                    disabled={savingProfile}
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1">
                  Nama Lengkap
                </label>

                <input
                  type="text"
                  value={namaLengkap}
                  onChange={(e) => setNamaLengkap(e.target.value)}
                  required
                  className="w-full border p-2 rounded"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Nomor HP
                </label>

                <input
                  type="text"
                  value={nomorHp}
                  onChange={(e) => setNomorHp(e.target.value)}
                  required
                  className="w-full border p-2 rounded"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Mata Uang
                </label>

                <select
                  value={mataUang}
                  onChange={(e) => setMataUang(e.target.value)}
                  className="w-full border p-2 rounded bg-white"
                >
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
              <h3 className="font-bold text-gray-700 mb-3">
                Alamat Domisili (Saat Ini)
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">
                    Negara
                  </label>

                  <select
                    value={negara}
                    onChange={(e) => handleCountryChange(e.target.value)}
                    required
                    className="w-full border p-2 rounded bg-white"
                    disabled={loadingNegara}
                  >
                    <option value="">
                      {loadingNegara
                        ? 'Memuat negara...'
                        : 'Pilih negara'}
                    </option>

                    {daftarNegara.map((item) => (
                      <option
                        key={item.code}
                        value={item.name}
                      >
                        {item.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1">
                    {negara === 'Indonesia'
                      ? 'Provinsi'
                      : 'Provinsi / State'}
                  </label>

                  <select
                    value={provinsi}
                    onChange={(e) => handleProvinceChange(e.target.value)}
                    required
                    disabled={
                      !negara ||
                      loadingProvinsi ||
                      daftarProvinsi.length === 0
                    }
                    className="w-full border p-2 rounded bg-white disabled:bg-gray-100"
                  >
                    <option value="">
                      {loadingProvinsi
                        ? 'Memuat provinsi...'
                        : 'Pilih provinsi / state'}
                    </option>

                    {daftarProvinsi.map((item) => (
                      <option
                        key={item.code}
                        value={item.name}
                      >
                        {item.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1">
                    {negara === 'Indonesia'
                      ? 'Kabupaten / Kota'
                      : 'Kota'}
                  </label>

                  <select
                    value={kabupaten}
                    onChange={(e) => handleRegencyChange(e.target.value)}
                    required
                    disabled={
                      !provinsi ||
                      loadingKabupaten ||
                      daftarKabupaten.length === 0
                    }
                    className="w-full border p-2 rounded bg-white disabled:bg-gray-100"
                  >
                    <option value="">
                      {loadingKabupaten
                        ? 'Memuat kabupaten/kota...'
                        : 'Pilih kabupaten / kota'}
                    </option>

                    {daftarKabupaten.map((item) => (
                      <option
                        key={item.code}
                        value={item.name}
                      >
                        {item.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1">
                    {negara === 'Indonesia'
                      ? 'Kecamatan'
                      : 'District'}
                  </label>

                  <select
                    value={kecamatan}
                    onChange={(e) => handleDistrictChange(e.target.value)}
                    required={negara === 'Indonesia'}
                    disabled={
                      negara !== 'Indonesia' ||
                      !kabupaten ||
                      loadingKecamatan ||
                      daftarKecamatan.length === 0
                    }
                    className="w-full border p-2 rounded bg-white disabled:bg-gray-100"
                  >
                    <option value="">
                      {negara !== 'Indonesia'
                        ? 'Data district tidak tersedia untuk semua negara'
                        : loadingKecamatan
                          ? 'Memuat kecamatan...'
                          : 'Pilih kecamatan'}
                    </option>

                    {daftarKecamatan.map((item) => (
                      <option
                        key={item.code}
                        value={item.name}
                      >
                        {item.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1">
                    {negara === 'Indonesia'
                      ? 'Desa / Kelurahan'
                      : 'Locality'}
                  </label>

                  <select
                    value={desa}
                    onChange={(e) => setDesa(e.target.value)}
                    required={negara === 'Indonesia'}
                    disabled={
                      negara !== 'Indonesia' ||
                      !kecamatan ||
                      loadingDesa ||
                      daftarDesa.length === 0
                    }
                    className="w-full border p-2 rounded bg-white disabled:bg-gray-100"
                  >
                    <option value="">
                      {negara !== 'Indonesia'
                        ? 'Data desa/locality bergantung negara'
                        : loadingDesa
                          ? 'Memuat desa/kelurahan...'
                          : 'Pilih desa / kelurahan'}
                    </option>

                    {daftarDesa.map((item) => (
                      <option
                        key={item.code}
                        value={item.name}
                      >
                        {item.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {alamatLookupError && (
                <p className="mt-3 text-sm text-red-600">
                  {alamatLookupError}
                </p>
              )}

              {negara !== 'Indonesia' && (
                <p className="mt-3 text-xs text-amber-700">
                  Untuk negara selain Indonesia, layanan data yang digunakan menyediakan pilihan negara bagian/provinsi dan kota. Data tingkat district, kecamatan, desa, atau kelurahan tidak tersedia secara seragam untuk seluruh negara. Lengkapi rincian tersebut pada kolom Alamat Lengkap.
                </p>
              )}

              <div className="mt-4">
                <label className="block text-sm font-medium mb-1">
                  Alamat Lengkap (Jalan, RT/RW, Patokan)
                </label>

                <textarea
                  value={alamatLengkap}
                  onChange={(e) => setAlamatLengkap(e.target.value)}
                  required
                  placeholder="Cth: Jl. Ir. H. Juanda No. 100, RT 01/RW 02, Dekat Kampus ITB"
                  className="w-full border p-2 rounded h-20"
                />
              </div>
            </div>

            {/* BAGIAN VERIFIKASI DOKUMEN */}
            <div className="bg-yellow-50 p-4 rounded-xl border border-yellow-200 mt-4">
              <h3 className="font-bold text-gray-700 mb-3 flex items-center gap-2 flex-wrap">
                📄 {isIndonesia
                  ? 'Verifikasi Dokumen'
                  : 'Document Verification'}

                {isVerified ? (
                  <span className="bg-green-100 text-green-700 text-xs px-2 py-1 rounded">
                    ✔️ {isIndonesia ? 'Terverifikasi' : 'Verified'}
                  </span>
                ) : (
                  <span className="bg-red-100 text-red-700 text-xs px-2 py-1 rounded">
                    ❌ {isIndonesia ? 'Belum Terverifikasi' : 'Not Verified'}
                  </span>
                )}
              </h3>

              <p className="text-sm text-gray-600 mb-4">
                {isIndonesia
                  ? 'Silakan unggah dokumen identitas dan surat izin mengemudi Anda.'
                  : 'Please upload your identity document and valid driving licence.'}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

                {/* DOKUMEN IDENTITAS */}
                <div className="bg-white p-3 rounded-lg border">
                  <p className="text-sm font-bold mb-2">
                    {identityDocumentLabel}
                  </p>

                  <p className="text-xs text-gray-500 mb-2">
                    {isIndonesia
                      ? 'Unggah foto KTP yang jelas.'
                      : 'Upload a clear passport, national ID, or residence permit.'}
                  </p>

                  <input
                    type="file"
                    accept={documentAccept}
                    onChange={(e) => handleUploadDoc(e, 'ktp')}
                    disabled={uploadingDoc}
                    className="w-full text-xs mb-2"
                  />

                  {renderDocumentPreview(
                    ktpUrl,
                    isIndonesia ? 'KTP Driver' : 'Identity Document'
                  )}

                  {ktpUrl && (
                    <p className="text-xs text-green-600 mt-2">
                      ✔️ {isIndonesia ? 'Dokumen sudah diunggah' : 'Document uploaded'}
                    </p>
                  )}
                </div>

                {/* SIM / DRIVING LICENCE */}
                <div className="bg-white p-3 rounded-lg border">
                  <p className="text-sm font-bold mb-2">
                    {drivingDocumentLabel}
                  </p>

                  <p className="text-xs text-gray-500 mb-2">
                    {isIndonesia
                      ? 'Unggah foto SIM yang masih berlaku.'
                      : 'Upload a clear and valid driving licence.'}
                  </p>

                  <input
                    type="file"
                    accept={documentAccept}
                    onChange={(e) => handleUploadDoc(e, 'sim')}
                    disabled={uploadingDoc}
                    className="w-full text-xs mb-2"
                  />

                  {renderDocumentPreview(
                    simUrl,
                    isIndonesia ? 'SIM Driver' : 'Driving Licence'
                  )}

                  {simUrl && (
                    <p className="text-xs text-green-600 mt-2">
                      ✔️ {isIndonesia ? 'Dokumen sudah diunggah' : 'Document uploaded'}
                    </p>
                  )}
                </div>

              </div>

              <p className="text-xs text-gray-500 mt-3">
                {isIndonesia
                  ? '*Format file: JPG, PNG, WEBP, atau PDF. Maksimal 10 MB. Pastikan dokumen terlihat jelas. Verifikasi dilakukan oleh Admin.'
                  : '*Accepted formats: JPG, PNG, WEBP, or PDF. Maximum 10 MB. Make sure your documents are clearly visible. Verification is performed by Admin.'}
              </p>

              {uploadingDoc && (
                <p className="text-sm text-blue-600 mt-2">
                  {isIndonesia
                    ? 'Sedang mengunggah dokumen...'
                    : 'Uploading document...'}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="bg-blue-600 text-white py-2 px-6 rounded-lg font-bold disabled:opacity-50"
            >
              {savingProfile
                ? 'Menyimpan...'
                : 'Simpan Profil & Alamat'}
            </button>

            {pesan && (
              <p className="text-sm text-green-600">
                {pesan}
              </p>
            )}
          </form>
        </div>

        {/* SECTION 2: ARMADA MOBIL */}
        <div className="bg-white p-6 rounded-2xl shadow-sm border">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-xl font-bold">
              2. Daftar Mobil Anda ({cars.length})
            </h2>

            {!showCarForm && (
              <button
                onClick={() => {
                  resetCarForm()
                  setShowCarForm(true)
                }}
                className="bg-green-600 text-white px-4 py-2 rounded-lg font-bold"
              >
                + Tambah Mobil
              </button>
            )}
          </div>

          {showCarForm && (
            <div className="bg-gray-50 p-6 rounded-xl border border-blue-200 mb-8">
              <h3 className="font-bold text-lg mb-4 text-blue-800">
                {editCarId
                  ? 'Edit Data Mobil'
                  : 'Tambah Mobil Baru'}
              </h3>

              <form
                onSubmit={handleSaveCar}
                className="space-y-4"
              >

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-1">
                      Nama Mobil / Tipe
                    </label>

                    <input
                      type="text"
                      placeholder="Cth: Toyota Avanza 2022"
                      value={carName}
                      onChange={(e) => setCarName(e.target.value)}
                      required
                      className="w-full border p-2 rounded"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-1">
                      Plat Nomor
                    </label>

                    <input
                      type="text"
                      placeholder="Cth: B 1234 XYZ"
                      value={carPlate}
                      onChange={(e) => setCarPlate(e.target.value)}
                      required
                      className="w-full border p-2 rounded"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-1">
                      Kapasitas Kursi (Seat)
                    </label>

                    <input
                      type="number"
                      placeholder="Cth: 6"
                      value={carSeat}
                      onChange={(e) => setCarSeat(e.target.value)}
                      required
                      className="w-full border p-2 rounded"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-1">
                      Kapasitas Bagasi
                    </label>

                    <input
                      type="text"
                      placeholder="Cth: Maksimal 3 Koper / 50KG"
                      value={carBagasi}
                      onChange={(e) => setCarBagasi(e.target.value)}
                      required
                      className="w-full border p-2 rounded"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-1">
                      Harga Paket 8 Jam ({mataUang})
                    </label>

                    <input
                      type="number"
                      placeholder="Cth: 500000"
                      value={carPrice8}
                      onChange={(e) => setCarPrice8(e.target.value)}
                      required
                      className="w-full border p-2 rounded"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-1">
                      Harga Paket 12 Jam ({mataUang})
                    </label>

                    <input
                      type="number"
                      placeholder="Cth: 700000"
                      value={carPrice12}
                      onChange={(e) => setCarPrice12(e.target.value)}
                      required
                      className="w-full border p-2 rounded"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-1">
                      Harga Paket Harian (24 Jam) - {mataUang}
                    </label>

                    <input
                      type="number"
                      placeholder="Cth: 1000000"
                      value={carPriceDaily}
                      onChange={(e) => setCarPriceDaily(e.target.value)}
                      className="w-full border p-2 rounded"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-1">
                      Biaya Kelebihan / Jam ({mataUang})
                    </label>

                    <input
                      type="number"
                      placeholder="Cth: 50000"
                      value={carPriceExtra}
                      onChange={(e) => setCarPriceExtra(e.target.value)}
                      required
                      className="w-full border p-2 rounded"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1">
                    Fasilitas Mobil (Pisahkan dengan koma)
                  </label>

                  <textarea
                    placeholder="Cth: AC, Audio, Driver Ramah, BBM Termasuk"
                    value={carFasilitas}
                    onChange={(e) => setCarFasilitas(e.target.value)}
                    required
                    className="w-full border p-2 rounded"
                    rows={2}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1">
                    Foto Mobil {editCarId && '(Biarkan kosong jika tidak ingin ganti foto)'}
                  </label>

                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) =>
                      setCarPhoto(e.target.files?.[0] || null)
                    }
                    className="w-full border p-2 rounded bg-white"
                  />
                </div>

                <div className="flex gap-2 mt-4">
                  <button
                    type="submit"
                    className="bg-blue-600 text-white px-6 py-2 rounded-lg font-bold"
                  >
                    {editCarId
                      ? 'Simpan Perubahan'
                      : 'Tambah Mobil'}
                  </button>

                  <button
                    type="button"
                    onClick={resetCarForm}
                    className="bg-gray-300 text-gray-800 px-6 py-2 rounded-lg font-bold"
                  >
                    Batal
                  </button>
                </div>
              </form>
            </div>
          )}

          <div className="space-y-4">
            {cars.map((car) => {
              const isBooked = activeBookingCars.includes(car.id)

              return (
                <div
                  key={car.id}
                  className={`border p-4 rounded-xl flex flex-col md:flex-row gap-4 ${
                    isBooked
                      ? 'bg-gray-50 border-gray-200'
                      : 'bg-white'
                  }`}
                >
                  <div className="w-full md:w-48 h-32 bg-gray-100 rounded-lg overflow-hidden flex-shrink-0">
                    {car.foto_url ? (
                      <img
                        src={car.foto_url}
                        alt={car.nama_mobil}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-4xl">
                        🚗
                      </div>
                    )}
                  </div>

                  <div className="flex-grow">
                    <div className="flex justify-between items-start">
                      <div>
                        <h3 className="font-bold text-lg">
                          {car.nama_mobil} ({car.plat_nomor})
                        </h3>

                        <p className="text-sm text-gray-600 mt-1">
                          👥 {car.kapasitas_seat} Kursi | 🧳 {car.kapasitas_bagasi}
                        </p>
                      </div>

                      {!isBooked ? (
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleEditClick(car)}
                            className="text-sm bg-yellow-100 text-yellow-700 px-3 py-1 rounded"
                          >
                            Edit
                          </button>

                          <button
                            onClick={() => handleDeleteCar(car.id)}
                            className="text-sm bg-red-100 text-red-700 px-3 py-1 rounded"
                          >
                            Hapus
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs bg-red-100 text-red-600 px-2 py-1 rounded font-bold">
                          🔒 Sedang Dibooking
                        </span>
                      )}
                    </div>

                    <div className="bg-blue-50/50 p-2 rounded mt-2 text-sm text-gray-700">
                      <strong>Fasilitas:</strong> {car.fasilitas || '-'}
                    </div>

                    <div className="text-sm text-gray-800 mt-2 flex flex-wrap gap-x-4">
                      <span>
                        8 Jam: <strong>{formatCurrency(car.harga_paket_8jam)}</strong>
                      </span>

                      <span>
                        12 Jam: <strong>{formatCurrency(car.harga_paket_12jam)}</strong>
                      </span>

                      {car.harga_paket_harian > 0 && (
                        <span className="text-green-600">
                          Harian: <strong>{formatCurrency(car.harga_paket_harian)}</strong>
                        </span>
                      )}

                      <span className="text-orange-600">
                        Kelebihan: <strong>{formatCurrency(car.harga_per_jam_lebih)}/jam</strong>
                      </span>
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