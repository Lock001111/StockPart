import type { SavedDimensionRef } from '../types';

export type BearingVariant =
  | 'deep_groove'
  | 'thrust_ball'
  | 'thrust_needle'
  | 'needle_radial'
  | 'tapered_roller'
  | 'cylindrical_roller'
  | 'spherical_roller'
  | 'self_aligning_ball'
  | 'angular_contact'
  | 'mounted_ucp'
  | 'mounted_ucf'
  | 'mounted_ucfl'
  | 'insert_uc'
  | 'cam_follower';

export interface BearingVariantMeta {
  id: BearingVariant;
  label: string;
  shortLabel: string;
  seriesHint: string;
  description: string;
  sampleValues: { ID: number; OD: number; W: number };
  paramLabels: {
    ID: { label: string; shortLabel: string };
    OD: { label: string; shortLabel: string };
    W: { label: string; shortLabel: string };
  };
  /** Used as default search text when user explicitly picks this subtype */
  defaultQuery: string;
}

export const BEARING_VARIANTS: BearingVariantMeta[] = [
  {
    id: 'deep_groove',
    label: 'Deep Groove Ball Bearing',
    shortLabel: 'Ball Radial',
    seriesHint: '6000 / 6200 / 6300 / 6800 / 6900 / 608',
    description: 'Bantalan bola radial beban radial & aksial ringan.',
    sampleValues: { ID: 20, OD: 47, W: 14 },
    paramLabels: {
      ID: { label: 'Bore / Diameter Dalam (d)', shortLabel: 'd' },
      OD: { label: 'Diameter Luar (D)', shortLabel: 'D' },
      W: { label: 'Lebar (B)', shortLabel: 'B' },
    },
    defaultQuery: 'Ball Bearing',
  },
  {
    id: 'thrust_ball',
    label: 'Thrust Ball Bearing',
    shortLabel: 'Thrust Ball',
    seriesHint: '51100 / 51200',
    description: 'Bantalan bola aksial (washer poros + washer rumah + sangkar bola).',
    sampleValues: { ID: 20, OD: 35, W: 10 },
    paramLabels: {
      ID: { label: 'Bore Poros / Shaft Washer (d)', shortLabel: 'd' },
      OD: { label: 'OD Housing Washer (D)', shortLabel: 'D' },
      W: { label: 'Tinggi / Tebal Total (T)', shortLabel: 'T' },
    },
    defaultQuery: 'Thrust Ball Bearing',
  },
  {
    id: 'thrust_needle',
    label: 'Thrust Needle Roller Bearing',
    shortLabel: 'Thrust Needle',
    seriesHint: 'AXK',
    description: 'Bantalan jarum aksial pipih (sangkar + roller jarum radial, tanpa washer).',
    sampleValues: { ID: 15, OD: 28, W: 2 },
    paramLabels: {
      ID: { label: 'Bore / Diameter Dalam (d)', shortLabel: 'd' },
      OD: { label: 'Diameter Luar (D)', shortLabel: 'D' },
      W: { label: 'Tebal Sangkar / Dw (T)', shortLabel: 'T' },
    },
    defaultQuery: 'Thrust Needle Bearing',
  },
  {
    id: 'needle_radial',
    label: 'Needle Roller Bearing',
    shortLabel: 'Needle (HK/NK)',
    seriesHint: 'HK / NK',
    description: 'Bantalan jarum radial shell tipis (tanpa inner ring).',
    sampleValues: { ID: 15, OD: 21, W: 16 },
    paramLabels: {
      ID: { label: 'Diameter Dalam Roller (Fw)', shortLabel: 'Fw' },
      OD: { label: 'Diameter Luar Shell (D)', shortLabel: 'D' },
      W: { label: 'Lebar Outer Ring (C)', shortLabel: 'C' },
    },
    defaultQuery: 'Needle Bearing',
  },
  {
    id: 'tapered_roller',
    label: 'Tapered Roller Bearing',
    shortLabel: 'Tapered (Conical)',
    seriesHint: '30200 / 32000 / 32200',
    description: 'Bantalan rol tirus (cone & cup miring) untuk beban radial + aksial berat.',
    sampleValues: { ID: 25, OD: 52, W: 16.25 },
    paramLabels: {
      ID: { label: 'Bore / Diameter Dalam (d)', shortLabel: 'd' },
      OD: { label: 'Diameter Luar Cup (D)', shortLabel: 'D' },
      W: { label: 'Lebar Total Assembly (T)', shortLabel: 'T' },
    },
    defaultQuery: 'Tapered Roller Bearing',
  },
  {
    id: 'cylindrical_roller',
    label: 'Cylindrical Roller Bearing',
    shortLabel: 'Cylindrical (NU)',
    seriesHint: 'NU',
    description: 'Bantalan rol silinder untuk beban radial tinggi.',
    sampleValues: { ID: 25, OD: 52, W: 15 },
    paramLabels: {
      ID: { label: 'Bore / Diameter Dalam (d)', shortLabel: 'd' },
      OD: { label: 'Diameter Luar (D)', shortLabel: 'D' },
      W: { label: 'Lebar (B)', shortLabel: 'B' },
    },
    defaultQuery: 'Cylindrical Roller Bearing',
  },
  {
    id: 'spherical_roller',
    label: 'Spherical Roller Bearing',
    shortLabel: 'Spherical (22200)',
    seriesHint: '22200',
    description: 'Bantalan rol barel dua baris dengan lintasan luar cembung (self-aligning).',
    sampleValues: { ID: 30, OD: 62, W: 20 },
    paramLabels: {
      ID: { label: 'Bore / Diameter Dalam (d)', shortLabel: 'd' },
      OD: { label: 'Diameter Luar (D)', shortLabel: 'D' },
      W: { label: 'Lebar (B)', shortLabel: 'B' },
    },
    defaultQuery: 'Spherical Roller Bearing',
  },
  {
    id: 'self_aligning_ball',
    label: 'Self-Aligning Ball Bearing',
    shortLabel: 'Self-Aligning',
    seriesHint: '1200 / 2200',
    description: 'Bantalan bola dua baris dengan lintasan luar sferis (tahan misalignment).',
    sampleValues: { ID: 25, OD: 52, W: 15 },
    paramLabels: {
      ID: { label: 'Bore / Diameter Dalam (d)', shortLabel: 'd' },
      OD: { label: 'Diameter Luar (D)', shortLabel: 'D' },
      W: { label: 'Lebar (B)', shortLabel: 'B' },
    },
    defaultQuery: 'Self-Aligning Bearing',
  },
  {
    id: 'angular_contact',
    label: 'Angular Contact Ball Bearing',
    shortLabel: 'Angular Contact',
    seriesHint: '7200 / 7300',
    description: 'Bantalan bola sudut kontak asimetris untuk kombinasi beban radial & aksial.',
    sampleValues: { ID: 25, OD: 52, W: 15 },
    paramLabels: {
      ID: { label: 'Bore / Diameter Dalam (d)', shortLabel: 'd' },
      OD: { label: 'Diameter Luar (D)', shortLabel: 'D' },
      W: { label: 'Lebar (B)', shortLabel: 'B' },
    },
    defaultQuery: 'Angular Contact Bearing',
  },
  {
    id: 'mounted_ucp',
    label: 'Pillow Block Bearing (UCP)',
    shortLabel: 'Pillow Block (UCP)',
    seriesHint: 'UCP204–UCP210',
    description: 'Unit rumah bantalan kaki duduk (2 lubang baut) + insert bearing UC.',
    sampleValues: { ID: 25, OD: 52, W: 34.1 },
    paramLabels: {
      ID: { label: 'Diameter Poros / Shaft (d)', shortLabel: 'd' },
      OD: { label: 'OD Insert Bearing (D)', shortLabel: 'D' },
      W: { label: 'Lebar Ring Dalam Insert (B)', shortLabel: 'B' },
    },
    defaultQuery: 'Pillow Block UCP',
  },
  {
    id: 'mounted_ucf',
    label: 'Flange Bearing 4-Bolt (UCF)',
    shortLabel: 'Flange 4-Bolt (UCF)',
    seriesHint: 'UCF204–UCF208',
    description: 'Unit rumah flange persegi 4 baut + insert bearing UC.',
    sampleValues: { ID: 25, OD: 52, W: 34.1 },
    paramLabels: {
      ID: { label: 'Diameter Poros / Shaft (d)', shortLabel: 'd' },
      OD: { label: 'OD Insert Bearing (D)', shortLabel: 'D' },
      W: { label: 'Lebar Ring Dalam Insert (B)', shortLabel: 'B' },
    },
    defaultQuery: 'Flange Bearing UCF',
  },
  {
    id: 'mounted_ucfl',
    label: 'Flange Bearing 2-Bolt (UCFL)',
    shortLabel: 'Flange 2-Bolt (UCFL)',
    seriesHint: 'UCFL204–UCFL208',
    description: 'Unit rumah flange oval/belah ketupat 2 baut + insert bearing UC.',
    sampleValues: { ID: 25, OD: 52, W: 34.1 },
    paramLabels: {
      ID: { label: 'Diameter Poros / Shaft (d)', shortLabel: 'd' },
      OD: { label: 'OD Insert Bearing (D)', shortLabel: 'D' },
      W: { label: 'Lebar Ring Dalam Insert (B)', shortLabel: 'B' },
    },
    defaultQuery: 'Flange Bearing UCFL',
  },
  {
    id: 'insert_uc',
    label: 'Insert Ball Bearing (UC)',
    shortLabel: 'Insert (UC)',
    seriesHint: 'UC204–UC208',
    description: 'Bearing sisipan dengan inner ring lebar & baut pengunci set-screw.',
    sampleValues: { ID: 25, OD: 52, W: 34.1 },
    paramLabels: {
      ID: { label: 'Diameter Poros / Shaft (d)', shortLabel: 'd' },
      OD: { label: 'OD Luar Sferis (D)', shortLabel: 'D' },
      W: { label: 'Lebar Ring Dalam (B)', shortLabel: 'B' },
    },
    defaultQuery: 'Insert Bearing UC',
  },
  {
    id: 'cam_follower',
    label: 'Cam Follower (CF / KR)',
    shortLabel: 'Cam Follower',
    seriesHint: 'CF6/KR16–CF20/KR52',
    description: 'Roller pengikut cam bertepi tebal dengan batang stud berulir.',
    sampleValues: { ID: 10, OD: 22, W: 12 },
    paramLabels: {
      ID: { label: 'Diameter Stud (d1)', shortLabel: 'd1' },
      OD: { label: 'OD Roller (D)', shortLabel: 'D' },
      W: { label: 'Lebar Roller (C)', shortLabel: 'C' },
    },
    defaultQuery: 'Cam Follower',
  },
];

export const BEARING_VARIANT_MAP: Record<BearingVariant, BearingVariantMeta> = BEARING_VARIANTS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<BearingVariant, BearingVariantMeta>,
);

export function getBearingVariantMeta(variant: BearingVariant): BearingVariantMeta {
  return BEARING_VARIANT_MAP[variant] || BEARING_VARIANT_MAP.deep_groove;
}

export function isBearingVariant(val: string): val is BearingVariant {
  return val in BEARING_VARIANT_MAP;
}

/**
 * Detect the accurate bearing subtype from a free-text query, family label,
 * reference title, or standard bearing code (e.g. "51104", "AXK1528", "UCP205", "CF10").
 * Returns `null` if the text only mentions generic "bearing" / "laher" without a subtype cue.
 */
export function detectBearingVariantFromText(raw: string): BearingVariant | null {
  const text = (raw || '').trim();
  if (!text) return null;
  const upper = text.toUpperCase();

  // Order matters: check more specific cues before generic ones.
  // 1) Mounted & cam follower units
  if (/\bUCFL\s*\d{3}/i.test(upper) || /FLANGE\s*(?:BEARING\s*)?2[\s-]*BOLT|\bUCFL\b|OVAL\s+FLANGE/i.test(upper)) {
    return 'mounted_ucfl';
  }
  if (/\bUCF\s*\d{3}/i.test(upper) || /FLANGE\s*(?:BEARING\s*)?4[\s-]*BOLT|\bUCF\b|SQUARE\s+FLANGE/i.test(upper)) {
    return 'mounted_ucf';
  }
  if (/\bUCP\s*\d{3}/i.test(upper) || /PILLOW\s*BLOCK|PLUMMER\s*BLOCK|\bUCP\b/i.test(upper)) {
    return 'mounted_ucp';
  }
  if (/\bUC\s*2\d{2}\b/i.test(upper) || /INSERT\s+(?:BALL\s+)?BEARING|\bINSERT\s*\(UC\)/i.test(upper)) {
    return 'insert_uc';
  }
  if (/\b(?:CF|KR)\s*\d{1,2}\b/i.test(upper) || /CAM\s*FOLLOWER/i.test(upper)) {
    return 'cam_follower';
  }

  // 2) Thrust bearings (needle AXK before ball 511/512)
  if (/\bAXK\s*\d{4}/i.test(upper) || /THRUST\s+NEEDLE/i.test(upper) || /\bAXK\b/i.test(upper)) {
    return 'thrust_needle';
  }
  if (/\b51[1234]\d{2}\b/i.test(upper) || /\b52[23]\d{2}\b/i.test(upper) || /THRUST\s+(?:BALL|BEARING)|BEARING\s+THRUST|LAHER\s+THRUST|BEARING\s+TEKAN/i.test(upper)) {
    return 'thrust_ball';
  }

  // 3) Radial needle bearings
  if (/\b(?:HK|NK)\s*\d{2}(?:\/\d{2}|\d{2})/i.test(upper) || /NEEDLE\s+(?:ROLLER|BEARING)|BEARING\s+JARUM|LAHER\s+JARUM/i.test(upper)) {
    return 'needle_radial';
  }

  // 4) Tapered roller bearings
  if (/\b3[02][23]?\d{2}\b/i.test(upper) || /TAPER(?:ED)?\s+(?:ROLLER|BEARING)|CONICAL\s+BEARING|BEARING\s+TIRUS/i.test(upper)) {
    return 'tapered_roller';
  }

  // 5) Cylindrical roller bearings
  if (/\bNU\s*\d{3,4}\b/i.test(upper) || /CYLINDRICAL\s+(?:ROLLER|BEARING)|BEARING\s+SILINDER/i.test(upper)) {
    return 'cylindrical_roller';
  }

  // 6) Spherical roller bearings
  if (/\b22[23]\d{2}\b/i.test(upper) || /SPHERICAL\s+(?:ROLLER|BEARING)/i.test(upper)) {
    return 'spherical_roller';
  }

  // 7) Self-aligning ball bearings
  if (/\b(12|13|22|23)\d{2}\b/i.test(upper) && !/\b22[23]\d{2}\b/i.test(upper)) {
    return 'self_aligning_ball';
  }
  if (/SELF[\s-]*ALIGNING/i.test(upper)) {
    return 'self_aligning_ball';
  }

  // 8) Angular contact ball bearings
  if (/\b7[23]\d{2}\b/i.test(upper) || /ANGULAR\s+CONTACT/i.test(upper)) {
    return 'angular_contact';
  }

  // 9) Deep groove ball bearings
  if (
    /DEEP\s+GROOVE|BALL\s+BEARING|BOLA\s+RADIAL/i.test(upper) ||
    /\b6(?:0|2|3|8|9)\d{2}\b/i.test(upper) ||
    /\b6(?:08|25|26|27|29)\b/i.test(upper)
  ) {
    return 'deep_groove';
  }

  return null;
}

export function resolveBearingVariantFromRef(ref: Pick<SavedDimensionRef, 'referenceTitle' | 'searchCodes' | 'notes'>): BearingVariant {
  const fromTitle = detectBearingVariantFromText(ref.referenceTitle || '');
  if (fromTitle) return fromTitle;
  const fromCodes = detectBearingVariantFromText((ref.searchCodes || []).join(' '));
  if (fromCodes) return fromCodes;
  const fromNotes = detectBearingVariantFromText(ref.notes || '');
  if (fromNotes) return fromNotes;
  return 'deep_groove';
}

export function resolveBearingDisplayTypeName(
  ref: Pick<SavedDimensionRef, 'partTypeId' | 'partTypeName' | 'referenceTitle' | 'searchCodes' | 'notes'>,
): string {
  if (ref.partTypeId !== 'bearing') return ref.partTypeName;
  const variant = resolveBearingVariantFromRef(ref);
  return getBearingVariantMeta(variant).label;
}
