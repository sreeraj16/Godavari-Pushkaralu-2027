import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Wifi,
  WifiOff,
  RefreshCw,
  ShieldAlert,
  Eye,
  Type,
  Monitor,
  LogOut,
  Users,
  UserCheck,
  Shield,
  ClipboardPlus,
  Home,
  SlidersHorizontal,
  ChevronDown,
  FlaskConical,
  Mic,
  MapPin,
  Activity,
  X,
  UserCircle2,
  Lock,
  PhoneCall,
  HeartPulse,
} from 'lucide-react';
import { useSangam } from '@/context/SangamContext';
import { Button } from '@/components/ui/Primitives';
import { ASSISTANT_ENABLED } from '@/lib/assistant/config';
import { INTEL_ENABLED, isControlRole, isStaffRole } from '@/lib/intel/config';
import { I18N_V2 } from '@/lib/addons/config';
import { I18N_LANGUAGE_REGISTRY } from '@/i18n/registry';
import type { LanguageCode } from '@/types/sangam';

export type PortalTab = 'home' | 'register' | 'pilgrim' | 'volunteer' | 'command' | 'assistant' | 'facilities' | 'intel';

const IS_DEMO_MODE =
  import.meta.env.VITE_DEMO_MODE === 'true' ||
  (typeof __DEMO_MODE__ !== 'undefined' && __DEMO_MODE__);

const ROLE_WORKSPACE_LABEL: Record<string, string> = {
  volunteer: 'Field Booth Intake & QR Scan',
  helpdesk: 'Senior Handover & Match Desk',
  police: 'Police Command & Security Audit',
  control_room: 'Live Crowd Map & Incident Ops',
  medical_team: 'Medical Triage & Ambulance Dispatch',
  traffic_officer: 'Traffic Corridors & Diversions',
  admin: 'Collectorate Governance & AI KB',
  event_admin: 'Event Executive Analytics & Setup',
};

export function AppShell({
  activeTab,
  onTabChange,
  staffMode = false,
  onOpenStaffGate,
  onExitStaffMode,
  onRoleSwitched,
  children,
}: {
  activeTab: PortalTab;
  onTabChange: (tab: PortalTab) => void;
  staffMode?: boolean;
  onOpenStaffGate?: () => void;
  onExitStaffMode?: () => void;
  onRoleSwitched?: (role: string) => void;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const {
    user,
    demoUsers,
    signInAs,
    signOut,
    isOffline,
    simulatedOffline,
    setSimulatedOffline,
    language,
    setLanguage,
    largeTouch,
    setLargeTouch,
    highContrast,
    setHighContrast,
    kioskMode,
    setKioskMode,
    outbox,
    syncNow,
    toasts,
  } = useSangam();

  const [a11yOpen, setA11yOpen] = useState(false);
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const a11yRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (a11yRef.current && !a11yRef.current.contains(e.target as Node)) {
        setA11yOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const pendingCount = outbox.filter((o) => o.synced === 0).length;
  const conflictCount = outbox.filter((o) => o.synced === 2).length;
  const isStaffSession = Boolean(staffMode && user && user.role !== 'pilgrim');

  const navItems: Array<{ id: PortalTab; label: string; shortLabel: string; icon: React.ReactNode; visible: boolean }> = [
    { id: 'home', label: t('nav.home'), shortLabel: t('nav.home'), icon: <Home className="w-4 h-4" />, visible: !kioskMode },
    ...(ASSISTANT_ENABLED
      ? [
          { id: 'assistant' as PortalTab, label: t('nav.assistant'), shortLabel: 'SANGAMA Help', icon: <Mic className="w-4 h-4" />, visible: !kioskMode && !isStaffSession },
          { id: 'facilities' as PortalTab, label: t('nav.facilities'), shortLabel: 'Facilities', icon: <MapPin className="w-4 h-4" />, visible: !kioskMode && !isStaffSession },
        ]
      : []),
    { id: 'register', label: t('nav.register'), shortLabel: t('nav.register'), icon: <ClipboardPlus className="w-4 h-4" />, visible: !isStaffSession || kioskMode },
    {
      id: 'pilgrim',
      label: t('nav.pilgrim'),
      shortLabel: t('nav.pilgrim').split('/')[0].trim(),
      icon: <Users className="w-4 h-4" />,
      visible: !kioskMode && !isStaffSession,
    },
    {
      id: 'volunteer',
      label: user?.role === 'volunteer' ? 'Field Booth Intake' : user?.role === 'helpdesk' ? 'Help Desk Lead' : t('nav.volunteer'),
      shortLabel: user?.role === 'volunteer' ? 'Booth' : 'Helpdesk',
      icon: <UserCheck className="w-4 h-4" />,
      visible:
        !kioskMode &&
        isStaffSession &&
        Boolean(user && ['volunteer', 'helpdesk', 'police', 'admin', 'event_admin'].includes(user.role)),
    },
    {
      id: 'command',
      label:
        user?.role === 'police'
          ? 'Police Command'
          : user?.role === 'admin'
          ? 'Collectorate Admin'
          : user?.role === 'event_admin'
          ? 'Event Executive'
          : t('nav.command'),
      shortLabel: t('nav.command').split('/')[0].trim(),
      icon: <Shield className="w-4 h-4" />,
      visible:
        !kioskMode &&
        isStaffSession &&
        Boolean(user && ['helpdesk', 'police', 'admin', 'event_admin', 'control_room'].includes(user.role)),
    },
    ...(INTEL_ENABLED
      ? [
          {
            id: 'intel' as PortalTab,
            label:
              user?.role === 'medical_team'
                ? 'Medical & Ambulance'
                : user?.role === 'traffic_officer'
                ? 'Traffic & Diversions'
                : 'Control Room',
            shortLabel:
              user?.role === 'medical_team'
                ? 'Medical'
                : user?.role === 'traffic_officer'
                ? 'Traffic'
                : 'Control',
            icon: <Activity className="w-4 h-4" />,
            visible: !kioskMode && isStaffSession && Boolean(user && isControlRole(user.role)),
          },
        ]
      : []),
  ];

  const visibleNav = navItems.filter((n) => n.visible);

  return (
    <div
      className={`min-h-screen flex flex-col overflow-x-hidden ${largeTouch ? 'large-touch' : ''} ${
        highContrast ? 'high-contrast' : ''
      }`}
    >
      {/* Sticky Top Wrapper */}
      <div className="sticky top-0 z-40">
        {/* Optional DEMO MODE Strip */}
        {IS_DEMO_MODE && (
          <div
            role="status"
            className="bg-amber-400 text-slate-950 px-3 py-1 text-[11px] sm:text-xs font-bold tracking-wide flex items-center justify-center gap-1.5 border-b border-amber-500"
          >
            <FlaskConical className="w-3.5 h-3.5 shrink-0" />
            <span>{t('app.demoModeStrip')}</span>
          </div>
        )}

        {/* Top Header */}
        <header className="bg-gradient-to-r from-teal-950 via-teal-900 to-teal-900 text-white shadow-lg border-b-[3px] border-orange-500">
          <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
            <div className="flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onTabChange('home')}
                className="flex items-center gap-3 text-left min-h-[44px] cursor-pointer group"
                aria-label={t('app.title')}
              >
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500 to-orange-600 flex items-center justify-center font-extrabold text-white shadow-md ring-1 ring-white/20 shrink-0 group-hover:scale-105 transition-transform">
                  सं
                </div>
                <div>
                  <div className="font-heading font-extrabold tracking-tight text-base sm:text-lg leading-tight">
                    {t('app.title')}
                  </div>
                  <div className="text-[11px] text-teal-200/90 hidden sm:block font-medium">{t('app.subtitle')}</div>
                </div>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-start lg:justify-end gap-2">
              {/* Persistent Language Switcher */}
              <div
                className="flex flex-wrap items-center bg-teal-800/90 rounded-xl p-0.5 border border-teal-700"
                role="group"
                aria-label="Language switcher"
              >
                {(I18N_V2
                  ? I18N_LANGUAGE_REGISTRY.map((l) => l.code)
                  : ASSISTANT_ENABLED
                  ? (['te', 'hi', 'or', 'ta', 'en'] as LanguageCode[])
                  : (['te', 'hi', 'en'] as LanguageCode[])
                ).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setLanguage(code)}
                    aria-pressed={language === code}
                    className={`min-h-[38px] px-2.5 py-1 text-xs font-semibold rounded-lg transition cursor-pointer ${
                      language === code ? 'bg-orange-500 text-white shadow-xs' : 'text-teal-100 hover:text-white'
                    }`}
                  >
                    {code === 'te'
                      ? 'తెలుగు'
                      : code === 'hi'
                      ? 'हिन्दी'
                      : code === 'or'
                      ? 'ଓଡ଼ିଆ'
                      : code === 'ta'
                      ? 'தமிழ்'
                      : code === 'kn'
                      ? 'ಕನ್ನಡ'
                      : 'EN'}
                  </button>
                ))}
              </div>

              {/* Offline / Online Chip */}
              <button
                type="button"
                onClick={() => setSimulatedOffline(!simulatedOffline)}
                title="Toggle offline simulation to test Wi-Fi loss mid-flow"
                aria-label={isOffline ? 'Offline mode active, click to go online' : 'Online mode active, click to simulate offline'}
                className={`min-h-[38px] flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  isOffline
                    ? 'bg-red-600/95 border-red-400 text-white shadow-xs'
                    : 'bg-emerald-800/80 border-emerald-500/70 text-emerald-50 hover:bg-emerald-700/80'
                }`}
              >
                {isOffline ? (
                  <WifiOff className="w-3.5 h-3.5" />
                ) : (
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                  </span>
                )}
                <span className="tracking-wide">{isOffline ? 'OFFLINE' : 'ONLINE'}</span>
                {pendingCount > 0 && (
                  <span className="bg-amber-300 text-slate-900 px-1.5 rounded-full text-[10px] font-bold tabular-nums">
                    {pendingCount}
                  </span>
                )}
              </button>

              {pendingCount > 0 && !isOffline && (
                <Button size="sm" variant="secondary" onClick={syncNow} className="min-h-[38px]">
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t('app.syncNow')}</span>
                </Button>
              )}

              {/* Grouped Accessibility Dropdown */}
              <div className="relative" ref={a11yRef}>
                <button
                  type="button"
                  onClick={() => setA11yOpen((o) => !o)}
                  aria-label={t('app.accessibility')}
                  aria-expanded={a11yOpen}
                  aria-haspopup="menu"
                  className={`min-h-[38px] flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                    largeTouch || highContrast || kioskMode
                      ? 'bg-orange-500 border-orange-300 text-white'
                      : 'bg-teal-800 border-teal-700 text-teal-50 hover:bg-teal-700'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">{t('app.accessibility')}</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>

                {a11yOpen && (
                  <div
                    role="menu"
                    aria-label={t('app.accessibility')}
                    className="absolute right-0 mt-2 w-64 rounded-2xl bg-white text-slate-900 shadow-xl border border-slate-200 p-2 space-y-1 z-50"
                  >
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={largeTouch}
                      aria-label={t('app.largeText')}
                      onClick={() => setLargeTouch(!largeTouch)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-semibold flex items-center justify-between hover:bg-slate-100 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Type className="w-4 h-4 text-teal-700" />
                        {t('app.largeText')}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] ${largeTouch ? 'bg-teal-700 text-white' : 'bg-slate-200 text-slate-700'}`}>
                        {largeTouch ? 'ON' : 'OFF'}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={highContrast}
                      aria-label={t('app.highContrast')}
                      onClick={() => setHighContrast(!highContrast)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-semibold flex items-center justify-between hover:bg-slate-100 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Eye className="w-4 h-4 text-teal-700" />
                        {t('app.highContrast')}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] ${highContrast ? 'bg-teal-700 text-white' : 'bg-slate-200 text-slate-700'}`}>
                        {highContrast ? 'ON' : 'OFF'}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={kioskMode}
                      aria-label={t('app.kioskMode')}
                      onClick={() => {
                        const next = !kioskMode;
                        setKioskMode(next);
                        if (next) onTabChange('register');
                        setA11yOpen(false);
                      }}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-semibold flex items-center justify-between hover:bg-slate-100 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Monitor className="w-4 h-4 text-orange-600" />
                        {t('app.kioskMode')}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] ${kioskMode ? 'bg-orange-600 text-white' : 'bg-slate-200 text-slate-700'}`}>
                        {kioskMode ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              {/* Public Pilgrim Sign-In vs Gated Staff Header Controls */}
              {!kioskMode && (
                <div className="flex items-center gap-1.5">
                  {isStaffSession && user ? (
                    <>
                      <button
                        type="button"
                        aria-label={t('app.switchRole')}
                        onClick={() => setRoleModalOpen(true)}
                        className="min-h-[44px] flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer bg-teal-800 hover:bg-teal-700 border-teal-500 text-white"
                      >
                        <UserCircle2 className="w-4 h-4 shrink-0" />
                        <span className="px-1.5 py-0.5 rounded bg-orange-500/90 text-white text-[10px] font-extrabold uppercase">
                          {user.role.replace('_', ' ')}
                        </span>
                        <span className="max-w-[110px] truncate hidden sm:inline">
                          {user.full_name.split('(')[0].trim()}
                        </span>
                        <ChevronDown className="w-3.5 h-3.5 opacity-80" />
                      </button>
                      {onExitStaffMode && (
                        <button
                          type="button"
                          onClick={onExitStaffMode}
                          className="min-h-[44px] px-3 py-1.5 rounded-xl bg-teal-950 hover:bg-teal-800 border border-teal-600 text-xs font-semibold text-teal-100 cursor-pointer"
                        >
                          Public View
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          signOut();
                          onExitStaffMode?.();
                        }}
                        title={t('app.signOut')}
                        aria-label={t('app.signOut')}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-teal-800 hover:bg-teal-700 border border-teal-700 text-white cursor-pointer"
                      >
                        <LogOut className="w-4 h-4" />
                      </button>
                    </>
                  ) : (
                    <>
                      {user?.role === 'pilgrim' ? (
                        <button
                          type="button"
                          onClick={() => onTabChange('pilgrim')}
                          className="min-h-[44px] flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer bg-teal-800 hover:bg-teal-700 border-teal-500 text-white"
                        >
                          <UserCircle2 className="w-4 h-4 shrink-0" />
                          <span>Family Pass</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => signInAs('user-pilgrim-01').then(() => onTabChange('pilgrim'))}
                          className="min-h-[44px] flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer bg-orange-500 hover:bg-orange-600 border-orange-300 text-white shadow-sm"
                        >
                          <UserCircle2 className="w-4 h-4 shrink-0" />
                          <span>Family Pass</span>
                        </button>
                      )}
                      {onOpenStaffGate && (
                        <button
                          type="button"
                          onClick={onOpenStaffGate}
                          aria-label="Staff Login Gate"
                          className="min-h-[44px] flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-950/90 hover:bg-teal-800 border border-teal-700 text-teal-100 text-xs font-semibold cursor-pointer"
                        >
                          <Lock className="w-3.5 h-3.5 text-orange-300" />
                          <span className="hidden sm:inline">Staff Portal</span>
                        </button>
                      )}
                      {user && (
                        <button
                          type="button"
                          onClick={signOut}
                          title={t('app.signOut')}
                          aria-label={t('app.signOut')}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-teal-800 hover:bg-teal-700 border border-teal-700 text-white cursor-pointer"
                        >
                          <LogOut className="w-4 h-4" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Desktop Navigation Bar */}
          <nav className="hidden md:block bg-teal-950/90 border-t border-teal-800/80 backdrop-blur-xs" aria-label="Primary navigation">
            <div className="max-w-7xl mx-auto px-3 sm:px-6 flex flex-wrap items-center gap-1 py-1.5">
              {visibleNav.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabChange(item.id)}
                  className={`min-h-[38px] flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-[13px] font-semibold whitespace-nowrap transition-all cursor-pointer ${
                    activeTab === item.id
                      ? 'bg-orange-500 text-white shadow-sm ring-1 ring-orange-300/40'
                      : 'text-teal-100/90 hover:text-white hover:bg-teal-800/70'
                  }`}
                >
                  {item.icon}
                  {item.label}
                </button>
              ))}
              {kioskMode && (
                <span className="ml-auto text-xs bg-amber-400 text-slate-900 font-bold px-2.5 py-1 rounded-full">
                  SELF-SERVICE KIOSK MODE
                </span>
              )}
            </div>
          </nav>
        </header>
      </div>

      {/* Offline / Conflict Banner */}
      {isOffline && (
        <div className="bg-amber-500 text-slate-950 px-4 py-2 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 shadow">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>{t('app.offlineBanner')}</span>
        </div>
      )}
      {conflictCount > 0 && (
        <div className="bg-red-600 text-white px-4 py-2 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{conflictCount} sync status conflict(s) detected and preserved for officer resolution.</span>
        </div>
      )}

      {/* Main Content (extra bottom padding on mobile for sticky SOS + bottom tab bar) */}
      <main className="flex-1 max-w-7xl w-full min-w-0 mx-auto px-3 sm:px-6 py-4 pb-36 md:pb-6">{children}</main>

      {/* Sticky Mobile 1-Tap SOS Emergency Bar (< md) */}
      {!isStaffSession && !kioskMode && (
        <div
          aria-label="Sticky Mobile Emergency SOS Bar"
          className="md:hidden fixed bottom-[58px] inset-x-0 z-40 bg-white/95 backdrop-blur-xs border-t-2 border-red-500 px-2 py-1.5 shadow-lg"
        >
          <div className="grid grid-cols-3 gap-1.5">
            <a
              href="tel:108"
              className="min-h-[48px] rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-[11px] font-extrabold flex items-center justify-center gap-1 shadow-xs"
            >
              <HeartPulse className="w-4 h-4 shrink-0" />
              <span>Medical (108)</span>
            </a>
            <a
              href="tel:100"
              className="min-h-[48px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-[11px] font-extrabold flex items-center justify-center gap-1 shadow-xs"
            >
              <PhoneCall className="w-4 h-4 shrink-0" />
              <span>Police (100)</span>
            </a>
            <button
              type="button"
              onClick={() => onTabChange('assistant')}
              className="min-h-[48px] rounded-xl bg-teal-800 hover:bg-teal-900 text-white text-[11px] font-extrabold flex items-center justify-center gap-1 shadow-xs cursor-pointer"
            >
              <Mic className="w-4 h-4 shrink-0" />
              <span>Talk SANGAMA</span>
            </button>
          </div>
        </div>
      )}

      {/* Mobile Bottom Tab Bar (< md) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-teal-950 text-white border-t-2 border-orange-500 shadow-2xl overflow-x-auto"
      >
        <div className="flex items-stretch justify-between px-1 py-1 gap-0.5 min-w-full">
          {visibleNav.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onTabChange(item.id)}
              aria-current={activeTab === item.id ? 'page' : undefined}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 px-1.5 py-1 rounded-xl text-[10px] font-semibold transition cursor-pointer ${
                visibleNav.length > 5 ? 'min-w-[64px] shrink-0' : 'flex-1 min-w-0'
              } ${
                activeTab === item.id
                  ? 'bg-orange-500 text-white'
                  : 'text-teal-100 hover:bg-teal-900'
              }`}
            >
              {item.icon}
              <span className="truncate max-w-[64px]">{item.shortLabel}</span>
            </button>
          ))}
        </div>
      </nav>

      {/* Role Login / Account Switcher Modal */}
      {roleModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Choose Role or Sign In"
        >
          <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-teal-200 overflow-hidden">
            <div className="bg-teal-900 text-white px-5 py-4 flex items-center justify-between">
              <div>
                <h2 className="font-heading font-extrabold text-base sm:text-lg">
                  {t('app.switchRole')} — Choose Account
                </h2>
                <p className="text-xs text-teal-100">
                  Pick your role to open your desk tools, family pass, or command view.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoleModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-teal-800 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[70vh] overflow-y-auto">
              {demoUsers
                .filter((u) => !staffMode || u.role !== 'pilgrim')
                .map((u) => {
                  const isActive = user?.id === u.id;
                  const workspaceDesc = ROLE_WORKSPACE_LABEL[u.role] || 'Public Family Pass';
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={async () => {
                        await signInAs(u.id);
                        setRoleModalOpen(false);
                        onRoleSwitched?.(u.role);
                      }}
                      className={`p-3 rounded-2xl border text-left transition flex items-start justify-between gap-2 cursor-pointer ${
                        isActive
                          ? 'border-orange-500 bg-orange-50 ring-2 ring-orange-200'
                          : 'border-slate-200 bg-slate-50/70 hover:border-teal-400 hover:bg-teal-50/40'
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-full bg-teal-900 text-white text-[10px] font-extrabold uppercase">
                            {u.role.replace('_', ' ')}
                          </span>
                          {u.badge_id && (
                            <span className="text-[10px] font-mono text-slate-500">{u.badge_id}</span>
                          )}
                        </div>
                        <div className="font-bold text-sm text-slate-900 truncate">{u.full_name}</div>
                        <div className="text-[11px] font-semibold text-teal-800 truncate">{workspaceDesc}</div>
                      </div>
                      {isActive && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold shrink-0">
                          ACTIVE
                        </span>
                      )}
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* Toast Stack */}
      <div className="fixed bottom-20 md:bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-3">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto rounded-xl px-4 py-3 text-sm font-medium shadow-lg border ${
              toast.type === 'success'
                ? 'bg-emerald-800 text-white border-emerald-600'
                : toast.type === 'error'
                ? 'bg-red-700 text-white border-red-500'
                : toast.type === 'warning'
                ? 'bg-amber-100 text-amber-950 border-amber-400'
                : 'bg-slate-900 text-white border-slate-700'
            }`}
          >
            {toast.text}
          </div>
        ))}
      </div>
    </div>
  );
}
