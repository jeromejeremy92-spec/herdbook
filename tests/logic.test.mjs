// Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { matchTag, searchTags, parseQuery, duplicateTags } from '../js/tags.js';
import { VACCINES, vaccineStatus, nextDueFor, programme, monthWindows, plannedNext, windowsLabel } from '../js/vaccines.js';
import { mergeRecord, dedupeSightings } from '../js/merge.js';
import { addMonths, ageMonths, daysBetween, cloudId, isUuid } from '../js/util.js';
import { classAgeWarning } from '../js/model.js';

const herd = ['9125648', '9125649', '9135648', '9125600', '123456789', 'VS0042'].map((tag, i) => ({ id: 'a' + i, tag }));

test('example from the farmer: 912 then 48 finds 9125648', () => {
  for (const q of ['912 48', '912.48', '912*48', '91248']) {
    const r = searchTags(herd, q);
    assert.ok(r.length >= 1, q);
    assert.equal(r[0].animal.tag, '9125648', q);
  }
});

test('912.48 does not match tags that do not end in 48', () => {
  const r = searchTags(herd, '912.48').map(x => x.animal.tag);
  assert.ok(!r.includes('9125649'));
  assert.ok(!r.includes('9125600'));
  assert.ok(!r.includes('9135648')); // 913… does not contain 912
  assert.deepEqual(r, ['9125648']);
});

test('exact tag ranks first', () => {
  assert.equal(searchTags(herd, '9125648')[0].score, 100);
});

test('last digits only', () => {
  const r = searchTags(herd, '5649');
  assert.equal(r[0].animal.tag, '9125649');
});

test('letters in tags and highlighting ranges', () => {
  const m = matchTag('VS0042', 'vs 42');
  assert.ok(m);
  assert.deepEqual(m.ranges, [[0, 2], [4, 6]]);
});

test('no match returns empty', () => {
  assert.deepEqual(searchTags(herd, '777'), []);
  assert.deepEqual(parseQuery('  '), []);
});

test('duplicate tags are found', () => {
  const d = duplicateTags([{ id: 1, tag: '9125648' }, { id: 2, tag: '912 5648' }, { id: 3, tag: '1' }]);
  assert.equal(d.length, 1);
  assert.equal(d[0].animals.length, 2);
});

const V = k => VACCINES.find(v => v.key === k);
const cow = { id: 'c1', species: 'cattle', cls: 'cow', birthDate: '2020-01-10' };
const rec = (key, date, extra = {}) => ({ kind: 'health', type: 'vaccine', vaccineKey: key, date, ...extra });

test('anthrax: compulsory yearly, planned March–April, never later than 12 months', () => {
  assert.equal(vaccineStatus(V('anthrax_c'), cow, [], '2026-12-20').state, 'overdue');
  const st = vaccineStatus(V('anthrax_c'), cow, [rec('anthrax_c', '2026-03-15')], '2026-12-20');
  assert.equal(st.state, 'ok');
  assert.equal(st.due, '2027-03-01');
  assert.equal(st.by, '2027-03-15'); // the law: within 12 months, even though the window runs to April
  assert.equal(vaccineStatus(V('anthrax_c'), cow, [rec('anthrax_c', '2026-03-15')], '2027-03-05').state, 'due');
  assert.equal(vaccineStatus(V('anthrax_c'), cow, [rec('anthrax_c', '2026-03-15')], '2027-03-16').state, 'overdue');
  assert.equal(vaccineStatus(V('anthrax_c'), cow, [rec('anthrax_c', '2025-03-15')], '2026-12-20').state, 'overdue');
});

test('anthrax: calf under 3 months is too young', () => {
  const calf = { species: 'cattle', cls: 'calf_f', birthDate: '2026-11-01' };
  const st = vaccineStatus(V('anthrax_c'), calf, [], '2026-12-20');
  assert.equal(st.state, 'too-young');
  assert.equal(st.due, '2027-02-01');
});

test('brucellosis: heifers only, once, missed when too old', () => {
  const bull = { species: 'cattle', cls: 'bull', birthDate: '2026-06-01' };
  assert.equal(vaccineStatus(V('brucella_c'), bull, [], '2026-12-20').state, 'na');
  const heiferCalf = { species: 'cattle', cls: 'calf_f', birthDate: '2026-07-01' };
  assert.ok(['due', 'overdue'].includes(vaccineStatus(V('brucella_c'), heiferCalf, [], '2026-12-20').state));
  assert.equal(vaccineStatus(V('brucella_c'), heiferCalf, [rec('brucella_c', '2026-12-01')], '2027-12-20').state, 'done');
  const old = { species: 'cattle', cls: 'heifer', birthDate: '2024-01-01' };
  assert.equal(vaccineStatus(V('brucella_c'), old, [], '2026-12-20').state, 'missed');
});

test('botulism: booster 4 weeks after first injection, then yearly', () => {
  const st1 = vaccineStatus(V('botulism_c'), cow, [rec('botulism_c', '2026-12-01')], '2026-12-20');
  assert.equal(st1.due, '2026-12-29');
  assert.match(st1.text, /dose 2 of 2/);
  const st2 = vaccineStatus(V('botulism_c'), cow, [rec('botulism_c', '2026-11-01'), rec('botulism_c', '2026-12-01')], '2026-12-20');
  assert.equal(st2.due, '2027-03-01'); // course finished in December: next round with the herd in March
  assert.equal(nextDueFor(V('botulism_c'), '2026-12-01', 0), '2026-12-29');
  assert.equal(nextDueFor(V('botulism_c'), '2026-12-29', 1), '2027-03-01');
  // without planned months it is the plain yearly interval
  const plain = { ...V('botulism_c'), months: [] };
  assert.equal(nextDueFor(plain, '2026-12-29', 1), '2027-12-29');
});

test('planned months: windows, twice a year, farm changes', () => {
  assert.deepEqual(monthWindows([3, 4]), [{ start: 3, len: 2 }]);
  assert.deepEqual(monthWindows([3, 9]), [{ start: 3, len: 1 }, { start: 9, len: 1 }]);
  assert.deepEqual(monthWindows([12, 1, 2]), [{ start: 12, len: 3 }]);
  assert.equal(windowsLabel([3, 4, 9]), 'Mar–Apr and Sep');
  // pulpy kidney: March and September
  const pk = V('pk');
  assert.equal(plannedNext(pk, '2026-03-12').due, '2026-09-01');
  assert.equal(plannedNext(pk, '2026-09-20').due, '2027-03-01');
  // lumpy skin: one window Sep–Nov; due from 1 Sep, overdue after 30 Nov
  const lsd = V('lsd');
  const n = plannedNext(lsd, '2026-10-05');
  assert.equal(n.due, '2027-09-01');
  assert.equal(n.by, '2027-11-30');
  // a catch-up dose in December comes back onto the plan the next March (within 12 months)
  assert.equal(plannedNext(V('anthrax_c'), '2026-12-10').due, '2027-03-01');
  // the farm moves anthrax to September
  const p = programme({ vaccinePlan: { anthrax_c: { months: [9] } } });
  const ax = p.find(v => v.key === 'anthrax_c');
  assert.deepEqual(ax.months, [9]);
  assert.deepEqual(ax.suggestedMonths, [3, 4]);
  assert.equal(vaccineStatus(ax, cow, [rec('anthrax_c', '2026-09-10')], '2027-09-03').state, 'due');
  assert.equal(vaccineStatus(ax, cow, [rec('anthrax_c', '2026-09-10')], '2027-09-03').due, '2027-09-01');
  // a date typed in by hand wins over the plan
  assert.equal(vaccineStatus(ax, cow, [rec('anthrax_c', '2026-09-10', { nextDue: '2027-01-15', nextDueManual: true })], '2026-12-20').due, '2027-01-15');
});

test('species filter: bluetongue is sheep only', () => {
  assert.equal(vaccineStatus(V('bluetongue'), { species: 'goat', cls: 'doe' }, [], '2026-12-20').state, 'na');
});

test('programme respects on/off settings and custom vaccines', () => {
  const p = programme({ vaccinePlan: { anthrax_c: { enabled: false } }, customVaccines: [{ key: 'c_x', name: 'Orf', species: ['sheep'], repeatMonths: 12 }] });
  assert.equal(p.find(v => v.key === 'anthrax_c').enabled, false);
  assert.equal(p.find(v => v.key === 'cbpp').enabled, false);
  assert.equal(p.find(v => v.key === 'c_x').enabled, true);
});

test('sync merge: newest edit wins, ties are deterministic', () => {
  const a = { id: 1, updatedAt: 100, deviceId: 'A', v: 'phone' };
  const b = { id: 1, updatedAt: 200, deviceId: 'B', v: 'ipad' };
  assert.equal(mergeRecord(a, b).keep.v, 'ipad');
  assert.equal(mergeRecord(b, a).keep.v, 'ipad');
  assert.equal(mergeRecord(b, a).push, true);
  assert.equal(mergeRecord(null, a).changed, true);
  const t1 = { id: 1, updatedAt: 5, deviceId: 'A' }, t2 = { id: 1, updatedAt: 5, deviceId: 'B' };
  assert.equal(mergeRecord(t1, t2).keep.deviceId, mergeRecord(t2, t1).keep.deviceId);
});

test('same animal ticked on two phones counts once', () => {
  const s = dedupeSightings([
    { id: 1, visitId: 'v', animalId: 'x', seenAt: 20 },
    { id: 2, visitId: 'v', animalId: 'x', seenAt: 10 },
    { id: 3, visitId: 'v', animalId: 'y', seenAt: 30 },
    { id: 4, visitId: 'v', animalId: 'z', seenAt: 30, deleted: true },
  ]);
  assert.equal(s.length, 2);
  assert.equal(s.find(x => x.animalId === 'x').id, 2);
});

test('date helpers', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(ageMonths('2026-01-15', '2026-12-20'), 11);
  assert.equal(daysBetween('2026-12-01', '2026-12-29'), 28);
});

test('class/age check suggests reclassifying old calves', () => {
  assert.match(classAgeWarning({ species: 'cattle', cls: 'calf_f' }, 14), /Heifer/);
  assert.equal(classAgeWarning({ species: 'cattle', cls: 'cow' }, 50), null);
});

test('cloud ids: every record is stored under a UUID, farm settings per account', async () => {
  const animal = { id: '3f1c2b9e-8a4d-4c1f-9b2e-7d6a5c4b3a21', kind: 'animal' };
  assert.equal(await cloudId(animal, 'acct-1'), animal.id); // real UUIDs pass through untouched
  const farm = { id: 'farm', kind: 'settings' };
  const a1 = await cloudId(farm, '11111111-1111-4111-8111-111111111111');
  const a1again = await cloudId(farm, '11111111-1111-4111-8111-111111111111');
  const a2 = await cloudId(farm, '22222222-2222-4222-8222-222222222222');
  assert.ok(isUuid(a1), a1);
  assert.equal(a1, a1again); // every device of one account agrees
  assert.notEqual(a1, a2);   // two accounts never clash
  await assert.rejects(cloudId(farm, null)); // never guess an id without an account
});
