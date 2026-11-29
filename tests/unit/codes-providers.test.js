/* Code-system labels (ICD first) and provider identification (degree, specialty, institution). */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const H = require('../helpers.js');
const E = H.E;

const cond = (id, coding, extra) => Object.assign({ resourceType: 'Condition', id, clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: 'active' }] }, code: { text: 'Type 2 diabetes', coding }, subject: { reference: 'Patient/p1' }, recordedDate: '2026-01-05' }, extra || {});
const HTN = { system: 'http://snomed.info/sct', code: '38341003' }, COUGH = { system: 'http://snomed.info/sct', code: '49727002' }, SNOMED = { system: 'http://snomed.info/sct', code: '44054006' }, ICD10CM = { system: 'http://hl7.org/fhir/sid/icd-10-cm', code: 'E11.9' }, ICD9 = { system: 'http://hl7.org/fhir/sid/icd-9-cm', code: '250.00' };
async function load(...res) { H.fresh(); await H.importText('x.json', H.fhirBundle(H.PAT, ...res)); }

test('code systems get readable labels, from URIs, OIDs and short names', () => {
  const L = s => E.codeSystemLabel(s).label;
  assert.equal(L('http://hl7.org/fhir/sid/icd-10-cm'), 'ICD-10-CM'); assert.equal(L('urn:oid:2.16.840.1.113883.6.90'), 'ICD-10-CM'); assert.equal(L('http://hl7.org/fhir/sid/icd-10'), 'ICD-10');
  assert.equal(L('http://hl7.org/fhir/sid/icd-9-cm'), 'ICD-9-CM'); assert.equal(L('http://snomed.info/sct'), 'SNOMED CT'); assert.equal(L('2.16.840.1.113883.6.96'), 'SNOMED CT');
  assert.equal(L('http://loinc.org'), 'LOINC'); assert.equal(L(''), 'Unspecified'); assert.equal(L('http://example.org/local-codes'), 'local-codes');
});

test('a problem lists every code, ICD-10-CM first, then other ICD, then SNOMED CT', async () => {
  await load(cond('c1', [SNOMED, ICD9, ICD10CM]), cond('c2', [HTN, ICD9], { code: { text: 'Hypertension', coding: [HTN, ICD9] } }), cond('c3', [COUGH], { code: { text: 'Cough', coding: [COUGH] } }));
  const by = Object.fromEntries(H.ofKind('problem').map(x => [x.d.name, x.d]));
  assert.deepEqual(by['Type 2 diabetes'].codes.map(c => c.label + ' ' + c.code), ['ICD-10-CM E11.9', 'ICD-9-CM 250.00', 'SNOMED CT 44054006']);
  assert.equal(by['Type 2 diabetes'].code.code, 'E11.9', 'the single code field is the ICD code too');
  assert.deepEqual(by['Hypertension'].codes.map(c => c.label), ['ICD-9-CM', 'SNOMED CT']);
  assert.deepEqual(by['Cough'].codes.map(c => c.label), ['SNOMED CT']);
});

test('C-CDA problem: OID code systems are labeled and the ICD translation is listed first', async () => {
  H.fresh();
  await H.importText('p.xml', H.cda(H.section('problems', `<entry><act classCode="ACT" moodCode="EVN"><templateId root="2.16.840.1.113883.10.20.22.4.3"/><code code="CONC" codeSystem="2.16.840.1.113883.5.6"/><statusCode code="active"/><effectiveTime><low value="20250101"/></effectiveTime>
    <entryRelationship typeCode="SUBJ"><observation classCode="OBS" moodCode="EVN"><templateId root="2.16.840.1.113883.10.20.22.4.4"/><code code="55607006" codeSystem="2.16.840.1.113883.6.96"/><statusCode code="completed"/><effectiveTime><low value="20250101"/></effectiveTime>
    <value xsi:type="CD" code="44054006" codeSystem="2.16.840.1.113883.6.96" displayName="Type 2 diabetes mellitus"><translation code="E11.9" codeSystem="2.16.840.1.113883.6.90" displayName="Type 2 diabetes mellitus without complications"/></value>
    <author><time value="20250101"/><assignedAuthor><id root="1.2.3" extension="5"/><code code="207RC0000X" codeSystem="2.16.840.1.113883.6.101" displayName="Cardiovascular Disease"/><assignedPerson><name><given>Amy</given><family>Chen</family><suffix>MD</suffix></name></assignedPerson><representedOrganization><name>Riverside Medical Center</name></representedOrganization></assignedAuthor></author>
    </observation></entryRelationship></act></entry>`)));
  const d = H.ofKind('problem')[0].d;
  assert.deepEqual(d.codes.map(c => c.label + ' ' + c.code), ['ICD-10-CM E11.9', 'SNOMED CT 44054006']);
  assert.equal(d.providerInfo.name, 'Amy Chen'); assert.equal(d.providerInfo.degree, 'MD'); assert.equal(d.providerInfo.specialty, 'Cardiovascular Disease'); assert.equal(d.providerInfo.org, 'Riverside Medical Center');
  assert.equal(d.provider, 'Amy Chen, MD - Cardiovascular Disease - Riverside Medical Center'); assert.equal(d.institution, 'Riverside Medical Center');
});

test('FHIR problem: asserter with a Practitioner, PractitionerRole and Organization gives degree, specialty and institution', async () => {
  const prac = { resourceType: 'Practitioner', id: 'pr1', name: [{ family: 'Okafor', given: ['Ben'], suffix: ['DO'] }] };
  const role = { resourceType: 'PractitionerRole', id: 'role1', practitioner: { reference: 'Practitioner/pr1' }, organization: { reference: 'Organization/o1' }, specialty: [{ text: 'Endocrinology' }] };
  const org = { resourceType: 'Organization', id: 'o1', name: 'Mercy Hospital' };
  await load(prac, role, org, cond('c1', [ICD10CM], { asserter: { reference: 'PractitionerRole/role1' } }), cond('c2', [ICD10CM], { code: { text: 'Other', coding: [ICD10CM] }, recorder: { reference: 'Practitioner/pr1' } }));
  const p = H.ofKind('problem').find(x => x.d.name === 'Type 2 diabetes').d;
  assert.equal(p.provider, 'Ben Okafor, DO - Endocrinology - Mercy Hospital'); assert.equal(p.providerRole, 'asserted'); assert.equal(p.institution, 'Mercy Hospital');
  const q = H.ofKind('problem').find(x => x.d.name === 'Other').d;
  assert.match(q.provider, /Ben Okafor, DO/); assert.equal(q.providerRole, 'recorded'); assert.match(q.provider, /Endocrinology/, 'the practitioner\'s role is found');
});

test('a degree written after the name is recognised; without provider data the institution is the source system', async () => {
  await load(cond('c1', [ICD10CM], { recorder: { display: 'CHEN,AMY M.D.' } }), cond('c2', [ICD10CM], { code: { text: 'Hypertension', coding: [ICD10CM] }, asserter: { display: 'Dr. Lee' } }));
  const a = H.ofKind('problem').find(x => x.d.name === 'Type 2 diabetes').d, b = H.ofKind('problem').find(x => x.d.name === 'Hypertension').d;
  assert.equal(a.providerInfo.degree, 'MD'); assert.match(a.provider, /^CHEN,AMY MD/);
  assert.equal(b.providerInfo.degree, ''); assert.equal(b.provider, 'Dr. Lee');
  assert.equal(b.institution, '', 'no institution when the source gives none');
});

test('ordering provider: degree, specialty and institution on medication orders; verifier on the dispense', async () => {
  const prac = { resourceType: 'Practitioner', id: 'pr1', name: [{ text: 'Amy Chen' }], qualification: [{ code: { text: 'MD' } }] };
  const role = { resourceType: 'PractitionerRole', id: 'role1', practitioner: { reference: 'Practitioner/pr1' }, organization: { display: 'Riverside Clinic' }, specialty: [{ text: 'Cardiology' }] };
  const rx = { resourceType: 'MedicationRequest', id: 'm1', status: 'active', intent: 'order', subject: { reference: 'Patient/p1' }, medicationCodeableConcept: { text: 'Lisinopril 10 mg' }, authoredOn: '2026-02-10', requester: { reference: 'Practitioner/pr1' } };
  const disp = { resourceType: 'MedicationDispense', id: 'd1', status: 'completed', subject: { reference: 'Patient/p1' }, medicationCodeableConcept: { text: 'Lisinopril 10 mg' }, authorizingPrescription: [{ reference: 'MedicationRequest/m1' }], performer: [{ function: { coding: [{ code: 'finalcheck' }] }, actor: { display: 'Pat Lee, PharmD' } }] };
  await load(prac, role, rx, disp);
  const d = H.ofKind('med')[0].d;
  assert.equal(d.prescriberText, 'Amy Chen, MD - Cardiology - Riverside Clinic'); assert.equal(d.verifierText, 'Pat Lee, PharmD');
  assert.equal(d.prescriber, 'Amy Chen', 'the plain name field is unchanged');
});

test('C-CDA note authors carry degree, specialty and institution; the plain author field keeps the name', async () => {
  H.fresh();
  const doc = H.cda('<component><section><templateId root="2.16.840.1.113883.10.20.22.2.65"/><code code="11506-3" codeSystem="2.16.840.1.113883.6.1"/><title>Progress note</title><text>Seen in clinic. Stable.</text></section></component>', { docCode: '11506-3', title: 'Progress note' })
    .replace('<recordTarget>', '<author><time value="20260301"/><assignedAuthor><id root="1.2.3" extension="5"/><code code="207Q00000X" displayName="Family Medicine"/><assignedPerson><name><given>Amy</given><family>Chen</family><suffix>MD</suffix></name></assignedPerson><representedOrganization><name>Riverside Clinic</name></representedOrganization></assignedAuthor></author><recordTarget>');
  await H.importText('n.xml', doc);
  const n = H.ofKind('note')[0]; assert.ok(n, 'note imported');
  assert.equal(n.d.authorText, 'Amy Chen, MD - Family Medicine - Riverside Clinic'); assert.match(n.d.author, /Amy Chen/);
});

test('degrees are recognised before or after the name, and ambiguous words are left alone', () => {
  const S = E.splitDegrees;
  assert.deepEqual(S('MD David Greenberg'), { name: 'David Greenberg', degrees: ['MD'] });
  assert.deepEqual(S('Amy Chen, MD'), { name: 'Amy Chen', degrees: ['MD'] });
  assert.deepEqual(S('Pat Lee PharmD'), { name: 'Pat Lee', degrees: ['PharmD'] });
  assert.deepEqual(S('Amy Chen MD PhD'), { name: 'Amy Chen', degrees: ['MD', 'PhD'] });
  assert.deepEqual(S('Do Nguyen'), { name: 'Do Nguyen', degrees: [] }, 'a surname that looks like a degree');
  assert.deepEqual(S('Ms Smith'), { name: 'Ms Smith', degrees: [] });
  assert.deepEqual(S('Dr. Amy Chen'), { name: 'Dr. Amy Chen', degrees: [] }, 'a title is not a degree');
  assert.equal(E.providerText({ name: 'Chen, Amy', degree: 'MD', specialty: '', org: 'Riverside' }), 'Chen, Amy MD - Riverside');
});

/* ---------------- unified problems (grouping for sorting; nothing is merged) ---------------- */
const prob = (id, text, coding, date) => cond(id, coding, { code: { text, coding }, recordedDate: date });
const ICD = (c, sys) => ({ system: sys || 'http://hl7.org/fhir/sid/icd-10-cm', code: c });
test('similar problems are grouped for sorting but every record is kept', async () => {
  await load(
    prob('a', 'Type 2 diabetes mellitus', [{ system: 'http://snomed.info/sct', code: '44054006' }, ICD('E11.9')], '2024-01-10'),
    prob('b', 'Diabetes mellitus type 2', [ICD('E11.65')], '2025-03-02'),              // same ICD category E11
    prob('c', 'DM2', [{ system: 'http://snomed.info/sct', code: '44054006' }], '2023-06-01'),         // same SNOMED code as a
    prob('d', 'Essential hypertension', [ICD('I10')], '2024-02-02'),
    prob('e', 'Hypertension, essential', [], '2022-02-02'),                            // same words, no code
    prob('f', 'Asthma', [ICD('J45.909')], '2024-05-05'));
  const rows = H.ofKind('problem'); assert.equal(rows.length, 6, 'nothing is merged');
  const g = E.problemGroups(rows.map(x => x.r)); const lab = n => g.get(rows.find(x => x.d.name === n).r);
  assert.equal(lab('Type 2 diabetes mellitus').id, lab('Diabetes mellitus type 2').id); assert.equal(lab('DM2').id, lab('Type 2 diabetes mellitus').id);
  assert.equal(lab('Essential hypertension').id, lab('Hypertension, essential').id);
  assert.notEqual(lab('Asthma').id, lab('Essential hypertension').id); assert.notEqual(lab('Asthma').id, lab('DM2').id);
  assert.equal(lab('DM2').size, 3); assert.equal(lab('Asthma').size, 1);
  assert.equal(lab('DM2').label, 'Diabetes mellitus type 2', 'most common name; ties go to the name with most words, then alphabetical, so an abbreviation like DM2 is not the label');
  assert.equal(lab('Essential hypertension').label, 'Essential hypertension');
});

test('the grouping compares exact codes for symptom, injury and status chapters, and tells apart different systems of the same number', async () => {
  await load(prob('a', 'Personal history of nicotine dependence', [ICD('Z87.891')], '2024-01-01'), prob('b', 'Personal history of urinary infection', [ICD('Z87.440')], '2024-01-02'),
    prob('c', 'Cough', [ICD('R05.9')], '2024-01-03'), prob('d', 'Rash', [ICD('R21')], '2024-01-04'), prob('e', 'Local code 250', [{ system: 'http://example.org/local', code: '250' }], '2024-01-05'), prob('f', 'Diabetes with complications', [ICD('250.00', 'http://hl7.org/fhir/sid/icd-9-cm')], '2024-01-06'));
  const rows = H.ofKind('problem'); const g = E.problemGroups(rows.map(x => x.r)); const ids = new Set(rows.map(x => g.get(x.r).id));
  assert.equal(ids.size, 6, 'each of these is its own group');
});
