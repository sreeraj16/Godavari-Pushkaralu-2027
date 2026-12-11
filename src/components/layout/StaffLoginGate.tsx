import React, { useState } from 'react';
import { ArrowLeft, KeyRound, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import { useSangam } from '@/context/SangamContext';
import { Button, Card, Input } from '@/components/ui/Primitives';

const STAFF_DEMO_PASSCODE = '2027';

const STAFF_WORKSPACE_DESC: Record<string, string> = {
  volunteer: 'Field Booth Intake & QR Scan',
  helpdesk: 'Senior Handover & Match Desk',
  police: 'Police Command & Security Audit',
  control_room: 'Live Crowd Map & Incident Ops',
  medical_team: 'Medical Triage & Ambulance Dispatch',
  traffic_officer: 'Traffic Corridors & Diversions',
  admin: 'Collectorate Governance & AI KB',
  event_admin: 'Event Executive Analytics & Setup',
};

export function StaffLoginGate({
  targetLabel = 'Staff & Command Center',
  onAuthenticated,
  onBackPublic,
}: {
  targetLabel?: string;
  onAuthenticated: (role: string) => void;
  onBackPublic: () => void;
}) {
  const { demoUsers, signInAs, addToast } = useSangam();
  const staffAccounts = demoUsers.filter((u) => u.role !== 'pilgrim');
  const [selectedUserId, setSelectedUserId] = useState<string>(staffAccounts[0]?.id || 'user-helpdesk-01');
  const [passcode, setPasscode] = useState(STAFF_DEMO_PASSCODE);
  const [busy, setBusy] = useState(false);

  const selectedAccount = staffAccounts.find((u) => u.id === selectedUserId) || staffAccounts[0];

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passcode.trim() !== STAFF_DEMO_PASSCODE) {
      addToast('Invalid staff passcode. Use 2027 for authorized demo access.', 'error');
      return;
    }
    if (!selectedAccount) return;
    setBusy(true);
    try {
      await signInAs(selectedAccount.id);
      addToast(`Authenticated as ${selectedAccount.full_name}`, 'success');
      onAuthenticated(selectedAccount.role);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto py-6">
      <Card className="border-2 border-teal-700/80 shadow-xl space-y-5 p-6">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-teal-900 text-white flex items-center justify-center shrink-0 shadow">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-orange-700">
                Restricted Operational Gate (/staff &amp; /admin)
              </div>
              <h1 className="font-heading text-xl font-extrabold text-slate-900">
                {targetLabel} Login
              </h1>
              <p className="text-xs text-slate-600 mt-0.5">
                Public pilgrim views are isolated from Help Desk, Police Command, and Control Room dashboards.
              </p>
            </div>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={onBackPublic} className="min-h-[44px]">
            <ArrowLeft className="w-4 h-4" />
            Public Home
          </Button>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wide text-slate-700">
              1. Select Authorized Staff / Officer Account
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-1">
              {staffAccounts.map((u) => {
                const active = (selectedAccount?.id || selectedUserId) === u.id;
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setSelectedUserId(u.id)}
                    className={`min-h-[64px] p-3 rounded-xl border text-left transition cursor-pointer flex items-start justify-between gap-2 ${
                      active
                        ? 'border-teal-700 bg-teal-50 ring-2 ring-teal-500/20'
                        : 'border-slate-200 bg-slate-50/70 hover:border-teal-400'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-full bg-teal-900 text-white text-[10px] font-extrabold uppercase">
                          {u.role.replace('_', ' ')}
                        </span>
                        {u.badge_id && <span className="text-[10px] font-mono text-slate-500">{u.badge_id}</span>}
                      </div>
                      <div className="font-bold text-xs sm:text-sm text-slate-900 truncate">{u.full_name}</div>
                      <div className="text-[11px] font-semibold text-teal-800 truncate">
                        {STAFF_WORKSPACE_DESC[u.role] || 'Operational Workspace'}
                      </div>
                    </div>
                    {active && <UserCheck className="w-4 h-4 text-teal-700 shrink-0 mt-1" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-slate-700 mb-1">
                2. Staff Gate Passcode
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  type="password"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter staff passcode"
                  className="pl-9 min-h-[48px]"
                  required
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Demo evaluator passcode: <strong className="font-mono text-slate-800">2027</strong>
              </p>
            </div>

            <Button type="submit" variant="primary" size="lg" disabled={busy} className="w-full min-h-[48px]">
              <ShieldCheck className="w-5 h-5" />
              {busy ? 'Authenticating...' : 'Sign In to Command Gate'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
