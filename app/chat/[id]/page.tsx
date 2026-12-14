
'use client'

import {
  Suspense,
  useEffect,
  useState,
  useRef,
  type FormEvent,
  type ChangeEvent
} from 'react'

import { supabase } from '../../supabase'
import { useParams, useRouter } from 'next/navigation'

function ChatRoomContent() {
  const params = useParams()
  const bookingId = params?.id as string
  const router = useRouter()

  const [user, setUser] = useState<any>(null)
  const [messages, setMessages] = useState<any[]>([])
  const [newMessage, setNewMessage] = useState('')
  const [uploading, setUploading] = useState(false)
  const [sending, setSending] = useState(false)
  const [loading, setLoading] = useState(true)

  const bottomRef = useRef<HTMLDivElement>(null)
  const userIdRef = useRef<string | null>(null)

  // =====================================================
  // MENAMBAHKAN / MEMPERBARUI PESAN TANPA DUPLIKAT
  // =====================================================
  const addOrUpdateMessage = (message: any) => {
    setMessages(prev => {
      const exists = prev.some(m => m.id === message.id)

      if (exists) {
        return prev.map(m =>
          m.id === message.id
            ? { ...m, ...message }
            : m
        )
      }

      return [...prev, message].sort(
        (a, b) =>
          new Date(a.created_at).getTime() -
          new Date(b.created_at).getTime()
      )
    })
  }

  // =====================================================
  // SCROLL OTOMATIS KE PESAN TERAKHIR
  // =====================================================
  useEffect(() => {
    bottomRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'end'
    })
  }, [messages])

  // =====================================================
  // AMBIL USER, PESAN AWAL, DAN REALTIME
  // =====================================================
  useEffect(() => {
    if (!bookingId) return

    let active = true
    let channel: ReturnType<typeof supabase.channel> | null = null

    const initializeChat = async () => {
      try {
        setLoading(true)

        const {
          data: { session },
          error: sessionError
        } = await supabase.auth.getSession()

        if (sessionError) throw sessionError

        if (!session) {
          router.replace('/login')
          return
        }

        if (!active) return

        userIdRef.current = session.user.id
        setUser(session.user)

        // PASANG REALTIME LISTENER
        channel = supabase
          .channel(`chat-${bookingId}`)
          .on(
            'postgres_changes',
            {
              event: 'INSERT',
              schema: 'public',
              table: 'messages',
              filter: `booking_id=eq.${bookingId}`
            },
            async (payload: any) => {
              if (!active) return

              const incomingMessage = payload.new

              // Tampilkan pesan tanpa duplikat.
              addOrUpdateMessage(incomingMessage)

              // Tandai pesan lawan bicara sudah dibaca.
              if (
                incomingMessage.sender_id !== userIdRef.current
              ) {
                const { error } = await supabase
                  .from('messages')
                  .update({ is_read: true })
                  .eq('id', incomingMessage.id)

                if (error) {
                  console.error(
                    'GAGAL MENANDAI PESAN:',
                    error.message
                  )
                }
              }
            }
          )
          .on(
            'postgres_changes',
            {
              event: 'UPDATE',
              schema: 'public',
              table: 'messages',
              filter: `booking_id=eq.${bookingId}`
            },
            (payload: any) => {
              if (!active) return

              // Perbarui status centang.
              addOrUpdateMessage(payload.new)
            }
          )
          .subscribe((status: any) => {
            console.log('STATUS CHAT REALTIME:', status)
          })

        // AMBIL PESAN AWAL
        const { data, error } = await supabase
          .from('messages')
          .select('*')
          .eq('booking_id', bookingId)
          .order('created_at', { ascending: true })

        if (error) throw error

        if (!active) return

        // Gabungkan data awal dengan pesan Realtime.
        setMessages(prev => {
          const combined = [...(data || [])]

          prev.forEach(message => {
            if (!combined.some(item => item.id === message.id)) {
              combined.push(message)
            }
          })

          return combined.sort(
            (a, b) =>
              new Date(a.created_at).getTime() -
              new Date(b.created_at).getTime()
          )
        })

        // TANDAI PESAN LAWAN BICARA SUDAH DIBACA
        const { error: readError } = await supabase
          .from('messages')
          .update({ is_read: true })
          .eq('booking_id', bookingId)
          .neq('sender_id', session.user.id)
          .eq('is_read', false)

        if (readError) {
          console.error(
            'GAGAL UPDATE STATUS BACA:',
            readError.message
          )
        }

      } catch (error: any) {
        console.error('GAGAL MEMUAT CHAT:', error)
        alert('Gagal memuat obrolan: ' + error.message)

      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    initializeChat()

    return () => {
      active = false

      if (channel) {
        supabase.removeChannel(channel)
      }
    }
  }, [bookingId, router])

  // =====================================================
  // KIRIM PESAN TEKS
  // =====================================================
  const handleSendMessage = async (e: FormEvent) => {
    e.preventDefault()

    const pesanText = newMessage.trim()

    if (!pesanText || !user || sending) return

    const tempId = `temp-${Date.now()}`

    const optimisticMessage = {
      id: tempId,
      booking_id: bookingId,
      sender_id: user.id,
      pesan: pesanText,
      foto_url: null,
      created_at: new Date().toISOString(),
      is_read: false,
      is_delivered: true
    }

    // LANGSUNG TAMPIL DI OBROLAN
    addOrUpdateMessage(optimisticMessage)
    setNewMessage('')
    setSending(true)

    try {
      const { data, error } = await supabase
        .from('messages')
        .insert({
          booking_id: bookingId,
          sender_id: user.id,
          pesan: pesanText,
          is_read: false,
          is_delivered: true
        })
        .select()
        .single()

      if (error) throw error

      // GANTI PESAN SEMENTARA DENGAN DATA DATABASE
      setMessages(prev =>
        prev.map(m =>
          m.id === tempId ? data : m
        )
      )

    } catch (error: any) {
      console.error('GAGAL MENGIRIM PESAN:', error)

      setMessages(prev =>
        prev.filter(m => m.id !== tempId)
      )

      setNewMessage(pesanText)

      alert('Pesan gagal dikirim: ' + error.message)

    } finally {
      setSending(false)
    }
  }

  // =====================================================
  // UPLOAD FOTO
  // =====================================================
  const handleUploadImage = async (
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0]

    if (!file || !user || uploading) return

    const allowedTypes = [
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/webp'
    ]

    if (!allowedTypes.includes(file.type)) {
      alert('Format foto harus JPG, JPEG, PNG, atau WEBP.')
      e.target.value = ''
      return
    }

    if (file.size > 5 * 1024 * 1024) {
      alert('Ukuran foto maksimal 5 MB.')
      e.target.value = ''
      return
    }

    setUploading(true)

    const extension = file.name.split('.').pop() || 'jpg'
    const fileName = `${bookingId}-${Date.now()}.${extension}`
    const tempId = `temp-${Date.now()}`

    try {
      // UPLOAD KE STORAGE
      const { error: uploadError } = await supabase.storage
        .from('chat-images')
        .upload(fileName, file)

      if (uploadError) throw uploadError

      const { data: publicData } = supabase.storage
        .from('chat-images')
        .getPublicUrl(fileName)

      const imageUrl = publicData.publicUrl

      const optimisticMessage = {
        id: tempId,
        booking_id: bookingId,
        sender_id: user.id,
        foto_url: imageUrl,
        pesan: null,
        created_at: new Date().toISOString(),
        is_read: false,
        is_delivered: true
      }

      // TAMPILKAN FOTO LANGSUNG
      addOrUpdateMessage(optimisticMessage)

      // SIMPAN KE DATABASE
      const { data, error } = await supabase
        .from('messages')
        .insert({
          booking_id: bookingId,
          sender_id: user.id,
          foto_url: imageUrl,
          is_read: false,
          is_delivered: true
        })
        .select()
        .single()

      if (error) throw error

      setMessages(prev =>
        prev.map(m =>
          m.id === tempId ? data : m
        )
      )

    } catch (error: any) {
      console.error('GAGAL UPLOAD FOTO:', error)

      setMessages(prev =>
        prev.filter(m => m.id !== tempId)
      )

      alert('Gagal mengirim foto: ' + error.message)

    } finally {
      setUploading(false)
      e.target.value = ''
    }
  }

  // =====================================================
  // LOADING
  // =====================================================
  if (loading || !user) {
    return (
      <div className="p-10 text-center text-black">
        Memuat obrolan...
      </div>
    )
  }

  // =====================================================
  // TAMPILAN CHAT
  // =====================================================
  return (
    <div className="flex flex-col h-screen bg-gray-50 text-black">

      {/* HEADER */}
      <div className="bg-white p-4 shadow-sm flex items-center gap-4 border-b">

        <button
          onClick={() => {
            router.push('/')
            router.refresh()
          }}
          className="text-blue-600 font-bold hover:underline"
        >
          ← Kembali
        </button>

        <h1 className="font-bold text-lg">
          Obrolan Pesanan
        </h1>

      </div>

      {/* DAFTAR PESAN */}
      <div className="flex-grow overflow-y-auto p-4 space-y-4">

        {messages.length === 0 && (
          <p className="text-center text-gray-400 text-sm mt-10">
            Belum ada pesan. Mulai obrolan!
          </p>
        )}

        {messages.map(msg => {
          const isMine = msg.sender_id === user.id
          const isRead = msg.is_read === true

          return (
            <div
              key={msg.id}
              className={`flex ${
                isMine ? 'justify-end' : 'justify-start'
              }`}
            >

              <div
                className={`max-w-[70%] p-3 rounded-2xl ${
                  isMine
                    ? 'bg-blue-600 text-white rounded-tr-none'
                    : 'bg-white border rounded-tl-none'
                }`}
              >

                {msg.foto_url && (
                  <img
                    src={msg.foto_url}
                    alt="Lampiran"
                    className="max-w-full rounded-lg mb-2"
                  />
                )}

                {msg.pesan && (
                  <p className="text-sm whitespace-pre-wrap break-words">
                    {msg.pesan}
                  </p>
                )}

                {/* JAM, CENTANG, DAN KETERANGAN */}
                <div className="flex flex-col items-end mt-2">

                  {/* JAM DAN TANDA CENTANG */}
                  <div
                    className={`flex items-center justify-end gap-1 ${
                      isMine ? 'text-blue-200' : 'text-gray-400'
                    }`}
                  >

                    <span className="text-[10px]">
                      {new Date(msg.created_at).toLocaleTimeString(
                        'id-ID',
                        {
                          hour: '2-digit',
                          minute: '2-digit'
                        }
                      )}
                    </span>

                    {isMine && (
                      isRead ? (

                        // CENTANG DUA
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="w-3 h-3 text-blue-300"
                        >
                          <path d="M18 6 7 17l-5-5" />
                          <path d="m22 10-7.5 7.5L13 16" />
                        </svg>

                      ) : (

                        // CENTANG SATU
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="w-3 h-3"
                        >
                          <path d="M20 6 9 17l-5-5" />
                        </svg>

                      )
                    )}

                  </div>

                  {/* KETERANGAN STATUS PESAN */}
                  {isMine && (
                    <span
                      className={`text-[10px] mt-0.5 font-medium ${
                        isRead
                          ? 'text-blue-200'
                          : 'text-blue-100'
                      }`}
                    >
                      {isRead ? 'Dilihat' : 'Terkirim'}
                    </span>
                  )}

                </div>

              </div>

            </div>
          )
        })}

        <div ref={bottomRef} />

      </div>

      {/* INPUT PESAN */}
      <div className="bg-white p-3 border-t flex items-center gap-2">

        {/* UPLOAD FOTO */}
        <label className="cursor-pointer bg-gray-100 p-2 rounded-full hover:bg-gray-200">

          {uploading ? '⏳' : '📷'}

          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={handleUploadImage}
            disabled={uploading}
          />

        </label>

        {/* FORM KIRIM */}
        <form
          onSubmit={handleSendMessage}
          className="flex-grow flex gap-2"
        >

          <input
            type="text"
            value={newMessage}
            onChange={e => setNewMessage(e.target.value)}
            placeholder="Ketik pesan..."
            disabled={sending}
            className="flex-grow min-w-0 border p-3 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-200"
          />

          <button
            type="submit"
            disabled={!newMessage.trim() || sending}
            className="bg-blue-600 text-white px-4 py-2 rounded-xl font-bold disabled:bg-gray-400"
          >
            {sending ? '...' : 'Kirim'}
          </button>

        </form>

      </div>

    </div>
  )
}

export default function ChatRoom() {
  return (
    <Suspense
      fallback={
        <div className="p-10 text-center">
          Memuat obrolan...
        </div>
      }
    >
      <ChatRoomContent />
    </Suspense>
  )
}
