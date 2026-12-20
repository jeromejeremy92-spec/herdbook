// Namibian vaccination programme for cattle, sheep and goats.
//
// "compulsory" items are required by the Animal Health Regulations, 2018
// (Government Gazette 6803, GN 358 under the Animal Health Act 1 of 2011).
// "state" items are done by the Directorate of Veterinary Services (DVS) in the
// areas where they apply. Everything else is the standard recommended programme
// used by Namibian farmers. Always follow the product label and your state vet.

import { addMonths, addDays, ageMonths, todayISO, daysBetween } from './util.js';
import { classInfo } from './model.js';

export const PROGRAMME_VERSION = '2026-12';

export const VACCINES = [
  // ---------------- Cattle ----------------
  {
    key: 'anthrax_c', name: 'Anthrax (miltsiekte)', species: ['cattle'], status: 'compulsory',
    law: 'Animal Health Regulations 2018, reg. 71',
    minAgeMonths: 3, doses: 1, repeatMonths: 12, months: [3, 4],
    timing: 'All cattle older than 3 months, once every 12 months. Many Namibian farmers vaccinate in March–April.',
    notes: 'Live spore vaccine: do not give antibiotics around the time of vaccination (see label). Keep proof — a veterinary official may ask to see it, and buyers want it.',
    products: 'Anthrax Spore Vaccine',
  },
  {
    key: 'brucella_c', name: 'Brucellosis (heifers)', species: ['cattle'], status: 'compulsory',
    law: 'Animal Health Regulations 2018, reg. 77',
    sex: 'F', minAgeMonths: 4, maxAgeMonths: 8, doses: 1, repeatMonths: null,
    timing: 'Heifer calves once, normally at 4–8 months old.',
    notes: 'Strain 19 (S19) or RB51 vaccine, given by or under a veterinarian; the state vet sets the place and time. Heifers already older than 8 months: ask the vet about RB51. Never vaccinate bulls with S19.',
    products: 'Brucella S19 / RB51',
  },
  {
    key: 'botulism_c', name: 'Botulism (lamsiekte)', species: ['cattle'], status: 'recommended',
    minAgeMonths: 3, doses: 2, boosterWeeks: 4, repeatMonths: 12, months: [3, 4, 9, 10],
    timing: 'First time: 2 injections 4–6 weeks apart, then once a year.',
    notes: 'Very important in Namibia: phosphate-poor veld makes cattle chew bones and carcasses. Combine with a phosphate lick.',
    products: 'Botulism vaccine (e.g. bivalent C & D)',
  },
  {
    key: 'bq_c', name: 'Black quarter (sponsiekte)', species: ['cattle'], status: 'recommended',
    minAgeMonths: 3, doses: 1, repeatMonths: 12, months: [3, 4],
    timing: 'Calves from 3 months, then yearly — at least until 2–3 years old; most farmers do the whole herd every year.',
    notes: 'Often given on the same day as anthrax (different site/side of the neck — check the label).',
    products: 'Blackleg / Black quarter vaccine',
  },
  {
    key: 'lsd', name: 'Lumpy skin disease (knopvelsiekte)', species: ['cattle'], status: 'recommended',
    minAgeMonths: 6, doses: 1, repeatMonths: 12, months: [9, 10, 11],
    timing: 'Once a year, before the rains (September–November). Calves of vaccinated cows from 6 months.',
    notes: 'In an outbreak the state vet may order vaccination of all in-contact cattle.',
    products: 'Lumpy Skin Disease vaccine',
  },
  {
    key: 'rvf_c', name: 'Rift Valley fever', species: ['cattle'], status: 'recommended',
    minAgeMonths: 6, doses: 1, repeatMonths: 12, months: [9, 10, 11],
    timing: 'Once a year before the rains, especially in wet years.',
    notes: 'Live vaccine must NOT be given to pregnant animals — use the inactivated vaccine for them. DVS can make it compulsory in an outbreak (reg. 144). Zoonosis: protects people.',
    products: 'RVF live / inactivated',
  },
  {
    key: 'cbpp', name: 'Lung sickness (CBPP)', species: ['cattle'], status: 'state',
    law: 'Animal Health Regulations 2018, regs. 154–155',
    minAgeMonths: 0, doses: 1, repeatMonths: 12, defaultOff: true,
    timing: 'North of the Veterinary Cordon Fence only — DVS vaccinates; you must present your cattle.',
    notes: 'Record it here so it appears on your certificate. Treatment of CBPP is prohibited (reg. 156).',
    products: 'CBPP vaccine (DVS)',
  },
  {
    key: 'fmd', name: 'Foot-and-mouth disease', species: ['cattle'], status: 'state',
    minAgeMonths: 0, doses: 1, repeatMonths: 6, defaultOff: true,
    timing: 'Only in FMD control zones north of the Veterinary Cordon Fence, as directed by DVS. Never in the FMD-free zone.',
    notes: 'Done by DVS only.',
    products: 'FMD vaccine (DVS)',
  },
  {
    key: 'pasteurella_c', name: 'Pasteurellosis (cattle)', species: ['cattle'], status: 'optional',
    minAgeMonths: 3, doses: 2, boosterWeeks: 4, repeatMonths: 12, defaultOff: true,
    timing: 'Before weaning, transport or feedlot; 2 injections the first time, then yearly.',
    notes: 'Useful for weaners going to auction or feedlot.',
  },
  {
    key: 'bef', name: 'Three-day stiffsickness', species: ['cattle'], status: 'optional',
    minAgeMonths: 6, doses: 2, boosterWeeks: 4, repeatMonths: 12, months: [9, 10, 11], defaultOff: true,
    timing: 'Before summer rains; 2 injections the first time, then yearly.',
  },

  // ---------------- Sheep & goats ----------------
  {
    key: 'pk', name: 'Pulpy kidney (bloednier)', species: ['sheep', 'goat'], status: 'recommended',
    minAgeMonths: 3, doses: 2, boosterWeeks: 4, repeatMonths: 12,
    timing: 'Lambs/kids from 3 months: 2 injections 4–6 weeks apart, then yearly.',
    notes: 'Booster ewes/does 4–6 weeks before lambing so lambs are protected through the first milk. Goats may need a booster every 6 months.',
    products: 'Pulpy kidney / multi-clostridial vaccine',
  },
  {
    key: 'pasteurella_s', name: 'Pasteurellosis (sheep & goats)', species: ['sheep', 'goat'], status: 'recommended',
    minAgeMonths: 3, doses: 2, boosterWeeks: 4, repeatMonths: 12,
    timing: '2 injections 4–6 weeks apart the first time, then yearly.',
    notes: 'Often combined with pulpy kidney in one programme.',
  },
  {
    key: 'botulism_s', name: 'Botulism (sheep & goats)', species: ['sheep', 'goat'], status: 'recommended',
    minAgeMonths: 3, doses: 2, boosterWeeks: 4, repeatMonths: 12,
    timing: '2 injections 4–6 weeks apart the first time, then yearly.',
  },
  {
    key: 'bluetongue', name: 'Bluetongue', species: ['sheep'], status: 'recommended',
    minAgeMonths: 6, doses: 1, repeatMonths: 12, months: [7, 8, 9],
    timing: 'Once a year, before the summer rains and midges.',
    notes: 'Live vaccine: not in early pregnancy and not during mating season. Some products come as 3 bottles given weeks apart — follow the label. Only needed where bluetongue occurs.',
  },
  {
    key: 'rvf_s', name: 'Rift Valley fever (sheep & goats)', species: ['sheep', 'goat'], status: 'recommended',
    minAgeMonths: 6, doses: 1, repeatMonths: 12, months: [9, 10, 11],
    timing: 'Once a year before the rains, especially in wet years.',
    notes: 'Live vaccine must NOT be given to pregnant animals — use the inactivated vaccine for them.',
  },
  {
    key: 'rev1', name: 'Brucellosis Rev 1 (goats)', species: ['goat'], status: 'recommended',
    sex: 'F', minAgeMonths: 3, maxAgeMonths: 6, doses: 1, repeatMonths: null,
    timing: 'Female kids once, at 3–4 months old. Never repeat.',
    notes: 'Through your state vet. Also protects people against Malta fever from goat milk.',
  },
  {
    key: 'anthrax_s', name: 'Anthrax (sheep & goats)', species: ['sheep', 'goat'], status: 'optional',
    minAgeMonths: 3, doses: 1, repeatMonths: 12, months: [3, 4], defaultOff: true,
    timing: 'Yearly where anthrax occurs (not compulsory for small stock).',
  },
  {
    key: 'enzootic', name: 'Enzootic abortion', species: ['sheep', 'goat'], status: 'optional',
    sex: 'F', minAgeMonths: 5, doses: 1, repeatMonths: 12, defaultOff: true,
    timing: 'Ewes/does about 4 weeks before mating.',
  },
];

export const TREATMENTS = [
  { key: 'deworm', name: 'Dosing / deworming' },
  { key: 'dip', name: 'Dipping / tick or fly control' },
  { key: 'scab', name: 'Sheep scab treatment (regs. 54–62)' },
  { key: 'mineral', name: 'Vitamins / minerals / phosphate' },
  { key: 'antibiotic', name: 'Antibiotic / sick-animal treatment' },
  { key: 'other', name: 'Other treatment' },
];

export const STATUS_LABEL = {
  compulsory: 'Compulsory (law)',
  state: 'State vet (DVS) only',
  recommended: 'Recommended',
  optional: 'Optional',
};

/** Merge built-in programme with farm settings (enabled flags) and custom vaccines. */
export function programme(settings = {}) {
  const plan = settings.vaccinePlan || {};
  const custom = (settings.customVaccines || []).map(v => ({ status: 'optional', doses: 1, minAgeMonths: 0, ...v, custom: true }));
  return [...VACCINES, ...custom].map(v => ({ ...v, enabled: plan[v.key]?.enabled ?? !v.defaultOff }));
}

export function vaccineByKey(key, settings) {
  return programme(settings).find(v => v.key === key) || null;
}

export function applies(v, animal) {
  if (!v.species.includes(animal.species)) return false;
  if (v.sex) {
    const c = classInfo(animal.species, animal.cls);
    if (!c || c.sex !== v.sex) return false;
  }
  return true;
}

/**
 * Where does `animal` stand for vaccine `v`?
 * `records` = this animal's health records (any order).
 * Returns { state, due, last, given, text }
 *   state: 'na' | 'too-young' | 'due' | 'overdue' | 'soon' | 'ok' | 'done' | 'missed'
 */
export function vaccineStatus(v, animal, records, today = todayISO()) {
  if (!applies(v, animal)) return { state: 'na' };
  const given = records
    .filter(r => r.kind === 'health' && r.type === 'vaccine' && r.vaccineKey === v.key && !r.deleted)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const last = given[given.length - 1] || null;
  const age = ageMonths(animal.birthDate, today);

  if (!last) {
    if (age != null && age < (v.minAgeMonths || 0)) {
      return { state: 'too-young', due: addMonths(animal.birthDate, v.minAgeMonths), given: 0, text: 'Too young' };
    }
    if (v.repeatMonths == null && v.maxAgeMonths != null && age != null && age > v.maxAgeMonths) {
      return { state: 'missed', given: 0, text: `Not done — now older than ${v.maxAgeMonths} months, ask the vet` };
    }
    const due = animal.birthDate && v.minAgeMonths ? addMonths(animal.birthDate, v.minAgeMonths) : today;
    const late = daysBetween(due, today) > 30;
    return { state: late ? 'overdue' : 'due', due: due > today ? today : due, given: 0, text: 'Never vaccinated' };
  }

  // Primary course not finished (e.g. 2nd botulism injection).
  const doses = v.doses || 1;
  if (doses > 1 && v.boosterWeeks) {
    // count doses in the current course: consecutive records less than ~3 months apart
    let course = 1;
    for (let i = given.length - 1; i > 0; i--) {
      if (daysBetween(given[i - 1].date, given[i].date) <= 90) course++;
      else break;
    }
    const neverBoosted = given.length < doses || (course < doses && daysBetween(last.date, today) <= 120);
    if (neverBoosted && course < doses) {
      const due = last.nextDue || addDays(last.date, v.boosterWeeks * 7);
      return withTiming({ due, last, given: given.length, text: `Booster (dose ${course + 1} of ${doses})` }, today);
    }
  }

  if (v.repeatMonths == null) return { state: 'done', last, given: given.length, text: 'Done (once only)' };

  const due = last.nextDue || addMonths(last.date, v.repeatMonths);
  return withTiming({ due, last, given: given.length, text: '' }, today);
}

function withTiming(o, today) {
  const d = daysBetween(today, o.due);
  o.state = d < 0 ? 'overdue' : d <= 30 ? 'soon' : 'ok';
  return o;
}

/** Next due date to store on a new vaccine record. */
export function nextDueFor(v, dateISO, priorCount = 0) {
  if (!v) return null;
  if ((v.doses || 1) > 1 && v.boosterWeeks && priorCount + 1 < v.doses) return addDays(dateISO, v.boosterWeeks * 7);
  if (v.repeatMonths == null) return null;
  return addMonths(dateISO, v.repeatMonths);
}

export function monthNames(months) {
  const N = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return (months || []).map(m => N[m - 1]).join(', ');
}

export const SOURCES = [
  { label: 'Animal Health Regulations 2018 (Government Gazette 6803, GN 358) — regs. 33, 71, 77, 144, 154–156', url: 'https://www.van.org.na/pdf/Animal%20Health%20Act%20Regulations%202018.pdf' },
  { label: 'NamLITS — Namibia Livestock Identification and Traceability System (DVS)', url: 'https://mawlr.gov.na/documents/268157/1135193/Namibia+Livestock+Identification+and+Traceability+System.pdf' },
  { label: 'Meatco/LLPB ear-tag information', url: 'https://nammic.com.na/eartags-general-information/' },
  { label: 'Vaccinate livestock on time (The Villager, Namibia)', url: 'http://www.thevillager.com.na/articles/6117/Vaccinate-livestock-on-time-' },
  { label: 'Vaccination guidelines for small stock (Republikein)', url: 'https://www.republikein.com.na/nuus/vaccination-guidelines-for-small-stock/' },
  { label: 'Pulpyvax label (MSD Animal Health)', url: 'https://www.msd-animal-health.co.za/products/pulpyvax/' },
];

