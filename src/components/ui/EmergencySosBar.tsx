import React from 'react';
import { HeartPulse, MapPin, PhoneCall, ShieldAlert } from 'lucide-react';

/**
 * Compact 1-tap SOS helpline strip tailored for low-literacy pilgrims.
 */
export function EmergencySosBar({
  onFindHelp,
}: {
  onFindHelp?: () => void;
}) {
  return (
    <div className="rounded-2xl border border-red-200 bg-gradient-to-r from-red-50 via-orange-50 to-amber-50 p-3 flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-red-900">
        <ShieldAlert className="w-5 h-5 text-red-600 shrink-0" />
        <span>Emergency Help Numbers (Free Call):</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <a
          href="tel:100"
          className="inline-flex items-center gap-1.5 min-h-[48px] px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold shadow-xs"
        >
          <PhoneCall className="w-4 h-4" /> 100 Police
        </a>
        <a
          href="tel:108"
          className="inline-flex items-center gap-1.5 min-h-[48px] px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-extrabold shadow-xs"
        >
          <HeartPulse className="w-4 h-4" /> 108 Medical
        </a>
        <a
          href="tel:1098"
          className="inline-flex items-center gap-1.5 min-h-[48px] px-3.5 py-2 rounded-xl bg-teal-800 hover:bg-teal-900 text-white text-xs font-extrabold shadow-xs"
        >
          <PhoneCall className="w-4 h-4" /> 1098 Child Help
        </a>
        {onFindHelp && (
          <button
            type="button"
            onClick={onFindHelp}
            className="inline-flex items-center gap-1.5 min-h-[48px] px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border-2 border-slate-400 text-slate-900 text-xs font-bold cursor-pointer"
          >
            <MapPin className="w-4 h-4 text-teal-700" /> Nearest Help Booth
          </button>
        )}
      </div>
    </div>
  );
}
