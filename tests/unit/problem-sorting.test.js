/* Body systems (ICD chapters, Oncology, Z codes by related system, name-based guess) and the four problem sort orders. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const H = require('../helpers.js');
const E = H.E;

const I10 = 'http://hl7.org/fhir/sid/icd-10-cm', I9 = 'http://hl7.org/fhir/sid/icd-9-cm', SCT = 'http://snomed.info/sct';
const prob = (id, text, coding, date) => ({ resourceType: 'Condition', id, clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: 'active' }] }, code: { text, coding }, subject: { reference: 'Patient/p1' }, recordedDate: date });
async function load(...res) { H.fresh(); await H.importText('x.json', H.fhirBundle(H.PAT, ...res)); return H.ofKind('problem').map(x => x.r); }
const byName = (rs, n) => rs.find(r => E.describe(r).name === n);

test('ICD-10 chapters give the body system; neoplasms are Oncology; chapter boundaries are exact', () => {
  const S = c => E.icdSystem('ICD-10-CM', c);
  assert.equal(S('A41.9'), 'infectious'); assert.equal(S('C34.90'), 'oncology'); assert.equal(S('D49.0'), 'oncology', 'D00-D49 are neoplasms'); assert.equal(S('D50.9'), 'blood');
  assert.equal(S('E11.9'), 'endocrine'); assert.equal(S('F32.9'), 'mental'); assert.equal(S('G43.909'), 'nervous'); assert.equal(S('H25.9'), 'eye'); assert.equal(S('H66.90'), 'ear');
  assert.equal(S('I10'), 'circulatory'); assert.equal(S('J45.909'), 'respiratory'); assert.equal(S('K21.9'), 'digestive'); assert.equal(S('L20.9'), 'skin'); assert.equal(S('M54.5'), 'musculoskeletal');
  assert.equal(S('N18.3'), 'genitourinary'); assert.equal(S('O09.90'), 'pregnancy'); assert.equal(S('O9A.2'), 'pregnancy'); assert.equal(S('P07.30'), 'perinatal'); assert.equal(S('Q90.9'), 'congenital');
  assert.equal(S('R05.9'), 'symptoms'); assert.equal(S('S72.001A'), 'injury'); assert.equal(S('W19.XXXA'), 'injury'); assert.equal(S('U07.1'), 'infectious'); assert.equal(S('U99'), null);
  assert.equal(E.icdSystem('ICD-10', 'I10'), 'circulatory'); assert.equal(S('e11.9'), 'endocrine'); assert.equal(S(''), null);
});

test('Z codes sit under the related system; Z codes with no related system are unclassified', () => {
  const S = c => E.icdSystem('ICD-10-CM', c);
  assert.equal(S('Z87.891'), 'mental', 'history of nicotine dependence'); assert.equal(S('Z79.4'), 'endocrine', 'long-term insulin'); assert.equal(S('Z85.3'), 'oncology', 'personal history of breast cancer');
  assert.equal(S('Z12.11'), 'oncology', 'colon cancer screening'); assert.equal(S('Z95.0'), 'circulatory', 'pacemaker'); assert.equal(S('Z99.2'), 'genitourinary', 'dialysis'); assert.equal(S('Z96.651'), 'musculoskeletal', 'knee replacement');
  assert.equal(S('Z33.1'), 'pregnancy'); assert.equal(S('Z88.0'), 'blood', 'allergy status'); assert.equal(S('Z23'), 'infectious', 'immunization'); assert.equal(S('Z87.01'), 'respiratory', 'history of pneumonia');
  assert.equal(S('Z00.00'), null, 'general exam'); assert.equal(S('Z59.0'), null, 'homelessness'); assert.equal(S('Z79.899'), null);
});

test('ICD-9 codes map to the same systems by number range', () => {
  const S = c => E.icdSystem('ICD-9-CM', c);
  assert.equal(S('250.00'), 'endocrine'); assert.equal(S('174.9'), 'oncology'); assert.equal(S('285.9'), 'blood'); assert.equal(S('279.3'), 'blood'); assert.equal(S('311'), 'mental'); assert.equal(S('401.9'), 'circulatory');
  assert.equal(S('493.90'), 'respiratory'); assert.equal(S('530.81'), 'digestive'); assert.equal(S('599.0'), 'genitourinary'); assert.equal(S('715.90'), 'musculoskeletal'); assert.equal(S('786.50'), 'symptoms'); assert.equal(S('820.8'), 'injury');
  assert.equal(S('V10.3'), 'oncology'); assert.equal(S('V70.0'), null);
});

test('without an ICD code the name is used only when it clearly points to one system', () => {
  const N = E.nameSystem;
  assert.equal(N('Chronic kidney disease stage 3'), 'genitourinary'); assert.equal(N('Viral sinusitis (disorder)'), 'respiratory'); assert.equal(N('Type 2 DM'), 'endocrine'); assert.equal(N('HTN'), 'circulatory'); assert.equal(N('Chronic cough'), 'symptoms');
  assert.equal(N('Lung cancer'), 'oncology', 'a cancer word wins over an organ word'); assert.equal(N('Gestational diabetes'), 'pregnancy', 'a pregnancy word wins'); assert.equal(N('Osteoporotic fracture'), 'musculoskeletal');
  assert.equal(N('Anemia in chronic kidney disease'), null, 'two systems: not placed'); assert.equal(N('Full-time employment (finding)'), null); assert.equal(N('Stress (finding)'), null); assert.equal(N('Medication review due (situation)'), null); assert.equal(N(''), null);
});

test('a unified problem takes its body system from its ICD codes, else from its names, else Unclassified', async () => {
  const rs = await load(
    prob('a', 'Type 2 diabetes mellitus', [{ system: SCT, code: '44054006' }, { system: I10, code: 'E11.9' }], '2024-01-10'), prob('b', 'DM2', [{ system: SCT, code: '44054006' }], '2023-06-01'),      // grouped by the shared SNOMED code
    prob('c', 'Hypertension', [], '2022-01-01'), prob('d', 'Full-time employment (finding)', [{ system: SCT, code: '160903007' }], '2021-01-01'),
    prob('e', 'Personal history of nicotine dependence', [{ system: I10, code: 'Z87.891' }], '2020-01-01'));
  const g = E.sortProblems(rs, 'problem', 'desc').groups; const sys = n => g.get(byName(rs, n));
  assert.equal(sys('DM2').system, 'endocrine'); assert.equal(sys('DM2').how, 'icd', 'the group has an ICD member');
  assert.equal(sys('Hypertension').system, 'circulatory'); assert.equal(sys('Hypertension').how, 'name');
  assert.equal(sys('Full-time employment (finding)').system, 'unclassified'); assert.equal(sys('Full-time employment (finding)').how, 'none');
  assert.equal(sys('Personal history of nicotine dependence').system, 'mental');
  assert.equal(sys('DM2').code, 'E11.9'); assert.equal(sys('Hypertension').code, '');
});

const SET = [
  prob('p1', 'Asthma', [{ system: I10, code: 'J45.909' }], '2023-07-07'), prob('p2', 'Type 2 diabetes mellitus', [{ system: I10, code: 'E11.9' }], '2024-01-10'), prob('p3', 'Diabetes mellitus type 2', [{ system: I10, code: 'E11.65' }], '2022-04-04'),
  prob('p4', 'Essential hypertension', [{ system: I9, code: '401.9' }], '2025-03-08'), prob('p5', 'Breast cancer', [{ system: I10, code: 'C50.919' }], '2021-05-05'), prob('p6', 'Stress (finding)', [{ system: SCT, code: '73595000' }], '2024-02-02'),
  prob('p7', 'Chronic cough', [{ system: SCT, code: '68154008' }], '2025-03-01'), prob('p8', 'Depression', [{ system: I10, code: 'F32.9' }], '2020-09-09'), prob('p9', 'Heart murmur', [{ system: SCT, code: '88610006' }], '')];
const names = (o, rs) => o.rows.map(r => E.describe(r).name + (E.describe(r).date ? ' ' + E.describe(r).date.slice(0, 4) : ' undated'));

test('sort by body system: systems in chapter order with Oncology after infections, then problem, then date; Unclassified last', async () => {
  const rs = await load(...SET); const o = E.sortProblems(rs, 'system', 'desc');
  assert.deepEqual(names(o, rs), ['Breast cancer 2021', 'Type 2 diabetes mellitus 2024', 'Diabetes mellitus type 2 2022', 'Depression 2020', 'Essential hypertension 2025', 'Asthma 2023', 'Chronic cough 2025', 'Heart murmur undated', 'Stress (finding) 2024']);
  assert.deepEqual([...o.startsSystem].map(r => o.groups.get(r).system), ['oncology', 'endocrine', 'mental', 'circulatory', 'respiratory', 'symptoms', 'unclassified']);
  assert.equal(o.groups.get(byName(rs, 'Chronic cough')).how, 'name');
});

test('sort by ICD code: ICD-10 groups ascending, then ICD-9-only groups, then groups without an ICD code', async () => {
  const rs = await load(...SET); const o = E.sortProblems(rs, 'icd', 'desc');
  assert.deepEqual(names(o, rs), ['Breast cancer 2021', 'Type 2 diabetes mellitus 2024', 'Diabetes mellitus type 2 2022', 'Depression 2020', 'Asthma 2023', 'Essential hypertension 2025', 'Chronic cough 2025', 'Heart murmur undated', 'Stress (finding) 2024']);
  assert.equal(o.groups.get(byName(rs, 'Type 2 diabetes mellitus')).code, 'E11.65');
});

test('sort by unified problem and by date, newest or oldest first, undated last', async () => {
  const rs = await load(...SET);
  assert.deepEqual(names(E.sortProblems(rs, 'problem', 'desc'), rs), ['Asthma 2023', 'Breast cancer 2021', 'Chronic cough 2025', 'Depression 2020', 'Type 2 diabetes mellitus 2024', 'Diabetes mellitus type 2 2022', 'Essential hypertension 2025', 'Heart murmur undated', 'Stress (finding) 2024']);
  assert.deepEqual(names(E.sortProblems(rs, 'problem', 'asc'), rs).slice(4, 6), ['Diabetes mellitus type 2 2022', 'Type 2 diabetes mellitus 2024']);
  assert.deepEqual(names(E.sortProblems(rs, 'date', 'desc'), rs), ['Essential hypertension 2025', 'Chronic cough 2025', 'Stress (finding) 2024', 'Type 2 diabetes mellitus 2024', 'Asthma 2023', 'Diabetes mellitus type 2 2022', 'Breast cancer 2021', 'Depression 2020', 'Heart murmur undated']);
  assert.deepEqual(names(E.sortProblems(rs, 'date', 'asc'), rs).slice(0, 2).concat(names(E.sortProblems(rs, 'date', 'asc'), rs).slice(-1)), ['Depression 2020', 'Breast cancer 2021', 'Heart murmur undated']);
});
