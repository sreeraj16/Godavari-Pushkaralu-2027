import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Download,
  History,
  KeyRound,
  Printer,
  QrCode,
  RefreshCw,
  ShieldAlert,
  UserPlus,
  UserX,
} from 'lucide-react';
import { Button, Card, Input, Select } from '@/components/ui/Primitives';
import { encodeFamilyQrPayload } from '@/lib/crypto/ed25519';
import { downloadFamilyPassPdf, downloadFamilyQrPng } from '@/lib/pdf/generators';
import {
  manageFamilyMemberApi,
  recoverFamilyQrApi,
  verifyFamilyOrMemberQrApi,
} from '@/lib/addons/client';
import { hubFetch } from '@/lib/backend/client';
import type { FamilyQrToken, QrScanHistoryEntry } from '@/types/addons';
import type { AuthUser, Family, LanguageCode, Pilgrim, Wristband } from '@/types/sangam';

export function UnifiedFamilyQrCard({
  family,
  familyQr,
  pilgrims,
  wristbands,
  onSaveToDevice,
}: {
  family: Family;
  familyQr: FamilyQrToken;
  pilgrims: Pilgrim[];
  wristbands: Wristband[];
  onSaveToDevice?: () => void;
}) {
  const [dataUrl, setDataUrl] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  const payload = encodeFamilyQrPayload({
    v: 1,
    kind: 'family',
    t: familyQr.token,
    e: familyQr.event_id,
    s: familyQr.signature,
    c: familyQr.short_code,
  });

  useEffect(() => {
    QRCode.toDataURL(payload, { width: 220, margin: 1 }).then(setDataUrl);
  }, [payload]);

  const handleSaveToDevice = async () => {
    localStorage.setItem(
      `sangam_saved_family_qr_${family.id}`,
      JSON.stringify({ family_code: family.family_code, short_code: familyQr.short_code, payload })
    );
    setSavedNotice(true);
    onSaveToDevice?.();
  };

  return (
    <Card className="border-2 border-teal-500 bg-gradient-to-br from-teal-50 to-white space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-teal-800">
            Family Safety Card
          </span>
          <h3 className="text-lg font-extrabold text-slate-900">
            {family.family_code} • {family.leader_name}
          </h3>
          <p className="text-xs text-slate-600">
            Expires: {familyQr.expires_at.slice(0, 10)} • Status:{' '}
            <span className={familyQr.status === 'active' ? 'text-emerald-700 font-bold' : 'text-red-700 font-bold'}>
              {familyQr.status.toUpperCase()}
            </span>
          </p>
        </div>
        <div className="font-mono text-lg font-extrabold px-3 py-1 rounded-xl bg-teal-900 text-white">
          {familyQr.short_code}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-4">
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={`Unified Family QR ${familyQr.short_code}`}
            className="w-40 h-40 rounded-xl border-2 border-teal-300 bg-white p-1"
          />
        ) : (
          <div className="w-40 h-40 rounded-xl bg-slate-200 animate-pulse" />
        )}
        <div className="flex-1 space-y-2 text-xs text-slate-700">
          <p className="text-xs text-slate-600">
            Show this one card at any Help Desk. Your phone number and private info stay safe and hidden.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" onClick={() => downloadFamilyQrPng(family, familyQr)}>
              <Download className="w-4 h-4" /> Download PNG
            </Button>
            <Button size="sm" variant="secondary" onClick={() => downloadFamilyPassPdf(family, pilgrims, wristbands, familyQr)}>
              <Download className="w-4 h-4" /> Download Pass PDF
            </Button>
            <Button size="sm" variant="outline" onClick={() => window.print()}>
              <Printer className="w-4 h-4" /> Print
            </Button>
            <Button size="sm" variant="outline" onClick={handleSaveToDevice}>
              <QrCode className="w-4 h-4" /> {savedNotice ? 'Saved Offline!' : 'Save to Device'}
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}

export function FamilyQrManagementPanel({
  user,
  family,
  familyQr,
  members,
  wristbands,
  scanHistory,
  onChanged,
  addToast,
}: {
  user: AuthUser | null;
  family: Family;
  familyQr?: FamilyQrToken;
  members: Pilgrim[];
  wristbands: Wristband[];
  scanHistory: QrScanHistoryEntry[];
  onChanged: () => Promise<void>;
  addToast: (text: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}) {
  const [newName, setNewName] = useState('');
  const [newAge, setNewAge] = useState('25');
  const [newRel, setNewRel] = useState('member');
  const [newLang, setNewLang] = useState<LanguageCode>(family.preferred_language || 'te');
  const [leaderVerify, setLeaderVerify] = useState(family.leader_name);
  const [otpCode, setOtpCode] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [recoveryTargetPilgrimId, setRecoveryTargetPilgrimId] = useState('');
  const [busy, setBusy] = useState(false);

  const familyScans = scanHistory.filter((s) => s.family_id === family.id);

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newName.trim()) return;
    setBusy(true);
    try {
      const res = await manageFamilyMemberApi(
        {
          family_id: family.id,
          action: 'add',
          member: { full_name: newName, age: Number(newAge) || 25, relationship: newRel, preferred_language: newLang },
        },
        user.id
      );
      setNewName('');
      await onChanged();
      addToast(`Added ${newName} and issued member token ${res.wristband?.short_code || ''}`, 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Failed to add member', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (pilgrimId: string, name: string) => {
    if (!user) return;
    setBusy(true);
    try {
      await manageFamilyMemberApi({ family_id: family.id, action: 'remove', pilgrim_id: pilgrimId }, user.id);
      await onChanged();
      addToast(`Removed ${name} & revoked their wristband token (audit logged).`, 'info');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Failed to remove member', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSendRecoveryOtp = async () => {
    if (!user) return;
    try {
      const res = await hubFetch<{ challenge_id: string; demo_otp_hint: string }>(
        '/api/otp/create',
        { method: 'POST', body: JSON.stringify({ family_id: family.id, purpose: 'unlock_details' }) },
        user.id
      );
      setChallengeId(res.challenge_id);
      setOtpCode(res.demo_otp_hint);
      addToast(`Guardian OTP generated (Demo OTP: ${res.demo_otp_hint})`, 'info');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Could not issue OTP', 'error');
    }
  };

  const handleRecoverQr = async () => {
    if (!user) return;
    setBusy(true);
    try {
      const res = await recoverFamilyQrApi(
        {
          family_id: family.id,
          leader_name_verify: leaderVerify,
          otp_code: otpCode,
          challenge_id: challengeId || undefined,
          target_pilgrim_id: recoveryTargetPilgrimId || undefined,
          reason: 'Lost QR recovery requested by family head',
        },
        user.id
      );
      await onChanged();
      const newCode = res.family_qr?.short_code || res.wristband?.short_code || '';
      addToast(`Old token REVOKED & new token issued: ${newCode}`, 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Recovery failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {familyQr && (
        <UnifiedFamilyQrCard family={family} familyQr={familyQr} pilgrims={members} wristbands={wristbands} />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Authorized Member Add / Remove */}
        <Card className="space-y-3">
          <h3 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
            <UserPlus className="w-4 h-4 text-teal-700" /> Manage Family Members & Tokens
          </h3>
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {members.map((m) => {
              const wb = wristbands.find((w) => w.pilgrim_id === m.id && w.status === 'active');
              return (
                <div key={m.id} className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-50 border">
                  <div>
                    <span className="font-bold">{m.full_name}</span> ({m.age_group}, {m.age}y)
                    <span className="ml-2 font-mono text-teal-800">{wb?.short_code || 'REVOKED'}</span>
                  </div>
                  {members.length > 1 && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => handleRemoveMember(m.id, m.full_name)}
                    >
                      <UserX className="w-3.5 h-3.5 text-red-600" /> Remove
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
          <form onSubmit={handleAddMember} className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t">
            <Input placeholder="New member name" value={newName} onChange={(e) => setNewName(e.target.value)} required />
            <Input type="number" placeholder="Age" value={newAge} onChange={(e) => setNewAge(e.target.value)} />
            <Select value={newRel} onChange={(e) => setNewRel(e.target.value)}>
              <option value="member">Member</option>
              <option value="child">Child</option>
              <option value="elder">Elder</option>
              <option value="spouse">Spouse</option>
            </Select>
            <Select value={newLang} onChange={(e) => setNewLang(e.target.value as LanguageCode)}>
              <option value="te">తెలుగు</option>
              <option value="hi">हिन्दी</option>
              <option value="en">English</option>
              <option value="ta">தமிழ்</option>
              <option value="kn">ಕನ್ನಡ</option>
              <option value="or">ଓଡ଼ିଆ</option>
            </Select>
            <Button type="submit" size="sm" disabled={busy} className="col-span-2 sm:col-span-4">
              <UserPlus className="w-3.5 h-3.5" /> Add Member & Issue QR Token
            </Button>
          </form>
        </Card>

        {/* Lost QR Recovery (OTP + Revoke + Regenerate) */}
        <Card className="space-y-3 border-amber-200 bg-amber-50/40">
          <h3 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
            <RefreshCw className="w-4 h-4 text-amber-700" /> Lost QR Recovery (Revoke & Regenerate)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div>
              <label className="block font-semibold mb-1">Confirm Family Head Name</label>
              <Input value={leaderVerify} onChange={(e) => setLeaderVerify(e.target.value)} />
            </div>
            <div>
              <label className="block font-semibold mb-1">Target QR to Replace</label>
              <Select value={recoveryTargetPilgrimId} onChange={(e) => setRecoveryTargetPilgrimId(e.target.value)}>
                <option value="">Unified Family QR</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    Member Band: {m.full_name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex gap-2 items-end sm:col-span-2">
              <Button type="button" size="sm" variant="outline" onClick={handleSendRecoveryOtp}>
                <KeyRound className="w-3.5 h-3.5" /> Send Guardian OTP
              </Button>
              <Input
                placeholder="Enter 6-digit OTP"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                className="max-w-[140px]"
              />
              <Button type="button" size="sm" variant="danger" disabled={busy || !otpCode} onClick={handleRecoverQr}>
                Revoke Old & Re-issue
              </Button>
            </div>
          </div>
        </Card>
      </div>

      {/* Family Head QR Scan Access Log */}
      <Card className="space-y-2">
          <h3 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
            <History className="w-4 h-4 text-teal-700" /> Recent QR Scans ({familyScans.length})
          </h3>
        {familyScans.length === 0 ? (
          <p className="text-xs text-slate-500">No scans recorded for your family QR yet.</p>
        ) : (
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {familyScans.map((sc) => (
              <div key={sc.id} className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg border text-xs bg-white">
                <div>
                  <span className="font-bold text-slate-800">{sc.scanner_name}</span> ({sc.scanner_role}) •{' '}
                  <span className="text-slate-600">{sc.location_label || sc.device_id}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-full font-bold uppercase text-[10px] ${
                      sc.result === 'valid' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                    }`}
                  >
                    {sc.result}
                  </span>
                  <span className="text-slate-400">{new Date(sc.ts).toLocaleString()}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

export function StaffFamilyQrVerifier({
  user,
  isOffline,
  addToast,
}: {
  user: AuthUser | null;
  isOffline: boolean;
  addToast: (text: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}) {
  const [codeOrToken, setCodeOrToken] = useState('');
  const [result, setResult] = useState<{
    token_kind: 'family' | 'member';
    offlineMode: boolean;
    signatureValid: boolean;
    family: Record<string, unknown>;
    members: Array<Record<string, unknown>>;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setResult(null);
    if (!user || !codeOrToken.trim()) return;
    try {
      const input = codeOrToken.trim();
      const query = input.includes('_') ? { token: input } : { short_code: input };
      const res = await verifyFamilyOrMemberQrApi(
        { ...query, scan_lat: 17.0005, scan_lng: 81.7704, location_label: 'Help Point Desk Scanner' },
        user.id,
        isOffline
      );
      setResult(res);
      addToast(`Verified ${res.token_kind} QR (${res.offlineMode ? 'OFFLINE' : 'ONLINE'})`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Verification failed';
      setErrorMsg(msg);
      addToast(msg, 'error');
    }
  };

  return (
    <Card className="space-y-3 border-teal-200">
      <h3 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
        <QrCode className="w-4 h-4 text-teal-700" /> Scan Family or Member QR
      </h3>
      <form onSubmit={handleVerify} className="flex flex-wrap gap-2">
        <Input
          placeholder="Enter Family Short Code (e.g. F...) or Member Code (K7M-4Q2)"
          value={codeOrToken}
          onChange={(e) => setCodeOrToken(e.target.value)}
          className="flex-1 min-w-[220px]"
        />
        <Button type="submit" size="sm">Verify QR</Button>
      </form>
      {errorMsg && (
        <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" /> {errorMsg}
        </div>
      )}
      {result && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-emerald-950">
            <span className="flex items-center gap-1">
              <CheckCircle2 className="w-4 h-4" />
              {String(result.family.family_code || 'FAMILY')} • {String(result.family.leader_name || '')}
            </span>
            <span>{result.offlineMode ? 'OFFLINE CACHE' : 'SERVER VERIFIED'}</span>
          </div>
          {Boolean(result.family.guardian_phone || result.family.guardian_phone_masked) && (
            <div className="text-slate-700">
              Contact ({user?.role === 'volunteer' ? 'masked for volunteer' : 'senior/police access'}):{' '}
              <span className="font-mono font-bold">
                {String(result.family.guardian_phone || result.family.guardian_phone_masked)}
              </span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {result.members.map((m) => (
              <div key={String(m.id)} className="p-2 rounded bg-white border">
                <div className="font-bold">{String(m.full_name)} ({String(m.age_group)}, {String(m.age ?? '-')}y)</div>
                <div className="text-slate-500">Code: {String(m.short_code || '-')} • Status: {String(m.token_status || 'active')}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
