import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Camera, CheckCircle2, Clock, Send, WifiOff } from 'lucide-react';
import { useSangam } from '@/context/SangamContext';
import { Button, Card, Input, Select } from '@/components/ui/Primitives';
import { fetchIntelBootstrap, reportIncidentOfflineOrOnline, updateIncidentStatus } from '@/lib/intel/client';
import type { Incident, IncidentCategory } from '@/types/intel';

export function FieldIncidentPanel() {
  const { user, helpdesks, isOffline, addToast } = useSangam();
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [category, setCategory] = useState<IncidentCategory>('medical');
  const [severity, setSeverity] = useState<'low' | 'medium' | 'high' | 'critical'>('high');
  const [locationLabel, setLocationLabel] = useState(helpdesks[0]?.name || 'Help Point A');
  const [description, setDescription] = useState('');
  const [evidenceDataUrl, setEvidenceDataUrl] = useState<string | undefined>();

  const loadIncidents = useCallback(async () => {
    const res = await fetchIntelBootstrap(user?.id, isOffline);
    setIncidents(res.incidents || []);
  }, [user?.id, isOffline]);

  useEffect(() => {
    loadIncidents();
  }, [loadIncidents]);

  const handleEvidenceFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setEvidenceDataUrl(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) return;
    const res = await reportIncidentOfflineOrOnline(
      {
        category,
        severity,
        location_label: locationLabel,
        description,
        evidence_url: evidenceDataUrl,
      },
      user?.id,
      isOffline
    );
    setDescription('');
    setEvidenceDataUrl(undefined);
    addToast(
      res.queuedOffline
        ? `Incident ${res.incident.code} saved OFFLINE to Dexie outbox.`
        : `Incident ${res.incident.code} submitted to Control Room.`,
      res.queuedOffline ? 'warning' : 'success'
    );
    await loadIncidents();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <Card className="lg:col-span-5 space-y-3 border-orange-200">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-orange-600" /> Field Incident Report (Works Offline)
          </h3>
          {isOffline && (
            <span className="px-2 py-0.5 rounded-full bg-amber-200 text-amber-950 text-[10px] font-bold inline-flex items-center gap-1">
              <WifiOff className="w-3 h-3" /> OFFLINE OUTBOX
            </span>
          )}
        </div>
        <form onSubmit={handleSubmit} className="space-y-2.5 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <Select value={category} onChange={(e) => setCategory(e.target.value as IncidentCategory)} className="text-xs py-2">
              <option value="medical">Medical</option>
              <option value="crowd_surge">Crowd Surge</option>
              <option value="water_rescue">Water Rescue</option>
              <option value="fire_hazard">Fire Hazard</option>
              <option value="traffic_blockage">Traffic Blockage</option>
              <option value="sanitation_infrastructure">Sanitation / Infra</option>
              <option value="security">Security</option>
            </Select>
            <Select value={severity} onChange={(e) => setSeverity(e.target.value as 'low' | 'medium' | 'high' | 'critical')} className="text-xs py-2">
              <option value="critical">CRITICAL</option>
              <option value="high">HIGH</option>
              <option value="medium">MEDIUM</option>
              <option value="low">LOW</option>
            </Select>
          </div>
          <Input value={locationLabel} onChange={(e) => setLocationLabel(e.target.value)} placeholder="Location / Ghat Pole" />
          <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Incident details..." required />
          <label className="flex items-center gap-2 p-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 cursor-pointer">
            <Camera className="w-4 h-4 text-teal-700" />
            <span>{evidenceDataUrl ? 'Evidence photo attached' : 'Attach evidence photo (optional)'}</span>
            <input type="file" accept="image/*" onChange={handleEvidenceFile} className="hidden" />
          </label>
          <Button type="submit" variant="secondary" className="w-full">
            <Send className="w-3.5 h-3.5" /> Submit Field Incident
          </Button>
        </form>
      </Card>

      <Card className="lg:col-span-7 space-y-2.5 max-h-[430px] overflow-y-auto">
        <div className="text-xs font-bold text-slate-700">Active Field Assignments & Incidents</div>
        {incidents.slice(0, 12).map((inc) => (
          <div key={inc.id} className="p-3 rounded-xl border border-slate-200 bg-white space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-900">{inc.code} • {inc.category.replace('_', ' ').toUpperCase()}</span>
              <span className="px-2 py-0.5 rounded-full bg-teal-100 text-teal-900 font-bold uppercase text-[10px]">{inc.status}</span>
            </div>
            <div className="text-slate-700">{inc.description}</div>
            {user && !isOffline && inc.status !== 'resolved' && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {(['acknowledged', 'en_route', 'on_scene', 'resolved'] as const).map((st) => (
                  <Button
                    key={st}
                    size="sm"
                    variant={st === 'resolved' ? 'primary' : 'outline'}
                    onClick={async () => {
                      await updateIncidentStatus(inc.id, st, `Field update by ${user.full_name}`, user.id);
                      addToast(`Incident ${inc.code} updated to ${st.toUpperCase()}`, 'success');
                      await loadIncidents();
                    }}
                  >
                    {st === 'resolved' ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                    {st.replace('_', ' ').toUpperCase()}
                  </Button>
                ))}
              </div>
            )}
          </div>
        ))}
      </Card>
    </div>
  );
}
