import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Languages,
  MessageSquare,
  PhoneCall,
  RefreshCw,
  Send,
  UserCheck,
} from 'lucide-react';
import { useSangam } from '@/context/SangamContext';
import { Button, Card, Input } from '@/components/ui/Primitives';
import {
  claimEscalation,
  fetchEscalations,
  replyEscalation,
  resolveEscalation,
} from '@/lib/assistant/client';
import { isSupabaseConfigured, supabase } from '@/lib/backend/client';
import type { AssistantEscalation, AssistantMessage } from '@/types/assistant';

type EscalationWithMessages = AssistantEscalation & { messages: AssistantMessage[] };

export function VolunteerEscalationQueue() {
  const { user, addToast, isOffline } = useSangam();
  const [items, setItems] = useState<EscalationWithMessages[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [replyText, setReplyText] = useState('');
  const [machineTranslate, setMachineTranslate] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'claimed' | 'resolved'>('all');

  const loadQueue = useCallback(async () => {
    if (!user || isOffline) return;
    try {
      const res = await fetchEscalations(user.id);
      setItems(res.escalations || []);
      if (!selectedId && res.escalations?.length > 0) {
        setSelectedId(res.escalations[0].id);
      }
    } catch {
      // ignore transient errors
    }
  }, [user, isOffline, selectedId]);

  useEffect(() => {
    loadQueue();
    const timer = setInterval(loadQueue, 3000);
    let channelSub: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    if (isSupabaseConfigured && supabase) {
      channelSub = supabase
        .channel('assistant-escalations-live')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'assistant_escalations' }, () => {
          loadQueue();
        })
        .subscribe();
    }
    return () => {
      clearInterval(timer);
      if (channelSub) channelSub.unsubscribe();
    };
  }, [loadQueue]);

  const selected = items.find((i) => i.id === selectedId) || items[0];
  const filtered = items.filter((i) => statusFilter === 'all' || i.status === statusFilter);

  const handleClaim = async (escId: string) => {
    if (!user) return;
    await claimEscalation(escId, user.id);
    addToast('Escalation claimed — user notified "A volunteer is helping you".', 'success');
    await loadQueue();
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selected || !replyText.trim()) return;
    await replyEscalation(selected.id, replyText, machineTranslate, user.id);
    setReplyText('');
    addToast('Reply delivered to pilgrim chat!', 'success');
    await loadQueue();
  };

  const handleResolve = async (escId: string) => {
    if (!user) return;
    await resolveEscalation(escId, user.id);
    addToast('Escalation marked resolved.', 'success');
    await loadQueue();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-heading font-bold text-base sm:text-lg text-teal-950 flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-orange-600" />
            Assistant Queries & Human Handover Queue
          </h2>
          <p className="text-xs text-slate-600">
            Pilgrim questions escalated from In-App, WhatsApp, or Phone Call channels. Missing-person drafts require human verification.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'open', 'claimed', 'resolved'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                statusFilter === st ? 'bg-teal-800 text-white border-teal-800' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              {st.toUpperCase()}
            </button>
          ))}
          <Button size="sm" variant="outline" onClick={loadQueue}>
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-5 space-y-2.5 max-h-[520px] overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="text-xs text-slate-500 py-8 text-center">No assistant escalations in this filter.</div>
          ) : (
            filtered.map((esc) => {
              const mins = Math.max(0, Math.floor((Date.now() - new Date(esc.created_at).getTime()) / 60000));
              const isGoldenUrgent = esc.reason === 'emergency' || esc.reason === 'missing_person';
              return (
                <div
                  key={esc.id}
                  onClick={() => setSelectedId(esc.id)}
                  className={`p-3 rounded-xl border text-xs space-y-1.5 cursor-pointer transition ${
                    selected?.id === esc.id
                      ? 'border-teal-700 bg-teal-50/70 shadow-sm'
                      : isGoldenUrgent
                      ? 'border-red-300 bg-red-50/40 hover:border-red-400'
                      : 'border-slate-200 bg-white hover:border-teal-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold text-[10px] uppercase ${
                          esc.priority === 'critical'
                            ? 'bg-red-700 text-white'
                            : esc.priority === 'high'
                            ? 'bg-orange-600 text-white'
                            : 'bg-slate-200 text-slate-800'
                        }`}
                      >
                        {esc.reason.replace('_', ' ')}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-teal-100 text-teal-900 font-bold uppercase text-[10px]">
                        {esc.language}
                      </span>
                      {esc.callback_requested && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold text-[10px]">
                          <PhoneCall className="w-3 h-3" /> Callback
                        </span>
                      )}
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                        esc.status === 'open'
                          ? 'bg-red-100 text-red-800'
                          : esc.status === 'claimed'
                          ? 'bg-sky-100 text-sky-900'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {esc.status.toUpperCase()}
                    </span>
                  </div>

                  <div className="font-semibold text-slate-900">{esc.summary}</div>

                  {esc.draft_assistance_flag && (
                    <div className="p-1.5 rounded-lg bg-amber-100 text-amber-950 font-bold text-[11px] flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      {esc.draft_assistance_flag}
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>Loc: {esc.location_ref || 'Riverfront'}</span>
                    <span className={`inline-flex items-center gap-1 font-mono font-bold ${isGoldenUrgent && esc.status !== 'resolved' ? 'text-red-700' : ''}`}>
                      <Clock className="w-3 h-3" /> {mins}m elapsed
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </Card>

        <Card className="lg:col-span-7 space-y-3">
          {!selected ? (
            <div className="text-xs text-slate-500 py-12 text-center">Select an escalation item to view transcript, claim, and reply.</div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b">
                <div>
                  <div className="font-bold text-sm text-slate-900">
                    {selected.reason.replace('_', ' ').toUpperCase()} • Lang: {selected.language.toUpperCase()}
                  </div>
                  <div className="text-xs text-slate-500">
                    Location: {selected.location_ref || 'Unknown'} {selected.claimed_by_name ? `• Claimed by ${selected.claimed_by_name}` : ''}
                  </div>
                </div>
                <div className="flex gap-2">
                  {selected.status === 'open' && (
                    <Button size="sm" variant="secondary" onClick={() => handleClaim(selected.id)}>
                      <UserCheck className="w-3.5 h-3.5" /> Claim
                    </Button>
                  )}
                  {selected.status !== 'resolved' && (
                    <Button size="sm" variant="primary" onClick={() => handleResolve(selected.id)}>
                      <CheckCircle2 className="w-3.5 h-3.5" /> Resolve
                    </Button>
                  )}
                </div>
              </div>

              <div className="space-y-2 max-h-64 overflow-y-auto p-2 rounded-xl bg-slate-50 border border-slate-200">
                {(selected.messages || []).map((m) => (
                  <div
                    key={m.id}
                    className={`p-2.5 rounded-xl text-xs ${
                      m.role === 'user'
                        ? 'bg-white border border-slate-200 ml-0 mr-8'
                        : m.role === 'human'
                        ? 'bg-emerald-50 border border-emerald-300 ml-8 mr-0'
                        : m.role === 'system'
                        ? 'bg-amber-50 border border-amber-200 text-center font-semibold'
                        : 'bg-teal-50 border border-teal-200 ml-4 mr-4'
                    }`}
                  >
                    <div className="text-[10px] font-bold uppercase text-slate-500 mb-0.5">
                      {m.role === 'human' ? 'Helpdesk Volunteer' : m.role} • {m.modality}
                    </div>
                    <div className="text-slate-900 whitespace-pre-line">{m.content_redacted}</div>
                    {m.machine_translated && (
                      <div className="text-[10px] text-amber-800 font-semibold mt-1">
                        Marked as machine-translated helper note
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <form onSubmit={handleReply} className="space-y-2">
                <div className="flex gap-2">
                  <Input
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={`Reply to pilgrim (Target lang: ${selected.language.toUpperCase()})...`}
                    disabled={selected.status === 'resolved'}
                  />
                  <Button type="submit" variant="primary" disabled={selected.status === 'resolved' || !replyText.trim()}>
                    <Send className="w-4 h-4" /> Send Reply
                  </Button>
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={machineTranslate}
                    onChange={(e) => setMachineTranslate(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <Languages className="w-3.5 h-3.5 text-teal-700" />
                  Mark reply with machine-translation tag for pilgrim language ({selected.language.toUpperCase()})
                </label>
              </form>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
