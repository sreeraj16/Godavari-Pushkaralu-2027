import type { FoundReport, MatchEvidence, MissingReport, Pilgrim, PotentialMatch } from '@/types/sangam';

/**
 * Cross-language clothing & color normalization map (Telugu, Hindi, English).
 * Ensures "लाल शर्ट" (hi), "ఎరుపు చొక్కా" (te), and "red shirt" (en) normalize to shared tokens.
 */
const CLOTHING_SYNONYMS: Record<string, string> = {
  // Colors
  red: 'red',
  lal: 'red',
  laal: 'red',
  'लाल': 'red',
  erupu: 'red',
  'ఎరుపు': 'red',
  blue: 'blue',
  neela: 'blue',
  nila: 'blue',
  neeli: 'blue',
  'नीला': 'blue',
  'नीली': 'blue',
  neelam: 'blue',
  'నీలం': 'blue',
  yellow: 'yellow',
  peela: 'yellow',
  pila: 'yellow',
  'पीला': 'yellow',
  pasupu: 'yellow',
  'పసుపు': 'yellow',
  green: 'green',
  hara: 'green',
  hari: 'green',
  'हरा': 'green',
  pacha: 'green',
  aakupacha: 'green',
  'ఆకుపచ్చ': 'green',
  'పచ్చ': 'green',
  white: 'white',
  safed: 'white',
  'सफेद': 'white',
  telupu: 'white',
  tella: 'white',
  'తెలుపు': 'white',
  'తెల్ల': 'white',
  black: 'black',
  kala: 'black',
  kaala: 'black',
  'काला': 'black',
  nalupu: 'black',
  nalla: 'black',
  'నలుపు': 'black',
  'నల్ల': 'black',
  saffron: 'saffron',
  orange: 'saffron',
  bhagwa: 'saffron',
  kesariya: 'saffron',
  'भगवा': 'saffron',
  'కేసరి': 'saffron',
  'నారింజ': 'saffron',
  pink: 'pink',
  gulabi: 'pink',
  'गुलाबी': 'pink',
  'గులాబీ': 'pink',

  // Garments
  shirt: 'shirt',
  tshirt: 'shirt',
  't-shirt': 'shirt',
  kameez: 'shirt',
  'शर्ट': 'shirt',
  chokka: 'shirt',
  'చొక్కా': 'shirt',
  shorts: 'shorts',
  nikkar: 'shorts',
  knicker: 'shorts',
  'निक्कर': 'shorts',
  nikkaru: 'shorts',
  'నిక్కరు': 'shorts',
  pants: 'pants',
  trousers: 'pants',
  pant: 'pants',
  pajama: 'pants',
  'पैंट': 'pants',
  'ప్యాంట్': 'pants',
  saree: 'saree',
  sari: 'saree',
  'साड़ी': 'saree',
  cheera: 'saree',
  'చీర': 'saree',
  kurta: 'kurta',
  'कुर्ता': 'kurta',
  'కుర్తా': 'kurta',
  frock: 'dress',
  dress: 'dress',
  skirt: 'dress',
  'फ्रॉक': 'dress',
  'ఫ్రాక్': 'dress',
  'గౌను': 'dress',
  dhoti: 'dhoti',
  pancha: 'dhoti',
  'धोती': 'dhoti',
  'పంచె': 'dhoti',
};

const STOP_WORDS = new Set(['and', 'with', 'wearing', 'aur', 'ki', 'ka', 'ke', 'rang', 'color', 'colour', 'మరియు', 'రంగు']);

export function normalizeClothingText(input?: string): string[] {
  if (!input) return [];
  const rawTokens = input
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const normalized = new Set<string>();
  for (const tok of rawTokens) {
    if (STOP_WORDS.has(tok)) continue;
    normalized.add(CLOTHING_SYNONYMS[tok] ?? tok);
  }
  return Array.from(normalized);
}

export function haversineMeters(lat1?: number, lng1?: number, lat2?: number, lng2?: number): number | null {
  if (lat1 == null || lng1 == null || lat2 == null || lng2 == null) return null;
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function jaccardSimilarity(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let inter = 0;
  for (const x of setA) {
    if (setB.has(x)) inter++;
  }
  const union = new Set([...setA, ...setB]).size;
  return union === 0 ? 0 : inter / union;
}

function fuzzyTextSimilarity(a?: string, b?: string): number {
  if (!a || !b) return 0;
  const tokA = normalizeClothingText(a);
  const tokB = normalizeClothingText(b);
  return jaccardSimilarity(tokA, tokB);
}

/**
 * Generates explainable ranked suggestions between Missing and Found reports.
 * Weighted formula (per spec):
 *   age: 0.25, clothing: 0.20, location: 0.20, time: 0.15, gender: 0.10, description: 0.10
 * Exact wristband token link produces an exact_band suggestion (score 1.0) —
 * STILL requires human officer confirmation before reunification!
 */
export function computeMatchCandidates(
  missingList: MissingReport[],
  foundList: FoundReport[],
  pilgrimsById: Map<string, Pilgrim>
): PotentialMatch[] {
  const results: PotentialMatch[] = [];

  const activeMissing = missingList.filter((m) => m.status !== 'reunited' && m.status !== 'closed' && !m.merged_into_id);
  const activeFound = foundList.filter((f) => f.status !== 'reunited' && f.status !== 'closed' && !f.merged_into_id);

  for (const m of activeMissing) {
    for (const f of activeFound) {
      // 1. Exact wristband token / pilgrim_id link
      const isExactBand = Boolean(
        (m.pilgrim_id && f.pilgrim_id && m.pilgrim_id === f.pilgrim_id) ||
          (f.scanned_token && m.pilgrim_id && f.pilgrim_id === m.pilgrim_id)
      );

      const mAge = m.approx_age ?? pilgrimsById.get(m.pilgrim_id || '')?.age;
      const fAge = f.approx_age ?? pilgrimsById.get(f.pilgrim_id || '')?.age;

      // Age score (0.25)
      let ageScore = 0.5;
      let ageLabel = 'approximate';
      const differences: string[] = [];
      if (mAge != null && fAge != null) {
        const diff = Math.abs(mAge - fAge);
        if (diff <= 1) {
          ageScore = 1.0;
          ageLabel = `high (${mAge} vs ${fAge} yrs)`;
        } else if (diff <= 3) {
          ageScore = 0.8;
          ageLabel = `good (${mAge} vs ${fAge} yrs)`;
        } else if (diff <= 6) {
          ageScore = 0.4;
          ageLabel = `fair (${diff} yr gap)`;
          differences.push(`Age difference of ${diff} years`);
        } else {
          ageScore = 0;
          ageLabel = `mismatch (${mAge} vs ${fAge} yrs)`;
          differences.push(`Large age gap: ${mAge} vs ${fAge} yrs`);
        }
      } else if (m.age_group === f.age_group) {
        ageScore = 0.85;
        ageLabel = `same group (${m.age_group})`;
      } else {
        ageScore = 0;
        ageLabel = `group mismatch (${m.age_group} vs ${f.age_group})`;
        differences.push(`Age group differs (${m.age_group} vs ${f.age_group})`);
      }

      // Clothing score (0.20)
      const mCloth = [
        ...normalizeClothingText(m.clothing_text),
        ...normalizeClothingText(m.clothing_normalized),
        ...(m.clothing_colors || []).map((c) => CLOTHING_SYNONYMS[c.toLowerCase()] || c.toLowerCase()),
      ];
      const fCloth = [
        ...normalizeClothingText(f.clothing_text),
        ...normalizeClothingText(f.clothing_normalized),
        ...(f.clothing_colors || []).map((c) => CLOTHING_SYNONYMS[c.toLowerCase()] || c.toLowerCase()),
      ];
      const clothScore = jaccardSimilarity(mCloth, fCloth);
      const commonClothing = Array.from(new Set(mCloth)).filter((x) => fCloth.includes(x));
      const clothLabel =
        clothScore >= 0.6
          ? `match (${commonClothing.join(', ')})`
          : clothScore > 0
          ? `partial (${commonClothing.join(', ')})`
          : 'no clothing overlap';
      if (clothScore === 0 && mCloth.length > 0 && fCloth.length > 0) {
        differences.push(`Clothing differs: "${m.clothing_text}" vs "${f.clothing_text}"`);
      }

      // Location score (0.20)
      const distMeters = haversineMeters(m.last_seen_lat, m.last_seen_lng, f.found_lat, f.found_lng);
      let locScore = 0.5;
      let locLabel = 'location approximate';
      if (distMeters != null) {
        if (distMeters <= 500) {
          locScore = 1.0;
        } else if (distMeters <= 1500) {
          locScore = 0.75;
        } else if (distMeters <= 3500) {
          locScore = 0.45;
        } else {
          locScore = 0.15;
          differences.push(`Distance ${distMeters} m apart`);
        }
        locLabel = `distance: ${distMeters} m`;
      }

      // Time score (0.15)
      const tMiss = new Date(m.last_seen_at).getTime();
      const tFound = new Date(f.found_at).getTime();
      const diffMins = Math.round((tFound - tMiss) / 60000);
      let timeScore = 0.5;
      let timeLabel = `${Math.abs(diffMins)} min gap`;
      if (diffMins >= -10 && diffMins <= 120) {
        timeScore = diffMins <= 30 ? 1.0 : 0.8;
        timeLabel = `time gap: ${Math.max(0, diffMins)} min`;
      } else if (diffMins < -10) {
        timeScore = 0.1;
        timeLabel = `found ${Math.abs(diffMins)} min BEFORE reported missing`;
        differences.push(timeLabel);
      } else {
        timeScore = 0.4;
        timeLabel = `time gap: ${diffMins} min`;
      }

      // Gender score (0.10)
      let genderScore = 0.5;
      let genderLabel = 'unspecified';
      if (m.gender !== 'unspecified' && f.gender !== 'unspecified') {
        if (m.gender === f.gender) {
          genderScore = 1.0;
          genderLabel = `exact (${m.gender})`;
        } else {
          genderScore = 0;
          genderLabel = `mismatch (${m.gender} vs ${f.gender})`;
          differences.push(`Gender differs (${m.gender} vs ${f.gender})`);
        }
      }

      // Description score (0.10)
      const descScore = fuzzyTextSimilarity(
        `${m.description || ''} ${m.identifying_marks || ''}`,
        `${f.description || ''}`
      );
      const descLabel = descScore >= 0.4 ? 'strong text overlap' : descScore > 0 ? 'partial text overlap' : 'minimal text overlap';

      const weighted =
        ageScore * 0.25 +
        clothScore * 0.2 +
        locScore * 0.2 +
        timeScore * 0.15 +
        genderScore * 0.1 +
        descScore * 0.1;

      const finalScore = isExactBand ? 1.0 : Number(weighted.toFixed(3));
      if (!isExactBand && finalScore < 0.45) continue;

      const bandStatus = isExactBand
        ? `Verified Wristband Token Match (${f.scanned_token?.slice(0, 10) || f.short_code_entered || 'QR'})`
        : f.scanned_token
        ? 'Wristband scanned (unlinked)'
        : 'No wristband on found report (officer verification required)';

      if (!isExactBand && !f.scanned_token) {
        differences.push('Found report is a temporary no-band record');
      }

      const evidence: MatchEvidence = {
        age: ageLabel,
        clothing: clothLabel,
        location: locLabel,
        time_gap: timeLabel,
        gender: genderLabel,
        description: descLabel,
        band_status: bandStatus,
      };

      results.push({
        id: `cand-${m.id}-${f.id}`,
        event_id: m.event_id,
        missing_report_id: m.id,
        found_report_id: f.id,
        match_kind: isExactBand ? 'exact_band' : 'description_ranked',
        score: finalScore,
        band_verified: isExactBand,
        evidence,
        differences,
        status: 'suggested',
        created_at: new Date().toISOString(),
      });
    }
  }

  return results.sort((a, b) => b.score - a.score);
}

/**
 * Detects duplicate Missing Reports submitted at different help points for the same person.
 */
export function detectDuplicateMissingReports(
  missingList: MissingReport[],
  pilgrimsById: Map<string, Pilgrim>
): PotentialMatch[] {
  const active = missingList.filter((m) => m.status !== 'closed' && !m.merged_into_id);
  const duplicates: PotentialMatch[] = [];

  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i];
      const b = active[j];

      let score = 0;
      const reasons: string[] = [];
      const differences: string[] = [];

      if (a.pilgrim_id && b.pilgrim_id && a.pilgrim_id === b.pilgrim_id) {
        score += 0.55;
        reasons.push('Same registered pilgrim ID');
      }
      if (a.family_id && b.family_id && a.family_id === b.family_id) {
        score += 0.15;
        reasons.push('Same family ID');
      }
      const pA = a.pilgrim_id ? pilgrimsById.get(a.pilgrim_id) : undefined;
      const pB = b.pilgrim_id ? pilgrimsById.get(b.pilgrim_id) : undefined;
      if (pA && pB && pA.full_name.toLowerCase() === pB.full_name.toLowerCase()) {
        score += 0.2;
        reasons.push('Identical pilgrim name');
      }

      const clothSim = jaccardSimilarity(normalizeClothingText(a.clothing_text), normalizeClothingText(b.clothing_text));
      if (clothSim >= 0.4) {
        score += 0.2;
        reasons.push('Matching clothing description');
      }

      const ageDiff = Math.abs((a.approx_age ?? 0) - (b.approx_age ?? 0));
      if (a.approx_age && b.approx_age && ageDiff <= 1) {
        score += 0.1;
        reasons.push('Same approximate age');
      }

      const dist = haversineMeters(a.last_seen_lat, a.last_seen_lng, b.last_seen_lat, b.last_seen_lng);
      if (dist != null && dist <= 800) {
        score += 0.1;
        reasons.push(`Close last-seen (${dist} m)`);
      }

      if (a.helpdesk_id !== b.helpdesk_id) {
        differences.push(`Reported at different desks (${a.case_code} vs ${b.case_code})`);
      }

      const capped = Math.min(1, Number(score.toFixed(3)));
      if (capped >= 0.55) {
        duplicates.push({
          id: `dup-${a.id}-${b.id}`,
          event_id: a.event_id,
          missing_report_id: a.id,
          duplicate_missing_id: b.id,
          match_kind: 'duplicate_candidate',
          score: capped,
          band_verified: false,
          evidence: {
            age: a.approx_age && b.approx_age ? `${a.approx_age} vs ${b.approx_age}` : a.age_group,
            clothing: clothSim >= 0.4 ? 'matching' : 'partial',
            location: dist != null ? `distance: ${dist} m` : 'same sector',
            time_gap: `${Math.abs(Math.round((new Date(a.last_seen_at).getTime() - new Date(b.last_seen_at).getTime()) / 60000))} min`,
            gender: a.gender === b.gender ? `match (${a.gender})` : 'differs',
            description: reasons.join('; '),
            band_status: 'Duplicate candidate across help points',
          },
          differences,
          status: 'suggested',
          created_at: new Date().toISOString(),
        });
      }
    }
  }

  return duplicates;
}

/**
 * Optional 3H helper: Unicode NFKC normalization + Jaro-Winkler fuzzy name similarity.
 * Used for synthetic evaluation & duplicate/ranked hints only; NEVER auto-confirms or reunifies.
 */
export function normalizeUnicodeName(name?: string): string {
  if (!name) return '';
  return name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function jaroWinklerSimilarity(rawA?: string, rawB?: string): number {
  const a = normalizeUnicodeName(rawA);
  const b = normalizeUnicodeName(rawB);
  if (!a || !b) return 0;
  if (a === b) return 1;

  const maxDist = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const matchA = new Array(a.length).fill(false);
  const matchB = new Array(b.length).fill(false);
  let matches = 0;

  for (let i = 0; i < a.length; i++) {
    const start = Math.max(0, i - maxDist);
    const end = Math.min(i + maxDist + 1, b.length);
    for (let j = start; j < end; j++) {
      if (!matchB[j] && a[i] === b[j]) {
        matchA[i] = true;
        matchB[j] = true;
        matches++;
        break;
      }
    }
  }
  if (matches === 0) return 0;

  let t = 0;
  let k = 0;
  for (let i = 0; i < a.length; i++) {
    if (!matchA[i]) continue;
    while (!matchB[k]) k++;
    if (a[i] !== b[k]) t++;
    k++;
  }
  const jaro = (matches / a.length + matches / b.length + (matches - t / 2) / matches) / 3;
  let prefix = 0;
  for (let i = 0; i < Math.min(4, a.length, b.length); i++) {
    if (a[i] === b[i]) prefix++;
    else break;
  }
  return Number((jaro + prefix * 0.1 * (1 - jaro)).toFixed(3));
}

export interface SyntheticMatcherEvalReport {
  dataset_label: 'SYNTHETIC_EVALUATION_ONLY';
  total_cases: number;
  top_k_precision: number;
  recall: number;
  false_match_rate: number;
}

export function evaluateMatcherOnSyntheticCases(
  missing: MissingReport[],
  found: FoundReport[],
  pilgrims: Map<string, Pilgrim>,
  groundTruthPairs: Array<{ missing_id: string; found_id: string }>,
  topK = 3
): SyntheticMatcherEvalReport {
  const candidates = computeMatchCandidates(missing, found, pilgrims);
  const truthSet = new Set(groundTruthPairs.map((p) => `${p.missing_id}|${p.found_id}`));
  let truePositives = 0;
  let totalSuggestedTopK = 0;
  let falseMatches = 0;

  for (const m of missing) {
    const top = candidates.filter((c) => c.missing_report_id === m.id).slice(0, topK);
    totalSuggestedTopK += top.length;
    for (const c of top) {
      if (truthSet.has(`${c.missing_report_id}|${c.found_report_id}`)) {
        truePositives++;
      } else {
        falseMatches++;
      }
    }
  }

  return {
    dataset_label: 'SYNTHETIC_EVALUATION_ONLY',
    total_cases: groundTruthPairs.length,
    top_k_precision: totalSuggestedTopK > 0 ? Number((truePositives / totalSuggestedTopK).toFixed(3)) : 0,
    recall: groundTruthPairs.length > 0 ? Number((truePositives / groundTruthPairs.length).toFixed(3)) : 0,
    false_match_rate: totalSuggestedTopK > 0 ? Number((falseMatches / totalSuggestedTopK).toFixed(3)) : 0,
  };
}
