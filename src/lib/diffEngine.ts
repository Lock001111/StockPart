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
  const notesA = a.notes.map((n) => n.text.trim());
  const notesB = b.notes.map((n) => n.text.trim());
  const notesChanged =
    notesA.length !== notesB.length || notesA.some((txt, idx) => txt !== notesB[idx]);
  if (notesChanged) {
    changes.push({
      field: 'Catatan',
      before:
        notesA.length !== notesB.length
          ? `${notesA.length} catatan`
          : `${notesA.length} catatan (lama)`,
      after:
        notesA.length !== notesB.length
          ? `${notesB.length} catatan`
          : `${notesB.length} catatan (diubah)`,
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
  /** In update mode, delete local parts missing from incoming file only when explicitly enabled (default: false = preserve). */
  removeMissingPartsOnUpdate?: boolean;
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
    removeMissingPartsOnUpdate = false,
  } = params;

  const overrideByOrigKode = new Map<string, PartOverride>();
  for (const ov of partOverrides) overrideByOrigKode.set(ov.originalKode.trim(), ov);

  const overrideMatches: ImportOverrideMatch[] = [];

  const curPartsByKode = new Map<string, SparePart[]>();
  for (const p of currentParts) {
    const list = curPartsByKode.get(p.kode);
    if (list) list.push(p);
    else curPartsByKode.set(p.kode, [p]);
  }
  const matchedCurIds = new Set<string>();

  const incPartByKode = new Map<string, SparePart>();
  const seenIncomingKodes = new Map<string, number>();
  const usedMergedIds = new Set<string>();

  const partsAdded: PartDiffItem[] = [];
  const partsModified: PartDiffItem[] = [];
  const partsRemoved: PartDiffItem[] = [];
  let partsUnchangedCount = 0;

  const mergedParts: SparePart[] = [];

  const ensureUniqueId = (baseId: string, fallbackKode: string, occurrence: number): string => {
    const cleanBase = baseId || `${fallbackKode || 'ROW'}_${occurrence}`;
    if (!usedMergedIds.has(cleanBase)) {
      usedMergedIds.add(cleanBase);
      return cleanBase;
    }
    let suffix = Math.max(2, occurrence);
    let candidate = `${cleanBase}_dup${suffix}`;
    while (usedMergedIds.has(candidate)) {
      suffix++;
      candidate = `${cleanBase}_dup${suffix}`;
    }
    usedMergedIds.add(candidate);
    return candidate;
  };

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
        const resolvedMachineCode = ov.adjustedMachineCode || rawInc.machineCode;
        inc = {
          ...rawInc,
          kode: ov.adjustedKode || rawInc.kode,
          machineCode: resolvedMachineCode,
          isLetterPrefixed: resolvedMachineCode !== 'UMUM' && /^[A-Z]/.test(resolvedMachineCode),
          namaBarang: ov.adjustedNamaBarang || rawInc.namaBarang,
          satuan: ov.adjustedSatuan || rawInc.satuan,
          lokasi: ov.adjustedLokasi ? ov.adjustedLokasi : rawInc.lokasi,
          colorKey: ov.adjustedColorKey || rawInc.colorKey,
        };
      }
    }
    const occurrence = (seenIncomingKodes.get(inc.kode) || 0) + 1;
    seenIncomingKodes.set(inc.kode, occurrence);
    incPartByKode.set(inc.kode, inc);

    const existingList = curPartsByKode.get(inc.kode);
    const existing = existingList && existingList.length > 0 ? existingList.shift() : undefined;
    if (existing) matchedCurIds.add(existing.id);
    if (!existing) {
      const uniquePart: SparePart = {
        ...inc,
        id: ensureUniqueId(inc.id, inc.kode, occurrence),
      };
      partsAdded.push({ kode: uniquePart.kode, namaBarang: uniquePart.namaBarang, status: 'added', after: uniquePart });
      mergedParts.push(uniquePart);
    } else {
      // In Update mode, preserve local hashtags/notes if incoming doesn't carry any
      const baseCandidate: SparePart =
        mode === 'update' && preserveLocalAnnotationsOnUpdate
          ? {
              ...inc,
              id: existing.id,
              hashtags: inc.hashtags.length > 0 ? inc.hashtags : existing.hashtags,
              notes: inc.notes.length > 0 ? inc.notes : existing.notes,
              namaBarang: inc.namaBarang || existing.namaBarang,
            }
          : inc;
      const candidate: SparePart = {
        ...baseCandidate,
        id: ensureUniqueId(baseCandidate.id, baseCandidate.kode, occurrence),
      };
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
    if (!matchedCurIds.has(cur.id)) {
      if (mode === 'update' && !removeMissingPartsOnUpdate) {
        mergedParts.push({
          ...cur,
          id: ensureUniqueId(cur.id, cur.kode, 1),
        });
      } else {
        partsRemoved.push({
          kode: cur.kode,
          namaBarang: cur.namaBarang,
          status: 'removed',
          before: cur,
        });
      }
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
      const isAutoGenName = (name: string): boolean =>
        /^(?:Mesin\s+\S+|Unit\s+Subkode\s+\S+|Kelompok\s+Subkode\s+\S+|Umum\s*\/\s*Tanpa\s+Kode\s+Mesin)$/i.test(
          name.trim(),
        );
      const resolvedName =
        mode === 'update'
          ? inc.name && (!ex.name || isAutoGenName(ex.name) || !isAutoGenName(inc.name))
            ? inc.name
            : ex.name || inc.name
          : inc.name;
      const candidate: Machine =
        mode === 'update'
          ? {
              ...inc,
              name: resolvedName,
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
    mergedParts,
    mergedMachines: mode === 'replace' ? incomingMachines : mergedMachines,
    mergedDimensionRefs: Array.from(refMap.values()),
  };
}
