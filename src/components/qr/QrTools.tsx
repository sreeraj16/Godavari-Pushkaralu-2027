import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, CheckCircle2, KeyRound, Nfc, QrCode, ShieldAlert } from 'lucide-react';
import { Button, Input, SimulatedBadge } from '@/components/ui/Primitives';
import {
  encodeBandQrPayload,
  normalizeShortCode,
  parseBandQrPayload,
  verifyBandSignatureOffline,
} from '@/lib/crypto/ed25519';
import type { Wristband } from '@/types/sangam';

export function BandQrPreview({ wristband }: { wristband: Wristband }) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [sigValid, setSigValid] = useState<boolean | null>(null);

  const payload = encodeBandQrPayload({
    v: 1,
    t: wristband.token,
    e: wristband.event_id,
    s: wristband.signature,
    c: wristband.short_code,
  });

  useEffect(() => {
    QRCode.toDataURL(payload, { width: 160, margin: 1 }).then(setDataUrl);
    const pub = localStorage.getItem('sangam_public_key') || undefined;
    verifyBandSignatureOffline(wristband.token, wristband.event_id, wristband.signature, pub).then(setSigValid);
  }, [payload, wristband]);

  return (
    <div className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50">
      {dataUrl ? (
        <img src={dataUrl} alt={`QR for ${wristband.short_code}`} className="w-20 h-20 rounded-lg border bg-white" />
      ) : (
        <div className="w-20 h-20 bg-slate-200 rounded-lg animate-pulse" />
      )}
      <div className="text-xs space-y-1 flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-base font-extrabold text-teal-950">{wristband.short_code}</span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-100 text-teal-900 border border-teal-300 text-[10px] font-bold">
            <Nfc className="w-3 h-3" /> NFC + Helpline 100 / 1098
          </span>
        </div>
        <div className="flex items-center gap-1">
          {sigValid ? (
            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" /> Verified Offline Pass
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
              <ShieldAlert className="w-3.5 h-3.5" /> Verification Pending
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export function BandScannerPanel({
  onResolved,
}: {
  onResolved: (result: { token?: string; event_id?: string; signature?: string; short_code?: string; raw?: string }) => void;
}) {
  const [shortCode, setShortCode] = useState('');
  const [rawPayload, setRawPayload] = useState('');
  const [scanningCamera, setScanningCamera] = useState(false);
  const [nfcSupported] = useState(() => typeof window !== 'undefined' && 'NDEFReader' in window);
  const [nfcStatus, setNfcStatus] = useState<string>('');
  const scannerRef = useRef<Html5Qrcode | null>(null);

  const stopCamera = async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
      } catch {
        // ignore
      }
      scannerRef.current = null;
    }
    setScanningCamera(false);
  };

  const startCamera = async () => {
    setScanningCamera(true);
    setTimeout(async () => {
      try {
        const html5 = new Html5Qrcode('sangam-qr-reader');
        scannerRef.current = html5;
        await html5.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decoded) => {
            const parsed = parseBandQrPayload(decoded);
            if (parsed) {
              onResolved({
                token: parsed.t,
                event_id: parsed.e,
                signature: parsed.s,
                short_code: parsed.c,
                raw: decoded,
              });
            } else {
              onResolved({ short_code: normalizeShortCode(decoded), raw: decoded });
            }
            stopCamera();
          },
          () => {}
        );
      } catch {
        setScanningCamera(false);
      }
    }, 100);
  };

  useEffect(() => {
    return () => {
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => {});
      }
    };
  }, []);

  const handleWebNfc = async () => {
    if (nfcSupported) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const ndef = new (window as any).NDEFReader();
        await ndef.scan();
        setNfcStatus('Hold wristband near device NFC antenna...');
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ndef.onreading = (event: any) => {
          for (const record of event.message.records) {
            const text = new TextDecoder().decode(record.data);
            const parsed = parseBandQrPayload(text);
            if (parsed) {
              onResolved({ token: parsed.t, event_id: parsed.e, signature: parsed.s, short_code: parsed.c });
              setNfcStatus('NFC band read successfully!');
            }
          }
        };
      } catch {
        setNfcStatus('NFC permission denied or unavailable on this browser.');
      }
    } else {
      setNfcStatus('Web NFC hardware not available on this browser (simulated fallback active — enter Short Code or scan QR).');
    }
  };

  return (
    <div className="space-y-3 p-4 rounded-2xl border border-teal-200 bg-teal-50/40">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-semibold text-sm text-teal-900 flex items-center gap-2">
          <QrCode className="w-4 h-4 text-orange-600" />
          Scan Signed QR / NFC / Printed Short Code
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="primary" onClick={scanningCamera ? stopCamera : startCamera}>
            <Camera className="w-3.5 h-3.5" />
            {scanningCamera ? 'Stop Camera' : 'Camera QR Scan'}
          </Button>
          <Button size="sm" variant="outline" onClick={handleWebNfc}>
            <Nfc className="w-3.5 h-3.5" />
            NFC Tap {!nfcSupported && <SimulatedBadge label="P2" />}
          </Button>
        </div>
      </div>

      {nfcStatus && <div className="text-xs text-teal-800 bg-teal-100 px-3 py-1.5 rounded-lg">{nfcStatus}</div>}

      {scanningCamera && (
        <div id="sangam-qr-reader" className="w-full max-w-xs mx-auto rounded-xl overflow-hidden border bg-black" />
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="flex gap-2">
          <Input
            value={shortCode}
            onChange={(e) => setShortCode(e.target.value)}
            placeholder="Short Code e.g. K7M-4Q2"
            aria-label="Short Code"
          />
          <Button
            variant="secondary"
            onClick={() => {
              if (shortCode.trim()) onResolved({ short_code: normalizeShortCode(shortCode) });
            }}
          >
            <KeyRound className="w-4 h-4" />
            Lookup
          </Button>
        </div>
        <div className="flex gap-2">
          <Input
            value={rawPayload}
            onChange={(e) => setRawPayload(e.target.value)}
            placeholder="Paste scanned band code text"
            aria-label="Raw QR Payload"
          />
          <Button
            variant="outline"
            onClick={() => {
              const parsed = parseBandQrPayload(rawPayload);
              if (parsed) {
                onResolved({
                  token: parsed.t,
                  event_id: parsed.e,
                  signature: parsed.s,
                  short_code: parsed.c,
                  raw: rawPayload,
                });
              }
            }}
          >
            Verify
          </Button>
        </div>
      </div>
    </div>
  );
}
