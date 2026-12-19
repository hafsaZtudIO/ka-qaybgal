import { useEffect, useRef, useState } from 'react'
import { Modal, useCopy } from './ui'
export function QrScanner({ close, onCode }: { close: () => void; onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null), [error, setError] = useState(''), { t } = useCopy()
  useEffect(() => {
    let active = true, stream: MediaStream | undefined, timer: ReturnType<typeof setInterval> | undefined, detecting = false
    type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> }
    const Constructor = (window as unknown as { BarcodeDetector?: new (options: { formats: string[] }) => Detector }).BarcodeDetector
    if (!Constructor || !navigator.mediaDevices?.getUserMedia) { setError('QR scanning is unavailable in this browser. Paste the ticket code or link instead.'); return }
    const detector = new Constructor({ formats: ['qr_code'] })
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then(async media => {
      stream = media; if (!active) { media.getTracks().forEach(track => track.stop()); return }
      if (video.current) { video.current.srcObject = media; await video.current.play() }
      timer = setInterval(async () => { if (!active || detecting || !video.current || video.current.readyState < 2) return; detecting = true; try { const results = await detector.detect(video.current); if (active && results[0]?.rawValue) { active = false; onCode(results[0].rawValue) } } catch { /* A later frame may be readable. */ } finally { detecting = false } }, 500)
    }).catch(() => { if (active) setError('Camera access was not available. Paste the ticket code or link instead.') })
    return () => { active = false; if (timer) clearInterval(timer); stream?.getTracks().forEach(track => track.stop()) }
  }, [onCode])
  return <Modal title={t('Baadh tigidhka QR-ga','Scan a QR ticket')} close={close}><div className="scanner-content">{error ? <p className="notice error" role="alert">{error}</p> : <><video ref={video} muted playsInline /><p>{t('QR-ga dhig kamaradda horteeda.','Point your camera at the ticket QR code.')}</p></>}</div></Modal>
}
