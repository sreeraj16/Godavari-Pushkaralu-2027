import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { encodeBandQrPayload } from '@/lib/crypto/ed25519';
import type { Family, MissingReport, Pilgrim, Reunification, Wristband } from '@/types/sangam';

/**
 * Generates a printable Wristband PDF containing:
 * - Opaque Ed25519-signed QR code (ZERO PII inside QR!)
 * - Large fallback Short Code (e.g. K7M-4Q2)
 * - Icon strip & multilingual helpline instructions
 */
export async function downloadWristbandPdf(pilgrim: Pilgrim, wristband: Wristband, family?: Family) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [210, 65] });
  const qrText = encodeBandQrPayload({
    v: 1,
    t: wristband.token,
    e: wristband.event_id,
    s: wristband.signature,
    c: wristband.short_code,
  });
  const qrDataUrl = await QRCode.toDataURL(qrText, { width: 220, margin: 1 });

  doc.setFillColor(15, 118, 110);
  doc.rect(0, 0, 210, 12, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(10);
  doc.text('SANGAM • GODAVARI PUSHKARALU 2027 • OFFICIAL SAFETY BAND', 6, 8);

  doc.addImage(qrDataUrl, 'PNG', 6, 15, 42, 42);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(18);
  doc.text(`CODE: ${wristband.short_code}`, 54, 25);

  doc.setFontSize(10);
  doc.text(`Group: ${family?.family_code || 'INDIVIDUAL'}`, 54, 33);
  doc.text(`Category: ${pilgrim.age_group.toUpperCase()} | Lang: ${pilgrim.preferred_language.toUpperCase()}`, 54, 40);
  doc.setTextColor(180, 83, 9);
  doc.text('If found, scan QR or enter Short Code at ANY Help Point (100 / 1098)', 54, 48);
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('Privacy Notice: QR holds an opaque Ed25519-signed token only. No personal/phone data is stored on band.', 54, 55);

  doc.save(`SANGAM-Band-${wristband.short_code}.pdf`);
}

export async function downloadFamilyPassPdf(
  family: Family,
  pilgrims: Pilgrim[],
  wristbands: Wristband[]
) {
  const doc = new jsPDF();
  doc.setFillColor(15, 118, 110);
  doc.rect(0, 0, 210, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text('SANGAM FAMILY SAFETY PASS — PUSHKARALU 2027', 14, 15);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.text(`Family Code: ${family.family_code}`, 14, 36);
  doc.text(`Group Leader: ${family.leader_name}`, 14, 43);
  doc.text(`Safe Meeting Point: ${family.safe_meeting_point || 'Pushkar Ghat Clock Tower'}`, 14, 50);

  let y = 64;
  doc.setFontSize(11);
  doc.text('Registered Members & Wristband Short Codes:', 14, y);
  y += 8;

  for (const p of pilgrims) {
    const wb = wristbands.find((w) => w.pilgrim_id === p.id);
    doc.setFontSize(10);
    doc.text(
      `• ${p.full_name} (${p.age_group}, ${p.age ?? '-'} yrs) — Short Code: ${wb?.short_code || 'N/A'}`,
      16,
      y
    );
    y += 8;
    if (y > 265) {
      doc.addPage();
      y = 20;
    }
  }

  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('Data Retention Policy: All personal records auto-expire and anonymize after the event.', 14, 282);
  doc.save(`SANGAM-FamilyPass-${family.family_code}.pdf`);
}

export function downloadReunificationReceiptPdf(
  reunification: Reunification,
  missingReport: MissingReport,
  helpdeskName: string
) {
  const doc = new jsPDF();
  doc.setFillColor(15, 118, 110);
  doc.rect(0, 0, 210, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text('SANGAM OFFICIAL REUNIFICATION RECEIPT', 14, 16);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.text(`Receipt Code: ${reunification.receipt_code || 'PENDING'}`, 14, 40);
  doc.text(`Case ID: ${missingReport.case_code}`, 14, 48);
  doc.text(`Help Desk: ${helpdeskName}`, 14, 56);
  doc.text(`Handover Method: ${reunification.handover_method.toUpperCase()}`, 14, 64);
  doc.text(`Verification Status: ${reunification.status.toUpperCase()}`, 14, 72);
  doc.text(`Completed At: ${reunification.completed_at || new Date().toISOString()}`, 14, 80);

  doc.setDrawColor(234, 88, 12);
  doc.rect(14, 92, 182, 34);
  doc.setFontSize(11);
  doc.text('Two-Person Staff Approval Record:', 18, 101);
  doc.setFontSize(10);
  doc.text(
    `Approver 1: ${reunification.staff_approver_1_name || 'N/A'} (${reunification.staff_approver_1_id || '-'})`,
    18,
    110
  );
  doc.text(
    `Approver 2: ${reunification.staff_approver_2_name || 'Not Required / Pending'} (${reunification.staff_approver_2_id || '-'})`,
    18,
    119
  );

  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('Issued under Godavari Pushkaralu 2027 Safety Protocol. Retain for police & audit verification.', 14, 142);

  doc.save(`SANGAM-Receipt-${missingReport.case_code}.pdf`);
}

export function downloadPoliceExportPdf(cases: MissingReport[]) {
  const doc = new jsPDF();
  doc.setFontSize(14);
  doc.text('SANGAM POLICE COMMAND — CASE LOG EXPORT', 14, 18);
  doc.setFontSize(9);
  doc.text(`Generated: ${new Date().toISOString()} | Total Cases: ${cases.length}`, 14, 25);

  let y = 36;
  for (const c of cases) {
    doc.text(
      `${c.case_code} | ${c.status.toUpperCase()} | ${c.age_group} (${c.approx_age ?? '?'}y) | ${c.escalation_tier} | ${c.last_seen_label || '-'}`,
      14,
      y
    );
    y += 7;
    if (y > 278) {
      doc.addPage();
      y = 18;
    }
  }
  doc.save(`SANGAM-Police-Export-${Date.now()}.pdf`);
}

export function downloadPoliceExportCsv(cases: MissingReport[]) {
  const header = ['case_code', 'status', 'priority', 'escalation_tier', 'age_group', 'approx_age', 'gender', 'last_seen_label', 'last_seen_at'];
  const rows = cases.map((c) => [
    c.case_code,
    c.status,
    c.priority,
    c.escalation_tier,
    c.age_group,
    c.approx_age ?? '',
    c.gender,
    `"${(c.last_seen_label || '').replace(/"/g, '""')}"`,
    c.last_seen_at,
  ]);
  const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `SANGAM-Police-Export-${Date.now()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
