import type {
  ImportDiffSummary,
  ImportOverrideMatch,
  Machine,
  MachineDiffItem,
  PartDiffItem,
  PartFieldChange,
  PartOverride,
  SavedDimensionRef,
  SparePart,
} from '../types';

function comparePartFields(a: SparePart, b: SparePart): PartFieldChange[] {
  const changes: PartFieldChange[] = [];
  if (a.namaBarang !== b.namaBarang) {
    changes.push({ field: 'Nama Barang', before: a.namaBarang || '-', after: b.namaBarang || '-' });
  }
  if (
    (a.saldoRaw !== b.saldoRaw && a.saldo !== b.saldo) ||
    (a.saldo === null && b.saldo === null && (a.saldoRaw || '').trim() !== (b.saldoRaw || '').trim())
  ) {
    changes.push({
      field: 'Saldo',
      before: a.saldo !== null ? String(a.saldo) : a.saldoRaw || '-',
      after: b.saldo !== null ? String(b.saldo) : b.saldoRaw || '-',
    });
  }
  if (a.satuan !== b.satuan) {
    changes.push({ field: 'Satuan', before: a.satuan || '-', after: b.satuan || '-' });
  }
  if (a.lokasi !== b.lokasi) {
    changes.push({ field: 'Lokasi', before: a.lokasi || '-', after: b.lokasi || '-' });
  }
  if (a.kategori !== b.kategori) {
    changes.push({ field: 'Kategori', before: a.kategori || '-', after: b.kategori || '-' });
  }
  if (a.colorKey !== b.colorKey) {
    changes.push({ field: 'Warna', before: a.colorKey, after: b.colorKey });
  }
  if (a.machineCode !== b.machineCode) {
    changes.push({ field: 'Mesin', before: a.machineCode, after: b.machineCode });
  }
  if ((a.relocationNote || '') !== (b.relocationNote || '')) {
    changes.push({
      field: 'Relokasi',
      before: a.relocationNote || '-',
      after: b.relocationNote || '-',
    });
  }
  const tagsA = a.hashtags.join(',');
  const tagsB = b.hashtags.join(',');
  if (tagsA !== tagsB) {
    changes.push({ field: 'Hashtag', before: tagsA || '-', after: tagsB || '-' });
  }
  if (a.notes.length !== b.notes.length) {
    changes.push({
      field: 'Catatan',
      before: `${a.notes.length} catatan`,
      after: `${b.notes.length} catatan`,
    });
  }
  return changes;
}

function compareMachineFields(a: Machine, b: Machine): PartFieldChange[] {
  const changes: PartFieldChange[] = [];
  if (a.name !== b.name) changes.push({ field: 'Nama Mesin', before: a.name || '-', after: b.name || '-' });
  if (a.location !== b.location) changes.push({ field: 'Lokasi Gedung', before: a.location || '-', after: b.location || '-' });
  if (a.category !== b.category) changes.push({ field: 'Kategori', before: a.category || '-', after: b.category || '-' });
  if (a.hashtags.join(',') !== b.hashtags.join(',')) {
    changes.push({ field: 'Hashtag', before: a.hashtags.join(', ') || '-', after: b.hashtags.join(', ') || '-' });
  }
  if (a.notes !== b.notes) changes.push({ field: 'Catatan', before: a.notes || '-', after: b.notes || '-' });
  return changes;
}

export function computeImportDiff(params: {
  mode: 'update' | 'replace';
  sourceLabel: string;
  currentParts: SparePart[];
  incomingParts: SparePart[];
  currentMachines: Machine[];
  incomingMachines: Machine[];
  currentDimRefs: SavedDimensionRef[];
  incomingDimRefs?: SavedDimensionRef[];
  partOverrides?: PartOverride[];
  overrideChoices?: Record<string, boolean>;
  preserveLocalAnnotationsOnUpdate?: boolean;
}): ImportDiffSummary {
  const {
    mode,
    sourceLabel,
    currentParts,
    incomingParts,
    currentMachines,
    incomingMachines,
    currentDimRefs,
    incomingDimRefs = [],
    partOverrides = [],
    overrideChoices = {},
    preserveLocalAnnotationsOnUpdate = true,
  } = params;

  const overrideByOrigKode = new Map<string, PartOverride>();
  for (const ov of partOverrides) overrideByOrigKode.set(ov.originalKode.trim(), ov);

  const overrideMatches: ImportOverrideMatch[] = [];

  const curPartByKode = new Map<string, SparePart>();
  for (const p of currentParts) curPartByKode.set(p.kode, p);

  const incPartByKode = new Map<string, SparePart>();
  const seenIncomingKodes = new Map<string, number>();

  const partsAdded: PartDiffItem[] = [];
  const partsModified: PartDiffItem[] = [];
  const partsRemoved: PartDiffItem[] = [];
  let partsUnchangedCount = 0;

  const mergedParts: SparePart[] = [];

  for (const rawInc of incomingParts) {
    // Check if this raw incoming code has a saved manual adjustment override (#3)
    const ov = overrideByOrigKode.get(rawInc.kode.trim());
    let inc = rawInc;
    if (ov) {
      const shouldApply = overrideChoices[ov.originalKode] !== undefined ? overrideChoices[ov.originalKode] : true;
      overrideMatches.push({
        originalKode: ov.originalKode,
        override: ov,
        incomingNama: rawInc.namaBarang,
        incomingSaldoRaw: rawInc.saldoRaw,
        incomingLokasi: rawInc.lokasi,
        apply: shouldApply,
      });
      if (shouldApply) {
        inc = {
          ...rawInc,
          kode: ov.adjustedKode || rawInc.kode,
          machineCode: ov.adjustedMachineCode || rawInc.machineCode,
          isLetterPrefixed: /^[A-Z]/.test(ov.adjustedMachineCode || rawInc.machineCode),
          namaBarang: ov.adjustedNamaBarang || rawInc.namaBarang,
          satuan: ov.adjustedSatuan || rawInc.satuan,
          lokasi: ov.adjustedLokasi ? ov.adjustedLokasi : rawInc.lokasi,
          colorKey: ov.adjustedColorKey || rawInc.colorKey,
        };
      }
    }
    seenIncomingKodes.set(inc.kode, (seenIncomingKodes.get(inc.kode) || 0) + 1);
    incPartByKode.set(inc.kode, inc);

    const existing = curPartByKode.get(inc.kode);
    if (!existing) {
      partsAdded.push({ kode: inc.kode, namaBarang: inc.namaBarang, status: 'added', after: inc });
      mergedParts.push(inc);
    } else {
      // In Update mode, preserve local hashtags/notes if incoming doesn't carry any
      const candidate: SparePart =
        mode === 'update' && preserveLocalAnnotationsOnUpdate
          ? {
              ...inc,
              id: existing.id,
              hashtags: inc.hashtags.length > 0 ? inc.hashtags : existing.hashtags,
              notes: inc.notes.length > 0 ? inc.notes : existing.notes,
              namaBarang: inc.namaBarang || existing.namaBarang,
            }
          : inc;
      const changes = comparePartFields(existing, candidate);
      if (changes.length > 0) {
        partsModified.push({
          kode: candidate.kode,
          namaBarang: candidate.namaBarang,
          status: 'modified',
          changes,
          before: existing,
          after: candidate,
        });
      } else {
        partsUnchangedCount++;
      }
      mergedParts.push(candidate);
    }
  }

  for (const cur of currentParts) {
    if (!incPartByKode.has(cur.kode)) {
      partsRemoved.push({
        kode: cur.kode,
        namaBarang: cur.namaBarang,
        status: 'removed',
        before: cur,
      });
    }
  }

  // Machines diff
  const curMachMap = new Map<string, Machine>();
  for (const m of currentMachines) curMachMap.set(m.code, m);
  const incMachMap = new Map<string, Machine>();
  for (const m of incomingMachines) incMachMap.set(m.code, m);

  const machinesAdded: MachineDiffItem[] = [];
  const machinesModified: MachineDiffItem[] = [];
  const machinesRemoved: MachineDiffItem[] = [];
  const mergedMachines: Machine[] = [];

  for (const inc of incomingMachines) {
    const ex = curMachMap.get(inc.code);
    if (!ex) {
      machinesAdded.push({ code: inc.code, name: inc.name, status: 'added', after: inc });
      mergedMachines.push(inc);
    } else {
      const candidate: Machine =
        mode === 'update'
          ? {
              ...inc,
              name: inc.name || ex.name,
              location: inc.location || ex.location,
              hashtags: inc.hashtags.length > 0 ? inc.hashtags : ex.hashtags,
              notes: inc.notes || ex.notes,
            }
          : inc;
      const ch = compareMachineFields(ex, candidate);
      if (ch.length > 0) {
        machinesModified.push({
          code: candidate.code,
          name: candidate.name,
          status: 'modified',
          changes: ch,
          before: ex,
          after: candidate,
        });
      }
      mergedMachines.push(candidate);
    }
  }

  for (const cur of currentMachines) {
    if (!incMachMap.has(cur.code)) {
      if (mode === 'update') {
        mergedMachines.push(cur);
      } else {
        machinesRemoved.push({ code: cur.code, name: cur.name, status: 'removed', before: cur });
      }
    }
  }

  // Saved dimension refs merge
  const refMap = new Map<string, SavedDimensionRef>();
  if (mode === 'update') {
    for (const r of currentDimRefs) refMap.set(r.id, r);
  }
  let dimensionRefsAddedCount = 0;
  for (const r of incomingDimRefs) {
    if (!refMap.has(r.id)) dimensionRefsAddedCount++;
    refMap.set(r.id, r);
  }

  const duplicateKodes = Array.from(seenIncomingKodes.entries())
    .filter(([, count]) => count > 1)
    .map(([kode]) => kode);

  return {
    mode,
    sourceLabel,
    partsAdded,
    partsModified,
    partsRemoved,
    partsUnchangedCount,
    machinesAdded,
    machinesModified,
    machinesRemoved,
    dimensionRefsAddedCount,
    overrideMatches,
    duplicateKodes,
    mergedParts: mode === 'replace' ? mergedParts : mergedParts,
    mergedMachines: mode === 'replace' ? incomingMachines : mergedMachines,
    mergedDimensionRefs: Array.from(refMap.values()),
  };
}
