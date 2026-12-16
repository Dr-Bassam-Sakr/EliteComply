/**
 * Deep Clinical Text & Structured Cell Parsers for ELITEComply
 * Pure client-side clinical governance NLP/regex extraction (zero external APIs).
 */

export interface OrNoteQualityElement {
  key: 'anesthesia' | 'procedureSteps' | 'hemostasis' | 'closureDressing' | 'specimenImplants';
  labelEn: string;
  labelAr: string;
  shortEn: string;
  present: boolean;
  applicable: boolean;
}

export interface OrNoteQualityAnalysis {
  hasNote: boolean;
  elements: OrNoteQualityElement[];
  presentCount: number;
  applicableCount: number;
  scorePct: number | null;
  missingLabelsEn: string[];
  missingLabelsAr: string[];
  qualityTier: 'complete_quality' | 'partial_quality' | 'minimal_quality' | 'missing';
}

export function analyzeOrNoteQuality(orNotes: string, operations = ''): OrNoteQualityAnalysis {
  const note = (orNotes || '').trim();
  const opText = (operations || '').trim();

  if (!note) {
    return {
      hasNote: false,
      elements: [
        { key: 'anesthesia', labelEn: 'Anesthesia Type', labelAr: 'نوع التخدير', shortEn: 'Anesthesia', present: false, applicable: true },
        { key: 'procedureSteps', labelEn: 'Procedure Steps / Approach', labelAr: 'خطوات ومنهج العملية', shortEn: 'Steps', present: false, applicable: true },
        { key: 'hemostasis', labelEn: 'Hemostasis', labelAr: 'الإرقاء والتحكم بالنزيف', shortEn: 'Hemostasis', present: false, applicable: true },
        { key: 'closureDressing', labelEn: 'Closure / Dressing', labelAr: 'الإغلاق والضماد', shortEn: 'Closure', present: false, applicable: true },
        { key: 'specimenImplants', labelEn: 'Specimen / Implants', labelAr: 'العينات / الغرسات', shortEn: 'Specimen/Implant', present: false, applicable: false },
      ],
      presentCount: 0,
      applicableCount: 4,
      scorePct: null,
      missingLabelsEn: ['Anesthesia Type', 'Procedure Steps / Approach', 'Hemostasis', 'Closure / Dressing'],
      missingLabelsAr: ['نوع التخدير', 'خطوات ومنهج العملية', 'الإرقاء والتحكم بالنزيف', 'الإغلاق والضماد'],
      qualityTier: 'missing',
    };
  }

  const hasAnesthesia =
    /\b(general\s*an[ae]sth|ga\b|spinal|epidural|regional|local\s*an[ae]sth|sedation|mac\b|nerve\s*block|intubat|ett\b|lma\b|an[ae]sthesia|an[ae]sthetic)\b|تخدير/i.test(
      note
    );

  const hasProcedureSteps =
    /\b(incision|approach|trocar|laparoscop|arthroscop|endoscop|dissect|resect|excis|debrid|osteotom|anastom|reduct|fixation|stent|catheter|procedure|technique|steps|findings|exposed|mobiliz|identified|clip|ligat|cauteriz|deliver|extract|dilat|implant|repair|biopsy|lavage|irrigat|explore|entered|inserted|placed|performed)\b|شق\s*جراحي|خطوات|استئصال/i.test(
      note
    );

  const hasHemostasis =
    /\b(h[ae]mostas|hemostat|bleeding\s*(?:control|stopped|secured|minimal|none)|no\s*active\s*bleeding|cauter|bipolar|monopolar|diathermy|electrocautery|ebl\b|estimated\s*blood\s*loss|blood\s*loss|suction|dry\s*field|packing)\b|إرقاء|نزيف/i.test(
      note
    );

  const hasClosure =
    /\b(clos(?:ed|ure|ing)|sutur|vicryl|nylon|prolene|monocryl|pds\b|staple|steri-?strip|dressing|bandage|skin\s*closed|layers?\s*closed|fascia|subcuticular|drain\s*(?:placed|inserted)|sterile\s*dress|wound\s*dress)\b|إغلاق|خياطة|ضماد/i.test(
      note
    );

  const hasSpecimenOrImplantMention =
    /\b(specimen|biopsy|histopath|pathology|culture|sent\s*to\s*lab|no\s*specimen|none\s*sent|implant|prosthes|plate|screw|nail|mesh|stent|graft|hardware|rod|cage|valve|pacemaker|port-?a-?cath|shunt|anchor|suture\s*anchor|lens|iol\b)\b|عينة|أنسجة|شريحة|مسامير|غرسة/i.test(
      note
    );

  // Specimen / Implants is required/applicable if the operation or note implies excision/biopsy/ortho/implant/prosthesis/stent/mesh
  const specimenOrImplantExpected =
    hasSpecimenOrImplantMention ||
    /\b(biopsy|excis|resect|ectomy|appendic|cholecyst|hernia|mesh|orif|arthroplast|replac|fixation|plate|screw|nail|stent|implant|valve|pacemaker|mass|tumor|tumour|polyp|cyst|thyroid|mastect|colect)\b/i.test(
      `${opText} ${note}`
    );

  const elements: OrNoteQualityElement[] = [
    {
      key: 'anesthesia',
      labelEn: 'Anesthesia Type',
      labelAr: 'نوع التخدير',
      shortEn: 'Anesthesia',
      present: hasAnesthesia,
      applicable: true,
    },
    {
      key: 'procedureSteps',
      labelEn: 'Procedure Steps / Approach',
      labelAr: 'خطوات ومنهج العملية',
      shortEn: 'Steps',
      present: hasProcedureSteps,
      applicable: true,
    },
    {
      key: 'hemostasis',
      labelEn: 'Hemostasis',
      labelAr: 'الإرقاء والتحكم بالنزيف',
      shortEn: 'Hemostasis',
      present: hasHemostasis,
      applicable: true,
    },
    {
      key: 'closureDressing',
      labelEn: 'Closure / Dressing',
      labelAr: 'الإغلاق والضماد',
      shortEn: 'Closure',
      present: hasClosure,
      applicable: true,
    },
    {
      key: 'specimenImplants',
      labelEn: 'Specimen / Implants',
      labelAr: 'العينات / الغرسات',
      shortEn: 'Specimen/Implant',
      present: hasSpecimenOrImplantMention,
      applicable: specimenOrImplantExpected,
    },
  ];

  const applicableEls = elements.filter((e) => e.applicable);
  const presentCount = applicableEls.filter((e) => e.present).length;
  const applicableCount = applicableEls.length;
  const scorePct = applicableCount > 0 ? (presentCount / applicableCount) * 100 : null;

  const missingEls = applicableEls.filter((e) => !e.present);
  const qualityTier: OrNoteQualityAnalysis['qualityTier'] =
    scorePct !== null && scorePct >= 80
      ? 'complete_quality'
      : scorePct !== null && scorePct >= 50
      ? 'partial_quality'
      : 'minimal_quality';

  return {
    hasNote: true,
    elements,
    presentCount,
    applicableCount,
    scorePct,
    missingLabelsEn: missingEls.map((e) => e.labelEn),
    missingLabelsAr: missingEls.map((e) => e.labelAr),
    qualityTier,
  };
}

export interface VteSummaryInsight {
  hasData: boolean;
  riskLevel: 'Very High' | 'High' | 'Moderate' | 'Low' | 'Unspecified' | null;
  score: number | null;
  prophylaxisMentioned: boolean;
  summaryTag: string;
}

export function parseVteSummary(text: string): VteSummaryInsight {
  const raw = (text || '').trim();
  if (!raw) {
    return {
      hasData: false,
      riskLevel: null,
      score: null,
      prophylaxisMentioned: false,
      summaryTag: '',
    };
  }

  let riskLevel: VteSummaryInsight['riskLevel'] = 'Unspecified';
  if (/\b(very\s*high|highest)\s*(?:risk|vte)?\b|خطورة\s*عالية\s*جداً/i.test(raw)) {
    riskLevel = 'Very High';
  } else if (
    /\b(?:risk\s*(?:level|category|status)?\s*[:=-]?\s*high|high\s*(?:vte\s*)?risk)\b|عالي\s*الخطورة|مرتفع/i.test(
      raw
    )
  ) {
    riskLevel = 'High';
  } else if (
    /\b(?:risk\s*(?:level|category|status)?\s*[:=-]?\s*(?:moderate|medium|intermediate)|(?:moderate|medium|intermediate)\s*(?:vte\s*)?risk)\b|متوسط/i.test(
      raw
    )
  ) {
    riskLevel = 'Moderate';
  } else if (
    /\b(?:risk\s*(?:level|category|status)?\s*[:=-]?\s*low|low\s*(?:vte\s*)?risk)\b|منخفض/i.test(
      raw
    )
  ) {
    riskLevel = 'Low';
  }

  let score: number | null = null;
  const scorePatterns = [
    /(?:total\s*)?(?:vte\s*|caprini\s*|padua\s*)?score\s*[:=#-]?\s*(\d+(?:\.\d+)?)/i,
    /(?:caprini|padua)\s*[:=#-]?\s*(\d+(?:\.\d+)?)/i,
    /\(\s*(\d+)\s*(?:pts?|points?)\s*\)/i,
    /\b(\d+)\s*(?:pts?|points?)\b/i,
  ];
  for (const re of scorePatterns) {
    const m = raw.match(re);
    if (m && m[1]) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n >= 0 && n <= 40) {
        score = n;
        break;
      }
    }
  }

  // Infer risk level from standard Caprini/Padua score if text didn't explicitly write High/Mod/Low
  if (riskLevel === 'Unspecified' && score !== null) {
    if (score >= 5) riskLevel = 'High';
    else if (score >= 3) riskLevel = 'Moderate';
    else riskLevel = 'Low';
  }

  const prophylaxisMentioned =
    /\b(enoxaparin|clexane|heparin|ufh|lmwh|fondaparinux|rivaroxaban|apixaban|tinzaparin|ipc|scd|stocking|mechanical|prophylaxis|anticoag)\b/i.test(
      raw
    );

  const parts: string[] = [];
  if (riskLevel && riskLevel !== 'Unspecified') parts.push(`${riskLevel} Risk`);
  if (score !== null) parts.push(`Score ${score}`);
  if (prophylaxisMentioned) parts.push('Prophylaxis noted');

  return {
    hasData: true,
    riskLevel,
    score,
    prophylaxisMentioned,
    summaryTag: parts.join(' · '),
  };
}

export interface SbarInsight {
  hasData: boolean;
  hasS: boolean;
  hasB: boolean;
  hasA: boolean;
  hasR: boolean;
  count: number;
  status: 'complete_sbar' | 'partial_sbar' | 'unstructured' | 'blank';
}

export function parseHandOverSbar(text: string): SbarInsight {
  const raw = (text || '').trim();
  if (!raw) {
    return {
      hasData: false,
      hasS: false,
      hasB: false,
      hasA: false,
      hasR: false,
      count: 0,
      status: 'blank',
    };
  }

  const hasS =
    /(?:^|[\s\n|;•])S\s*(?:[-–—:]|\bSituation\b)/i.test(raw) || /\bSituation\s*[:–-]/i.test(raw);
  const hasB =
    /(?:^|[\s\n|;•])B\s*(?:[-–—:]|\bBackground\b)/i.test(raw) || /\bBackground\s*[:–-]/i.test(raw);
  const hasA =
    /(?:^|[\s\n|;•])A\s*(?:[-–—:]|\bAssessment\b)/i.test(raw) || /\bAssessment\s*[:–-]/i.test(raw);
  const hasR =
    /(?:^|[\s\n|;•])R\s*(?:[-–—:]|\bRecommendation\b)/i.test(raw) ||
    /\bRecommendation(?:s)?\s*[:–-]/i.test(raw);

  const count = [hasS, hasB, hasA, hasR].filter(Boolean).length;
  const status: SbarInsight['status'] =
    count === 4 ? 'complete_sbar' : count >= 1 ? 'partial_sbar' : 'unstructured';

  return { hasData: true, hasS, hasB, hasA, hasR, count, status };
}

export interface AuthorTimestampInsight {
  hasData: boolean;
  author: string | null;
  timestamp: string | null;
  summaryTag: string;
}

const CLINICAL_NON_NAME_WORDS = new Set([
  // Symptoms, signs & clinical conditions
  'fever', 'febrile', 'afebrile', 'leukocytosis', 'leucocytosis', 'leukopenia', 'anemia', 'anaemia',
  'thrombocytopenia', 'neutropenia', 'pain', 'ache', 'cough', 'dyspnea', 'dyspnoea', 'orthopnea',
  'nausea', 'vomiting', 'diarrhea', 'diarrhoea', 'constipation', 'bleeding', 'hemorrhage', 'haemorrhage',
  'hematoma', 'edema', 'oedema', 'swelling', 'tenderness', 'rash', 'jaundice', 'cyanosis', 'hypoxia',
  'tachypnea', 'tachycardia', 'bradycardia', 'hypotension', 'hypertension', 'sepsis', 'septic', 'shock',
  'infection', 'infected', 'pneumonia', 'uti', 'cellulitis', 'abscess', 'ulcer', 'wound', 'fracture',
  'trauma', 'injury', 'hernia', 'stone', 'stones', 'calculus', 'mass', 'tumor', 'tumour', 'cancer',
  'carcinoma', 'malignancy', 'stroke', 'cva', 'tia', 'acs', 'nstemi', 'stemi', 'chf', 'copd', 'asthma',
  'diabetes', 'diabetic', 'dka', 'htn', 'ckd', 'aki', 'esrd', 'dvt', 'vte', 'afib', 'arrhythmia',
  'ischemia', 'ischaemia', 'necrosis', 'effusion', 'ascites', 'thrombosis', 'embolism', 'obstruction',
  'perforation', 'appendicitis', 'cholecystitis', 'pancreatitis', 'gastritis', 'hepatitis', 'cirrhosis',
  'meningitis', 'encephalopathy', 'delirium', 'coma', 'seizure', 'seizures', 'syncope', 'vertigo',
  'dizziness', 'fatigue', 'weakness', 'chills', 'rigors', 'sweating', 'diaphoresis', 'palpitations',
  'wheezing', 'crackles', 'rales', 'murmur', 'ascitic', 'distension', 'distention', 'guarding',
  'rebound', 'rigidity', 'dehydration', 'hyperglycemia', 'hypoglycemia', 'hyperkalemia', 'hypokalemia',
  'hyponatremia', 'hypernatremia', 'acidosis', 'alkalosis', 'azotemia', 'uremia', 'proteinuria',
  'hematuria', 'pyuria', 'bacteremia', 'fungemia', 'viremia', 'covid', 'influenza', 'covid19',
  // Anatomy
  'chest', 'abdomen', 'abdominal', 'pelvis', 'pelvic', 'cranial', 'pulmonary', 'cardiac', 'renal',
  'hepatic', 'gastric', 'bowel', 'intestinal', 'urinary', 'respiratory', 'neurological', 'vascular',
  'skin', 'bone', 'joint', 'spine', 'spinal', 'neck', 'head', 'back', 'leg', 'legs', 'arm', 'arms',
  'hand', 'foot', 'feet', 'eye', 'eyes', 'ear', 'nose', 'throat', 'heart', 'lung', 'lungs', 'liver',
  'kidney', 'kidneys', 'spleen', 'brain', 'blood', 'urine', 'stool', 'sputum', 'fluid', 'fluids',
  'limb', 'limbs', 'extremity', 'extremities', 'tissue', 'muscle', 'nerve', 'artery', 'vein',
  // English clinical prose connectors, prepositions, adjectives
  'with', 'without', 'for', 'from', 'into', 'onto', 'over', 'under', 'after', 'before', 'during',
  'since', 'until', 'about', 'between', 'through', 'against', 'upon', 'per', 'via', 'the', 'and',
  'but', 'not', 'non', 'all', 'any', 'some', 'more', 'less', 'very', 'most', 'marked', 'mild',
  'moderate', 'severe', 'acute', 'chronic', 'subacute', 'stable', 'unstable', 'normal', 'abnormal',
  'positive', 'negative', 'high', 'low', 'elevated', 'decreased', 'increased', 'improved', 'improving',
  'worsening', 'worsened', 'persistent', 'recurrent', 'bilateral', 'unilateral', 'left', 'right',
  'upper', 'lower', 'anterior', 'posterior', 'central', 'peripheral', 'general', 'local', 'total',
  'partial', 'complete', 'incomplete', 'active', 'passive', 'possible', 'probable', 'suspected',
  'confirmed', 'ruled', 'secondary', 'primary', 'due', 'related', 'associated', 'induced', 'post',
  'pre', 'new', 'old', 'recent', 'known', 'history', 'knowncase', 'still', 'stillhas', 'same',
  // Workflow, notes, orders, labs, medications, locations
  'patient', 'patients', 'case', 'cases', 'admission', 'admitted', 'discharge', 'discharged',
  'transfer', 'transferred', 'follow', 'followup', 'plan', 'assessment', 'diagnosis', 'diagnoses',
  'differential', 'exam', 'examination', 'findings', 'impression', 'recommendation', 'recommendations',
  'situation', 'background', 'summary', 'note', 'notes', 'progress', 'handover', 'initial', 'daily',
  'round', 'rounds', 'shift', 'morning', 'evening', 'night', 'today', 'yesterday', 'tomorrow',
  'day', 'days', 'week', 'weeks', 'month', 'months', 'year', 'years', 'hour', 'hours', 'date', 'time',
  'created', 'updated', 'signed', 'entered', 'documented', 'verified', 'completed', 'pending', 'done',
  'yes', 'none', 'nil', 'npo', 'diet', 'nutrition', 'nutration', 'oral', 'iv', 'im', 'sc', 'po',
  'prn', 'stat', 'bid', 'tid', 'qid', 'mg', 'ml', 'mcg', 'gm', 'units', 'dose', 'tablet', 'capsule',
  'injection', 'infusion', 'drip', 'antibiotic', 'antibiotics', 'analgesic', 'anticoagulant',
  'prophylaxis', 'heparin', 'enoxaparin', 'clexane', 'insulin', 'steroid', 'saline', 'oxygen',
  'ventilation', 'intubation', 'catheter', 'foley', 'drain', 'tube', 'line', 'dressing', 'suture',
  'surgery', 'surgical', 'operation', 'operative', 'procedure', 'anesthesia', 'anaesthesia', 'biopsy',
  'culture', 'cultures', 'lab', 'labs', 'laboratory', 'cbc', 'wbc', 'rbc', 'hb', 'hgb', 'plt', 'crp',
  'esr', 'inr', 'ptt', 'pt', 'abg', 'vbg', 'ecg', 'ekg', 'echo', 'xray', 'mri', 'ultrasound',
  'vitals', 'vital', 'bp', 'hr', 'rr', 'temp', 'spo2', 'gcs', 'conscious', 'oriented', 'alert',
  'started', 'start', 'continue', 'continued', 'stop', 'stopped', 'hold', 'held', 'change', 'changed',
  'add', 'added', 'give', 'given', 'need', 'needs', 'needed', 'request', 'requested', 'consult',
  'consultation', 'review', 'reviewed', 'check', 'checked', 'monitor', 'monitoring', 'observe',
  'observation', 'keep', 'maintain', 'control', 'controlled', 'management', 'treatment', 'therapy',
  'care', 'ward', 'room', 'bed', 'icu', 'ccu', 'nicu', 'picu', 'opd', 'clinic', 'hospital', 'floor',
  'specialty', 'speciality', 'department', 'unit', 'service', 'doctor', 'physician', 'consultant',
  'specialist', 'resident', 'intern', 'nurse', 'nursing', 'staff', 'team', 'other', 'unknown',
  'unspecified', 'test', 'tesst', 'dummy', 'risk', 'score', 'caprini', 'padua', 'sbar', 'soap',
  'subjective', 'objective', 'chief', 'complaint', 'complaints', 'present', 'illness', 'medications',
  'medication', 'orders', 'order', 'results', 'result', 'pending', 'awaiting', 'waiting', 'seen',
  'examined', 'discussed', 'informed', 'family', 'relative', 'relatives', 'consent', 'refused',
  'accepted', 'referred', 'referral', 'cleared', 'clearance', 'fit', 'unfit', 'ready', 'home',
  // Arabic clinical words that cannot be a clinician name
  'المريض', 'المريضة', 'مريض', 'حالة', 'تشخيص', 'متابعة', 'خطة', 'علاج', 'دواء', 'أدوية',
  'حمى', 'حرارة', 'ألم', 'التهاب', 'عملية', 'تخدير', 'تقييم', 'ملاحظة', 'ملاحظات', 'تسليم',
  'دخول', 'خروج', 'تحويل', 'مستقر', 'مستقرة', 'طبيعي', 'طبيعية', 'تحليل', 'تحاليل', 'أشعة',
  'تغذية', 'سرير', 'غرفة', 'قسم', 'عناية', 'طوارئ', 'تاريخ', 'وقت', 'اليوم', 'أمس',
]);

const NAME_TITLE_PREFIX_RE = /^(?:(?:dr|prof|mr|mrs|ms)\.?\s+|د\.\s*)+/i;
const DATE_OR_TIME_START_RE =
  /^(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}:\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2})/i;

export function sanitizeExtractedPersonName(raw: string): string | null {
  const cleaned = raw
    .replace(/^[\s:;,\-–—|•*#]+/, '')
    .replace(/[\s:;,\-–—|•.]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length < 4 || cleaned.length > 72) return null;

  // Hard reject ANY digits (blocks "2. Fever...", "1) ...", dates, doses, lab values, room numbers)
  if (/\d/.test(cleaned)) return null;

  // Hard reject non-name punctuation (only letters, spaces, hyphens, apostrophes, and title dots allowed)
  if (/[:;/\\()[\]{}+=%#*?!,<>"@|_~`^$&]/.test(cleaned)) return null;

  // Remove optional Dr./Prof. prefix purely for word-level validation
  const withoutTitle = cleaned.replace(NAME_TITLE_PREFIX_RE, '').trim();
  if (!withoutTitle) return null;

  // Reject any remaining periods inside the core name (e.g. "p.o.", "i.v.", "w.r.t.")
  if (/\./.test(withoutTitle)) return null;

  // Reject all non-letter tokens; only Latin/Arabic letters, spaces, hyphens, and apostrophes allowed
  if (!/^[A-Za-z\u0600-\u06FF\s'-]+$/.test(withoutTitle)) return null;

  const words = withoutTitle.split(/\s+/).filter(Boolean);
  // Real hospital specialist full names have at least 2 words and at most 6 words
  if (words.length < 2 || words.length > 6) return null;

  // Every word must contain at least 2 letters (except common name particles like "Al", "El")
  let clinicalWordHits = 0;
  for (const w of words) {
    const bare = w.replace(/['-]/g, '');
    if (bare.length < 2) return null;
    const low = bare.toLowerCase();
    if (CLINICAL_NON_NAME_WORDS.has(low)) {
      clinicalWordHits++;
    }
    // Reject words with 3+ repeated identical letters (e.g. "tesst" / typos)
    if (/(.)\1\1/.test(low)) return null;
  }

  // ANY clinical/medical/workflow/preposition word disqualifies the string as a clinician name
  if (clinicalWordHits > 0) return null;

  return cleaned;
}

/**
 * Rule 1 — Intial Assessment:
 * Text before `|` followed by a Date/Timestamp (e.g., `Ola Abdelalim Freig Abdelkader | 2026-12-08...`)
 */
export function extractInitialAssessmentSpecialist(text: string): string | null {
  const raw = (text || '').trim();
  if (!raw) return null;

  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  // Pass 1: Strict `<Name> | <Date/Time>` on any line
  for (const line of lines) {
    const pipeIdx = line.indexOf('|');
    if (pipeIdx > 2 && pipeIdx < 90) {
      const rightSide = line.slice(pipeIdx + 1).trim();
      if (!DATE_OR_TIME_START_RE.test(rightSide)) continue;
      const beforePipe = line
        .slice(0, pipeIdx)
        .replace(/^(?:created\s*by|signed\s*by|entered\s*by|documented\s*by|by|author)\s*[:=-]\s*/i, '');
      const cleaned = sanitizeExtractedPersonName(beforePipe);
      if (cleaned) return cleaned;
    }
  }

  // Pass 2: First line `<Name> | ...` (HIS Intial Assessment header format)
  if (lines.length > 0) {
    const firstLine = lines[0];
    const pipeIdx = firstLine.indexOf('|');
    if (pipeIdx > 2 && pipeIdx < 80) {
      const beforePipe = firstLine
        .slice(0, pipeIdx)
        .replace(/^(?:created\s*by|signed\s*by|entered\s*by|documented\s*by|by|author)\s*[:=-]\s*/i, '');
      const cleaned = sanitizeExtractedPersonName(beforePipe);
      if (cleaned) return cleaned;
    }
  }

  return null;
}

/**
 * Rule 2 — PrograssNotes:
 * Text before ` - ` strictly followed by a Date/Timestamp
 * (e.g., `Mahmoud Mohamed Adly Abdelmotie - 2026-12-08...` -> `Mahmoud Mohamed Adly Abdelmotie`)
 */
export function extractProgressNoteSpecialist(text: string): string | null {
  const raw = (text || '').trim();
  if (!raw) return null;
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    // Strictly require a real date or timestamp immediately after ` - ` (or ` – ` / ` — `)
    // so clinical bullet items like `2. Fever with marked leukocytosis - started IV...` NEVER match!
    const dashMatch = line.match(
      /^([^|\r\n]{4,80}?)\s+[-–—]\s+(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}:\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2})/i
    );
    if (dashMatch && dashMatch[1]) {
      const candidate = dashMatch[1].replace(
        /^(?:created\s*by|signed\s*by|entered\s*by|documented\s*by|by|author)\s*[:=-]\s*/i,
        ''
      );
      const cleaned = sanitizeExtractedPersonName(candidate);
      if (cleaned) return cleaned;
    }
  }
  return null;
}

/**
 * Rule 3 — VTE Summary:
 * Text between `Created By:` and `| Created At:`
 */
export function extractVteSummarySpecialist(text: string): string | null {
  const raw = (text || '').trim();
  if (!raw) return null;
  const exact = raw.match(/created\s*by\s*:\s*([^|\r\n]{3,80}?)\s*(?:\|\s*created\s*at\s*:|\||$)/i);
  if (exact && exact[1]) {
    const cleaned = sanitizeExtractedPersonName(exact[1]);
    if (cleaned) return cleaned;
  }
  return null;
}

export type SpecialistExtractionContext =
  | 'initial_assessment'
  | 'progress_notes'
  | 'vte_summary'
  | 'generic';

export function extractAuthorAndTimestamp(
  text: string,
  context: SpecialistExtractionContext = 'generic'
): AuthorTimestampInsight {
  const raw = (text || '').trim();
  if (!raw) {
    return { hasData: false, author: null, timestamp: null, summaryTag: '' };
  }

  // Extract timestamp (ISO, DD/MM/YYYY HH:MM, or Month DD YYYY HH:MM)
  let timestamp: string | null = null;
  const tsPatterns = [
    /\b(\d{4}-\d{1,2}-\d{1,2}(?:[T\s]\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?)?)\b/i,
    /\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}(?:\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?)?)\b/i,
    /\b((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+\d{4}(?:\s+\d{1,2}:\d{2}(?:\s*[AP]M)?)?)\b/i,
    /\b(\d{1,2}:\d{2}\s*(?:AM|PM))\b/i,
  ];
  for (const re of tsPatterns) {
    const m = raw.match(re);
    if (m && m[1]) {
      timestamp = m[1].trim();
      break;
    }
  }

  // Extract Documenting Specialist using strict context-specific hospital export patterns
  let author: string | null = null;
  if (context === 'initial_assessment') {
    author =
      extractInitialAssessmentSpecialist(raw) ||
      extractVteSummarySpecialist(raw) ||
      extractProgressNoteSpecialist(raw);
  } else if (context === 'progress_notes') {
    author =
      extractProgressNoteSpecialist(raw) ||
      extractVteSummarySpecialist(raw) ||
      extractInitialAssessmentSpecialist(raw);
  } else if (context === 'vte_summary') {
    author =
      extractVteSummarySpecialist(raw) ||
      extractInitialAssessmentSpecialist(raw) ||
      extractProgressNoteSpecialist(raw);
  } else {
    // Generic (HandOver / OR Notes): only accept strictly structured author+date headers
    author =
      extractVteSummarySpecialist(raw) ||
      extractProgressNoteSpecialist(raw) ||
      extractInitialAssessmentSpecialist(raw);
  }

  // Explicit attribution keywords fallback ONLY (never arbitrary prose!)
  if (!author) {
    const authorPatterns = [
      /(?:created\s*by|signed\s*by|entered\s*by|documented\s*by|author)\s*[:=-]\s*([A-Za-z\u0600-\u06FF\s'-]{4,60}?)(?=\s*(?:[-–—|,(;\n]|on\s+\d|at\s+\d|\d{1,2}[/-]\d{1,2}|\d{4}-|$))/i,
      /\b((?:Dr|Prof)\.?\s+[A-Za-z\u0600-\u06FF'-]+(?:\s+[A-Za-z\u0600-\u06FF'-]+){1,4})/,
      /(?:د\.)\s*([\u0600-\u06FF]+(?:\s+[\u0600-\u06FF]+){1,4})/,
    ];
    for (const re of authorPatterns) {
      const m = raw.match(re);
      if (m && m[1]) {
        const cleaned = sanitizeExtractedPersonName(m[1]);
        if (cleaned) {
          author = cleaned;
          break;
        }
      }
    }
  }

  const parts: string[] = [];
  if (author) parts.push(author);
  if (timestamp) parts.push(timestamp);

  return {
    hasData: true,
    author,
    timestamp,
    summaryTag: parts.join(' · '),
  };
}

export interface PatientSpecialistAttribution {
  initialAssessmentSpecialist: string | null;
  progressNoteSpecialist: string | null;
  vteSummarySpecialist: string | null;
  handoverSpecialist: string | null;
  orNotesSpecialist: string | null;
  primarySpecialist: string | null;
  allSpecialists: string[];
}

export function extractPatientSpecialists(docFields: {
  initialAssessment?: string;
  progressNotes?: string;
  vteSummary?: string;
  handOver?: string;
  orNotes?: string;
}): PatientSpecialistAttribution {
  const initialAssessmentSpecialist = extractAuthorAndTimestamp(
    docFields.initialAssessment || '',
    'initial_assessment'
  ).author;
  const progressNoteSpecialist = extractAuthorAndTimestamp(
    docFields.progressNotes || '',
    'progress_notes'
  ).author;
  const vteSummarySpecialist = extractAuthorAndTimestamp(
    docFields.vteSummary || '',
    'vte_summary'
  ).author;
  const handoverSpecialist = extractAuthorAndTimestamp(
    docFields.handOver || '',
    'generic'
  ).author;
  const orNotesSpecialist = extractAuthorAndTimestamp(
    docFields.orNotes || '',
    'generic'
  ).author;

  const ordered = [
    progressNoteSpecialist,
    initialAssessmentSpecialist,
    vteSummarySpecialist,
    handoverSpecialist,
    orNotesSpecialist,
  ].filter((x): x is string => Boolean(x));

  const seen = new Set<string>();
  const allSpecialists: string[] = [];
  for (const name of ordered) {
    const key = name.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      allSpecialists.push(name);
    }
  }

  // Primary documenting specialist prefers Initial Assessment -> Progress Notes -> VTE Summary -> others
  const primarySpecialist =
    initialAssessmentSpecialist ||
    progressNoteSpecialist ||
    vteSummarySpecialist ||
    handoverSpecialist ||
    orNotesSpecialist ||
    null;

  return {
    initialAssessmentSpecialist,
    progressNoteSpecialist,
    vteSummarySpecialist,
    handoverSpecialist,
    orNotesSpecialist,
    primarySpecialist,
    allSpecialists,
  };
}

export interface MedicationInsight {
  hasData: boolean;
  count: number;
  hasAnticoagulant: boolean;
  hasAntibiotic: boolean;
  hasInsulinOrHighAlert: boolean;
  summaryTag: string;
}

export function parseMedicationsInsight(text: string): MedicationInsight {
  const raw = (text || '').trim();
  if (!raw) {
    return {
      hasData: false,
      count: 0,
      hasAnticoagulant: false,
      hasAntibiotic: false,
      hasInsulinOrHighAlert: false,
      summaryTag: '',
    };
  }

  const items = raw
    .split(/[\n,;|•]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);
  const count = Math.max(1, items.length);

  const hasAnticoagulant =
    /\b(enoxaparin|clexane|heparin|warfarin|apixaban|rivaroxaban|dabigatran|fondaparinux|tinzaparin)\b/i.test(
      raw
    );
  const hasAntibiotic =
    /\b(ceftriaxone|meropenem|vancomycin|piperacillin|tazocin|augmentin|amoxicillin|ciprofloxacin|levofloxacin|azithromycin|metronidazole|cefuroxime|cefepime|clindamycin|linezolid|gentamicin|amikacin)\b/i.test(
      raw
    );
  const hasInsulinOrHighAlert =
    /\b(insulin|lantus|novorapid|humalog|morphine|fentanyl|pethidine|tramadol|potassium\s*chloride|kcl|noradrenaline|norepinephrine|dopamine|dobutamine|amiodarone|digoxin)\b/i.test(
      raw
    );

  const tags: string[] = [`${count} med${count === 1 ? '' : 's'}`];
  if (hasInsulinOrHighAlert) tags.push('High-Alert');
  if (hasAnticoagulant) tags.push('Anticoagulant');
  if (hasAntibiotic) tags.push('Antibiotic');

  return {
    hasData: true,
    count,
    hasAnticoagulant,
    hasAntibiotic,
    hasInsulinOrHighAlert,
    summaryTag: tags.join(' · '),
  };
}

export interface Icd10Insight {
  hasCode: boolean;
  code: string;
  isValidFormat: boolean;
  isUnspecified: boolean;
  hasDrgDiagnosis: boolean;
  summaryTag: string;
}

export function parseIcd10Insight(icd10: string, drgDiagnosis: string): Icd10Insight {
  const code = (icd10 || '').trim();
  const diag = (drgDiagnosis || '').trim();
  if (!code && !diag) {
    return {
      hasCode: false,
      code: '',
      isValidFormat: false,
      isUnspecified: false,
      hasDrgDiagnosis: false,
      summaryTag: '',
    };
  }

  const codeToken = code.split(/[\s,;/]+/)[0] || '';
  const isValidFormat = /^[A-TV-Z][0-9][0-9A-Z](?:\.[0-9A-Z]{1,4})?$/i.test(codeToken);
  const isUnspecified =
    /\.9\d*$/i.test(codeToken) || /\bunspecified\b/i.test(`${code} ${diag}`);

  const tags: string[] = [];
  if (code) tags.push(isValidFormat ? `Valid ICD-10 (${codeToken})` : `Check format (${codeToken})`);
  else tags.push('ICD-10 code blank');
  if (isUnspecified) tags.push('Unspecified (.9)');

  return {
    hasCode: Boolean(code),
    code: codeToken,
    isValidFormat,
    isUnspecified,
    hasDrgDiagnosis: Boolean(diag),
    summaryTag: tags.join(' · '),
  };
}

export interface NutritionInsight {
  hasData: boolean;
  isSpecialOrHighRisk: boolean;
  summaryTag: string;
}

export function parseNutritionInsight(text: string): NutritionInsight {
  const raw = (text || '').trim();
  if (!raw) {
    return { hasData: false, isSpecialOrHighRisk: false, summaryTag: '' };
  }
  const tags: string[] = [];
  if (/\bnpo\b|nothing\s*by\s*mouth/i.test(raw)) tags.push('NPO');
  if (/\b(tpn|ngt|peg|enteral|parenteral|tube\s*feed)\b/i.test(raw)) tags.push('Enteral/TPN');
  if (/\b(diabetic|low\s*sugar|renal|low\s*sodium|cardiac|soft|liquid|high\s*protein)\b/i.test(raw)) {
    tags.push('Therapeutic Diet');
  }
  if (/\b(malnutr|high\s*risk|must\s*[>=:]?\s*[2-9]|nrs\s*[>=:]?\s*[3-9]|dietitian|consult)\b/i.test(raw)) {
    tags.push('Nutrition Risk / Consult');
  }
  const isSpecialOrHighRisk = tags.includes('Enteral/TPN') || tags.includes('Nutrition Risk / Consult');
  return {
    hasData: true,
    isSpecialOrHighRisk,
    summaryTag: tags.length > 0 ? tags.join(' · ') : 'Screened / Documented',
  };
}

// ============================================================================
// CLINICAL DATE EXTRACTION & DAILY FRESHNESS NORMALIZATION
// ============================================================================

const MONTH_NAME_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function formatYmd(year: number, month: number, day: number): string | null {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Extracts ALL valid calendar dates inside a clinical note / timestamp cell,
 * normalized to `YYYY-MM-DD`, deduplicated, and sorted newest-first.
 */
export function extractAllNormalizedDates(text: string): string[] {
  const raw = (text || '').trim();
  if (!raw) return [];

  const found = new Set<string>();

  // 1. ISO / YYYY-MM-DD or YYYY/MM/DD
  for (const m of raw.matchAll(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/g)) {
    const ymd = formatYmd(Number(m[1]), Number(m[2]), Number(m[3]));
    if (ymd) found.add(ymd);
  }

  // 2. DD/MM/YYYY or DD-MM-YYYY (also handles MM/DD/YYYY when second token > 12)
  for (const m of raw.matchAll(/\b(\d{1,2})[-/](\d{1,2})[-/](20\d{2})\b/g)) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = Number(m[3]);
    let ymd: string | null = null;
    if (a > 12 && b <= 12) {
      ymd = formatYmd(y, b, a);
    } else if (b > 12 && a <= 12) {
      ymd = formatYmd(y, a, b);
    } else {
      // Standard hospital DD/MM/YYYY convention
      ymd = formatYmd(y, b, a);
    }
    if (ymd) found.add(ymd);
  }

  // 3. Mon DD, YYYY (e.g., Dec 08, 2026)
  for (const m of raw.matchAll(
    /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2}),?\s+(20\d{2})\b/gi
  )) {
    const mon = MONTH_NAME_MAP[m[1].toLowerCase()];
    if (mon) {
      const ymd = formatYmd(Number(m[3]), mon, Number(m[2]));
      if (ymd) found.add(ymd);
    }
  }

  // 4. DD Mon YYYY (e.g., 08 Dec 2026)
  for (const m of raw.matchAll(
    /\b(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+(20\d{2})\b/gi
  )) {
    const mon = MONTH_NAME_MAP[m[2].toLowerCase()];
    if (mon) {
      const ymd = formatYmd(Number(m[3]), mon, Number(m[1]));
      if (ymd) found.add(ymd);
    }
  }

  // 5. Excel serial date fallback if the entire cell is a 5-digit serial number (e.g., 46364)
  if (found.size === 0 && /^\d{5}(?:\.\d+)?$/.test(raw)) {
    const serial = Number(raw);
    if (serial > 36526 && serial < 73050) {
      const utcMs = Math.round((serial - 25569) * 86400 * 1000);
      const dt = new Date(utcMs);
      const ymd = formatYmd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
      if (ymd) found.add(ymd);
    }
  }

  return Array.from(found).sort((a, b) => b.localeCompare(a));
}

/**
 * Extracts all `Created At:` dates from VTE Summary (sorted newest-first).
 * Falls back to any date in the cell if `Created At` prefix is absent.
 */
export function extractVteCreatedAtDates(vteSummaryText: string): string[] {
  const raw = (vteSummaryText || '').trim();
  if (!raw) return [];

  const createdAtFound = new Set<string>();
  for (const m of raw.matchAll(/created\s*at\s*[:=-]\s*([^\r\n|;]+)/gi)) {
    const segment = m[1] || '';
    for (const d of extractAllNormalizedDates(segment)) {
      createdAtFound.add(d);
    }
  }
  if (createdAtFound.size > 0) {
    return Array.from(createdAtFound).sort((a, b) => b.localeCompare(a));
  }
  return extractAllNormalizedDates(raw);
}

export function extractVteCreatedAtDate(vteSummaryText: string): string | null {
  return extractVteCreatedAtDates(vteSummaryText)[0] || null;
}

/**
 * Extracts HandOver dates, strictly prioritizing `HandOver Creation Date` when present,
 * and falling back to dates inside the `HandOver` note text if `HandOver Creation Date` is blank.
 */
export function extractHandOverDates(
  handOverCreationDate: string,
  handOverText: string
): string[] {
  const fromCreationCol = extractAllNormalizedDates(handOverCreationDate);
  if (fromCreationCol.length > 0) return fromCreationCol;
  return extractAllNormalizedDates(handOverText);
}

/**
 * Extracts VTE DATA dates: checks dates inside `VTE DATA` first; if none are embedded in
 * `VTE DATA`, verifies using `VTE Summary`'s `Created At` date.
 */
export function extractVteDataDates(
  vteDataText: string,
  vteSummaryText: string
): string[] {
  const fromVteData = extractAllNormalizedDates(vteDataText);
  if (fromVteData.length > 0) return fromVteData;
  return extractVteCreatedAtDates(vteSummaryText);
}

