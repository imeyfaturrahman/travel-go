
'use client'

import { MessageCircle } from 'lucide-react'

export default function WhatsAppButton() {
  const nomorAdmin = '6282359202131'

  const pesan = encodeURIComponent(
    'Halo Admin TravelGo, saya ingin bertanya mengenai layanan TravelGo.'
  )

  const linkWhatsApp = `https://wa.me/${nomorAdmin}?text=${pesan}`

  return (
    <a
      href={linkWhatsApp}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat Admin WhatsApp"
      className="fixed bottom-6 right-6 z-[9999] flex items-center gap-2 rounded-full bg-green-500 px-4 py-3 text-white shadow-lg transition hover:scale-105 hover:bg-green-600"
    >
      <MessageCircle size={24} />

      <span className="font-semibold">
        Chat Admin
      </span>
    </a>
  )
}
