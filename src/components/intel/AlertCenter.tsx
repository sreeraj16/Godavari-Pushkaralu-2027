import React, { useState } from 'react';
import { BellRing, CheckCircle2, Send, ShieldAlert } from 'lucide-react';
import { useSangam } from '@/context/SangamContext';
import { Button, Card, Input, Select, SimulatedBadge } from '@/components/ui/Primitives';
import { ackIntelAlert, createIntelAlertApi, escalateIntelAlert } from '@/lib/intel/client';
import type { AlertDelivery, IntelAlert } from '@/types/intel';
import type { UserRole } from '@/types/sangam';

export function AlertCenter({
  alerts,
  deliveries,
  onRefresh,
}: {
  alerts: IntelAlert[];
  deliveries: AlertDelivery[];
  onRefresh: () => Promise<void>;
}) {
  const { user, language, addToast } = useSangam();
  const [titleEn, setTitleEn] = useState('');
  const [bodyEn, setBodyEn] = useState('');
  const [severity, setSeverity] = useState<'info' | 'warning' | 'high' | 'critical'>('high');
  const [critical, setCritical] = useState(false);
  const [dedupeKey, setDedupeKey] = useState('');
  const [targetRole, setTargetRole] = useState<UserRole>('police');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !titleEn.trim()) return;
    const res = await createIntelAlertApi(
      {
        type: 'operational_alert',
        severity: critical ? 'critical' : severity,
        critical,
        dedupe_key: dedupeKey || undefined,
        title_i18n: { en: titleEn, te: titleEn, hi: titleEn },
        body_i18n: { en: bodyEn, te: bodyEn, hi: bodyEn },
        target_roles: ['control_room', targetRole],
        target_geom: { lat: 17.0007, lng: 81.7702, radius_m: 350, label: 'Pushkar Ghat' },
      },
      user.id
    );
    setTitleEn('');
    setBodyEn('');
    setDedupeKey('');
    addToast(
      res.deduplicated
        ? 'Duplicate non-critical alert suppressed (critical alerts are never suppressed).'
        : 'Alert created and queued for dashboard/push/SMS delivery!',
      res.deduplicated ? 'info' : 'success'
    );
    await onRefresh();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <Card className="lg:col-span-5 space-y-3 border-amber-200">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
            <BellRing className="w-4 h-4 text-orange-600" /> Broadcast Targeted Alert
          </h3>
          <SimulatedBadge label="SMS SIMULATED" />
        </div>
        <form onSubmit={handleCreate} className="space-y-2 text-xs">
          <Input value={titleEn} onChange={(e) => setTitleEn(e.target.value)} placeholder="Alert Title (zero PII)" required />
          <Input value={bodyEn} onChange={(e) => setBodyEn(e.target.value)} placeholder="Actionable instruction for responders" required />
          <div className="grid grid-cols-2 gap-2">
            <Select value={severity} onChange={(e) => setSeverity(e.target.value as 'info' | 'warning' | 'high' | 'critical')} className="text-xs py-2">
              <option value="info">Info</option>
              <option value="warning">Warning</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </Select>
            <Select value={targetRole} onChange={(e) => setTargetRole(e.target.value as UserRole)} className="text-xs py-2">
              <option value="police">Police</option>
              <option value="medical_team">Medical Team</option>
              <option value="traffic_officer">Traffic Officer</option>
              <option value="volunteer">Volunteers</option>
              <option value="helpdesk">Helpdesk</option>
              <option value="pilgrim">Public / Pilgrims (No PII)</option>
            </Select>
          </div>
          <Input value={dedupeKey} onChange={(e) => setDedupeKey(e.target.value)} placeholder="Optional dedupe key (ignored if critical)" />
          <label className="flex items-center gap-2 font-semibold text-red-900 cursor-pointer">
            <input type="checkbox" checked={critical} onChange={(e) => setCritical(e.target.checked)} />
            Critical Alert (never suppressed; bypasses dedupe)
          </label>
          <Button type="submit" variant="secondary" size="sm" className="w-full" disabled={!user}>
            <Send className="w-3.5 h-3.5" /> Dispatch Alert
          </Button>
        </form>
      </Card>

      <Card className="lg:col-span-7 space-y-2.5 max-h-[480px] overflow-y-auto">
        <div className="text-xs font-bold text-slate-700">Active & Historical Alerts ({alerts.length})</div>
        {alerts.map((al) => {
          const alDelivs = deliveries.filter((d) => d.alert_id === al.id);
          const title = al.title_i18n[language === 'te' ? 'te' : language === 'hi' ? 'hi' : 'en'] || al.title_i18n.en;
          const body = al.body_i18n[language === 'te' ? 'te' : language === 'hi' ? 'hi' : 'en'] || al.body_i18n.en;
          return (
            <div
              key={al.id}
              className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                al.critical ? 'border-red-400 bg-red-50/70' : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-900">{title}</span>
                <div className="flex items-center gap-1.5">
                  {al.critical && <span className="px-2 py-0.5 rounded bg-red-700 text-white text-[10px] font-bold">CRITICAL</span>}
                  <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-800 text-[10px] font-bold uppercase">{al.status}</span>
                </div>
              </div>
              <p className="text-slate-700">{body}</p>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500">
                <span>
                  Targets: {al.target_roles.join(', ')} • Deliveries: {alDelivs.length}
                </span>
                {user && al.status !== 'resolved' && (
                  <div className="flex gap-1.5">
                    {al.status === 'active' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          await ackIntelAlert(al.id, user.id);
                          await onRefresh();
                        }}
                      >
                        <CheckCircle2 className="w-3 h-3" /> Acknowledge
                      </Button>
                    )}
                    {!al.critical && (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={async () => {
                          await escalateIntelAlert(al.id, user.id);
                          await onRefresh();
                        }}
                      >
                        <ShieldAlert className="w-3 h-3" /> Escalate
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </Card>
    </div>
  );
}
