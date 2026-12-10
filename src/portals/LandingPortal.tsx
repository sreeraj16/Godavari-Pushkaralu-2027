import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import QRCode from 'qrcode';
import {
  ClipboardPlus,
  Users,
  UserCheck,
  Shield,
  Lock,
  Radio,
  MapPin,
  ArrowRight,
  PhoneCall,
  Play,
  ShieldCheck,
  QrCode,
  FileWarning,
  GitCompare,
  CheckCircle2,
  EyeOff,
  Clock,
  Mic,
  Compass,
  Headphones,
  Activity,
} from 'lucide-react';
import { useSangam } from '@/context/SangamContext';
import { Button, Card } from '@/components/ui/Primitives';
import { ASSISTANT_ENABLED } from '@/lib/assistant/config';
import { INTEL_ENABLED } from '@/lib/intel/config';
import type { PortalTab } from '@/components/layout/AppShell';

export function LandingPortal({
  onNavigate,
  onRunScenario,
  onContactHelpdesk,
}: {
  onNavigate: (tab: PortalTab) => void;
  onRunScenario: () => void;
  onContactHelpdesk?: () => void;
}) {
  const { t } = useTranslation();
  const {
    announcements,
    helpdesks,
    events,
    language,
    user,
    signInAs,
    pilgrims,
    missingReports,
    publicStats,
  } = useSangam();

  const [sampleQrUrl, setSampleQrUrl] = useState<string>('');

  useEffect(() => {
    QRCode.toDataURL('SANGAM1:demo_opaque_band_token_2027:11111111:verified_sig:K7M-4Q2', {
      width: 140,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    }).then(setSampleQrUrl);
  }, []);

  const currentEvent = events[0];
  const eventName =
    language === 'te'
      ? currentEvent?.name_te || 'గోదావరి పుష్కరాలు 2027'
      : language === 'hi'
      ? currentEvent?.name_hi || 'गोदावरी पुष्करालु 2027'
      : currentEvent?.name || 'Godavari Pushkaralu 2027';

  // Prefer live client DB counts if authenticated, otherwise aggregate server counts
  const registeredCount = pilgrims.length > 0 ? pilgrims.length : publicStats.registered_count;
  const activeCount =
    missingReports.length > 0
      ? missingReports.filter((m) => m.status !== 'reunited' && m.status !== 'closed').length
      : publicStats.active_cases_count;
  const reunitedCount =
    missingReports.length > 0
      ? missingReports.filter((m) => m.status === 'reunited').length
      : publicStats.reunited_count;

  const openPortal = async (tab: PortalTab, defaultUserId?: string) => {
    if (!user && defaultUserId) {
      await signInAs(defaultUserId);
    }
    onNavigate(tab);
  };

  const portals = [
    {
      tab: 'register' as PortalTab,
      userId: 'user-helpdesk-01',
      title: t('landing.portalRegTitle'),
      desc: t('landing.portalRegDesc'),
      icon: <ClipboardPlus className="w-5 h-5" />,
      tint: 'bg-orange-50 text-orange-700 border-orange-200',
      hoverBorder: 'hover:border-orange-400',
    },
    {
      tab: 'pilgrim' as PortalTab,
      userId: 'user-pilgrim-01',
      title: t('landing.portalPilgrimTitle'),
      desc: t('landing.portalPilgrimDesc'),
      icon: <Users className="w-5 h-5" />,
      tint: 'bg-teal-50 text-teal-800 border-teal-200',
      hoverBorder: 'hover:border-teal-500',
    },
    {
      tab: 'volunteer' as PortalTab,
      userId: 'user-helpdesk-01',
      title: t('landing.portalVolunteerTitle'),
      desc: t('landing.portalVolunteerDesc'),
      icon: <UserCheck className="w-5 h-5" />,
      tint: 'bg-orange-50 text-orange-700 border-orange-200',
      hoverBorder: 'hover:border-orange-400',
    },
    {
      tab: 'command' as PortalTab,
      userId: 'user-police-01',
      title: t('landing.portalCommandTitle'),
      desc: t('landing.portalCommandDesc'),
      icon: <Shield className="w-5 h-5" />,
      tint: 'bg-teal-50 text-teal-800 border-teal-200',
      hoverBorder: 'hover:border-teal-500',
    },
    ...(INTEL_ENABLED
      ? [
          {
            tab: 'intel' as PortalTab,
            userId: 'user-control-01',
            title: 'Event Intelligence Control Room',
            desc: 'Unified map, crowd density, incident triage, ambulance routing, traffic diversions & edge CV health.',
            icon: <Activity className="w-5 h-5" />,
            tint: 'bg-orange-50 text-orange-700 border-orange-200',
            hoverBorder: 'hover:border-orange-500',
          },
        ]
      : []),
  ];

  const howSteps = [
    { num: 1, label: t('landing.steps.register'), icon: <ClipboardPlus className="w-4 h-4 text-teal-800" /> },
    { num: 2, label: t('landing.steps.wristband'), icon: <QrCode className="w-4 h-4 text-orange-700" /> },
    { num: 3, label: t('landing.steps.report'), icon: <FileWarning className="w-4 h-4 text-teal-800" /> },
    { num: 4, label: t('landing.steps.match'), icon: <GitCompare className="w-4 h-4 text-orange-700" /> },
    { num: 5, label: t('landing.steps.reunite'), icon: <CheckCircle2 className="w-4 h-4 text-teal-800" /> },
  ];

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Compact Hero (designed so portal cards remain visible at 1366x768) */}
      <section className="rounded-3xl bg-gradient-to-br from-teal-950 via-teal-900 to-teal-800 text-white p-5 sm:p-6 shadow-lg border border-teal-700 relative overflow-hidden">
        <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-orange-500 via-amber-400 to-teal-500" />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          {/* Left Column: Headline & Actions */}
          <div className="lg:col-span-7 space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-orange-400/40 text-xs font-semibold tracking-wide text-orange-100">
              <Radio className="w-3.5 h-3.5 text-orange-400" />
              <span>
                {eventName} • {currentEvent?.location_name || 'Rajahmundry & Kovvur'}
              </span>
            </div>

            <h1 className="font-heading text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight leading-tight text-white">
              {t('landing.heroTitleLine1')}
              <br />
              <span className="text-orange-300">{t('landing.heroTitleLine2')}</span>
            </h1>

            <p className="text-teal-50 text-sm sm:text-base max-w-2xl">
              {t('landing.heroDesc')}
            </p>

            <div className="pt-1 flex flex-wrap gap-3">
              {ASSISTANT_ENABLED && (
                <Button
                  size="lg"
                  variant="secondary"
                  className="min-h-[52px] text-base font-extrabold shadow-lg"
                  onClick={() => onNavigate('assistant')}
                >
                  <Mic className="w-5 h-5" />
                  {t('assistant.talkTitle')}
                </Button>
              )}
              <Button
                size="lg"
                variant={ASSISTANT_ENABLED ? 'outline' : 'secondary'}
                className={ASSISTANT_ENABLED ? 'min-h-[46px] bg-white/10 text-white border-white/30 hover:bg-white/20' : 'min-h-[46px]'}
                onClick={() => openPortal('register', 'user-helpdesk-01')}
              >
                <ClipboardPlus className="w-5 h-5" />
                {t('landing.portalRegTitle')}
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="min-h-[46px] bg-white/10 text-white border-orange-300/50 hover:bg-white/20"
                onClick={onRunScenario}
              >
                <Play className="w-4 h-4 text-orange-300" />
                {t('app.runScenario')}
              </Button>
            </div>
          </div>

          {/* Right Column: Live DB Stat Tiles + Wristband Mockup */}
          <div className="lg:col-span-5 space-y-3">
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-2xl bg-white/10 border border-white/15 p-3 text-center">
                <div className="font-heading text-xl sm:text-2xl font-extrabold text-white">{registeredCount}</div>
                <div className="text-[11px] font-medium text-teal-100">{t('landing.statsRegistered')}</div>
              </div>
              <div className="rounded-2xl bg-white/10 border border-orange-400/35 p-3 text-center">
                <div className="font-heading text-xl sm:text-2xl font-extrabold text-orange-300">{activeCount}</div>
                <div className="text-[11px] font-medium text-teal-100">{t('landing.statsActive')}</div>
              </div>
              <div className="rounded-2xl bg-white/10 border border-white/15 p-3 text-center">
                <div className="font-heading text-xl sm:text-2xl font-extrabold text-emerald-300">{reunitedCount}</div>
                <div className="text-[11px] font-medium text-teal-100">{t('landing.statsReunited')}</div>
              </div>
            </div>

            <div className="rounded-2xl bg-white text-slate-900 p-3 shadow-md border-l-4 border-orange-500 flex items-center gap-3.5">
              {sampleQrUrl ? (
                <img
                  src={sampleQrUrl}
                  alt="Sample safety wristband QR code"
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl border border-slate-200 shrink-0"
                />
              ) : (
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-slate-100 shrink-0" />
              )}
              <div className="min-w-0 space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-teal-800">
                  {t('landing.bandPreviewTitle')}
                </div>
                <div className="font-mono text-lg font-extrabold text-slate-900 tracking-wider">K7M-4Q2</div>
                <div className="text-xs text-[#334155] flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                  <span>{t('landing.bandPreviewZeroPii')}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Pilgrim Assistant Entry Cards (behind ASSISTANT_ENABLED) */}
      {ASSISTANT_ENABLED && (
        <section aria-label="Pilgrim Voice & Facility Help" className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <button
            type="button"
            onClick={() => onNavigate('assistant')}
            className="group text-left bg-gradient-to-br from-orange-50 to-amber-50 border-2 border-orange-300 hover:border-orange-500 rounded-2xl p-4 shadow-xs hover:shadow-md transition flex items-center gap-3.5 min-h-[96px] cursor-pointer"
          >
            <div className="w-12 h-12 rounded-2xl bg-orange-600 text-white flex items-center justify-center shrink-0 shadow">
              <Mic className="w-6 h-6" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-heading font-bold text-base text-slate-900">{t('assistant.talkTitle')}</h2>
              <p className="text-xs text-slate-700">Voice & text in తెలుగు, हिन्दी, ଓଡ଼ିଆ, தமிழ், EN</p>
            </div>
            <ArrowRight className="w-4 h-4 text-orange-700 shrink-0 group-hover:translate-x-1 transition-transform" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('facilities')}
            className="group text-left bg-gradient-to-br from-teal-50 to-emerald-50 border border-teal-200 hover:border-teal-500 rounded-2xl p-4 shadow-xs hover:shadow-md transition flex items-center gap-3.5 min-h-[96px] cursor-pointer"
          >
            <div className="w-12 h-12 rounded-2xl bg-teal-700 text-white flex items-center justify-center shrink-0 shadow">
              <Compass className="w-6 h-6" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-heading font-bold text-base text-slate-900">{t('assistant.findFacilities')}</h2>
              <p className="text-xs text-slate-700">Ghats, drinking water, toilets, medical, parking map</p>
            </div>
            <ArrowRight className="w-4 h-4 text-teal-800 shrink-0 group-hover:translate-x-1 transition-transform" />
          </button>

          <button
            type="button"
            onClick={() => (onContactHelpdesk ? onContactHelpdesk() : onNavigate('assistant'))}
            className="group text-left bg-white border border-slate-200 hover:border-teal-500 rounded-2xl p-4 shadow-xs hover:shadow-md transition flex items-center gap-3.5 min-h-[96px] cursor-pointer"
          >
            <div className="w-12 h-12 rounded-2xl bg-slate-800 text-white flex items-center justify-center shrink-0 shadow">
              <Headphones className="w-6 h-6" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-heading font-bold text-base text-slate-900">{t('assistant.contactHelpdesk')}</h2>
              <p className="text-xs text-slate-700">Connect directly with a multilingual human volunteer</p>
            </div>
            <ArrowRight className="w-4 h-4 text-teal-800 shrink-0 group-hover:translate-x-1 transition-transform" />
          </button>
        </section>
      )}

      {/* Four Clickable Role Portals (Visible at 1366x768 above the fold) */}
      <section aria-label="Role Portals" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {portals.map((p) => (
          <button
            key={p.tab}
            type="button"
            onClick={() => openPortal(p.tab, p.userId)}
            className={`group text-left bg-white border border-slate-200 ${p.hoverBorder} rounded-2xl shadow-xs hover:shadow-md p-4 transition flex flex-col justify-between min-h-[152px] cursor-pointer focus:outline-none focus:ring-2 focus:ring-teal-600`}
          >
            <div className="space-y-2">
              <div className={`w-10 h-10 rounded-xl border flex items-center justify-center ${p.tint}`}>
                {p.icon}
              </div>
              <h2 className="font-heading font-bold text-base text-slate-900">{p.title}</h2>
              <p className="text-[14px] text-[#334155] leading-snug">{p.desc}</p>
            </div>
            <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-teal-800 group-hover:text-orange-700">
              <span>{t('landing.openPortal')}</span>
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
            </div>
          </button>
        ))}
      </section>

      {/* How It Works 5-Step Strip + Privacy Badge Row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-8 space-y-2.5 border-slate-200">
          <h2 className="font-heading font-bold text-sm text-slate-900">{t('landing.howItWorksTitle')}</h2>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {howSteps.map((s) => (
              <div
                key={s.num}
                className="flex items-center gap-2 p-2.5 rounded-xl bg-[#fffbf5] border border-orange-100"
              >
                <div className="w-7 h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0">
                  {s.icon}
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold text-slate-500">0{s.num}</div>
                  <div className="text-xs font-bold text-slate-900 truncate">{s.label}</div>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="lg:col-span-4 space-y-2.5 border-slate-200 flex flex-col justify-center">
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-50 text-teal-900 border border-teal-200 text-xs font-semibold">
              <EyeOff className="w-3.5 h-3.5 text-teal-700" />
              {t('landing.privacyBadges.noFacialRecognition')}
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-50 text-orange-900 border border-orange-200 text-xs font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 text-orange-700" />
              {t('landing.privacyBadges.consentFirst')}
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-50 text-teal-900 border border-teal-200 text-xs font-semibold">
              <Clock className="w-3.5 h-3.5 text-teal-700" />
              {t('landing.privacyBadges.autoExpires')}
            </span>
          </div>
        </Card>
      </section>

      {/* Anonymized Public Screen & Safe Meeting Points */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2 space-y-3 border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-heading font-bold text-base text-slate-900 flex items-center gap-2">
              <Lock className="w-4 h-4 text-teal-700" />
              {t('landing.publicScreenTitle')}
            </h3>
            <span className="text-xs bg-teal-50 text-teal-900 border border-teal-200 px-2.5 py-0.5 rounded-full font-semibold">
              Zero PII • Children Not Searchable
            </span>
          </div>
          <p className="text-[14px] text-[#334155]">{t('landing.publicScreenNote')}</p>
          <div className="space-y-2.5">
            {announcements.length === 0 ? (
              <div className="text-sm text-[#334155] py-4 text-center">{t('common.empty')}</div>
            ) : (
              announcements.map((a) => (
                <div key={a.id} className="p-3.5 rounded-xl bg-orange-50/70 border border-orange-200 text-[14.5px] text-slate-900">
                  <div className="font-medium">
                    {language === 'te' ? a.text_te : language === 'hi' ? a.text_hi : a.text_en}
                  </div>
                  <div className="text-xs text-[#334155] mt-1">
                    Ref: {a.case_code || 'PA-ALERT'} • {new Date(a.created_at).toLocaleTimeString()}
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card className="space-y-4 border-slate-200">
          <h3 className="font-heading font-bold text-base text-slate-900 flex items-center gap-2">
            <MapPin className="w-4 h-4 text-orange-600" />
            Help Points & Safe Meeting Spots
          </h3>
          <div className="space-y-2">
            {helpdesks.slice(0, 6).map((hd) => (
              <div key={hd.id} className="flex items-center justify-between text-[13.5px] p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="min-w-0 pr-2">
                  <div className="font-semibold text-slate-900 truncate">
                    {hd.code} • {language === 'te' ? hd.name_te : language === 'hi' ? hd.name_hi : hd.name}
                  </div>
                  <div className="text-xs text-[#334155]">{hd.sector}</div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-semibold shrink-0 ${
                    hd.is_online ? 'bg-emerald-100 text-emerald-900' : 'bg-red-100 text-red-900'
                  }`}
                >
                  {hd.is_online ? 'Online' : 'Offline'}
                </span>
              </div>
            ))}
          </div>
          <div className="pt-2 border-t border-slate-100 space-y-1.5">
            <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <PhoneCall className="w-3.5 h-3.5 text-teal-700" /> Emergency Helplines
            </div>
            {(currentEvent?.emergency_contacts || []).map((c, idx) => (
              <div key={idx} className="text-[13.5px] flex justify-between text-[#334155]">
                <span>{c.label}</span>
                <span className="font-mono font-bold text-teal-900">{c.phone}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
