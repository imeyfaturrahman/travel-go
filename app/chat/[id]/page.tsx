'use client'

import { Suspense, useEffect, useState, useRef } from 'react'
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
  const bottomRef = useRef<HTMLDivElement>(null)

  // Scroll ke bawah setiap kali ada pesan baru
  useEffect(() => {
    if (bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages])

  useEffect(() => {
    if (!bookingId) return

    const fetchUser = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return router.push('/login')
      setUser(session.user)
      
      // Ambil pesan awal
      const { data } = await supabase.from('messages').select('*').eq('booking_id', bookingId).order('created_at', { ascending: true })
      if (data) setMessages(data)

      // Tandai pesan dari lawan bicara sebagai sudah dibaca
      await supabase
        .from('messages')
        .update({ is_read: true })
        .eq('booking_id', bookingId)
        .neq('sender_id', session.user.id)
    }
    fetchUser()

    // Realtime Listener
    const channel = supabase.channel(`chat-${bookingId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `booking_id=eq.${bookingId}` }, async (payload) => {
        if (payload.new.sender_id !== user?.id) {
          setMessages((prev) => {
            if (prev.some(m => m.id === payload.new.id)) return prev
            return [...prev, payload.new]
          })
          // Langsung tandai dibaca jika sedang membuka chat
          await supabase.from('messages').update({ is_read: true }).eq('id', payload.new.id)
        }
      })
      // Listener untuk UPDATE (Saat pesan kita dibaca oleh lawan bicara)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: `booking_id=eq.${bookingId}` }, (payload) => {
        setMessages((prev) => prev.map(m => m.id === payload.new.id ? payload.new : m))
      })
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [bookingId, user?.id, router])

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newMessage.trim() || !user) return

    const pesanText = newMessage
    const tempId = `temp-${Date.now()}`
    
    const newMsg = {
      id: tempId,
      booking_id: bookingId,
      sender_id: user.id,
      pesan: pesanText,
      created_at: new Date().toISOString(),
      is_read: false,
      is_delivered: true // Anggap sudah terkirim
    }
    
    // Optimistic Update
    setMessages((prev) => [...prev, newMsg])
    setNewMessage('')

    // Simpan ke Database
    const { data, error } = await supabase.from('messages').insert({
      booking_id: bookingId,
      sender_id: user.id,
      pesan: pesanText,
      is_read: false,
      is_delivered: true
    }).select()

    if (!error && data) {
      setMessages((prev) => prev.map(m => m.id === tempId ? data[0] : m))
    }
  }

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !user) return
    setUploading(true)

    const fileName = `${bookingId}-${Date.now()}.${file.name.split('.').pop()}`
    const { error: uploadError } = await supabase.storage.from('chat-images').upload(fileName, file)
    
    if (uploadError) {
      alert('Gagal upload: ' + uploadError.message)
      setUploading(false)
      return
    }

    const { data } = supabase.storage.from('chat-images').getPublicUrl(fileName)
    const tempId = `temp-${Date.now()}`
    
    const newMsg = {
      id: tempId,
      booking_id: bookingId,
      sender_id: user.id,
      foto_url: data.publicUrl,
      created_at: new Date().toISOString(),
      is_read: false,
      is_delivered: true
    }
    
    setMessages((prev) => [...prev, newMsg])
    setUploading(false)

    const { data: dbData, error } = await supabase.from('messages').insert({
      booking_id: bookingId,
      sender_id: user.id,
      foto_url: data.publicUrl,
      is_read: false,
      is_delivered: true
    }).select()

    if (!error && dbData) {
      setMessages((prev) => prev.map(m => m.id === tempId ? dbData[0] : m))
    }
  }

  if (!user) return <div className="p-10 text-center">Memuat...</div>

  return (
    <div className="flex flex-col h-screen bg-gray-50 text-black">
      <div className="bg-white p-4 shadow-sm flex items-center gap-4 border-b">
        <button 
          onClick={() => { router.push('/'); router.refresh(); }} 
          className="text-blue-600 font-bold hover:underline"
        >
          ← Kembali
        </button>
        <h1 className="font-bold text-lg">Obrolan Pesanan</h1>
      </div>

      <div className="flex-grow overflow-y-auto p-4 space-y-4">
        {messages.length === 0 && <p className="text-center text-gray-400 text-sm mt-10">Belum ada pesan. Mulai obrolan!</p>}
        
        {messages.map((msg, index) => {
          const isMine = msg.sender_id === user.id
          return (
            <div key={msg.id || index} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[70%] p-3 rounded-2xl ${isMine ? 'bg-blue-600 text-white rounded-tr-none' : 'bg-white border rounded-tl-none'}`}>
                {msg.foto_url && (
                  <img src={msg.foto_url} alt="Lampiran" className="max-w-full rounded-lg mb-2" />
                )}
                {msg.pesan && <p className="text-sm">{msg.pesan}</p>}
                
                {/* BAGIAN JAM & CENTANG */}
                <div className={`flex items-center justify-end gap-1 mt-1 ${isMine ? 'text-blue-200' : 'text-gray-400'}`}>
                  <span className="text-[10px]">
                    {new Date(msg.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                  
                  {/* Tampilkan Centang HANYA untuk pesan kita sendiri */}
                  {isMine && (
                    msg.is_read ? (
                      // Centang Dua Biru (Sudah Dibaca)
                      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-3 h-3 text-blue-300">
                        <path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/>
                      </svg>
                    ) : (
                      // Centang Satu (Terkirim)
                      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-3 h-3">
                        <path d="M20 6 9 17l-5-5"/>
                      </svg>
                    )
                  )}
                </div>
              </div>
            </div>
          )
        })}
        <div ref={bottomRef} />
      </div>

      <div className="bg-white p-3 border-t flex items-center gap-2">
        <label className="cursor-pointer bg-gray-100 p-2 rounded-full hover:bg-gray-200">
          {uploading ? '⏳' : '📷'}
          <input type="file" accept="image/*" className="hidden" onChange={handleUploadImage} disabled={uploading} />
        </label>
        
        <form onSubmit={handleSendMessage} className="flex-grow flex gap-2">
          <input 
            type="text" 
            value={newMessage} 
            onChange={(e) => setNewMessage(e.target.value)} 
            placeholder="Ketik pesan..." 
            className="flex-grow border p-3 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-200"
          />
          <button type="submit" className="bg-blue-600 text-white px-4 py-2 rounded-xl font-bold">Kirim</button>
        </form>
      </div>
    </div>
  )
}

export default function ChatRoom() {
  return (
    <Suspense fallback={<div className="p-10 text-center">Memuat obrolan...</div>}>
      <ChatRoomContent />
    </Suspense>
  )
}