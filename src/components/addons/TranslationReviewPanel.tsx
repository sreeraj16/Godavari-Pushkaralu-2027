import React, { useState } from 'react';
import { CheckCircle2, FileDown, Languages, Upload } from 'lucide-react';
import { Button, Card, Input, Select } from '@/components/ui/Primitives';
import { I18N_LANGUAGE_REGISTRY } from '@/i18n/registry';
import { updateTranslationReviewApi } from '@/lib/addons/client';
import type { TranslationReviewEntry } from '@/types/addons';
import type { AuthUser, LanguageCode } from '@/types/sangam';

export function TranslationReviewPanel({
  user,
  reviews,
  onUpdated,
  addToast,
}: {
  user: AuthUser | null;
  reviews: TranslationReviewEntry[];
  onUpdated: () => Promise<void>;
  addToast: (text: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}) {
  const [selectedLang, setSelectedLang] = useState<LanguageCode>('te');
  const [editingMap, setEditingMap] = useState<Record<string, string>>({});
  const [importJson, setImportJson] = useState('');
  const [showImport, setShowImport] = useState(false);

  const filtered = reviews.filter((r) => r.lang === selectedLang);
  const needsReviewCount = reviews.filter((r) => r.status === 'needs_review').length;

  const handleSaveAndApprove = async (entry: TranslationReviewEntry, approve: boolean) => {
    if (!user) return;
    const keyId = `${entry.namespace}.${entry.key}.${entry.lang}`;
    const nextVal = editingMap[keyId] ?? entry.value;
    try {
      await updateTranslationReviewApi(
        {
          namespace: entry.namespace,
          key: entry.key,
          lang: entry.lang,
          value: nextVal,
          status: approve ? 'reviewed' : 'needs_review',
        },
        user.id
      );
      await onUpdated();
      addToast(
        approve
          ? `Approved native-speaker review for ${entry.namespace}.${entry.key} (${entry.lang})`
          : `Saved draft edit (remains needs_review)`,
        approve ? 'success' : 'info'
      );
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const handleExportCsv = () => {
    const header = ['namespace', 'key', 'lang', 'english', 'value', 'status', 'reviewer'];
    const rows = reviews.map((r) => [
      r.namespace,
      r.key,
      r.lang,
      `"${r.english.replace(/"/g, '""')}"`,
      `"${r.value.replace(/"/g, '""')}"`,
      r.status,
      r.reviewer || '',
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `SANGAMA-i18n-reviews-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(reviews, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `SANGAMA-i18n-reviews-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async () => {
    if (!user || !importJson.trim()) return;
    try {
      const parsed = JSON.parse(importJson) as Array<Partial<TranslationReviewEntry>>;
      for (const item of parsed) {
        if (item.namespace && item.key && item.lang && item.value) {
          await updateTranslationReviewApi(
            {
              namespace: item.namespace,
              key: item.key,
              lang: item.lang,
              value: item.value,
              status: item.status === 'reviewed' ? 'reviewed' : 'needs_review',
            },
            user.id
          );
        }
      }
      setShowImport(false);
      setImportJson('');
      await onUpdated();
      addToast('Imported translation updates.', 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Invalid JSON format', 'error');
    }
  };

  return (
    <Card className="space-y-4 border-indigo-200">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-slate-900 flex items-center gap-2">
            <Languages className="w-5 h-5 text-indigo-700" />
            Language Translations
          </h3>
          <p className="text-xs text-slate-600">
            Review and approve text across all 6 languages ({needsReviewCount} marked <strong>needs_review</strong>).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Select value={selectedLang} onChange={(e) => setSelectedLang(e.target.value as LanguageCode)} className="w-40 py-1 text-xs">
            {I18N_LANGUAGE_REGISTRY.map((l) => (
              <option key={l.code} value={l.code}>{l.nativeName} ({l.englishName})</option>
            ))}
          </Select>
          <Button size="sm" variant="outline" onClick={handleExportCsv}>
            <FileDown className="w-3.5 h-3.5" /> CSV
          </Button>
          <Button size="sm" variant="outline" onClick={handleExportJson}>
            <FileDown className="w-3.5 h-3.5" /> JSON
          </Button>
          <Button size="sm" variant="outline" onClick={() => setShowImport(!showImport)}>
            <Upload className="w-3.5 h-3.5" /> Import JSON
          </Button>
        </div>
      </div>

      {showImport && (
        <div className="p-3 rounded-xl bg-slate-50 border space-y-2">
          <textarea
            rows={3}
            value={importJson}
            onChange={(e) => setImportJson(e.target.value)}
            placeholder='[{"namespace":"familyQr","key":"regSuccess","lang":"te","value":"...","status":"reviewed"}]'
            className="w-full rounded-lg border p-2 text-xs font-mono"
          />
          <Button size="sm" onClick={handleImportJson}>Apply Imported Translations</Button>
        </div>
      )}

      <div className="space-y-2 max-h-72 overflow-y-auto">
        {filtered.map((r) => {
          const keyId = `${r.namespace}.${r.key}.${r.lang}`;
          const draft = editingMap[keyId] ?? r.value;
          return (
            <div key={keyId} className="p-3 rounded-xl border bg-white text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-bold text-slate-700">{r.namespace}.{r.key}</span>
                <span
                  className={`px-2 py-0.5 rounded-full font-bold uppercase text-[10px] ${
                    r.status === 'reviewed' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {r.status} {r.reviewer ? `• ${r.reviewer}` : ''}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 items-center">
                <div className="p-2 rounded bg-slate-50 border text-slate-700">
                  <div className="text-[10px] font-bold text-slate-400 uppercase">English Source</div>
                  {r.english}
                </div>
                <div className="flex gap-2">
                  <Input
                    value={draft}
                    onChange={(e) => setEditingMap((prev) => ({ ...prev, [keyId]: e.target.value }))}
                  />
                  <Button size="sm" variant="outline" onClick={() => handleSaveAndApprove(r, false)}>
                    Save Draft
                  </Button>
                  <Button size="sm" onClick={() => handleSaveAndApprove(r, true)}>
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                  </Button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
