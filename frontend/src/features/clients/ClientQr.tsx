import { useLayoutEffect, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { Button, Spinner } from '../../components/ui/controls'
import { Card, ErrorState } from '../../components/ui/display'
import { downloadQr, type Client } from './api'

export function ClientQr({ client }: { client: Client }) {
  const image = useRef<HTMLImageElement>(null)
  const download = useRef<HTMLAnchorElement>(null)
  const qr = useQuery({
    queryKey: ['client-qr', client.id],
    queryFn: ({ signal }) => downloadQr(client.id, signal),
    staleTime: Infinity,
  })
  useLayoutEffect(() => {
    if (!qr.data || !image.current || !download.current) return
    const src = URL.createObjectURL(qr.data)
    image.current.src = src
    download.current.href = src
    return () => URL.revokeObjectURL(src)
  }, [qr.data])
  return <Card className="grid justify-items-center gap-3 text-sm">
    <h2 className="font-semibold">Permanent QR code</h2>
    {qr.isError ? <ErrorState title="QR download failed" action={<Button onClick={() => void qr.refetch()}>Retry</Button>} />
      : qr.data ? <>
        <img width={208} height={208} alt={`QR code for ${client.businessName}`} ref={image} />
        <a ref={download} download="client-qr.png" className="flex items-center gap-2 underline"><Download size={16} />Download PNG</a>
      </> : <Spinner label="Loading QR code" />}
    <span className="break-all text-zinc-600">{client.publicUrl}</span>
  </Card>
}
