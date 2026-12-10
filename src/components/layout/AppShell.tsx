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
} from 'lucide-react';
import { useSangam } from '@/context/SangamContext';
import { Button } from '@/components/ui/Primitives';
import { ASSISTANT_ENABLED } from '@/lib/assistant/config';
import { INTEL_ENABLED, isControlRole, isStaffRole } from '@/lib/intel/config';
import type { LanguageCode } from '@/types/sangam';

export type PortalTab = 'home' | 'register' | 'pilgrim' | 'volunteer' | 'command' | 'assistant' | 'facilities' | 'intel';

const IS_DEMO_MODE =
  import.meta.env.VITE_DEMO_MODE === 'true' ||
  (typeof __DEMO_MODE__ !== 'undefined' && __DEMO_MODE__);

export function AppShell({
  activeTab,
  onTabChange,
  children,
}: {
  activeTab: PortalTab;
  onTabChange: (tab: PortalTab) => void;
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

  const navItems: Array<{ id: PortalTab; label: string; shortLabel: string; icon: React.ReactNode; visible: boolean }> = [
    { id: 'home', label: t('nav.home'), shortLabel: t('nav.home'), icon: <Home className="w-4 h-4" />, visible: !kioskMode },
    ...(ASSISTANT_ENABLED
      ? [
          { id: 'assistant' as PortalTab, label: t('nav.assistant'), shortLabel: 'SANGAM AI', icon: <Mic className="w-4 h-4" />, visible: !kioskMode },
          { id: 'facilities' as PortalTab, label: t('nav.facilities'), shortLabel: 'Facilities', icon: <MapPin className="w-4 h-4" />, visible: !kioskMode },
        ]
      : []),
    { id: 'register', label: t('nav.register'), shortLabel: t('nav.register'), icon: <ClipboardPlus className="w-4 h-4" />, visible: true },
    {
      id: 'pilgrim',
      label: t('nav.pilgrim'),
      shortLabel: t('nav.pilgrim').split('/')[0].trim(),
      icon: <Users className="w-4 h-4" />,
      visible: !kioskMode && (!user || user.role === 'pilgrim' || user.role === 'admin'),
    },
    {
      id: 'volunteer',
      label: t('nav.volunteer'),
      shortLabel: t('nav.volunteer').split('/')[0].trim(),
      icon: <UserCheck className="w-4 h-4" />,
      visible: !kioskMode && Boolean(user && (INTEL_ENABLED ? isStaffRole(user.role) : ['volunteer', 'helpdesk', 'police', 'admin'].includes(user.role))),
    },
    {
      id: 'command',
      label: t('nav.command'),
      shortLabel: t('nav.command').split('/')[0].trim(),
      icon: <Shield className="w-4 h-4" />,
      visible: !kioskMode && Boolean(user && ['helpdesk', 'police', 'admin', 'event_admin', 'control_room'].includes(user.role)),
    },
    ...(INTEL_ENABLED
      ? [
          {
            id: 'intel' as PortalTab,
            label: 'Control Room',
            shortLabel: 'Control',
            icon: <Activity className="w-4 h-4" />,
            visible: !kioskMode && Boolean(user && isControlRole(user.role)),
          },
        ]
      : []),
  ];

  const visibleNav = navItems.filter((n) => n.visible);

  return (
    <div
      className={`min-h-screen flex flex-col ${largeTouch ? 'large-touch' : ''} ${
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
        <header className="bg-teal-900 text-white shadow-md border-b-4 border-orange-500">
          <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onTabChange('home')}
              className="flex items-center gap-2.5 text-left min-h-[44px] cursor-pointer"
              aria-label={t('app.title')}
            >
              <div className="w-9 h-9 rounded-xl bg-orange-500 flex items-center justify-center font-extrabold text-white shadow">
                सं
              </div>
              <div>
                <div className="font-heading font-bold tracking-tight text-base sm:text-lg leading-tight">
                  {t('app.title')}
                </div>
                <div className="text-[11px] text-teal-100 hidden sm:block">{t('app.subtitle')}</div>
              </div>
            </button>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              {/* Persistent Language Switcher */}
              <div
                className="flex items-center bg-teal-800 rounded-xl p-0.5 border border-teal-700"
                role="group"
                aria-label="Language switcher"
              >
                {(ASSISTANT_ENABLED ? (['te', 'hi', 'or', 'ta', 'en'] as LanguageCode[]) : (['te', 'hi', 'en'] as LanguageCode[])).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setLanguage(code)}
                    aria-pressed={language === code}
                    className={`min-h-[44px] sm:min-h-[38px] px-2.5 py-1 text-xs font-semibold rounded-lg transition cursor-pointer ${
                      language === code ? 'bg-orange-500 text-white' : 'text-teal-100 hover:text-white'
                    }`}
                  >
                    {code === 'te' ? 'తెలుగు' : code === 'hi' ? 'हिन्दी' : code === 'or' ? 'ଓଡ଼ିଆ' : code === 'ta' ? 'தமிழ்' : 'EN'}
                  </button>
                ))}
              </div>

              {/* Offline / Online Chip */}
              <button
                type="button"
                onClick={() => setSimulatedOffline(!simulatedOffline)}
                title="Toggle offline simulation to test Wi-Fi loss mid-flow"
                aria-label={isOffline ? 'Offline mode active, click to go online' : 'Online mode active, click to simulate offline'}
                className={`min-h-[44px] sm:min-h-[38px] flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  isOffline
                    ? 'bg-red-600 border-red-400 text-white'
                    : 'bg-emerald-700/90 border-emerald-500 text-white'
                }`}
              >
                {isOffline ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
                <span>{isOffline ? 'OFFLINE' : 'ONLINE'}</span>
                {pendingCount > 0 && (
                  <span className="bg-amber-300 text-slate-900 px-1.5 rounded-full text-[10px] font-bold">
                    {pendingCount}
                  </span>
                )}
              </button>

              {pendingCount > 0 && !isOffline && (
                <Button size="sm" variant="secondary" onClick={syncNow} className="min-h-[44px] sm:min-h-[38px]">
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
                  className={`min-h-[44px] sm:min-h-[38px] flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                    largeTouch || highContrast || kioskMode
                      ? 'bg-orange-500 border-orange-300 text-white'
                      : 'bg-teal-800 border-teal-700 text-teal-50 hover:bg-teal-700'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">{t('app.accessibility')}</span>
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

              {/* Role / Auth Switcher */}
              {!kioskMode && (
                <div className="flex items-center gap-1">
                  <select
                    aria-label={t('app.switchRole')}
                    value={user?.id || ''}
                    onChange={(e) => {
                      if (e.target.value) signInAs(e.target.value);
                    }}
                    className="min-h-[44px] sm:min-h-[38px] bg-teal-800 border border-teal-600 text-white text-xs rounded-xl px-2.5 py-1.5 max-w-[140px] sm:max-w-[185px]"
                  >
                    <option value="">{t('app.signInPrompt')}</option>
                    {demoUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        [{u.role.toUpperCase()}] {u.full_name}
                      </option>
                    ))}
                  </select>
                  {user && (
                    <button
                      type="button"
                      onClick={signOut}
                      title={t('app.signOut')}
                      aria-label={t('app.signOut')}
                      className="min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] flex items-center justify-center rounded-xl bg-teal-800 hover:bg-teal-700 border border-teal-700 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Desktop Navigation Bar */}
          <nav className="hidden md:block bg-teal-950/75 border-t border-teal-800" aria-label="Primary navigation">
            <div className="max-w-7xl mx-auto px-3 sm:px-6 flex items-center gap-1.5 py-1.5">
              {visibleNav.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabChange(item.id)}
                  className={`min-h-[40px] flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-sm font-medium whitespace-nowrap transition cursor-pointer ${
                    activeTab === item.id
                      ? 'bg-orange-500 text-white shadow'
                      : 'text-teal-100 hover:bg-teal-800/70'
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

      {/* Main Content (extra bottom padding on mobile for sticky bottom tab bar) */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 pb-24 md:pb-6">{children}</main>

      {/* Mobile Bottom Tab Bar (< md) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-teal-950 text-white border-t-2 border-orange-500 shadow-2xl"
      >
        <div className="flex items-stretch justify-around px-1 py-1">
          {visibleNav.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onTabChange(item.id)}
              aria-current={activeTab === item.id ? 'page' : undefined}
              className={`flex-1 min-h-[48px] flex flex-col items-center justify-center gap-0.5 px-1 py-1 rounded-xl text-[11px] font-semibold transition cursor-pointer ${
                activeTab === item.id
                  ? 'bg-orange-500 text-white'
                  : 'text-teal-100 hover:bg-teal-900'
              }`}
            >
              {item.icon}
              <span className="truncate max-w-[74px]">{item.shortLabel}</span>
            </button>
          ))}
        </div>
      </nav>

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
