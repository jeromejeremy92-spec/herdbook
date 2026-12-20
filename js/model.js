// Species, classes and statuses. Pure data; shared by UI, reports and tests.

export const SPECIES = {
  cattle: {
    label: 'Cattle', one: 'Cow/Bull', icon: '🐄',
    classes: [
      { key: 'bull', label: 'Bull', sex: 'M' },
      { key: 'ox', label: 'Ox (castrated bull)', short: 'Ox', sex: 'M', castrated: true },
      { key: 'cow', label: 'Cow', sex: 'F' },
      { key: 'heifer', label: 'Heifer', sex: 'F' },
      { key: 'calf_m', label: 'Bull calf', sex: 'M', young: true },
      { key: 'calf_mc', label: 'Tolly / castrated calf', short: 'Tolly', sex: 'M', castrated: true, young: true },
      { key: 'calf_f', label: 'Heifer calf', sex: 'F', young: true },
    ],
  },
  sheep: {
    label: 'Sheep', one: 'Sheep', icon: '🐑',
    classes: [
      { key: 'ram', label: 'Ram', sex: 'M' },
      { key: 'wether', label: 'Hamel / wether (castrated)', short: 'Hamel', sex: 'M', castrated: true },
      { key: 'ewe', label: 'Ewe', sex: 'F' },
      { key: 'lamb_m', label: 'Ram lamb', sex: 'M', young: true },
      { key: 'lamb_f', label: 'Ewe lamb', sex: 'F', young: true },
    ],
  },
  goat: {
    label: 'Goats', one: 'Goat', icon: '🐐',
    classes: [
      { key: 'buck', label: 'Buck (ram goat)', short: 'Buck', sex: 'M' },
      { key: 'gwether', label: 'Kapater / castrated', short: 'Kapater', sex: 'M', castrated: true },
      { key: 'doe', label: 'Doe (ewe goat)', short: 'Doe', sex: 'F' },
      { key: 'kid_m', label: 'Male kid', sex: 'M', young: true },
      { key: 'kid_f', label: 'Female kid', sex: 'F', young: true },
    ],
  },
};

export const SPECIES_KEYS = Object.keys(SPECIES);

export function classInfo(species, cls) {
  return SPECIES[species]?.classes.find(c => c.key === cls) || null;
}
export function classLabel(species, cls, short = true) {
  const c = classInfo(species, cls);
  if (!c) return cls || '—';
  return short ? c.short || c.label : c.label;
}
export function sexLabel(a) {
  const c = classInfo(a.species, a.cls);
  if (!c) return '';
  return c.sex === 'M' ? (c.castrated ? 'Male (castrated)' : 'Male') : 'Female';
}

/** Statuses. "active" animals are expected at counts. */
export const STATUSES = {
  active: { label: 'On farm', out: false },
  missing: { label: 'Missing', out: false },
  sold: { label: 'Sold', out: true },
  slaughtered: { label: 'Slaughtered', out: true },
  dead: { label: 'Died', out: true },
  stolen: { label: 'Stolen', out: true },
  moved: { label: 'Moved to other farm', out: true },
};

/** Animals we expect to find when counting (missing ones too: we hope to find them). */
export const isOnFarm = a => !a.deleted && (a.status === 'active' || a.status === 'missing' || !a.status);

/** Suggest a class upgrade when a young animal is past weaning/maturity. */
export function classAgeWarning(a, ageM) {
  if (ageM == null) return null;
  const c = classInfo(a.species, a.cls);
  if (!c) return null;
  if (a.species === 'cattle' && c.young && ageM >= 12) {
    const to = c.sex === 'F' ? 'Heifer' : c.castrated ? 'Ox' : 'Bull';
    return `Listed as ${c.short || c.label} but is ${ageM} months old — change to ${to}?`;
  }
  if (a.species !== 'cattle' && c.young && ageM >= 9) {
    return `Listed as ${c.short || c.label} but is ${ageM} months old — update class?`;
  }
  if (a.species === 'cattle' && a.cls === 'heifer' && ageM >= 36) {
    return `Heifer is ${ageM} months old — change to Cow?`;
  }
  return null;
}
