import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import i18n from '@/i18n';
import { RegistrationPortal } from '@/portals/RegistrationPortal';
import { GpsConsentBeacon } from '@/components/addons/GpsConsentBeacon';
import { TranslationReviewPanel } from '@/components/addons/TranslationReviewPanel';

vi.mock('@/context/SangamContext', () => ({
  useSangam: () => ({
    user: { id: 'user-helpdesk-01', email: 'hd@pushkaralu.in', full_name: 'Help Desk', role: 'helpdesk', preferred_language: 'en' },
    demoUsers: [],
    loading: false,
    isOffline: false,
    simulatedOffline: false,
    setSimulatedOffline: vi.fn(),
    language: 'en',
    setLanguage: (lang: string) => i18n.changeLanguage(lang),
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
    events: [{ id: 'ev-1', name: 'Godavari Pushkaralu 2027', safe_meeting_points: [{ id: 's1', name: 'Pushkar Ghat' }], auto_expiry_at: '2027-08-05T23:59:59Z' }],
    helpdesks: [],
    poles: [],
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
    familyQrTokens: [],
    qrScanHistory: [],
    followupSchedules: [],
    caseQrVerifications: [],
    crowdCells: [],
    crowdZoneStats: [],
    translationReviews: [],
    activePoleCode: '',
    setActivePoleCode: vi.fn(),
    publicStats: { registered_count: 10, active_cases_count: 1, reunited_count: 1 },
    createMissingReport: vi.fn(),
    createFoundReport: vi.fn(),
  }),
}));

describe('SANGAM Add-On Pack UI Rendering & State Preservation', () => {
  it('preserves entered form data across live i18n language switches', async () => {
    render(<RegistrationPortal />);
    const leaderInput = screen.getByPlaceholderText(/Srinivas Rao/i) as HTMLInputElement;
    fireEvent.change(leaderInput, { target: { value: 'Rama Krishna' } });
    expect(leaderInput.value).toBe('Rama Krishna');

    // Switch language dynamically to Telugu & Odia -> React state remains intact!
    await act(async () => {
      await i18n.changeLanguage('te');
    });
    expect((screen.getByPlaceholderText(/Srinivas Rao/i) as HTMLInputElement).value).toBe('Rama Krishna');
    await act(async () => {
      await i18n.changeLanguage('or');
    });
    expect((screen.getByPlaceholderText(/Srinivas Rao/i) as HTMLInputElement).value).toBe('Rama Krishna');
    await act(async () => {
      await i18n.changeLanguage('en');
    });
  });

  it('renders GpsConsentBeacon with explicit Sharing ON / 1-tap Withdraw toggle', () => {
    render(<GpsConsentBeacon familyId="fam-1" userId="u-1" isOffline={false} addToast={vi.fn()} />);
    const consentBtn = screen.getByText(/Consent & Enable Sharing/i);
    fireEvent.click(consentBtn);
    expect(screen.getByText(/SHARING ON/i)).toBeInTheDocument();
    const withdrawBtn = screen.getByText(/Withdraw Sharing/i);
    fireEvent.click(withdrawBtn);
    expect(screen.getByText(/Consent & Enable Sharing/i)).toBeInTheDocument();
  });

  it('renders TranslationReviewPanel with needs_review status cleanly without falsely claiming reviewed', () => {
    render(
      <TranslationReviewPanel
        user={{ id: 'admin-1', email: 'a@b.c', full_name: 'Admin', role: 'admin', preferred_language: 'en' }}
        reviews={[
          { namespace: 'familyQr', key: 'regSuccess', lang: 'te', english: 'Family registration successful', value: 'కుటుంబ నమోదు విజయవంతమైంది', status: 'needs_review' },
        ]}
        onUpdated={async () => {}}
        addToast={vi.fn()}
      />
    );
    expect(screen.getAllByText(/needs_review/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Family registration successful')).toBeInTheDocument();
  });
});
