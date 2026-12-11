import React, { useEffect, useMemo, useState } from 'react';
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
  BarChart3,
  ChevronRight,
  Nfc,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, Tooltip, XAxis, YAxis } from 'recharts';
import { useSangam } from '@/context/SangamContext';
import { Button, Card, SectionHeader } from '@/components/ui/Primitives';
import { CHART_COLORS, ChartTooltip, SafeChartContainer, VisualMetricBar } from '@/components/ui/Charts';
import { ASSISTANT_ENABLED } from '@/lib/assistant/config';
import { INTEL_ENABLED } from '@/lib/intel/config';
import type { PortalTab } from '@/components/layout/AppShell';

function sanitizePublicMinorAnnouncement(text: string): string {
  // Strip specific clothing/appearance parentheticals if present for unaccompanied minor safety
  return text.replace(/\([^)]*(?:shirt|shorts|saree|kurta|dress|jeans|pant|చొక్కా|నిక్కరు|चोक्का|शर्ट|निक्कर|साड़ी)[^)]*\)/gi, '(minor age group)').trim();
}

export function LandingPortal({
  onNavigate,
  onOpenStaffGate,
  onRunScenario,
  onContactHelpdesk,
}: {
  onNavigate: (tab: PortalTab) => void;
  onOpenStaffGate?: () => void;
  onRunScenario: () => void;
  onContactHelpdesk?: () => void;
}) {
  const { t } = useTranslation();
  const {
    announcements,
    helpdesks,
    helpdeskCrowdStatus = {},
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
  const reunitedCount =
    missingReports.length > 0
      ? missingReports.filter((m) => m.status === 'reunited').length
      : publicStats.reunited_count;
  const onlineHelpPointsCount = helpdesks.filter((h) => h.is_online).length || helpdesks.length || 6;

  // Reassuring positive public coverage chart (never alarming open-case percentages)
  const publicCoverageData = useMemo(
    () => [
      { name: 'Pilgrims Protected', value: Math.max(registeredCount, 1), color: CHART_COLORS.teal },
      { name: 'Families Reunited', value: Math.max(reunitedCount, 0), color: CHART_COLORS.emerald },
      { name: 'Help Points Active', value: Math.max(onlineHelpPointsCount, 1), color: CHART_COLORS.saffron },
    ].filter((d) => d.value > 0),
    [registeredCount, reunitedCount, onlineHelpPointsCount]
  );

  const helpdeskChartData = useMemo(
    () =>
      helpdesks.slice(0, 6).map((hd) => ({
        code: hd.code,
        capacity: hd.capacity_score || 10,
        status: helpdeskCrowdStatus[hd.id] || (hd.is_online ? 'open' : 'closed'),
      })),
    [helpdesks, helpdeskCrowdStatus]
  );

  const isStaffUser = Boolean(user && user.role !== 'pilgrim');

  const openPortal = async (tab: PortalTab, defaultUserId?: string) => {
    if (!user && defaultUserId) {
      await signInAs(defaultUserId);
    }
    onNavigate(tab);
  };

  const publicPortals = [
    {
      tab: 'register' as PortalTab,
      userId: 'user-pilgrim-01',
      title: t('landing.portalRegTitle'),
      desc: t('landing.portalRegDesc'),
      icon: <ClipboardPlus className="w-5 h-5" />,
      tint: 'bg-orange-100 text-orange-800 border-orange-300',
      hoverBorder: 'hover:border-orange-500',
    },
    {
      tab: 'pilgrim' as PortalTab,
      userId: 'user-pilgrim-01',
      title: t('landing.portalPilgrimTitle'),
      desc: t('landing.portalPilgrimDesc'),
      icon: <Users className="w-5 h-5" />,
      tint: 'bg-teal-100 text-teal-900 border-teal-300',
      hoverBorder: 'hover:border-teal-600',
    },
  ];

  const staffPortals = [
    {
      tab: 'volunteer' as PortalTab,
      userId: 'user-helpdesk-01',
      title: t('landing.portalVolunteerTitle'),
      desc: t('landing.portalVolunteerDesc'),
      icon: <UserCheck className="w-5 h-5" />,
      tint: 'bg-orange-100 text-orange-800 border-orange-300',
      hoverBorder: 'hover:border-orange-500',
    },
    {
      tab: 'command' as PortalTab,
      userId: 'user-police-01',
      title: t('landing.portalCommandTitle'),
      desc: t('landing.portalCommandDesc'),
      icon: <Shield className="w-5 h-5" />,
      tint: 'bg-teal-100 text-teal-900 border-teal-300',
      hoverBorder: 'hover:border-teal-600',
    },
    ...(INTEL_ENABLED
      ? [
          {
            tab: 'intel' as PortalTab,
            userId: 'user-control-01',
            title: 'Crowd & Safety Control Room',
            desc: 'Live map, crowd levels, alerts, ambulances, and road status.',
            icon: <Activity className="w-5 h-5" />,
            tint: 'bg-orange-100 text-orange-800 border-orange-300',
            hoverBorder: 'hover:border-orange-500',
          },
        ]
      : []),
  ];

  const cleanStepLabel = (raw: string) => raw.replace(/^\d+\.\s*/, '').trim();

  const howSteps = [
    { num: 1, label: cleanStepLabel(t('landing.steps.register')), icon: <ClipboardPlus className="w-4 h-4 text-teal-800" /> },
    { num: 2, label: cleanStepLabel(t('landing.steps.wristband')), icon: <QrCode className="w-4 h-4 text-orange-700" /> },
    { num: 3, label: cleanStepLabel(t('landing.steps.report')), icon: <FileWarning className="w-4 h-4 text-teal-800" /> },
    { num: 4, label: cleanStepLabel(t('landing.steps.match')), icon: <GitCompare className="w-4 h-4 text-orange-700" /> },
    { num: 5, label: cleanStepLabel(t('landing.steps.reunite')), icon: <CheckCircle2 className="w-4 h-4 text-emerald-700" /> },
  ];

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Executive Hero Banner */}
      <section className="rounded-3xl bg-gradient-to-br from-teal-950 via-teal-900 to-teal-800 text-white p-5 sm:p-7 shadow-xl border border-teal-700/80 relative overflow-hidden">
        <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-orange-500 via-amber-400 to-teal-400" />
        <div className="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-orange-500/10 blur-3xl pointer-events-none" />
        <div className="absolute -left-24 -bottom-24 w-72 h-72 rounded-full bg-teal-400/10 blur-3xl pointer-events-none" />

        <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Left Column: Headline & Actions */}
          <div className="lg:col-span-7 space-y-3.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-orange-400/40 text-xs font-semibold tracking-wide text-orange-100 backdrop-blur-xs">
              <Radio className="w-3.5 h-3.5 text-orange-400" />
              <span>
                {eventName} • {currentEvent?.location_name || 'Rajahmundry & Kovvur'}
              </span>
            </div>

            <h1 className="font-heading text-2xl sm:text-3xl lg:text-[38px] font-extrabold tracking-tight leading-[1.15] text-white">
              {t('landing.heroTitleLine1')}
              <br />
              <span className="text-orange-300">{t('landing.heroTitleLine2')}</span>
            </h1>

            <p className="text-teal-50 text-sm sm:text-base max-w-2xl leading-relaxed">
              {t('landing.heroDesc')}
            </p>

            <div className="pt-1 flex flex-wrap gap-3">
              {ASSISTANT_ENABLED && (
                <Button
                  size="lg"
                  variant="secondary"
                  className="min-h-[52px] text-base font-bold shadow-lg"
                  onClick={() => onNavigate('assistant')}
                >
                  <Mic className="w-5 h-5" />
                  {t('assistant.talkTitle')}
                </Button>
              )}
              <Button
                size="lg"
                variant={ASSISTANT_ENABLED ? 'outline' : 'secondary'}
                className={
                  ASSISTANT_ENABLED
                    ? 'min-h-[48px] bg-white text-slate-950 border-2 border-white hover:bg-orange-50 font-bold shadow-md'
                    : 'min-h-[48px]'
                }
                onClick={() => openPortal('register', 'user-pilgrim-01')}
              >
                <ClipboardPlus className="w-5 h-5 text-orange-700" />
                {t('landing.portalRegTitle')}
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="min-h-[48px] bg-teal-950/80 text-white border-2 border-orange-300 hover:bg-teal-900 font-bold"
                onClick={onRunScenario}
              >
                <Play className="w-4 h-4 text-orange-300" />
                {t('app.runScenario')}
              </Button>
            </div>
          </div>

          {/* Right Column: Reassuring Public Stat Tiles + Wristband NFC Preview */}
          <div className="lg:col-span-5 space-y-3">
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-2xl bg-white/15 border border-white/25 p-3.5 text-center backdrop-blur-xs">
                <div className="font-heading text-xl sm:text-2xl font-extrabold text-white tabular-nums">
                  {registeredCount}
                </div>
                <div className="text-[11px] font-semibold text-teal-50 mt-0.5">Pilgrims Protected</div>
              </div>
              <div className="rounded-2xl bg-white/15 border border-emerald-400/40 p-3.5 text-center backdrop-blur-xs">
                <div className="font-heading text-xl sm:text-2xl font-extrabold text-emerald-300 tabular-nums">
                  {reunitedCount}
                </div>
                <div className="text-[11px] font-semibold text-teal-50 mt-0.5">Families Reunited</div>
              </div>
              <div className="rounded-2xl bg-white/15 border border-orange-400/40 p-3.5 text-center backdrop-blur-xs">
                <div className="font-heading text-xl sm:text-2xl font-extrabold text-orange-300 tabular-nums">
                  {onlineHelpPointsCount}
                </div>
                <div className="text-[11px] font-semibold text-teal-50 mt-0.5">Help Points Active</div>
              </div>
            </div>

            <div className="rounded-2xl bg-white text-slate-900 p-3.5 shadow-lg border-l-4 border-orange-500 flex items-center gap-4">
              {sampleQrUrl ? (
                <img
                  src={sampleQrUrl}
                  alt="Sample safety wristband QR code"
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl border border-slate-300 p-0.5 shrink-0"
                />
              ) : (
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-slate-100 shrink-0" />
              )}
              <div className="min-w-0 space-y-1 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-teal-900">
                    {t('landing.bandPreviewTitle')}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 text-[10px] font-bold">
                    <Nfc className="w-3 h-3" /> NFC + QR Ready
                  </span>
                </div>
                <div className="font-mono text-xl font-extrabold text-slate-950 tracking-wider">K7M-4Q2</div>
                <div className="text-xs text-slate-700 font-medium flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                  <span>Helpline: 100 / 1098 • {t('landing.bandPreviewZeroPii')}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Pilgrim Assistant Entry Cards (High-Contrast 48px+ Touch Targets) */}
      {ASSISTANT_ENABLED && (
        <section aria-label="Pilgrim Voice & Facility Help" className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <button
            type="button"
            onClick={() => onNavigate('assistant')}
            className="group text-left bg-gradient-to-br from-orange-50 to-amber-50 border-2 border-orange-400 hover:border-orange-600 rounded-2xl p-4 shadow-xs hover:shadow-md transition-all flex items-center gap-3.5 min-h-[96px] cursor-pointer"
          >
            <div className="w-12 h-12 rounded-2xl bg-orange-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Mic className="w-6 h-6" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-heading font-bold text-base text-slate-950">{t('assistant.talkTitle')}</h2>
              <p className="text-xs text-slate-800 mt-0.5 font-medium">Voice &amp; text in తెలుగు, हिन्दी, ଓଡ଼ିଆ, தமிழ், EN</p>
            </div>
            <ArrowRight className="w-5 h-5 text-orange-800 shrink-0 group-hover:translate-x-1 transition-transform" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('facilities')}
            className="group text-left bg-gradient-to-br from-teal-50 to-emerald-50 border-2 border-teal-400 hover:border-teal-600 rounded-2xl p-4 shadow-xs hover:shadow-md transition-all flex items-center gap-3.5 min-h-[96px] cursor-pointer"
          >
            <div className="w-12 h-12 rounded-2xl bg-teal-700 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Compass className="w-6 h-6" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-heading font-bold text-base text-slate-950">{t('assistant.findFacilities')}</h2>
              <p className="text-xs text-slate-800 mt-0.5 font-medium">Ghats, drinking water, toilets, medical, parking map</p>
            </div>
            <ArrowRight className="w-5 h-5 text-teal-900 shrink-0 group-hover:translate-x-1 transition-transform" />
          </button>

          <button
            type="button"
            onClick={() => (onContactHelpdesk ? onContactHelpdesk() : onNavigate('assistant'))}
            className="group text-left bg-white border-2 border-slate-300 hover:border-teal-600 rounded-2xl p-4 shadow-xs hover:shadow-md transition-all flex items-center gap-3.5 min-h-[96px] cursor-pointer"
          >
            <div className="w-12 h-12 rounded-2xl bg-slate-900 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Headphones className="w-6 h-6" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-heading font-bold text-base text-slate-950">{t('assistant.contactHelpdesk')}</h2>
              <p className="text-xs text-slate-700 mt-0.5 font-medium">Connect directly with a multilingual human volunteer</p>
            </div>
            <ArrowRight className="w-5 h-5 text-slate-900 shrink-0 group-hover:translate-x-1 transition-transform" />
          </button>
        </section>
      )}

      {/* Role Portals — Public Pilgrim Portals + Isolated Staff Gate */}
      <section aria-label="Role Portals" className={`grid grid-cols-1 sm:grid-cols-2 ${isStaffUser ? 'lg:grid-cols-5' : 'lg:grid-cols-3'} gap-3.5`}>
        {publicPortals.map((p) => (
          <button
            key={p.tab}
            type="button"
            onClick={() => openPortal(p.tab, p.userId)}
            className={`group text-left bg-white border-2 border-slate-300 ${p.hoverBorder} rounded-2xl shadow-xs hover:shadow-md p-4 transition-all flex flex-col justify-between min-h-[154px] cursor-pointer focus:outline-none focus:ring-2 focus:ring-teal-600`}
          >
            <div className="space-y-2.5">
              <div className={`w-10 h-10 rounded-xl border flex items-center justify-center ${p.tint}`}>
                {p.icon}
              </div>
              <h2 className="font-heading font-bold text-[15px] text-slate-950 leading-snug">{p.title}</h2>
              <p className="text-xs text-slate-700 leading-relaxed">{p.desc}</p>
            </div>
            <div className="mt-3 pt-2.5 border-t border-slate-200 flex items-center justify-between text-xs font-extrabold text-teal-900 group-hover:text-orange-700">
              <span>{t('landing.openPortal')}</span>
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
            </div>
          </button>
        ))}

        {isStaffUser ? (
          staffPortals.map((p) => (
            <button
              key={p.tab}
              type="button"
              onClick={() => openPortal(p.tab, p.userId)}
              className={`group text-left bg-white border-2 border-slate-300 ${p.hoverBorder} rounded-2xl shadow-xs hover:shadow-md p-4 transition-all flex flex-col justify-between min-h-[154px] cursor-pointer focus:outline-none focus:ring-2 focus:ring-teal-600`}
            >
              <div className="space-y-2.5">
                <div className={`w-10 h-10 rounded-xl border flex items-center justify-center ${p.tint}`}>
                  {p.icon}
                </div>
                <h2 className="font-heading font-bold text-[15px] text-slate-950 leading-snug">{p.title}</h2>
                <p className="text-xs text-slate-700 leading-relaxed">{p.desc}</p>
              </div>
              <div className="mt-3 pt-2.5 border-t border-slate-200 flex items-center justify-between text-xs font-extrabold text-teal-900 group-hover:text-orange-700">
                <span>{t('landing.openPortal')}</span>
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
              </div>
            </button>
          ))
        ) : (
          <button
            type="button"
            onClick={() => (onOpenStaffGate ? onOpenStaffGate() : onNavigate('volunteer'))}
            className="group text-left bg-slate-900 text-white border-2 border-slate-800 hover:border-orange-400 rounded-2xl shadow-xs hover:shadow-md p-4 transition-all flex flex-col justify-between min-h-[154px] cursor-pointer"
          >
            <div className="space-y-2.5">
              <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center text-orange-300">
                <Lock className="w-5 h-5" />
              </div>
              <h2 className="font-heading font-bold text-[15px] text-white leading-snug">
                Staff &amp; Command Gate
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                Protected login (/staff &amp; /admin) for Help Desk Volunteers, AP Police, and Control Room.
              </p>
            </div>
            <div className="mt-3 pt-2.5 border-t border-slate-700 flex items-center justify-between text-xs font-bold text-orange-300">
              <span>Sign In at /staff</span>
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
            </div>
          </button>
        )}
      </section>

      {/* Public Safety Coverage & Help Point Readiness (Reassuring Metrics Only) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-5 space-y-3">
          <SectionHeader
            icon={<BarChart3 className="w-4 h-4 text-teal-700" />}
            title="Festival Safety & Support Coverage"
            subtitle={`${registeredCount} Pilgrims Protected • ${reunitedCount} Families Safely Reunited`}
            action={
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 text-[11px] font-bold">
                24/7 Active
              </span>
            }
          />
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
            <div className="sm:col-span-6 relative">
              <SafeChartContainer height={170}>
                <PieChart>
                  <Pie
                    data={publicCoverageData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={46}
                    outerRadius={68}
                    paddingAngle={3}
                    strokeWidth={0}
                  >
                    {publicCoverageData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip content={<ChartTooltip />} />
                </PieChart>
              </SafeChartContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="font-heading text-xl font-extrabold text-slate-900 tabular-nums">
                  {registeredCount}
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-600">Protected</span>
              </div>
            </div>
            <div className="sm:col-span-6 space-y-2.5">
              <VisualMetricBar
                label="Families Safely Reunited"
                value={reunitedCount}
                max={Math.max(reunitedCount, 1)}
                sublabel={`${reunitedCount} Reunited`}
                tone="emerald"
              />
              <VisualMetricBar
                label="Help Points Online"
                value={onlineHelpPointsCount}
                max={Math.max(helpdesks.length, onlineHelpPointsCount, 1)}
                sublabel={`${onlineHelpPointsCount} / ${helpdesks.length || onlineHelpPointsCount} Open`}
                tone="teal"
              />
              <div className="flex flex-wrap gap-2 pt-1 text-[11px] text-slate-700">
                {publicCoverageData.map((d) => (
                  <span key={d.name} className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                    <span className="font-semibold">{d.name}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </Card>

        <Card className="lg:col-span-7 space-y-3">
          <SectionHeader
            icon={<Activity className="w-4 h-4 text-orange-600" />}
            title="Help Point Volunteer Readiness"
            subtitle="Dedicated volunteer & officer capacity stationed across riverfront ghats"
            action={
              <span className="px-2.5 py-0.5 rounded-full bg-teal-100 text-teal-900 border border-teal-300 text-[11px] font-bold tabular-nums">
                {onlineHelpPointsCount}/{helpdesks.length || onlineHelpPointsCount} Active
              </span>
            }
          />
          {helpdeskChartData.length > 0 ? (
            <SafeChartContainer height={170}>
              <BarChart data={helpdeskChartData} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="code" tick={{ fontSize: 11, fill: '#334155' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#334155' }} axisLine={false} tickLine={false} />
                <Tooltip content={<ChartTooltip unit=" staff" />} />
                <Bar dataKey="capacity" name="Volunteer Capacity" radius={[6, 6, 0, 0]} barSize={26}>
                  {helpdeskChartData.map((entry, idx) => (
                    <Cell
                      key={idx}
                      fill={
                        entry.status === 'closed'
                          ? CHART_COLORS.red
                          : entry.status === 'crowded'
                          ? CHART_COLORS.saffron
                          : CHART_COLORS.teal
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </SafeChartContainer>
          ) : (
            <div className="h-[170px] flex items-center justify-center text-xs text-slate-600 bg-slate-50 rounded-xl border border-dashed border-slate-300">
              Help point readiness loads when connected to hub.
            </div>
          )}
        </Card>
      </section>

      {/* How SANGAMA Helps You (Clean 01. Step Formatting) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-8 space-y-3">
          <h2 className="font-heading font-bold text-sm text-slate-950">{t('landing.howItWorksTitle')}</h2>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {howSteps.map((s, idx) => (
              <div key={s.num} className="relative flex items-center">
                <div className="w-full flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-300">
                  <div className="w-8 h-8 rounded-lg bg-white border border-slate-300 shadow-2xs flex items-center justify-center shrink-0">
                    {s.icon}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-slate-950 leading-snug">
                      <span className="font-mono text-teal-800 mr-1">0{s.num}.</span>
                      <span>{s.label}</span>
                    </div>
                  </div>
                </div>
                {idx < howSteps.length - 1 && (
                  <ChevronRight className="hidden sm:block w-3.5 h-3.5 text-slate-400 shrink-0 -mx-0.5 z-10" />
                )}
              </div>
            ))}
          </div>
        </Card>

        <Card className="lg:col-span-4 flex flex-col justify-center space-y-2.5">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-700">Privacy &amp; Safety Guarantees</div>
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-50 text-teal-950 border border-teal-300 text-xs font-semibold">
              <EyeOff className="w-3.5 h-3.5 text-teal-800" />
              {t('landing.privacyBadges.noFacialRecognition')}
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-50 text-orange-950 border border-orange-300 text-xs font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 text-orange-800" />
              {t('landing.privacyBadges.consentFirst')}
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-950 border border-emerald-300 text-xs font-semibold">
              <Clock className="w-3.5 h-3.5 text-emerald-800" />
              {t('landing.privacyBadges.autoExpires')}
            </span>
          </div>
        </Card>
      </section>

      {/* Privacy-Safe Public Help Screen & Live Ghat Crowd Status */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2 space-y-3">
          <SectionHeader
            icon={<Lock className="w-4 h-4 text-teal-700" />}
            title={t('landing.publicScreenTitle')}
            subtitle={t('landing.publicScreenNote')}
            action={
              <span className="text-xs bg-teal-100 text-teal-950 border border-teal-300 px-2.5 py-0.5 rounded-full font-semibold">
                Minor Privacy Protected
              </span>
            }
          />
          <div className="space-y-2.5">
            {announcements.length === 0 ? (
              <div className="text-sm text-slate-600 py-6 text-center bg-slate-50 rounded-xl border border-dashed border-slate-300">
                {t('common.empty')}
              </div>
            ) : (
              announcements.map((a) => {
                const rawText = language === 'te' ? a.text_te : language === 'hi' ? a.text_hi : a.text_en;
                const isMinorAlert =
                  a.age_group === 'child' ||
                  /\b(child|minor|boy|girl|బాలుడు|బాలిక|పిల్ల|बच्चा|लड़का|लड़की)\b/i.test(rawText);
                const safeText = isMinorAlert ? sanitizePublicMinorAnnouncement(rawText) : rawText;
                return (
                  <div key={a.id} className="p-3.5 rounded-xl bg-orange-50/80 border border-orange-300 text-[14px] text-slate-950">
                    <div className="font-semibold leading-relaxed">{safeText}</div>
                    <div className="text-xs text-slate-700 mt-1.5 font-mono font-medium">
                      Ref: {a.case_code || 'PA-ALERT'} • {isMinorAlert ? 'Age Group: Minor • Verify identity at nearest Help Point' : 'Active Public Notice'}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Card>

        <Card className="space-y-4">
          <SectionHeader
            icon={<MapPin className="w-4 h-4 text-orange-600" />}
            title="Help Points & Live Ghat Status"
            subtitle="Synced with Control Room crowd feed"
          />
          <div className="space-y-2">
            {helpdesks.slice(0, 6).map((hd) => {
              const crowdState = helpdeskCrowdStatus[hd.id] || (hd.is_online ? 'open' : 'closed');
              return (
                <div key={hd.id} className="flex items-center justify-between text-[13px] p-2.5 rounded-xl bg-slate-50 border border-slate-300">
                  <div className="min-w-0 pr-2">
                    <div className="font-bold text-slate-950 truncate">
                      {hd.code} • {language === 'te' ? hd.name_te : language === 'hi' ? hd.name_hi : hd.name}
                    </div>
                    <div className="text-xs text-slate-700">{hd.sector}</div>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 border ${
                      crowdState === 'closed'
                        ? 'bg-red-100 text-red-900 border-red-300'
                        : crowdState === 'crowded'
                        ? 'bg-amber-100 text-amber-950 border-amber-300'
                        : 'bg-emerald-100 text-emerald-950 border-emerald-300'
                    }`}
                  >
                    {crowdState === 'closed' ? 'Temporarily Closed' : crowdState === 'crowded' ? 'Crowded' : 'Open'}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="pt-3 border-t border-slate-200 space-y-2">
            <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <PhoneCall className="w-3.5 h-3.5 text-teal-700" /> Emergency Helplines
            </div>
            {(currentEvent?.emergency_contacts || []).map((c, idx) => (
              <div key={idx} className="text-[13px] flex justify-between items-center text-slate-800 bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-lg">
                <span className="font-medium">{c.label}</span>
                <span className="font-mono font-bold text-teal-950 tabular-nums">{c.phone}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
