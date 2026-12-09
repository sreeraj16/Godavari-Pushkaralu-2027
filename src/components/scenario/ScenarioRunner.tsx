import React from 'react';
import { CheckCircle2, FileDown, Loader2, Wifi, WifiOff, X } from 'lucide-react';
import { Button } from '@/components/ui/Primitives';
import type { MissingReport, Reunification } from '@/types/sangam';
import { downloadReunificationReceiptPdf } from '@/lib/pdf/generators';

export interface ScenarioStepState {
  step: number;
  title: string;
  network: 'ONLINE' | 'OFFLINE';
  status: 'pending' | 'running' | 'done';
  detail?: string;
}

export function ScenarioRunnerModal({
  open,
  steps,
  running,
  completedCase,
  completedReunification,
  onClose,
}: {
  open: boolean;
  steps: ScenarioStepState[];
  running: boolean;
  completedCase?: MissingReport;
  completedReunification?: Reunification;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-orange-200 overflow-hidden">
        <div className="bg-teal-900 text-white px-5 py-4 flex items-center justify-between">
          <div>
            <h2 className="font-extrabold text-base sm:text-lg">SANGAM End-to-End Scenario Runner</h2>
            <p className="text-xs text-teal-100">
              Live execution: Registration → Offline Missing & Found → Sync → Match → OTP Dual Approval → Receipt PDF
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-teal-800 cursor-pointer" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-2.5 max-h-[65vh] overflow-y-auto">
          {steps.map((s) => (
            <div
              key={s.step}
              className={`p-3 rounded-xl border flex items-start justify-between gap-3 text-xs ${
                s.status === 'done'
                  ? 'bg-emerald-50 border-emerald-200'
                  : s.status === 'running'
                  ? 'bg-amber-50 border-amber-300'
                  : 'bg-slate-50 border-slate-200 opacity-65'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {s.status === 'done' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                ) : s.status === 'running' ? (
                  <Loader2 className="w-4 h-4 text-orange-600 animate-spin mt-0.5 shrink-0" />
                ) : (
                  <span className="w-4 h-4 rounded-full border border-slate-400 inline-block mt-0.5 shrink-0" />
                )}
                <div>
                  <div className="font-bold text-slate-900">
                    {s.step}. {s.title}
                  </div>
                  {s.detail && <div className="text-slate-600 mt-0.5">{s.detail}</div>}
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                  s.network === 'OFFLINE' ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {s.network === 'OFFLINE' ? <WifiOff className="w-3 h-3" /> : <Wifi className="w-3 h-3" />}
                {s.network}
              </span>
            </div>
          ))}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-slate-600">
            {running
              ? 'Executing live end-to-end workflow...'
              : completedReunification
              ? `Scenario complete! Receipt ${completedReunification.receipt_code} generated.`
              : 'Ready'}
          </div>
          <div className="flex gap-2">
            {completedCase && completedReunification && (
              <Button
                size="sm"
                variant="primary"
                onClick={() =>
                  downloadReunificationReceiptPdf(
                    completedReunification,
                    completedCase,
                    'Help Point A - Pushkar Ghat Main'
                  )
                }
              >
                <FileDown className="w-4 h-4" /> Download Receipt PDF
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={onClose} disabled={running}>
              Close
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
