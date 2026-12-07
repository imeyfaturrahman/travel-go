
'use client'

import { useState } from 'react'

export default function WhatsAppButton() {
  const [isVisible, setIsVisible] = useState(true)

  const nomorAdmin = '6282359202131'

  const pesan = encodeURIComponent(
    'Halo Admin TravelGo, saya ingin bertanya mengenai layanan TravelGo.'
  )

  const linkWhatsApp = `https://wa.me/${nomorAdmin}?text=${pesan}`

  return (
    <div className="fixed right-0 top-1/2 -translate-y-1/2 z-[9999] flex items-center">

      {/* Tombol sembunyikan */}
      {isVisible && (
        <button
          type="button"
          onClick={() => setIsVisible(false)}
          aria-label="Sembunyikan tombol WhatsApp"
          title="Sembunyikan"
          className="flex h-10 w-7 items-center justify-center rounded-l-lg bg-gray-700 text-white shadow-lg transition hover:bg-gray-800"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m15 18-6-6 6-6" />
          </svg>
        </button>
      )}

      {/* Tombol WhatsApp */}
      <div
        className={`transition-all duration-300 ${
          isVisible
            ? 'translate-x-0 opacity-100'
            : 'translate-x-full opacity-0 pointer-events-none'
        }`}
      >
        <a
          href={linkWhatsApp}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Chat Admin WhatsApp"
          className="flex flex-col items-center justify-center gap-2 rounded-l-xl bg-green-500 px-3 py-4 text-white shadow-lg transition hover:bg-green-600"
        >
          {/* Ikon WhatsApp */}
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8z" />
          </svg>

          <span className="text-xs font-semibold [writing-mode:vertical-rl]">
            Chat Admin
          </span>
        </a>
      </div>

      {/* Tombol munculkan kembali */}
      {!isVisible && (
        <button
          type="button"
          onClick={() => setIsVisible(true)}
          aria-label="Tampilkan tombol WhatsApp"
          title="Tampilkan Chat Admin"
          className="flex h-14 w-9 items-center justify-center rounded-l-xl bg-green-500 text-white shadow-lg transition hover:bg-green-600"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="25"
            height="25"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8z" />
          </svg>
        </button>
      )}

    </div>
  )
}
