import React, { useCallback, useEffect, useState } from 'react';
import { LocateFixed, ShieldCheck, ShieldOff } from 'lucide-react';
import { Button, Card } from '@/components/ui/Primitives';
import { ADDON_LIMITS } from '@/lib/addons/config';
import { queueOrSendGpsObservation, setLocationConsentApi } from '@/lib/addons/client';

function getRotatingSessionHash(): string {
  const hourBucket = Math.floor(Date.now() / 3600_000);
  const key = `sangam_anon_gps_session_${hourBucket}`;
  let existing = sessionStorage.getItem(key);
  if (!existing) {
    existing = `anon-${crypto.randomUUID().slice(0, 12)}`;
    sessionStorage.setItem(key, existing);
  }
  return existing;
}

export function GpsConsentBeacon({
  familyId,
  userId,
  isOffline,
  addToast,
}: {
  familyId?: string;
  userId?: string;
  isOffline: boolean;
  addToast: (text: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}) {
  const [consented, setConsented] = useState(() => localStorage.getItem('sangam_gps_crowd_consent') === 'true');
  const [sharingPausedHidden, setSharingPausedHidden] = useState(false);
  const [lastPingInfo, setLastPingInfo] = useState<string>('');
  const [batteryLow, setBatteryLow] = useState(false);

  const sendSingleObservation = useCallback(async () => {
    if (!consented || document.visibilityState === 'hidden') return;
    let lat = 17.0006;
    let lng = 81.7704;
    let accuracy_m = 22;

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      await new Promise<void>((resolve) => {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            lat = pos.coords.latitude;
            lng = pos.coords.longitude;
            accuracy_m = Math.round(pos.coords.accuracy || 25);
            resolve();
          },
          () => resolve(),
          { enableHighAccuracy: false, timeout: 3000, maximumAge: 30_000 }
        );
      });
    }

    const res = await queueOrSendGpsObservation(
      {
        id: `obs-${crypto.randomUUID().slice(0, 8)}`,
        session_hash: getRotatingSessionHash(),
        lat,
        lng,
        accuracy_m,
        observed_at: new Date().toISOString(),
        consent_verified: true,
      },
      isOffline
    );
    setLastPingInfo(
      `${new Date().toLocaleTimeString()} • Acc ±${accuracy_m}m • ${res.queued > 0 ? 'Buffered Offline' : 'Sent Anonymously'}`
    );
  }, [consented, isOffline]);

  useEffect(() => {
    const onVisibility = () => {
      setSharingPausedHidden(document.visibilityState === 'hidden');
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    // Battery-aware throttle check when supported
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const nav = navigator as any;
    if (nav?.getBattery) {
      nav.getBattery().then((bat: { level: number; charging: boolean }) => {
        setBatteryLow(!bat.charging && bat.level < 0.2);
      }).catch(() => {});
    }
  }, [consented]);

  useEffect(() => {
    if (!consented) return;
    sendSingleObservation().catch(() => {});
    const baseMs = Math.max(15, ADDON_LIMITS.gpsUpdateIntervalSeconds) * 1000;
    const intervalMs = batteryLow ? baseMs * 2 : baseMs;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        sendSingleObservation().catch(() => {});
      }
    }, intervalMs);
    return () => clearInterval(timer);
  }, [consented, batteryLow, sendSingleObservation]);

  const handleToggleConsent = async (next: boolean) => {
    localStorage.setItem('sangam_gps_crowd_consent', next ? 'true' : 'false');
    setConsented(next);
    await setLocationConsentApi({ family_id: familyId, consented: next }, userId).catch(() => {});
    addToast(
      next
        ? 'Anonymous crowd density sharing ON (no phone, name, or family ID attached).'
        : 'Location sharing withdrawn immediately.',
      next ? 'success' : 'info'
    );
  };

  return (
    <Card className={`space-y-2.5 ${consented ? 'border-emerald-400 bg-emerald-50/40' : 'border-slate-200'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <LocateFixed className={`w-5 h-5 ${consented ? 'text-emerald-700 animate-pulse' : 'text-slate-500'}`} />
          <div>
            <div className="font-bold text-sm text-slate-900">
              Help Keep Ghats Safe (Share Location){' '}
              <span
                className={`ml-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                  consented ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
                }`}
              >
                {consented ? (sharingPausedHidden ? 'PAUSED' : 'SHARING ON') : 'OFF'}
              </span>
            </div>
            <p className="text-[11px] text-slate-600">
              Optional and private: your name and phone are never sent. It only helps see crowd levels (hidden under {ADDON_LIMITS.crowdKThreshold} people).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {!consented ? (
            <Button size="sm" onClick={() => handleToggleConsent(true)}>
              <ShieldCheck className="w-4 h-4" /> Consent &amp; Enable Sharing
            </Button>
          ) : (
            <>
              <Button size="sm" variant="outline" onClick={() => sendSingleObservation()}>
                Send Ping Now
              </Button>
              <Button size="sm" variant="danger" onClick={() => handleToggleConsent(false)}>
                <ShieldOff className="w-4 h-4" /> Withdraw Sharing (1-Tap)
              </Button>
            </>
          )}
        </div>
      </div>
      {lastPingInfo && consented && (
        <div className="text-[11px] text-emerald-900 font-medium">
          Last update: {lastPingInfo} {batteryLow ? '• Battery-saver interval (2x)' : ''}
        </div>
      )}
    </Card>
  );
}
