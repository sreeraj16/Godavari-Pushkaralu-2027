import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { encodeBandQrPayload, encodeFamilyQrPayload } from '@/lib/crypto/ed25519';
import type { Family, MissingReport, Pilgrim, Reunification, Wristband } from '@/types/sangam';
import type { FamilyQrToken } from '@/types/addons';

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
  doc.text('SANGAMA • GODAVARI PUSHKARALU 2027 • WATERPROOF SAFETY WRISTBAND (NFC + QR)', 6, 8);

  doc.addImage(qrDataUrl, 'PNG', 6, 15, 42, 42);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(18);
  doc.text(`ID: ${wristband.short_code}   [NFC TAP READY]`, 54, 24);

  doc.setFontSize(10);
  doc.text(`Family: ${family?.family_code || 'INDIVIDUAL'} | Category: ${pilgrim.age_group.toUpperCase()} | Lang: ${pilgrim.preferred_language.toUpperCase()}`, 54, 33);
  doc.setTextColor(180, 83, 9);
  doc.text('Helpline: 100 (Police) / 108 (Medical) / 1098 (Child) / +91-8688662320', 54, 41);
  doc.text('SMS Backup (No Data): Send "LOST ' + wristband.short_code + '" to SANGAMA Shortcode', 54, 48);
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('Safe & Private: Zero personal names or phone numbers stored in QR or NFC tag.', 54, 56);

  doc.save(`SANGAMA-Band-${wristband.short_code}.pdf`);
}

export async function downloadFamilyQrPng(family: Family, familyQr: FamilyQrToken) {
  const payload = encodeFamilyQrPayload({
    v: 1,
    kind: 'family',
    t: familyQr.token,
    e: familyQr.event_id,
    s: familyQr.signature,
    c: familyQr.short_code,
  });
  const dataUrl = await QRCode.toDataURL(payload, { width: 320, margin: 2 });
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `SANGAMA-FamilyQR-${family.family_code}-${familyQr.short_code}.png`;
  a.click();
}

export async function downloadFamilyPassPdf(
  family: Family,
  pilgrims: Pilgrim[],
  wristbands: Wristband[],
  familyQr?: FamilyQrToken | null
) {
  const doc = new jsPDF();
  doc.setFillColor(15, 118, 110);
  doc.rect(0, 0, 210, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text('SANGAMA FAMILY SAFETY CARD — PUSHKARALU 2027', 14, 15);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.text(`Family Code: ${family.family_code}`, 14, 36);
  doc.text(`Group Leader: ${family.leader_name}`, 14, 43);
  doc.text(`Safe Meeting Point: ${family.safe_meeting_point || 'Pushkar Ghat Clock Tower'}`, 14, 50);

  if (familyQr) {
    const famPayload = encodeFamilyQrPayload({
      v: 1,
      kind: 'family',
      t: familyQr.token,
      e: familyQr.event_id,
      s: familyQr.signature,
      c: familyQr.short_code,
    });
    const qrDataUrl = await QRCode.toDataURL(famPayload, { width: 220, margin: 1 });
    doc.addImage(qrDataUrl, 'PNG', 150, 28, 42, 42);
    doc.setFontSize(9);
    doc.text(`Family QR: ${familyQr.short_code}`, 150, 74);
  }

  let y = 76;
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
  doc.text('Your details are kept only for safety and removed automatically after the festival.', 14, 282);
  doc.save(`SANGAMA-FamilyPass-${family.family_code}.pdf`);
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
  doc.text('SANGAMA HANDOVER RECEIPT', 14, 16);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.text(`Receipt Code: ${reunification.receipt_code || 'PENDING'}`, 14, 40);
  doc.text(`Case ID: ${missingReport.case_code}`, 14, 48);
  doc.text(`Help Desk: ${helpdeskName}`, 14, 56);
  doc.text(`Handover Method: ${reunification.handover_method.toUpperCase()}`, 14, 64);
  doc.text(
    `Guardian ID / QR Proof: ${
      reunification.guardian_id_type
        ? `${reunification.guardian_id_type}${reunification.guardian_id_last4 ? ` (****${reunification.guardian_id_last4})` : ''}`
        : reunification.guardian_qr_verified
        ? 'Family QR Match Verified'
        : 'OTP Verified'
    }`,
    14,
    72
  );
  doc.text(`Verification Status: ${reunification.status.toUpperCase()}`, 14, 80);
  doc.text(`Completed At: ${reunification.completed_at || new Date().toISOString()}`, 14, 88);

  doc.setDrawColor(234, 88, 12);
  doc.rect(14, 98, 182, 34);
  doc.setFontSize(11);
  doc.text('Two-Person Staff Approval Record:', 18, 107);
  doc.setFontSize(10);
  doc.text(
    `Approver 1: ${reunification.staff_approver_1_name || 'N/A'} (${reunification.staff_approver_1_id || '-'})`,
    18,
    116
  );
  doc.text(
    `Approver 2: ${reunification.staff_approver_2_name || 'Not Required / Pending'} (${reunification.staff_approver_2_id || '-'})`,
    18,
    125
  );

  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('Issued under Godavari Pushkaralu 2027 Safety Protocol. Retain for police & audit verification.', 14, 148);

  doc.save(`SANGAMA-Receipt-${missingReport.case_code}.pdf`);
}

export function downloadPoliceExportPdf(cases: MissingReport[]) {
  const doc = new jsPDF();
  doc.setFontSize(14);
  doc.text('SANGAMA POLICE — CASE LOG', 14, 18);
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
  doc.save(`SANGAMA-Police-Export-${Date.now()}.pdf`);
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
  a.download = `SANGAMA-Police-Export-${Date.now()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
