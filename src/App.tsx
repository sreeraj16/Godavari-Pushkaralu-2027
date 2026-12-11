import React, { Suspense, lazy, useEffect, useState } from 'react';
import { SangamProvider, useSangam } from '@/context/SangamContext';
import { AppShell, type PortalTab } from '@/components/layout/AppShell';
import { StaffLoginGate } from '@/components/layout/StaffLoginGate';
import { LandingPortal } from '@/portals/LandingPortal';
import { RegistrationPortal, type VoiceFamilyDraft } from '@/portals/RegistrationPortal';
import { PilgrimPortal } from '@/portals/PilgrimPortal';
import { VolunteerHelpdeskPortal } from '@/portals/VolunteerHelpdeskPortal';
import { PoliceAdminPortal } from '@/portals/PoliceAdminPortal';
import { ScenarioRunnerModal, type ScenarioStepState } from '@/components/scenario/ScenarioRunner';
import { ASSISTANT_ENABLED } from '@/lib/assistant/config';
import { INTEL_ENABLED } from '@/lib/intel/config';

const AssistantPanel = lazy(() =>
  import('@/components/assistant/AssistantPanel').then((m) => ({ default: m.AssistantPanel }))
);
const FacilityFinder = lazy(() =>
  import('@/components/assistant/FacilityFinder').then((m) => ({ default: m.FacilityFinder }))
);
const ControlRoomDashboard = lazy(() =>
  import('@/components/intel/ControlRoomDashboard').then((m) => ({ default: m.ControlRoomDashboard }))
);
const QuickVoiceOverlay = lazy(() =>
  import('@/components/assistant/QuickVoiceOverlay').then((m) => ({ default: m.QuickVoiceOverlay }))
);
import { SkeletonCard } from '@/components/ui/Primitives';
import { flushOutbox, hubFetch, queueOutboxMutation } from '@/lib/backend/client';
import { verifyBandSignatureOffline } from '@/lib/crypto/ed25519';
import { offlineDb } from '@/lib/db/dexie';
import { computeMatchCandidates } from '@/lib/matching/matcher';
import type { Family, FoundReport, MissingReport, Pilgrim, Reunification, Wristband } from '@/types/sangam';

const INITIAL_STEPS: ScenarioStepState[] = [
  { step: 1, title: 'Family of 4 registers & receives Ed25519-signed wristbands', network: 'ONLINE', status: 'pending' },
  { step: 2, title: 'Child lost — Help Point A logs Missing Report while OFFLINE', network: 'OFFLINE', status: 'pending' },
  { step: 3, title: 'Volunteer at Help Point B scans band & saves Found Report OFFLINE', network: 'OFFLINE', status: 'pending' },
  { step: 4, title: 'Connectivity returns — both outboxes sync cleanly', network: 'ONLINE', status: 'pending' },
  { step: 5, title: 'Matching engine links records with explainable evidence', network: 'ONLINE', status: 'pending' },
  { step: 6, title: 'Help Desk Officer confirms match & alerts guardian', network: 'ONLINE', status: 'pending' },
  { step: 7, title: 'Guardian OTP verification + two-person staff approval', network: 'ONLINE', status: 'pending' },
  { step: 8, title: 'Receipt PDF ready & full Timeline/Audit Log recorded', network: 'ONLINE', status: 'pending' },
];

function SangamAppInner() {
  const {
    user,
    loading,
    helpdesks,
    signInAs,
    setSimulatedOffline,
    refreshData,
    addToast,
  } = useSangam();
  const [activeTab, setActiveTab] = useState<PortalTab>(() => {
    const p = typeof window !== 'undefined' ? window.location.pathname : '/';
    if (p.startsWith('/admin')) return 'command';
    if (p.startsWith('/staff')) return 'volunteer';
    return 'home';
  });
  const [staffMode, setStaffMode] = useState<boolean>(() => {
    const p = typeof window !== 'undefined' ? window.location.pathname : '/';
    return p.startsWith('/staff') || p.startsWith('/admin');
  });
  const [voicePrefillFamily, setVoicePrefillFamily] = useState<VoiceFamilyDraft | null>(null);
  const [assistantFocusHuman, setAssistantFocusHuman] = useState(false);
  const [openRegVoiceNonce, setOpenRegVoiceNonce] = useState(0);

  useEffect(() => {
    const onPopState = () => {
      const p = window.location.pathname;
      if (p.startsWith('/admin')) {
        setStaffMode(true);
        setActiveTab('command');
      } else if (p.startsWith('/staff')) {
        setStaffMode(true);
        setActiveTab('volunteer');
      } else {
        setStaffMode(false);
        setActiveTab('home');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const getDefaultTabForRole = (role: string): PortalTab => {
    if (role === 'pilgrim') return 'pilgrim';
    if (role === 'control_room' || role === 'medical_team' || role === 'traffic_officer') return 'intel';
    if (role === 'police' || role === 'admin' || role === 'event_admin') return 'command';
    return 'volunteer';
  };

  const openStaffPortal = (tab: PortalTab = 'volunteer') => {
    setStaffMode(true);
    setActiveTab(tab);
    const targetPath = tab === 'command' || tab === 'intel' ? '/admin' : '/staff';
    if (typeof window !== 'undefined' && window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  };

  const exitStaffMode = () => {
    setStaffMode(false);
    setActiveTab('home');
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
  };

  const isStaffAuthorized = Boolean(user && user.role !== 'pilgrim');
  const isOperationalTab = activeTab === 'volunteer' || activeTab === 'command' || activeTab === 'intel';
  const [scenarioOpen, setScenarioOpen] = useState(false);
  const [scenarioRunning, setScenarioRunning] = useState(false);
  const [scenarioSteps, setScenarioSteps] = useState<ScenarioStepState[]>(INITIAL_STEPS);
  const [completedCase, setCompletedCase] = useState<MissingReport | undefined>();
  const [completedReunification, setCompletedReunification] = useState<Reunification | undefined>();

  const updateStep = (stepNum: number, patch: Partial<ScenarioStepState>) => {
    setScenarioSteps((prev) => prev.map((s) => (s.step === stepNum ? { ...s, ...patch } : s)));
  };

  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

  const runDemoScenario = async () => {
    setScenarioSteps(INITIAL_STEPS);
    setCompletedCase(undefined);
    setCompletedReunification(undefined);
    setScenarioOpen(true);
    setScenarioRunning(true);

    try {
      // Ensure signed in as Help Desk Officer
      await signInAs('user-helpdesk-01');
      const officerId = 'user-helpdesk-01';

      // STEP 1: Register Family of 4 online
      updateStep(1, { status: 'running' });
      const regRes = await hubFetch<{ family: Family; pilgrims: Pilgrim[]; wristbands: Wristband[] }>(
        '/api/families/register',
        {
          method: 'POST',
          body: JSON.stringify({
            family: {
              leader_name: 'Venkata Narayana',
              guardian_phone: '+918688662320',
              emergency_contact: '+918688662320',
              preferred_language: 'te',
              safe_meeting_point: 'Pushkar Ghat Clock Tower Gate',
            },
            members: [
              { full_name: 'Venkata Narayana', age: 38, age_group: 'adult', gender: 'male', relationship: 'leader' },
              { full_name: 'Satyavati Narayana', age: 34, age_group: 'adult', gender: 'female', relationship: 'spouse' },
              { full_name: 'Teja Narayana', age: 6, age_group: 'child', gender: 'male', relationship: 'child' },
              { full_name: 'Annapurna Devi', age: 68, age_group: 'elderly', gender: 'female', relationship: 'elder' },
            ],
            consent: { accepted: true, share_photo: false, share_medical: true },
          }),
        },
        officerId
      );
      const child = regRes.pilgrims[2];
      const childBand = regRes.wristbands[2];
      await offlineDb.families.put(regRes.family);
      await offlineDb.pilgrims.bulkPut(regRes.pilgrims);
      await offlineDb.wristbands.bulkPut(regRes.wristbands);
      updateStep(1, {
        status: 'done',
        detail: `Issued ${regRes.family.family_code} • Child band ${childBand.short_code} signed with Ed25519.`,
      });
      await pause(400);

      // STEP 2: Help Point A goes OFFLINE and saves Missing Report locally
      setSimulatedOffline(true);
      updateStep(2, { status: 'running' });
      const hpA = helpdesks[0]?.id || '22222222-0001-0001-0001-000000000001';
      const hpB = helpdesks[1]?.id || '22222222-0001-0001-0001-000000000002';
      const missId = `miss-scn-${crypto.randomUUID().slice(0, 6)}`;
      const missCode = `SGM-${Math.floor(5000 + Math.random() * 4000)}`;
      const nowIso = new Date().toISOString();
      const missingReport: MissingReport = {
        id: missId,
        case_code: missCode,
        event_id: childBand.event_id,
        pilgrim_id: child.id,
        family_id: regRes.family.id,
        helpdesk_id: hpA,
        reported_by_user_id: officerId,
        status: 'missing',
        priority: 'high',
        escalation_tier: 'local_desk',
        approx_age: 6,
        age_group: 'child',
        gender: 'male',
        clothing_text: 'Saffron kurta and white shorts',
        clothing_colors: ['saffron', 'white'],
        clothing_normalized: 'saffron kurta white shorts',
        preferred_language: 'te',
        description: 'Separated near Pushkar Ghat steps.',
        last_seen_at: nowIso,
        last_seen_lat: 17.0005,
        last_seen_lng: 81.7704,
        last_seen_label: 'Help Point A - Pushkar Ghat Main',
        elderly_medical_flag: false,
        idempotency_key: crypto.randomUUID(),
        device_id: 'desk-hp-a-offline',
        version: 1,
        conflict_flag: false,
        created_at: nowIso,
        updated_at: nowIso,
      };
      await offlineDb.missing_reports.put(missingReport);
      await queueOutboxMutation({
        idempotency_key: missingReport.idempotency_key,
        device_id: 'desk-hp-a-offline',
        helpdesk_id: hpA,
        entity_type: 'missing_reports',
        entity_id: missingReport.id,
        operation: 'upsert',
        payload: missingReport as unknown as Record<string, unknown>,
        client_timestamp: nowIso,
      });
      updateStep(2, {
        status: 'done',
        detail: `Case ${missCode} saved locally in Dexie outbox while Help Point A is OFFLINE.`,
      });
      await pause(500);

      // STEP 3: Volunteer at Help Point B OFFLINE verifies Ed25519 signature & logs Found Report
      updateStep(3, { status: 'running' });
      const pubKey = localStorage.getItem('sangam_public_key') || undefined;
      const sigOk = await verifyBandSignatureOffline(childBand.token, childBand.event_id, childBand.signature, pubKey);
      const foundId = `found-scn-${crypto.randomUUID().slice(0, 6)}`;
      const foundReport: FoundReport = {
        id: foundId,
        report_code: `FND-${Math.floor(6000 + Math.random() * 3000)}`,
        event_id: childBand.event_id,
        wristband_id: childBand.id,
        scanned_token: childBand.token,
        short_code_entered: childBand.short_code,
        pilgrim_id: child.id,
        helpdesk_id: hpB,
        status: 'found',
        condition: 'calm',
        approx_age: 6,
        age_group: 'child',
        gender: 'male',
        clothing_text: 'Kesariya kurta aur safed nikkar',
        clothing_colors: ['saffron', 'white'],
        clothing_normalized: 'saffron kurta white shorts',
        spoken_language: 'te',
        description: `Band ${childBand.short_code} verified offline (Ed25519=${sigOk}).`,
        found_at: new Date().toISOString(),
        found_lat: 17.0082,
        found_lng: 81.7685,
        found_label: 'Help Point B - Kotilingala Ghat',
        idempotency_key: crypto.randomUUID(),
        device_id: 'desk-hp-b-offline',
        version: 1,
        conflict_flag: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      await offlineDb.found_reports.put(foundReport);
      await queueOutboxMutation({
        idempotency_key: foundReport.idempotency_key,
        device_id: 'desk-hp-b-offline',
        helpdesk_id: hpB,
        entity_type: 'found_reports',
        entity_id: foundReport.id,
        operation: 'upsert',
        payload: foundReport as unknown as Record<string, unknown>,
        client_timestamp: foundReport.found_at,
      });
      updateStep(3, {
        status: 'done',
        detail: `Offline Ed25519 check: ${sigOk ? 'VALID' : 'FAILED'}. Found report ${foundReport.report_code} queued in outbox.`,
      });
      await pause(500);

      // STEP 4: Connectivity returns -> flush outbox
      setSimulatedOffline(false);
      updateStep(4, { status: 'running' });
      const syncRes = await flushOutbox(
        { id: officerId, email: '', full_name: 'Ramesh Babu', role: 'helpdesk', assigned_helpdesk_id: hpA, preferred_language: 'te' },
        false
      );
      updateStep(4, {
        status: 'done',
        detail: `Flushed ${syncRes.syncedCount} offline records via idempotent batch sync.`,
      });
      await pause(400);

      // STEP 5: Matching engine links records with explained evidence
      updateStep(5, { status: 'running' });
      const candidates = computeMatchCandidates([missingReport], [foundReport], new Map([[child.id, child]]));
      const exactMatch = candidates[0];
      await hubFetch('/api/matches/upsert', { method: 'POST', body: JSON.stringify({ matches: [exactMatch] }) }, officerId);
      updateStep(5, {
        status: 'done',
        detail: `Linked via ${exactMatch.match_kind} • Evidence: ${exactMatch.evidence.band_status}, ${exactMatch.evidence.location}.`,
      });
      await pause(400);

      // STEP 6: Officer confirms match -> Guardian alerted
      updateStep(6, { status: 'running' });
      await hubFetch(
        `/api/matches/${exactMatch.id}/review`,
        { method: 'POST', body: JSON.stringify({ decision: 'confirm', notes: 'Scenario runner officer confirmation' }) },
        officerId
      );
      updateStep(6, {
        status: 'done',
        detail: 'Officer confirmed match; Guardian notification sent in Telugu.',
      });
      await pause(400);

      // STEP 7: OTP + Two-Person Approval (Approver 1 = Help Desk, Approver 2 = Police)
      updateStep(7, { status: 'running' });
      const otpRes = await hubFetch<{ challenge_id: string; demo_hint_in_guardian_inbox: string }>(
        '/api/otp/create',
        {
          method: 'POST',
          body: JSON.stringify({
            pilgrim_id: child.id,
            family_id: regRes.family.id,
            missing_report_id: missingReport.id,
            purpose: 'handover',
          }),
        },
        officerId
      );
      await hubFetch(
        '/api/otp/verify',
        { method: 'POST', body: JSON.stringify({ challenge_id: otpRes.challenge_id, code: otpRes.demo_hint_in_guardian_inbox }) },
        officerId
      );
      await hubFetch(
        '/api/reunifications/approve',
        {
          method: 'POST',
          body: JSON.stringify({
            missing_report_id: missingReport.id,
            found_report_id: foundReport.id,
            pilgrim_id: child.id,
            family_id: regRes.family.id,
            helpdesk_id: hpA,
            handover_method: 'otp',
            otp_challenge_id: otpRes.challenge_id,
            approver_slot: 1,
          }),
        },
        officerId
      );
      const finalRes = await hubFetch<{ reunification: Reunification; missing_report: MissingReport }>(
        '/api/reunifications/approve',
        {
          method: 'POST',
          body: JSON.stringify({
            missing_report_id: missingReport.id,
            found_report_id: foundReport.id,
            pilgrim_id: child.id,
            family_id: regRes.family.id,
            helpdesk_id: hpA,
            handover_method: 'otp',
            otp_challenge_id: otpRes.challenge_id,
            approver_slot: 2,
            second_approver_user_id: 'user-police-01',
          }),
        },
        officerId
      );
      setCompletedCase(finalRes.missing_report);
      setCompletedReunification(finalRes.reunification);
      updateStep(7, {
        status: 'done',
        detail: `OTP ${otpRes.demo_hint_in_guardian_inbox} verified + Dual approval by Help Desk & Inspector Kavitha Sharma.`,
      });
      await pause(300);

      // STEP 8: Receipt PDF & Audit Timeline
      updateStep(8, { status: 'running' });
      await refreshData();
      updateStep(8, {
        status: 'done',
        detail: `Receipt ${finalRes.reunification.receipt_code} ready. Complete timeline & audit log persisted.`,
      });
      addToast('End-to-end reunification scenario completed!', 'success');
    } catch (err) {
      setSimulatedOffline(false);
      addToast(err instanceof Error ? err.message : 'Scenario failed', 'error');
    } finally {
      setScenarioRunning(false);
    }
  };

  return (
    <AppShell
      activeTab={activeTab}
      onTabChange={(tab) => {
        if (tab === 'volunteer' || tab === 'command' || tab === 'intel') {
          openStaffPortal(tab);
        } else {
          setActiveTab(tab);
        }
      }}
      staffMode={staffMode}
      onOpenStaffGate={() => openStaffPortal('volunteer')}
      onExitStaffMode={exitStaffMode}
      onRoleSwitched={(role) => {
        if (role === 'pilgrim') {
          exitStaffMode();
          setActiveTab('pilgrim');
        } else {
          const nextTab = getDefaultTabForRole(role);
          openStaffPortal(nextTab);
        }
      }}
    >
      {loading && activeTab !== 'home' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : (staffMode || isOperationalTab) && !isStaffAuthorized ? (
        <StaffLoginGate
          targetLabel={
            activeTab === 'command'
              ? 'Police & Admin Command'
              : activeTab === 'intel'
              ? 'Crowd & Safety Control Room'
              : 'Volunteer & Help Desk'
          }
          onAuthenticated={(role) => {
            openStaffPortal(getDefaultTabForRole(role));
          }}
          onBackPublic={exitStaffMode}
        />
      ) : activeTab === 'home' ? (
        <LandingPortal
          onNavigate={(tab) => {
            setAssistantFocusHuman(false);
            if (tab === 'volunteer' || tab === 'command' || tab === 'intel') {
              openStaffPortal(tab);
            } else {
              setActiveTab(tab);
            }
          }}
          onOpenStaffGate={() => openStaffPortal('volunteer')}
          onRunScenario={runDemoScenario}
          onContactHelpdesk={() => {
            setAssistantFocusHuman(true);
            setActiveTab('assistant');
          }}
        />
      ) : ASSISTANT_ENABLED && activeTab === 'assistant' ? (
        <Suspense fallback={<SkeletonCard />}>
          <AssistantPanel
            onNavigate={setActiveTab}
            initialFocusHuman={assistantFocusHuman}
            onVoiceRegisterPrefill={(draft) => {
              setVoicePrefillFamily(draft);
              setActiveTab('register');
            }}
          />
        </Suspense>
      ) : ASSISTANT_ENABLED && activeTab === 'facilities' ? (
        <Suspense fallback={<SkeletonCard />}>
          <FacilityFinder />
        </Suspense>
      ) : INTEL_ENABLED && activeTab === 'intel' ? (
        <Suspense fallback={<SkeletonCard />}>
          <ControlRoomDashboard />
        </Suspense>
      ) : activeTab === 'register' ? (
        <RegistrationPortal
          voicePrefill={voicePrefillFamily}
          onConsumedPrefill={() => setVoicePrefillFamily(null)}
          openVoiceNonce={openRegVoiceNonce}
        />
      ) : activeTab === 'pilgrim' ? (
        <PilgrimPortal onFindFacilities={() => setActiveTab('facilities')} />
      ) : activeTab === 'volunteer' ? (
        <VolunteerHelpdeskPortal />
      ) : (
        <PoliceAdminPortal onOpenControlRoom={INTEL_ENABLED ? () => openStaffPortal('intel') : undefined} />
      )}

      {ASSISTANT_ENABLED && !staffMode && !isOperationalTab && (
        <Suspense fallback={null}>
          <QuickVoiceOverlay
            onNavigate={(tab) => setActiveTab(tab)}
            onOpenVoiceRegistration={() => {
              setOpenRegVoiceNonce((n) => n + 1);
              setActiveTab('register');
            }}
          />
        </Suspense>
      )}

      <ScenarioRunnerModal
        open={scenarioOpen}
        steps={scenarioSteps}
        running={scenarioRunning}
        completedCase={completedCase}
        completedReunification={completedReunification}
        onClose={() => setScenarioOpen(false)}
      />
    </AppShell>
  );
}

export default function App() {
  return (
    <SangamProvider>
      <SangamAppInner />
    </SangamProvider>
  );
}
