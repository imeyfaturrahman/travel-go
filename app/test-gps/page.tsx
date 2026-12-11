
'use client'

import { useState } from 'react'

export default function TestGPS() {
  const [hasil, setHasil] = useState('Belum melakukan tes')

  const cekGPS = () => {
    if (!navigator.geolocation) {
      setHasil('Browser tidak mendukung GPS')
      return
    }

    setHasil('Sedang mencari lokasi...')

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setHasil(
          `GPS BERHASIL!\nLatitude: ${position.coords.latitude}\nLongitude: ${position.coords.longitude}\nAkurasi: ${position.coords.accuracy} meter`
        )
      },
      (error) => {
        setHasil(
          `GPS GAGAL!\nKode: ${error.code}\nPesan: ${error.message}`
        )
      },
      {
        enableHighAccuracy: true,
        timeout: 30000,
        maximumAge: 0
      }
    )
  }

  return (
    <div className="p-6 min-h-screen bg-gray-100 text-black">
      <div className="bg-white rounded-xl p-5 shadow">
        <h1 className="text-xl font-bold mb-4">
          Tes GPS TravelGo
        </h1>

        <button
          onClick={cekGPS}
          className="bg-blue-600 text-white p-3 rounded-lg w-full"
        >
          DETEKSI GPS SEKARANG
        </button>

        <pre className="mt-5 p-4 bg-gray-100 rounded whitespace-pre-wrap text-sm">
          {hasil}
        </pre>
      </div>
    </div>
  )
}
