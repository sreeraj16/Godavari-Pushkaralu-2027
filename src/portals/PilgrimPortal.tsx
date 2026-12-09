import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Eye,
  HeartHandshake,
  MapPin,
  ShieldCheck,
} from 'lucide-react';
import { useSangam } from '@/context/SangamContext';
import { Button, Card, Input, Select, SimulatedBadge, StatusChip } from '@/components/ui/Primitives';
import { BandQrPreview } from '@/components/qr/QrTools';
import { normalizeClothingText } from '@/lib/matching/matcher';

export function PilgrimPortal() {
  const { t } = useTranslation();
  const {
    user,
    families,
    pilgrims,
    wristbands,
    helpdesks,
    poles,
    missingReports,
    caseUpdates,
    notifications,
    auditLogs,
    createMissingReport,
    addToast,
    language,
  } = useSangam();

  // 3-Step Quick Missing Report state
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedPilgrimId, setSelectedPilgrimId] = useState('');
  const [selectedHelpdeskId, setSelectedHelpdeskId] = useState(helpdesks[0]?.id || '');
  const [selectedPoleId, setSelectedPoleId] = useState('');
  const [clothingText, setClothingText] = useState('Red t-shirt and blue shorts');
  const [marks, setMarks] = useState('');
  const [description, setDescription] = useState('');
  const [checkedInIds, setCheckedInIds] = useState<Record<string, boolean>>({});

  const myFamily = families[0];
  const myPilgrims = myFamily ? pilgrims.filter((p) => p.family_id === myFamily.id) : pilgrims.slice(0, 4);
  const activeCases = missingReports.filter((m) => m.status !== 'closed');

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const pil = myPilgrims.find((p) => p.id === selectedPilgrimId) || myPilgrims[0];
    const pole = poles.find((p) => p.id === selectedPoleId);
    const desk = helpdesks.find((h) => h.id === (pole?.nearest_helpdesk_id || selectedHelpdeskId)) || helpdesks[0];

    await createMissingReport({
      pilgrim_id: pil?.id,
      family_id: pil?.family_id || myFamily?.id,
      helpdesk_id: desk?.id,
      pole_id: pole?.id,
      approx_age: pil?.age || 6,
      age_group: pil?.age_group || 'child',
      gender: pil?.gender || 'unspecified',
      clothing_text: clothingText,
      clothing_normalized: normalizeClothingText(clothingText).join(' '),
      identifying_marks: marks,
      description: description || `Reported missing via Guardian Portal at ${pole?.label || desk?.name}`,
      last_seen_lat: pole?.lat || desk?.lat || 17.0005,
      last_seen_lng: pole?.lng || desk?.lng || 81.7704,
      last_seen_label: pole ? pole.label : desk?.name || 'Pushkar Ghat',
      elderly_medical_flag: Boolean(pil?.elderly_flag || pil?.medical_flags),
    });
    setStep(1);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-teal-950">{t('nav.pilgrim')}</h1>
          <p className="text-xs sm:text-sm text-slate-600">
            Family Pass: <span className="font-mono font-bold text-teal-800">{myFamily?.family_code || 'Sign in as Guardian'}</span> • Safe Meeting Point: {myFamily?.safe_meeting_point || 'Pushkar Ghat Clock Tower'}
          </p>
        </div>
        {user && (
          <span className="text-xs px-3 py-1 rounded-full bg-teal-100 text-teal-900 font-semibold">
            {user.full_name}
          </span>
        )}
      </div>

      {/* Calm Guardian Status Banner */}
      {activeCases.length > 0 && (
        <Card className="border-sky-300 bg-sky-50/70 space-y-2">
          <div className="flex items-center gap-2 font-bold text-sky-950">
            <HeartHandshake className="w-5 h-5 text-sky-700" />
            Live Guardian Status & Calm Guidance
          </div>
          {activeCases.map((c) => {
            const desk = helpdesks.find((h) => h.id === c.helpdesk_id);
            const timeline = caseUpdates.filter((u) => u.missing_report_id === c.id);
            return (
              <div key={c.id} className="p-3 bg-white rounded-xl border border-sky-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-sm text-slate-900">
                    Case {c.case_code} • {c.last_seen_label}
                  </div>
                  <StatusChip status={c.status} />
                </div>
                <p className="text-xs text-slate-700">
                  {c.status === 'matched' || c.status === 'verifying'
                    ? language === 'te'
                      ? `మీ కుటుంబ సభ్యులు ${desk?.name_te || 'సహాయ కేంద్రం'} వద్ద సురక్షితంగా ఉన్నారు. దయచేసి ప్రశాంతంగా OTP/ఫ్యామిలీ పాస్‌తో అక్కడికి రండి.`
                      : language === 'hi'
                      ? `आपका परिवार सदस्य ${desk?.name_hi || 'सहायता केंद्र'} पर सुरक्षित है। कृपया शांत रहें और OTP/फ़ैमिली पास के साथ वहाँ पहुँचें।`
                      : `Good news: your family member has been matched and is safe at ${desk?.name || 'the Help Point'}. Please stay calm and proceed with your OTP / Family Pass.`
                    : `Nearby help points around ${desk?.name || 'Pushkar Ghat'} are actively alerted. Please remain near your Safe Meeting Point (${myFamily?.safe_meeting_point || 'Clock Tower'}) or the help desk.`}
                </p>
                {timeline.length > 0 && (
                  <div className="text-[11px] text-slate-500 border-t pt-1.5 space-y-0.5">
                    {timeline.slice(0, 3).map((u) => (
                      <div key={u.id}>• {new Date(u.created_at).toLocaleTimeString()} — {u.summary}</div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </Card>
      )}

      {/* 3-Step Quick Missing Report */}
      <Card className="space-y-4 border-orange-200">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-slate-900 flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-orange-600" />
            {t('reports.quickMissingTitle')}
          </h2>
          <div className="flex gap-1 text-xs font-bold">
            {[1, 2, 3].map((s) => (
              <span
                key={s}
                className={`px-2.5 py-0.5 rounded-full ${step === s ? 'bg-orange-600 text-white' : 'bg-slate-100 text-slate-600'}`}
              >
                Step {s}/3
              </span>
            ))}
          </div>
        </div>

        <form onSubmit={handleQuickSubmit} className="space-y-4">
          {step === 1 && (
            <div className="space-y-3">
              <div className="text-xs font-semibold text-slate-700">{t('reports.step1')}</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {myPilgrims.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedPilgrimId(p.id);
                      setStep(2);
                    }}
                    className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                      selectedPilgrimId === p.id ? 'border-orange-500 bg-orange-50' : 'border-slate-200 hover:border-teal-400'
                    }`}
                  >
                    <div className="font-bold text-sm">{p.full_name}</div>
                    <div className="text-xs text-slate-600">{p.age_group.toUpperCase()} • {p.age} yrs • {p.gender}</div>
                  </button>
                ))}
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => setStep(2)}>
                Continue to Step 2
              </Button>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <div className="text-xs font-semibold text-slate-700">{t('reports.step2')}</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Nearest Help Desk</label>
                  <Select value={selectedHelpdeskId} onChange={(e) => setSelectedHelpdeskId(e.target.value)}>
                    {helpdesks.map((h) => (
                      <option key={h.id} value={h.id}>{h.code} — {h.name}</option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Ghat Location Pole (Optional)</label>
                  <Select value={selectedPoleId} onChange={(e) => setSelectedPoleId(e.target.value)}>
                    <option value="">-- Select Ghat Pole --</option>
                    {poles.map((p) => (
                      <option key={p.id} value={p.id}>{p.pole_code}: {p.label}</option>
                    ))}
                  </Select>
                </div>
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => setStep(1)}>Back</Button>
                <Button type="button" onClick={() => setStep(3)}>Next: Clothing & Submit</Button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <div className="text-xs font-semibold text-slate-700">{t('reports.step3')}</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Clothing Description (TE/HI/EN)</label>
                  <Input value={clothingText} onChange={(e) => setClothingText(e.target.value)} required />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Identifying Marks / Notes</label>
                  <Input value={marks} onChange={(e) => setMarks(e.target.value)} placeholder="e.g. Birthmark on wrist, carrying red bag" />
                </div>
              </div>
              <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Where were they last seen?" />
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => setStep(2)}>Back</Button>
                <Button type="submit" variant="danger">Submit Missing Alert Now</Button>
              </div>
            </div>
          )}
        </form>
      </Card>

      {/* Group Status & Digital-Twin Wristbands + Family Safety Check-in (P2) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-900">Family Group Digital Twin & Safety Check-In</h3>
            <SimulatedBadge label="P2 Check-in" />
          </div>
          <div className="space-y-2.5">
            {myPilgrims.map((p) => {
              const wb = wristbands.find((w) => w.pilgrim_id === p.id);
              const isChecked = checkedInIds[p.id];
              return (
                <div key={p.id} className="p-3 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-bold text-sm">{p.full_name}</div>
                      <div className="text-xs text-slate-500">{p.age_group} • {p.age} yrs</div>
                    </div>
                    <Button
                      size="sm"
                      variant={isChecked ? 'primary' : 'outline'}
                      onClick={() => {
                        setCheckedInIds((prev) => ({ ...prev, [p.id]: true }));
                        addToast(`${p.full_name} checked in safe at ${new Date().toLocaleTimeString()}`, 'success');
                      }}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {isChecked ? 'Checked In Safe' : 'Safety Check-In'}
                    </Button>
                  </div>
                  {wb && <BandQrPreview wristband={wb} />}
                </div>
              );
            })}
          </div>
        </Card>

        <div className="space-y-5">
          {/* Guardian Notifications (OTP & Alerts) */}
          <Card className="space-y-3">
            <h3 className="font-bold text-slate-900 flex items-center gap-2">
              <Bell className="w-4 h-4 text-orange-600" />
              Guardian Notifications & OTP Inbox
            </h3>
            {notifications.length === 0 ? (
              <div className="text-xs text-slate-500 py-3">No notifications yet.</div>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {notifications.map((n) => (
                  <div key={n.id} className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs space-y-1">
                    <div className="flex items-center justify-between font-bold text-amber-950">
                      <span>{n.title}</span>
                      {n.is_simulated && <SimulatedBadge />}
                    </div>
                    <div className="text-slate-800">{n.body}</div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Sensitive Access Transparency Log */}
          <Card className="space-y-3">
            <h3 className="font-bold text-slate-900 flex items-center gap-2">
              <Eye className="w-4 h-4 text-teal-700" />
              Who Accessed Your Family Data (Audit Log)
            </h3>
            {auditLogs.length === 0 ? (
              <div className="text-xs text-slate-500 py-2 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" /> No sensitive lookups recorded yet.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto text-xs">
                {auditLogs.slice(0, 10).map((a) => (
                  <div key={a.id} className="p-2 rounded-lg bg-slate-50 border flex justify-between">
                    <span>
                      <strong>{a.actor_name || a.actor_role}</strong> — {a.action}
                    </span>
                    <span className="text-slate-400">{new Date(a.created_at).toLocaleTimeString()}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
