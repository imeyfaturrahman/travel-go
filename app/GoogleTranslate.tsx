'use client'
import { useEffect, useState } from 'react'

export default function GoogleTranslate() {
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    // Jika script sudah ada, jangan dimuat ulang
    if (document.getElementById('google-translate-script')) return

    ;(window as any).googleTranslateElementInit = () => {
      new (window as any).google.translate.TranslateElement(
        {
          pageLanguage: 'id',
          includedLanguages: 'id,en', // Hanya Indonesia & Inggris
          autoDisplay: false,
        },
        'google_translate_element'
      )
    }

    const script = document.createElement('script')
    script.id = 'google-translate-script'
    script.src = '//translate.google.com/translate_a/element.js?cb=googleTranslateElementInit'
    script.async = true
    document.body.appendChild(script)
  }, [])

  return (
    <div className="fixed top-4 right-4 z-50 flex flex-col items-end">
      
      {/* Tombol Ikon Bumi */}
      <button 
        onClick={() => setIsOpen(!isOpen)}
        className="bg-white p-3 rounded-full shadow-md border border-gray-200 hover:bg-gray-50 transition flex items-center justify-center cursor-pointer"
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#374151" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10"></circle>
          <line x1="2" y1="12" x2="22" y2="12"></line>
          <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>
        </svg>
      </button>

      {/* 
        Container ini SELALU ada di DOM agar Google bisa memuat dropdown-nya.
        Kita hanya menyembunyikannya menggunakan kelas Tailwind 'hidden' jika isOpen false.
      */}
      <div className={`mt-2 bg-white p-2 rounded-lg shadow-lg border border-gray-200 min-w-[150px] ${isOpen ? 'block' : 'hidden'}`}>
        <div id="google_translate_element"></div>
      </div>
    </div>
  )
}