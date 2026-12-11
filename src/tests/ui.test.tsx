import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import '@/i18n';
import { AssistantPanel } from '@/components/assistant/AssistantPanel';
import { ChannelSimulators } from '@/components/assistant/ChannelSimulators';
import { VoiceRegistrationWizard } from '@/components/assistant/VoiceRegistrationWizard';
import { detectVoiceQuickAction, extractSpokenPhoneDigits } from '@/lib/assistant/voiceActions';
import { LandingPortal } from '@/portals/LandingPortal';
import { IncidentManager } from '@/components/intel/IncidentManager';
import { AlertCenter } from '@/components/intel/AlertCenter';
import { TrafficManager } from '@/components/intel/TrafficManager';
import { SourceBadge } from '@/components/intel/UnifiedEventMap';

vi.mock('@/context/SangamContext', () => ({
  useSangam: () => ({
    user: { id: 'user-admin-01', email: 'admin@pushkaralu.in', full_name: 'Admin', role: 'admin', preferred_language: 'en' },
    demoUsers: [],
    loading: false,
    isOffline: false,
    simulatedOffline: false,
    setSimulatedOffline: vi.fn(),
    language: 'en',
    setLanguage: vi.fn(),
    largeTouch: false,
    setLargeTouch: vi.fn(),
    highContrast: false,
    setHighContrast: vi.fn(),
    kioskMode: false,
    setKioskMode: vi.fn(),
    toasts: [],
    addToast: vi.fn(),
    signInAs: vi.fn(),
    signOut: vi.fn(),
    refreshData: vi.fn(),
    syncNow: vi.fn(),
    recomputeMatches: vi.fn(),
    events: [{ id: '11111111-1111-1111-1111-111111112027', name: 'Godavari Pushkaralu 2027', name_te: 'గోదావరి పుష్కరాలు 2027', name_hi: 'गोदावरी पुष्करालु 2027', location_name: 'Rajahmundry', emergency_contacts: [{ label: 'Emergency', phone: '112' }] }],
    helpdesks: [],
    poles: [{ id: 'pole-12', event_id: '11111111-1111-1111-1111-111111112027', pole_code: 'POLE-12', label: 'Ghat Pole #12 - Kotilingala Ghat', label_te: '', label_hi: '', sector: 'Sector 3', lat: 17.0, lng: 81.77, nearest_helpdesk_id: 'hp-b' }],
    volunteers: [],
    families: [],
    pilgrims: [],
    wristbands: [],
    missingReports: [],
    foundReports: [],
    potentialMatches: [],
    reunifications: [],
    caseUpdates: [],
    auditLogs: [],
    announcements: [],
    notifications: [],
    lostItems: [],
    outbox: [],
    offlineFaqs: [],
    facilities: [],
    activePoleCode: 'POLE-12',
    setActivePoleCode: vi.fn(),
    publicStats: { registered_count: 200, active_cases_count: 2, reunited_count: 1 },
    createMissingReport: vi.fn(),
    createFoundReport: vi.fn(),
  }),
}));

describe('SANGAM Assistant UI Component Rendering', () => {
  it('renders AssistantPanel with 5 native-script language buttons, pole location, mic CTA, icon quick-questions, and Talk to a Person', () => {
    render(<AssistantPanel onNavigate={() => {}} />);

    expect(screen.getByText('తెలుగు')).toBeInTheDocument();
    expect(screen.getByText('हिन्दी')).toBeInTheDocument();
    expect(screen.getByText('ଓଡ଼ିଆ')).toBeInTheDocument();
    expect(screen.getByText('தமிழ்')).toBeInTheDocument();
    expect(screen.getByText('English')).toBeInTheDocument();
    expect(screen.getAllByText(/POLE-12/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Talk to SANGAMA/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Talk to a Person/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Drinking Water/i)).toBeInTheDocument();
    expect(screen.getByText(/Medical Camp/i)).toBeInTheDocument();
    expect(screen.getByText(/Ghat Timings/i)).toBeInTheDocument();
    expect(screen.getByText(/Call Police \(100\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Call Ambulance \(108\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Child Help \(1098\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Voice Registration/i)).toBeInTheDocument();
  });

  it('recognizes voice quick commands (police, ambulance, registration) and runs step-by-step registration wizard', () => {
    expect(detectVoiceQuickAction('Please call police now')).toBe('call_police');
    expect(detectVoiceQuickAction('అంబులెన్స్ కావాలి')).toBe('call_ambulance');
    expect(detectVoiceQuickAction('Register my family')).toBe('register_family');
    expect(extractSpokenPhoneDigits('eight six eight eight six six two three two zero')).toBe('8688662320');

    const onApply = vi.fn();
    render(<VoiceRegistrationWizard lang="en" onApplyDraft={onApply} />);
    fireEvent.click(screen.getByText(/Try Sample/i));
    fireEvent.click(screen.getByText(/Fill Registration Form/i));
    expect(onApply).toHaveBeenCalledTimes(1);
    const draft = onApply.mock.calls[0][0];
    expect(draft.leaderName).toBe('Ramulu');
    expect(draft.members.length).toBe(3);
  });

  it('renders clearly labelled WhatsApp and Phone Call Simulators', () => {
    render(<ChannelSimulators defaultLang="hi" />);
    expect(screen.getAllByText(/WHATSAPP SIMULATOR/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/CALL SIMULATOR/i).length).toBeGreaterThanOrEqual(1);
  });

  it('renders existing LandingPortal without breaking existing portals', () => {
    render(<LandingPortal onNavigate={() => {}} onRunScenario={() => {}} />);
    expect(screen.getAllByText(/Registration Desk/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Volunteer & Help Desk/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Police & Admin Command/i).length).toBeGreaterThanOrEqual(1);
  });

  it('renders Event Intelligence IncidentManager, AlertCenter, TrafficManager & SourceBadge', () => {
    render(
      <div>
        <SourceBadge kind="simulated" />
        <IncidentManager incidents={[]} assignments={[]} updates={[]} onRefresh={async () => {}} />
        <AlertCenter alerts={[]} deliveries={[]} onRefresh={async () => {}} />
        <TrafficManager roads={[]} trafficEvents={[]} onRefresh={async () => {}} />
      </div>
    );
    expect(screen.getAllByText(/simulated/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Report New Incident/i)).toBeInTheDocument();
    expect(screen.getByText(/Broadcast Targeted Alert/i)).toBeInTheDocument();
    expect(screen.getByText(/Traffic Corridors & Diversion Confirmation/i)).toBeInTheDocument();
  });
});
