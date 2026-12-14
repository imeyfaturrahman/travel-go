
'use client'

import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { useRouter } from 'next/navigation'
import GoogleTranslate from './GoogleTranslate'
import WhatsAppButton from './components/WhatsAppButton'

export default function Home() {
  const [user, setUser] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  // State Notifikasi
  const [unreadChat, setUnreadChat] = useState(0)
  const [pendingBooking, setPendingBooking] = useState(0)

  const router = useRouter()

  const checkNotifications = async (userId: string, role: string) => {
    // 1. Cek Chat Belum Dibaca (Driver & Customer)
    const { count: chatCount } = await supabase
      .from('messages')
      .select('*', { count: 'exact', head: true })
      .eq('is_read', false)
      .neq('sender_id', userId)

    setUnreadChat(chatCount || 0)

    // 2. Cek Booking (Hanya Driver)
    if (role === 'driver') {
      const { count: orderCount } = await supabase
        .from('bookings')
        .select('*', { count: 'exact', head: true })
        .eq('driver_id', userId)
        .eq('status', 'pending')

      setPendingBooking(orderCount || 0)
    }
  }

  useEffect(() => {
    let chatChannel: any
    let orderChannel: any
    let active = true

    const init = async () => {
      const {
        data: { session }
      } = await supabase.auth.getSession()

      if (!active) return

      if (session) {
        setUser(session.user)

        const role = session.user.user_metadata?.role || 'customer'

        checkNotifications(session.user.id, role)

        // Realtime Listener untuk update otomatis
        chatChannel = supabase
          .channel('chat-changes')
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'messages'
            },
            () => {
              if (active) {
                checkNotifications(session.user.id, role)
              }
            }
          )
          .subscribe()

        orderChannel = supabase
          .channel('order-changes')
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'bookings'
            },
            () => {
              if (active) {
                checkNotifications(session.user.id, role)
              }
            }
          )
          .subscribe()

      } else {
        router.push('/login')
      }

      if (active) setLoading(false)
    }

    init()

    return () => {
      active = false

      if (chatChannel) {
        supabase.removeChannel(chatChannel)
      }

      if (orderChannel) {
        supabase.removeChannel(orderChannel)
      }
    }
  }, [router])

  // LOGOUT
  const handleLogout = async () => {
    await supabase.auth.signOut()
    router.push('/login')
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-black font-semibold">
        Memuat data...
      </div>
    )
  }

  if (!user) return null

  const role = user.user_metadata?.role || 'customer'

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 text-black p-6 md:p-10">

      {/* GOOGLE TRANSLATE KHUSUS DASHBOARD */}
      <GoogleTranslate />

      <div className="max-w-3xl mx-auto">

        {/* HEADER */}
        <div className="flex justify-between items-center mb-10 bg-white p-4 rounded-xl shadow-sm border border-gray-100">

          <img
            src="/logo.png"
            alt="TravelGo Logo"
            className="w-24 h-24 object-contain"
          />

          <button
            onClick={handleLogout}
            className="text-sm font-medium text-red-500 hover:text-red-700 bg-red-50 px-4 py-2 rounded-lg transition"
          >
            Keluar
          </button>

        </div>

        {/* KARTU SAMBUTAN */}
        <div className="bg-white p-8 rounded-2xl shadow-lg border border-gray-100 mb-8 flex flex-col md:flex-row items-center gap-6">

          <div className="w-20 h-20 bg-indigo-100 rounded-full flex items-center justify-center text-3xl">
            {role === 'driver' ? '🚗' : '🧳'}
          </div>

          <div className="text-center md:text-left">

            <p className="text-gray-500 text-sm">
              Selamat datang kembali,
            </p>

            <h2 className="text-2xl font-bold text-gray-800">
              {user.email?.split('@')[0]}
            </h2>

            <span
              className={`inline-block mt-2 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
                role === 'driver'
                  ? 'bg-green-100 text-green-700'
                  : 'bg-blue-100 text-blue-700'
              }`}
            >
              {role === 'driver' ? 'Akun Driver' : 'Akun Customer'}
            </span>

          </div>

        </div>

        {/* MENU UTAMA */}
        <h3 className="text-lg font-bold text-gray-700 mb-4 px-2">
          Menu Utama
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

          {role === 'customer' ? (
            <>
              <MenuCard
                icon="🔍"
                title="Cari Driver"
                desc="Temukan driver travel terbaik."
                onClick={() => router.push('/cari-driver')}
              />

              <MenuCard
                icon="🎫"
                title="Pesanan Saya"
                desc="Lihat status pesanan dan chat."
                chatBadge={unreadChat}
                onClick={() => router.push('/pesanan-saya')}
              />
            </>
          ) : (
            <>
              <MenuCard
                icon="👤"
                title="Profil Driver"
                desc="Lengkapi data diri dan kendaraan."
                onClick={() => router.push('/profil-driver')}
              />

              <MenuCard
                icon="📥"
                title="Pesanan Masuk"
                desc="Terima atau tolak pesanan."
                orderBadge={pendingBooking}
                chatBadge={unreadChat}
                onClick={() => router.push('/pesanan-masuk')}
              />
            </>
          )}

        </div>

      </div>

      {/* WHATSAPP ADMIN KHUSUS DASHBOARD */}
      <WhatsAppButton />

    </div>
  )
}

// =====================================================
// KOMPONEN MENUCARD
// =====================================================
function MenuCard({
  icon,
  title,
  desc,
  orderBadge,
  chatBadge,
  onClick
}: {
  icon: string
  title: string
  desc: string
  orderBadge?: number
  chatBadge?: number
  onClick: () => void
}) {
  return (
    <div
      onClick={onClick}
      className="relative bg-white p-6 rounded-2xl shadow hover:shadow-md transition cursor-pointer border border-gray-100 group"
    >

      {/* BADGE BOOKING */}
      {orderBadge && orderBadge > 0 ? (
        <span className="absolute top-3 right-3 bg-red-500 text-white text-xs font-bold min-w-[26px] h-6 px-2 rounded-full flex items-center justify-center shadow">
          {orderBadge}
        </span>
      ) : null}

      {/* BADGE CHAT */}
      {chatBadge && chatBadge > 0 ? (
        <span className="absolute top-3 left-3 bg-blue-500 text-white text-xs font-bold min-w-[26px] h-6 px-2 rounded-full flex items-center justify-center shadow">
          {chatBadge}
        </span>
      ) : null}

      <div className="text-4xl mb-4 group-hover:scale-110 transition">
        {icon}
      </div>

      <h4 className="text-xl font-bold text-gray-800 mb-1">
        {title}
      </h4>

      <p className="text-sm text-gray-500">
        {desc}
      </p>

    </div>
  )
}
