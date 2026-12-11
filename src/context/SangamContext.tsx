import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { offlineDb } from '@/lib/db/dexie';
import {
  fetchDemoUsers,
  flushOutbox,
  getDeviceId,
  hubFetch,
  loginDemoUser,
  queueOutboxMutation,
  syncBootstrapToDexie,
} from '@/lib/backend/client';
import { computeMatchCandidates, detectDuplicateMissingReports } from '@/lib/matching/matcher';
import type {
  Announcement,
  AuditLog,
  AuthUser,
  CaseUpdate,
  EventConfig,
  Family,
  FoundReport,
  Helpdesk,
  LanguageCode,
  LocationPole,
  LostItem,
  MissingReport,
  NotificationItem,
  OutboxItem,
  Pilgrim,
  PotentialMatch,
  Reunification,
  Volunteer,
  Wristband,
} from '@/types/sangam';
import { ASSISTANT_ENABLED } from '@/lib/assistant/config';
import { syncAssistantOfflinePack } from '@/lib/assistant/client';
import type { OfflineFaqEntry, PilgrimFacility } from '@/types/assistant';
import { FAMILY_QR_V2, FOLLOWUP_ENABLED, GPS_CROWD_ENABLED, I18N_V2 } from '@/lib/addons/config';
import { fetchAddonsBootstrap, flushGpsOutbox } from '@/lib/addons/client';
import type {
  CaseQrVerification,
  CrowdCell,
  CrowdZoneFusionStat,
  FamilyQrToken,
  FollowupSchedule,
  QrScanHistoryEntry,
  TranslationReviewEntry,
} from '@/types/addons';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  text: string;
}

interface SangamContextValue {
  user: AuthUser | null;
  demoUsers: AuthUser[];
  loading: boolean;
  isOffline: boolean;
  simulatedOffline: boolean;
  setSimulatedOffline: (val: boolean) => void;
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  largeTouch: boolean;
  setLargeTouch: (val: boolean) => void;
  highContrast: boolean;
  setHighContrast: (val: boolean) => void;
  kioskMode: boolean;
  setKioskMode: (val: boolean) => void;
  toasts: ToastMessage[];
  addToast: (text: string, type?: ToastMessage['type']) => void;
  signInAs: (userId: string) => Promise<void>;
  signOut: () => void;
  refreshData: () => Promise<void>;
  syncNow: () => Promise<void>;
  recomputeMatches: () => Promise<void>;
  // Live IndexedDB-backed collections
  events: EventConfig[];
  helpdesks: Helpdesk[];
  poles: LocationPole[];
  volunteers: Volunteer[];
  families: Family[];
  pilgrims: Pilgrim[];
  wristbands: Wristband[];
  missingReports: MissingReport[];
  foundReports: FoundReport[];
  potentialMatches: PotentialMatch[];
  reunifications: Reunification[];
  caseUpdates: CaseUpdate[];
  auditLogs: AuditLog[];
  announcements: Announcement[];
  notifications: NotificationItem[];
  lostItems: LostItem[];
  outbox: OutboxItem[];
  offlineFaqs: OfflineFaqEntry[];
  facilities: PilgrimFacility[];
  familyQrTokens: FamilyQrToken[];
  qrScanHistory: QrScanHistoryEntry[];
  followupSchedules: FollowupSchedule[];
  caseQrVerifications: CaseQrVerification[];
  crowdCells: CrowdCell[];
  crowdZoneStats: CrowdZoneFusionStat[];
  translationReviews: TranslationReviewEntry[];
  activePoleCode: string;
  setActivePoleCode: (poleCode: string) => void;
  helpdeskCrowdStatus: Record<string, 'open' | 'crowded' | 'closed'>;
  publicStats: {
    registered_count: number;
    active_cases_count: number;
    reunited_count: number;
  };
  // Core mutations (work online & offline!)
  createMissingReport: (input: Partial<MissingReport>) => Promise<MissingReport>;
  createFoundReport: (input: Partial<FoundReport>) => Promise<FoundReport>;
}

const SangamContext = createContext<SangamContextValue | null>(null);

export function SangamProvider({ children }: { children: React.ReactNode }) {
  const { i18n } = useTranslation();
  const [user, setUser] = useState<AuthUser | null>(() => {
    const saved = localStorage.getItem('sangam_user');
    return saved ? JSON.parse(saved) : null;
  });
  const [demoUsers, setDemoUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  const initialLoadRef = useRef(true);
  const [browserOnline, setBrowserOnline] = useState(() => navigator.onLine);
  const [simulatedOffline, setSimulatedOffline] = useState(false);
  const [language, setLangState] = useState<LanguageCode>(() => (localStorage.getItem('sangam_lang') as LanguageCode) || 'en');
  const [largeTouch, setLargeTouch] = useState(false);
  const [highContrast, setHighContrast] = useState(false);
  const [kioskMode, setKioskMode] = useState(false);
  const [activePoleCode, setActivePoleCodeState] = useState<string>(() => localStorage.getItem('sangam_active_pole') || '');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [publicStats, setPublicStats] = useState({
    registered_count: 0,
    active_cases_count: 0,
    reunited_count: 0,
  });
  const [helpdeskCrowdStatus, setHelpdeskCrowdStatus] = useState<Record<string, 'open' | 'crowded' | 'closed'>>(() => {
    try {
      const saved = localStorage.getItem('sangam_helpdesk_crowd_status');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const isOffline = !browserOnline || simulatedOffline;

  const addToast = useCallback((text: string, type: ToastMessage['type'] = 'info') => {
    const id = crypto.randomUUID();
    setToasts((prev) => [...prev.slice(-3), { id, text, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const setLanguage = useCallback(
    (lang: LanguageCode) => {
      setLangState(lang);
      localStorage.setItem('sangam_lang', lang);
      document.documentElement.lang = lang;
      i18n.changeLanguage(lang);
    },
    [i18n]
  );

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  // Live Dexie queries
  const events = useLiveQuery(() => offlineDb.events.toArray(), [], []) ?? [];
  const helpdesks = useLiveQuery(() => offlineDb.helpdesks.toArray(), [], []) ?? [];
  const poles = useLiveQuery(() => offlineDb.poles.toArray(), [], []) ?? [];
  const volunteers = useLiveQuery(() => offlineDb.volunteers.toArray(), [], []) ?? [];
  const families = useLiveQuery(() => offlineDb.families.toArray(), [], []) ?? [];
  const pilgrims = useLiveQuery(() => offlineDb.pilgrims.toArray(), [], []) ?? [];
  const wristbands = useLiveQuery(() => offlineDb.wristbands.toArray(), [], []) ?? [];
  const missingReports = useLiveQuery(() => offlineDb.missing_reports.orderBy('created_at').reverse().toArray(), [], []) ?? [];
  const foundReports = useLiveQuery(() => offlineDb.found_reports.orderBy('created_at').reverse().toArray(), [], []) ?? [];
  const potentialMatches = useLiveQuery(() => offlineDb.potential_matches.toArray(), [], []) ?? [];
  const reunifications = useLiveQuery(() => offlineDb.reunifications.toArray(), [], []) ?? [];
  const caseUpdates = useLiveQuery(() => offlineDb.case_updates.orderBy('created_at').reverse().toArray(), [], []) ?? [];
  const auditLogs = useLiveQuery(() => offlineDb.audit_logs.orderBy('created_at').reverse().toArray(), [], []) ?? [];
  const announcements = useLiveQuery(() => offlineDb.announcements.orderBy('created_at').reverse().toArray(), [], []) ?? [];
  const notifications = useLiveQuery(() => offlineDb.notifications.orderBy('created_at').reverse().toArray(), [], []) ?? [];
  const lostItems = useLiveQuery(() => offlineDb.lost_items.orderBy('created_at').reverse().toArray(), [], []) ?? [];
  const outbox = useLiveQuery(() => offlineDb.outbox.toArray(), [], []) ?? [];
  const offlineFaqs = useLiveQuery(() => offlineDb.offline_faqs.toArray(), [], []) ?? [];
  const facilities = useLiveQuery(() => offlineDb.pilgrim_facilities.toArray(), [], []) ?? [];
  const familyQrTokens = useLiveQuery(() => offlineDb.family_qr_tokens.toArray(), [], []) ?? [];
  const qrScanHistory = useLiveQuery(() => offlineDb.qr_scan_history.orderBy('ts').reverse().toArray(), [], []) ?? [];
  const followupSchedules = useLiveQuery(() => offlineDb.followup_schedules.toArray(), [], []) ?? [];
  const crowdCells = useLiveQuery(() => offlineDb.crowd_cells.toArray(), [], []) ?? [];
  const [caseQrVerifications, setCaseQrVerifications] = useState<CaseQrVerification[]>([]);
  const [crowdZoneStats, setCrowdZoneStats] = useState<CrowdZoneFusionStat[]>([]);
  const [translationReviews, setTranslationReviews] = useState<TranslationReviewEntry[]>([]);

  const setActivePoleCode = useCallback((poleCode: string) => {
    setActivePoleCodeState(poleCode);
    if (poleCode) localStorage.setItem('sangam_active_pole', poleCode);
    else localStorage.removeItem('sangam_active_pole');
  }, []);

  const refreshData = useCallback(async () => {
    if (initialLoadRef.current) setLoading(true);
    try {
      const payload = await syncBootstrapToDexie(user, simulatedOffline);
      if (payload.stats) {
        setPublicStats(payload.stats);
      }
      if (payload.helpdesk_crowd_status) {
        setHelpdeskCrowdStatus(payload.helpdesk_crowd_status);
      }
      if (ASSISTANT_ENABLED) {
        await syncAssistantOfflinePack(simulatedOffline);
      }
      if (FAMILY_QR_V2 || FOLLOWUP_ENABLED || GPS_CROWD_ENABLED || I18N_V2) {
        const addons = await fetchAddonsBootstrap(user?.id, simulatedOffline);
        setCaseQrVerifications(addons.case_qr_verifications || []);
        setCrowdZoneStats(addons.crowd_zone_stats || []);
        setTranslationReviews(addons.i18n_translation_reviews || []);
      }
    } finally {
      initialLoadRef.current = false;
      setLoading(false);
    }
  }, [user, simulatedOffline]);

  const syncNow = useCallback(async () => {
    if (!user || isOffline) return;
    try {
      const { syncedCount, conflictCount } = await flushOutbox(user, simulatedOffline);
      if (GPS_CROWD_ENABLED) {
        await flushGpsOutbox(simulatedOffline).catch(() => 0);
      }
      await syncBootstrapToDexie(user, simulatedOffline);
      if (syncedCount > 0 || conflictCount > 0) {
        addToast(
          `Synced ${syncedCount} offline record(s)${conflictCount > 0 ? ` (${conflictCount} conflict(s) flagged for review)` : ''}`,
          conflictCount > 0 ? 'warning' : 'success'
        );
      }
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Sync failed', 'error');
    }
  }, [user, isOffline, simulatedOffline, addToast]);

  useEffect(() => {
    fetchDemoUsers().then(setDemoUsers);
  }, []);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  // Keep shared case record synchronized across open help-point tabs while online
  useEffect(() => {
    if (isOffline || !user) return;
    const timer = setInterval(() => {
      syncBootstrapToDexie(user, simulatedOffline).catch(() => {});
    }, 5000);
    return () => clearInterval(timer);
  }, [isOffline, user, simulatedOffline]);

  useEffect(() => {
    const onOnline = () => {
      setBrowserOnline(true);
      addToast('Connectivity restored. Syncing pending offline records...', 'info');
    };
    const onOffline = () => {
      setBrowserOnline(false);
      addToast('Device went offline. Saving all changes locally.', 'warning');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [addToast]);

  // Automatically flush outbox when returning online
  useEffect(() => {
    if (!isOffline && user && outbox.some((o) => o.synced === 0)) {
      syncNow();
    }
  }, [isOffline, user, outbox, syncNow]);

  // Clear scoped sensitive tables when switching roles so RLS boundaries hold locally too
  const signInAs = useCallback(
    async (userId: string) => {
      const { user: loggedIn, public_key } = await loginDemoUser(userId);
      if (public_key) localStorage.setItem('sangam_public_key', public_key);
      await Promise.all([
        offlineDb.families.clear(),
        offlineDb.pilgrims.clear(),
        offlineDb.wristbands.clear(),
        offlineDb.missing_reports.clear(),
        offlineDb.found_reports.clear(),
        offlineDb.potential_matches.clear(),
        offlineDb.reunifications.clear(),
        offlineDb.case_updates.clear(),
        offlineDb.audit_logs.clear(),
        offlineDb.notifications.clear(),
        offlineDb.family_qr_tokens.clear(),
        offlineDb.qr_scan_history.clear(),
        offlineDb.followup_schedules.clear(),
      ]);
      localStorage.setItem('sangam_user', JSON.stringify(loggedIn));
      setUser(loggedIn);
      addToast(`Signed in as ${loggedIn.full_name} (${loggedIn.role.toUpperCase()})`, 'success');
    },
    [addToast]
  );

  const signOut = useCallback(async () => {
    localStorage.removeItem('sangam_user');
    setUser(null);
    await Promise.all([
      offlineDb.families.clear(),
      offlineDb.pilgrims.clear(),
      offlineDb.wristbands.clear(),
      offlineDb.missing_reports.clear(),
      offlineDb.found_reports.clear(),
      offlineDb.potential_matches.clear(),
      offlineDb.reunifications.clear(),
      offlineDb.case_updates.clear(),
      offlineDb.audit_logs.clear(),
      offlineDb.notifications.clear(),
    ]);
  }, []);

  const recomputeMatches = useCallback(async () => {
    const pMap = new Map(pilgrims.map((p) => [p.id, p]));
    const candidates = [
      ...computeMatchCandidates(missingReports, foundReports, pMap),
      ...detectDuplicateMissingReports(missingReports, pMap),
    ];
    for (const c of candidates) {
      const exists = potentialMatches.some(
        (x) =>
          x.missing_report_id === c.missing_report_id &&
          x.found_report_id === c.found_report_id &&
          x.duplicate_missing_id === c.duplicate_missing_id
      );
      if (!exists) {
        await offlineDb.potential_matches.put(c);
      }
    }
    if (!isOffline && user && user.role !== 'pilgrim' && candidates.length > 0) {
      try {
        await hubFetch('/api/matches/upsert', {
          method: 'POST',
          body: JSON.stringify({ matches: candidates }),
        }, user.id);
        await syncBootstrapToDexie(user, simulatedOffline);
      } catch {
        // stay local if offline
      }
    }
  }, [pilgrims, missingReports, foundReports, potentialMatches, isOffline, user, simulatedOffline]);

  const createMissingReport = useCallback(
    async (input: Partial<MissingReport>): Promise<MissingReport> => {
      const nowIso = new Date().toISOString();
      const id = input.id || `miss-${crypto.randomUUID().slice(0, 8)}`;
      const idempotency_key = input.idempotency_key || crypto.randomUUID();
      const report: MissingReport = {
        id,
        case_code: input.case_code || `SGM-${Math.floor(2000 + Math.random() * 7999)}`,
        event_id: events[0]?.id || '11111111-1111-1111-1111-111111112027',
        pilgrim_id: input.pilgrim_id,
        family_id: input.family_id,
        helpdesk_id: input.helpdesk_id || user?.assigned_helpdesk_id || helpdesks[0]?.id,
        pole_id: input.pole_id,
        reported_by_user_id: user?.id,
        status: 'missing',
        priority: input.elderly_medical_flag ? 'critical' : input.priority || 'high',
        escalation_tier: 'local_desk',
        approx_age: input.approx_age,
        age_group: input.age_group || 'child',
        gender: input.gender || 'unspecified',
        clothing_text: input.clothing_text || '',
        clothing_colors: input.clothing_colors || [],
        clothing_normalized: input.clothing_normalized || '',
        identifying_marks: input.identifying_marks || '',
        preferred_language: input.preferred_language || language,
        description: input.description || '',
        last_seen_at: input.last_seen_at || nowIso,
        last_seen_lat: input.last_seen_lat ?? 17.0005,
        last_seen_lng: input.last_seen_lng ?? 81.7704,
        last_seen_label: input.last_seen_label || helpdesks[0]?.name || 'Help Point A',
        elderly_medical_flag: Boolean(input.elderly_medical_flag),
        idempotency_key,
        device_id: input.device_id || getDeviceId(),
        version: 1,
        conflict_flag: false,
        created_at: nowIso,
        updated_at: nowIso,
      };

      await offlineDb.missing_reports.put(report);
      const updateEntry: CaseUpdate = {
        id: crypto.randomUUID(),
        missing_report_id: report.id,
        helpdesk_id: report.helpdesk_id,
        actor_id: user?.id,
        actor_name: user?.full_name || 'Guardian',
        actor_role: user?.role || 'pilgrim',
        event_type: 'missing_reported',
        summary: `Missing case ${report.case_code} logged${isOffline ? ' (OFFLINE)' : ''} at ${report.last_seen_label}.`,
        device_id: report.device_id,
        idempotency_key: crypto.randomUUID(),
        created_at: nowIso,
      };
      await offlineDb.case_updates.put(updateEntry);

      if (isOffline) {
        await queueOutboxMutation({
          idempotency_key,
          device_id: report.device_id,
          helpdesk_id: report.helpdesk_id,
          entity_type: 'missing_reports',
          entity_id: report.id,
          operation: 'upsert',
          payload: report as unknown as Record<string, unknown>,
          client_timestamp: nowIso,
        });
        await queueOutboxMutation({
          idempotency_key: updateEntry.idempotency_key,
          device_id: report.device_id,
          helpdesk_id: report.helpdesk_id,
          entity_type: 'case_updates',
          entity_id: updateEntry.id,
          operation: 'upsert',
          payload: updateEntry as unknown as Record<string, unknown>,
          client_timestamp: nowIso,
        });
        addToast(`Saved missing report ${report.case_code} OFFLINE in outbox`, 'warning');
      } else if (user) {
        const res = await hubFetch<{ report: MissingReport }>(
          '/api/missing-reports',
          { method: 'POST', body: JSON.stringify(report) },
          user.id
        );
        await offlineDb.missing_reports.put(res.report);
        addToast(`Missing case ${res.report.case_code} created & nearby help desks alerted`, 'success');
        return res.report;
      }
      return report;
    },
    [events, helpdesks, user, language, isOffline, addToast]
  );

  const createFoundReport = useCallback(
    async (input: Partial<FoundReport>): Promise<FoundReport> => {
      const nowIso = new Date().toISOString();
      const id = input.id || `found-${crypto.randomUUID().slice(0, 8)}`;
      const idempotency_key = input.idempotency_key || crypto.randomUUID();
      const report: FoundReport = {
        id,
        report_code: input.report_code || `FND-${Math.floor(3000 + Math.random() * 6999)}`,
        event_id: events[0]?.id || '11111111-1111-1111-1111-111111112027',
        wristband_id: input.wristband_id,
        scanned_token: input.scanned_token,
        short_code_entered: input.short_code_entered,
        pilgrim_id: input.pilgrim_id,
        helpdesk_id: input.helpdesk_id || user?.assigned_helpdesk_id || helpdesks[1]?.id,
        pole_id: input.pole_id,
        reported_by_user_id: user?.id,
        status: 'found',
        condition: input.condition || 'calm',
        approx_age: input.approx_age,
        age_group: input.age_group || 'child',
        gender: input.gender || 'unspecified',
        clothing_text: input.clothing_text || '',
        clothing_colors: input.clothing_colors || [],
        clothing_normalized: input.clothing_normalized || '',
        spoken_language: input.spoken_language || language,
        description: input.description || '',
        pictogram_responses: input.pictogram_responses || [],
        found_at: input.found_at || nowIso,
        found_lat: input.found_lat ?? 17.0082,
        found_lng: input.found_lng ?? 81.7685,
        found_label: input.found_label || helpdesks[1]?.name || 'Help Point B',
        idempotency_key,
        device_id: input.device_id || getDeviceId(),
        version: 1,
        conflict_flag: false,
        created_at: nowIso,
        updated_at: nowIso,
      };

      await offlineDb.found_reports.put(report);

      if (isOffline) {
        await queueOutboxMutation({
          idempotency_key,
          device_id: report.device_id,
          helpdesk_id: report.helpdesk_id,
          entity_type: 'found_reports',
          entity_id: report.id,
          operation: 'upsert',
          payload: report as unknown as Record<string, unknown>,
          client_timestamp: nowIso,
        });
        addToast(`Saved found report ${report.report_code} OFFLINE in outbox`, 'warning');
      } else if (user) {
        const res = await hubFetch<{ report: FoundReport }>(
          '/api/found-reports',
          { method: 'POST', body: JSON.stringify(report) },
          user.id
        );
        await offlineDb.found_reports.put(res.report);
        addToast(`Found report ${res.report.report_code} logged`, 'success');
        return res.report;
      }
      return report;
    },
    [events, helpdesks, user, language, isOffline, addToast]
  );

  return (
    <SangamContext.Provider
      value={{
        user,
        demoUsers,
        loading,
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
        toasts,
        addToast,
        signInAs,
        signOut,
        refreshData,
        syncNow,
        recomputeMatches,
        events,
        helpdesks,
        poles,
        volunteers,
        families,
        pilgrims,
        wristbands,
        missingReports,
        foundReports,
        potentialMatches,
        reunifications,
        caseUpdates,
        auditLogs,
        announcements,
        notifications,
        lostItems,
        outbox,
        offlineFaqs,
        facilities,
        familyQrTokens,
        qrScanHistory,
        followupSchedules,
        caseQrVerifications,
        crowdCells,
        crowdZoneStats,
        translationReviews,
        activePoleCode,
        setActivePoleCode,
        helpdeskCrowdStatus,
        publicStats,
        createMissingReport,
        createFoundReport,
      }}
    >
      {children}
    </SangamContext.Provider>
  );
}

export function useSangam() {
  const ctx = useContext(SangamContext);
  if (!ctx) throw new Error('useSangam must be used inside SangamProvider');
  return ctx;
}
