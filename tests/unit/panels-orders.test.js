/* Standard lab panels (one page per panel and collection time) and the Orders tab data (order types, prescriber, verifying pharmacist). */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const H = require('../helpers.js');
const E = H.E;

const T1 = '2026-03-01T08:00:00Z', T0 = '2026-02-01T08:00:00Z';
const lab = (id, text, loinc, t, v, extra) => H.labObs(id, text, v, Object.assign({ code: { text, coding: loinc ? [{ system: 'http://loinc.org', code: loinc }] : [] }, effectiveDateTime: t }, extra || {}));
const CBC = [['WBC', '6690-2'], ['RBC', '789-8'], ['Hemoglobin', '718-7'], ['Hematocrit', '4544-3'], ['MCV', '787-2'], ['Platelets', '777-3']];
const DIFF = [['Neutrophils %', '770-8'], ['Lymphocytes %', '736-9'], ['Monocytes %', '5905-5'], ['Eosinophils %', '713-8'], ['Basophils %', '706-2']];
const BMP = [['Sodium', '2951-2'], ['Potassium', '2823-3'], ['Chloride', '2075-0'], ['CO2', '2028-9'], ['BUN', '3094-0'], ['Creatinine', '2160-0'], ['Glucose', '2345-7'], ['Calcium', '17861-6']];
const LFT = [['Total Protein', '2885-2'], ['Albumin', '1751-7'], ['Total Bilirubin', '1975-2'], ['Alk Phos', '6768-6'], ['ALT', '1742-6'], ['AST', '1920-8']];
const mk = (list, t, pre) => list.map(([n, c], i) => lab(pre + i, n, c, t, 5 + i));
async function load(...res) { H.fresh(); await H.importText('x.json', H.fhirBundle(H.PAT, ...res)); return E.labPanels(H.ofKind('lab').map(x => x.r)); }
const names = p => p.rows.map(r => E.describe(r).name);

test('CBC with differential and CMP collected together are separate pages', async () => {
  const pages = await load(...mk(CBC, T1, 'a'), ...mk(DIFF, T1, 'b'), ...mk(BMP, T1, 'c'), ...mk(LFT, T1, 'd'));
  assert.deepEqual(pages.map(p => p.panel), ['CBC with Differential', 'CMP']);
  assert.equal(pages[0].key, pages[1].key, 'same date and time');
  assert.equal(pages[0].rows.length, CBC.length + DIFF.length);
  assert.equal(pages[1].rows.length, BMP.length + LFT.length);
  assert.ok(names(pages[0]).includes('Neutrophils %') && !names(pages[0]).includes('Sodium'));
  assert.ok(names(pages[1]).includes('ALT') && names(pages[1]).includes('Sodium') && !names(pages[1]).includes('WBC'));
});

test('analytes decide between overlapping panels: CBC, BMP, hepatic, electrolytes', async () => {
  const lyte = BMP.slice(0, 4);
  assert.deepEqual((await load(...mk(CBC, T1, 'a'))).map(p => p.panel), ['CBC']);
  assert.deepEqual((await load(...mk(BMP, T1, 'a'))).map(p => p.panel), ['BMP']);
  assert.deepEqual((await load(...mk(LFT, T1, 'a'))).map(p => p.panel), ['Hepatic Function']);
  assert.deepEqual((await load(...mk(lyte, T1, 'a'))).map(p => p.panel), ['Electrolytes']);
  assert.deepEqual((await load(...mk(BMP, T1, 'a'), ...mk(LFT.slice(0, 2), T1, 'b'))).map(p => p.panel).sort(), ['BMP', 'Other Chemistry'], 'two liver tests alone are not a hepatic panel');
});

test('coagulation, lipid and other groups get their own pages; the name is used when there is no LOINC code', async () => {
  const pages = await load(lab('c1', 'INR', '6301-6', T1, 1.1), lab('c2', 'PT', null, T1, 12), lab('l1', 'Triglyceride', null, T1, 150), lab('l2', 'HDL Cholesterol', null, T1, 50), lab('t1', 'TSH', null, T1, 2.1), lab('w1', 'WBC', null, T1, 6));
  assert.deepEqual(pages.map(p => p.panel), ['CBC', 'Coagulation Panel', 'Lipid Panel', 'Thyroid / Endocrine']);
  assert.equal(pages.find(p => p.panel === 'Coagulation Panel').rows.length, 2);
});

test('a result whose printed name is not in the catalog is still grouped by its LOINC code (HbA1c is not part of the CBC)', async () => {
  const pages = await load(lab('h1', 'Hemoglobin A1c/Hemoglobin.total in Blood', '4548-4', T1, 6.1), lab('h2', 'Hemoglobin', '718-7', T1, 13));
  assert.deepEqual(pages.map(p => p.panel).sort(), ['CBC', 'Diabetes']);
});

test('different collection times are different pages, newest first', async () => {
  const pages = await load(...mk(CBC, T0, 'a'), ...mk(CBC, T1, 'b'), ...mk(BMP, T0, 'c'));
  assert.deepEqual(pages.map(p => p.key + ' ' + p.panel), ['2026-03-01T08:00 CBC', '2026-02-01T08:00 CBC', '2026-02-01T08:00 BMP']);
});

test('a DiagnosticReport name that is a standard panel decides placement; a CBC and its differential reported separately are one page', async () => {
  const a = mk(CBC, T1, 'a'), b = mk(DIFF, T1, 'b'), c = mk(BMP.slice(0, 4), T1, 'c');
  const dr = (id, text, obs) => ({ resourceType: 'DiagnosticReport', id, status: 'final', code: { text }, effectiveDateTime: T1, subject: { reference: 'Patient/p1' }, result: obs.map(o => ({ reference: 'Observation/' + o.id })) });
  const pages = await load(...a, ...b, ...c, dr('r1', 'CBC', a), dr('r2', 'Differential, Automated', b), dr('r3', 'Renal Function Panel', c));
  assert.deepEqual(pages.map(p => p.panel), ['CBC with Differential', 'Renal Function Panel']);
  assert.equal(pages[0].rows.length, CBC.length + DIFF.length);
});

test('urine and arterial results never fall into the blood chemistry panels', async () => {
  const pages = await load(lab('u1', 'Glucose', null, T1, 0, { specimen: { display: 'Urine' } }), lab('u2', 'Creatinine', null, T1, 90, { specimen: { display: 'Urine' } }), ...mk(BMP, T1, 'a'));
  assert.deepEqual(pages.map(p => p.panel), ['BMP', 'Urinalysis']);
  assert.equal(pages[0].rows.length, BMP.length);
});

test('C-CDA organizers keep their panel and the CBC and CMP at one time stay on separate pages', async () => {
  const obs = (code, name, v) => `<component><observation classCode="OBS" moodCode="EVN"><templateId root="2.16.840.1.113883.10.20.22.4.2"/><code code="${code}" codeSystem="2.16.840.1.113883.6.1" displayName="${name}"/><statusCode code="completed"/><effectiveTime value="20260301080000"/><value xsi:type="PQ" value="${v}" unit="mg/dL"/></observation></component>`;
  const org = (code, name, inner) => `<entry><organizer classCode="BATTERY" moodCode="EVN"><templateId root="2.16.840.1.113883.10.20.22.4.1"/><code code="${code}" codeSystem="2.16.840.1.113883.6.1" displayName="${name}"/><statusCode code="completed"/><effectiveTime value="20260301080000"/>${inner}</organizer></entry>`;
  H.fresh();
  await H.importText('r.xml', H.cda(H.section('results', org('57021-8', 'CBC W Auto Differential panel - Blood', obs('6690-2', 'WBC', 6) + obs('718-7', 'Hemoglobin', 13)) + org('24323-8', 'Comprehensive metabolic 2000 panel - Serum or Plasma', obs('2951-2', 'Sodium', 140) + obs('1742-6', 'ALT', 20)))));
  const pages = E.labPanels(H.ofKind('lab').map(x => x.r));
  assert.deepEqual(pages.map(p => p.panel), ['CBC with Differential', 'CMP']);
  assert.deepEqual(names(pages[1]).sort(), ['ALT', 'Sodium']);
});

/* ---------------- orders ---------------- */
const sr = (id, text, extra) => Object.assign({ resourceType: 'ServiceRequest', id, status: 'active', intent: 'order', code: { text }, authoredOn: '2026-03-01T09:00:00Z', subject: { reference: 'Patient/p1' } }, extra || {});
test('orders are typed: laboratory, imaging, consult, procedure, diet / nursing, other', async () => {
  H.fresh();
  await H.importText('o.json', H.fhirBundle(H.PAT,
    sr('s1', 'Complete blood count'), sr('s2', 'CT abdomen and pelvis with contrast'), sr('s3', 'Consult to Cardiology', { requester: { display: 'Dr. Reyes' } }), sr('s4', 'Colonoscopy'), sr('s5', 'Regular diet'), sr('s6', 'Home oxygen evaluation'),
    sr('s7', 'Chest X-ray 2 views', { category: [{ coding: [{ system: 'http://snomed.info/sct', code: '363679005' }] }] }), sr('s8', 'Basic metabolic panel', { category: [{ coding: [{ system: 'http://snomed.info/sct', code: '108252007' }] }] })));
  const by = Object.fromEntries(H.ofKind('order').map(x => [x.d.name, x.d]));
  assert.equal(Object.keys(by).length, 8, 'every ServiceRequest is on the Orders tab');
  assert.equal(by['Complete blood count'].orderType, 'Laboratory');
  assert.equal(by['CT abdomen and pelvis with contrast'].orderType, 'Imaging');
  assert.equal(by['Chest X-ray 2 views'].orderType, 'Imaging');
  assert.equal(by['Basic metabolic panel'].orderType, 'Laboratory');
  assert.equal(by['Consult to Cardiology'].orderType, 'Consult'); assert.equal(by['Consult to Cardiology'].prescriber, 'Dr. Reyes');
  assert.equal(by['Colonoscopy'].orderType, 'Procedure');
  assert.equal(by['Regular diet'].orderType, 'Diet / Nursing');
  assert.equal(by['Home oxygen evaluation'].orderType, 'Other');
  assert.ok(E.ORDER_TYPES.includes('Medication'));
});

test('a medication order stays on the Meds tab and also carries order data: prescriber, verifying pharmacist, quantity, refills', async () => {
  H.fresh();
  const rx = { resourceType: 'MedicationRequest', id: 'm1', status: 'active', intent: 'order', subject: { reference: 'Patient/p1' }, medicationCodeableConcept: { text: 'Lisinopril 10 mg tablet' }, authoredOn: '2026-02-10', requester: { display: 'Dr. Amy Chen' },
    dosageInstruction: [{ text: 'Take 1 tablet by mouth daily' }], dispenseRequest: { quantity: { value: 90, unit: 'tablet' }, numberOfRepeatsAllowed: 3, expectedSupplyDuration: { value: 90, unit: 'days' } }, identifier: [{ type: { text: 'Rx #' }, value: '2810456' }] };
  const disp = { resourceType: 'MedicationDispense', id: 'd1', status: 'completed', subject: { reference: 'Patient/p1' }, medicationCodeableConcept: { text: 'Lisinopril 10 mg tablet' }, authorizingPrescription: [{ reference: 'MedicationRequest/m1' }], whenHandedOver: '2026-02-12',
    performer: [{ function: { coding: [{ code: 'finalcheck' }] }, actor: { display: 'Pat Lee, PharmD' } }] };
  await H.importText('m.json', H.fhirBundle(H.PAT, rx, disp));
  const m = H.ofKind('med'); assert.equal(m.length, 1, 'still a medication');
  const d = m[0].d;
  assert.equal(d.orderType, 'Medication'); assert.equal(d.prescriber, 'Dr. Amy Chen'); assert.equal(d.verifier, 'Pat Lee, PharmD');
  assert.equal(d.quantity, '90 tablet'); assert.equal(d.refills, '3'); assert.equal(d.days, '90 days'); assert.equal(d.rx, '2810456'); assert.match(d.lastFilled, /^2026-02-12/);
});

test('C-CDA medication author becomes the prescriber and the supply performer the pharmacist', async () => {
  H.fresh();
  await H.importText('c.xml', H.cda(H.section('meds', `<entry><substanceAdministration classCode="SBADM" moodCode="INT"><templateId root="2.16.840.1.113883.10.20.22.4.16"/><statusCode code="active"/><effectiveTime xsi:type="IVL_TS"><low value="20260210"/></effectiveTime><doseQuantity value="1"/>
    <consumable><manufacturedProduct><manufacturedMaterial><code code="314076" codeSystem="2.16.840.1.113883.6.88" displayName="Lisinopril 10 MG Oral Tablet"/></manufacturedMaterial></manufacturedProduct></consumable>
    <author><time value="20260210"/><assignedAuthor><id root="1.2.3" extension="9"/><assignedPerson><name><given>Amy</given><family>Chen</family></name></assignedPerson></assignedAuthor></author>
    <entryRelationship typeCode="REFR"><supply classCode="SPLY" moodCode="INT"><templateId root="2.16.840.1.113883.10.20.22.4.17"/><repeatNumber value="4"/><quantity value="90"/><performer><assignedEntity><id root="1.2.3" extension="7"/><assignedPerson><name><given>Pat</given><family>Lee</family></name></assignedPerson></assignedEntity></performer></supply></entryRelationship></substanceAdministration></entry>`)));
  const d = H.ofKind('med')[0].d;
  assert.match(d.prescriber, /Amy Chen/); assert.match(d.verifier, /Pat Lee/); assert.equal(d.quantity, '90'); assert.equal(d.refills, '3');
});

test('text records: Provider and Pharmacist lines become the prescriber and verifier', async () => {
  H.fresh();
  await H.importText('va.txt', ['PATIENT: TEST,ANN   DOB: 01/01/1970', '', 'MEDICATIONS', '', 'Medication: LISINOPRIL 10MG TAB', 'Instructions: TAKE ONE TABLET BY MOUTH DAILY', 'Status: ACTIVE', 'Provider: CHEN,AMY', 'Pharmacist: LEE,PAT', 'Qty: 90', 'Refills: 3', 'Rx #: 2810456', ''].join('\n'));
  const m = H.ofKind('med').find(x => /LISINOPRIL/.test(x.d.name));
  assert.ok(m, 'medication imported'); assert.equal(m.d.prescriber, 'CHEN,AMY'); assert.equal(m.d.verifier, 'LEE,PAT'); assert.equal(m.d.refills, '3');
});
