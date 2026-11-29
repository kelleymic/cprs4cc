# CPRS4CC — design notes (v5)

## Standard format: HL7 FHIR R4 (US Core-aligned), used internally and for export
- FHIR is the API format US certified EHRs are required to support (ONC Cures Act / USCDI). Epic, Oracle Health and VA Lighthouse already expose it, so exports can be read back by them and by most health-data tools.
- Granular: every vital, lab result, problem, medication, allergy, immunization, procedure, visit and document is its own resource.
- Lab/vital = Observation: effectiveDateTime, valueQuantity (UCUM units), referenceRange low/high/text, interpretation (H/L/HH/LL/A), specimen, performer (performing lab), note (comments), status. Blood pressure = panel 85354-9 with systolic/diastolic components.
- Text documents (notes, consults, discharge summaries, radiology, pathology) = DocumentReference: date, author, custodian (source facility), title, base64 text body. LOINC types 11506-3, 11488-4, 18842-5, 18748-4, 11526-1.
- Lab panels = DiagnosticReport referencing the result Observations.

## Source traceability
- Extension `https://cprs4cc.example.org/fhir/StructureDefinition/source-reference` (placeholder canonical URL) on every resource: file, pages, locator (line / HL7 segment / CDA section+entry / Bundle entry), format, method (rules | claude-deidentified | claude-direct | rules (fallback)), system, originalId, importedAt.
- Identical items in several files are merged (key = code + minute + value, etc.) and keep all source references.
- Export: FHIR Bundle (type collection) plus one Provenance per source file with its SHA-256 hash. A flat CSV (one row per data element) is also offered.

## Unmapped content
- DocumentReference with category code `unstructured-import`: date if present, text, source reference. Shown on the Ext Data tab. Covers fax cover sheets, handouts, narrative-only C-CDA sections, unknown HL7 v2 segments, repeated page headers/footers, image-only PDF pages, and Claude results rejected by verification.

## Claude-based extraction for PDF/text printouts
- Why: rule-based PDF parsing was unreliable on real printouts (undated labs, non-problems on the Problem list). Claude extraction is an opt-in method in File › Import; the built-in rules remain the default and the fallback.
- Methods: Built-in rules (nothing leaves the browser) · Claude, identifiers removed · Claude, without substitution.
- Connections (Tools › Claude Extraction Settings):
  - Claude in this viewer: the claude.ai account of the person using the viewer (artifact `sample` capability; consent prompt on first use; counts toward their usage). Anthropic's BAA does not cover published artifacts, so identifiers are always removed on this route.
  - Organization's Claude API endpoint (Messages API format; URL, x-api-key or Bearer auth, model). The API key is kept in memory only. Works when `index.html` is hosted on the organization's network.
  - "Without substitution" is enabled only for an organization endpoint marked as approved for PHI (BAA-covered or inside the VA network), with a confirmation per file.
- De-identification in the browser, before anything is sent: `[PATIENT]` (all printed forms of the patient's name), `[D-n]` for every date of any kind (labs, vitals, medications, allergies, notes, imaging, pathology, print and fax dates, month-year, YYYYMMDD; the year alone is kept), `[ID-n]` (SSN incl. masked, MRN/ICN/EDIPI/account/accession/Rx/claim/order numbers, long numbers), `[PH-n]`, `[EMAIL-n]`, `[URL-n]`, `[IP-n]`, `[ADDR-n]` (street, city+state, ZIP), `[PER-n]` (clinicians, relatives), `[AGE 90+]`, `[TERM-n]` (user-added). The key (placeholder → original, date → ISO date) never leaves the browser.
- Review step: the exact text to be sent is shown with color-coded placeholders (hover shows the original). The user can remove selected text or add terms, then Send / Use built-in rules / Skip. Image-only pages are never sent.
- Prompt: page- and line-numbered text. Claude returns JSON items (lab, vital, functional, problem, medication, allergy, immunization, procedure, encounter, document) with page/line pointers and dates as placeholders, plus unmapped ranges marked layout or content. The end of the previous page is sent as context so continued tables keep their dates. Batches of about 12,000 characters; a failed batch is retried page by page, and pages that still fail are imported with the built-in rules.
- Verification and restoration: each value and name must appear on (or within two lines of) the cited line, otherwise the item is rejected and kept as unmapped text with the reason. Document bodies are copied from the original page text; Claude never returns note text. Placeholders are restored to the originals; date placeholders become real dates (plus time if printed). Lines not accounted for become "Not classified" unmapped records; headings, column headers and page headers/footers are consolidated into one layout record per file.
- Testing so far: no identifiers leaked into prompts for the sample PDFs; mock replies verified mapping, dates across page breaks, multi-page documents and allergies, rejection of an invented value, fallback to rules, direct mode with literal dates, endpoint authentication and key handling. Not yet tested against real Claude responses or real-world PDFs.
- Compliance: whether de-identified text meets HIPAA Safe Harbor or VA policy is for the facility Privacy Officer / ISSO. Automated removal can miss identifiers in narrative text; the review step mitigates this.

## LOINC mapping of lab results
- 207 LOINC codes in `src/catalog.txt` (injected into the page by `build.py`): metabolic panel, liver/pancreas, cardiac, lipids, diabetes, iron/vitamins, thyroid/endocrine, inflammation, coagulation, CBC with differential, blood gases, urinalysis, urine chemistry, serology/infectious disease, drug levels/toxicology, immunoglobulins/free light chains/M-protein, and serum tumor markers.
- Serum tumor markers: PSA total, ultrasensitive PSA, free PSA, % free PSA, CEA, CA 19-9, CA-125, CA 15-3, CA 27.29, CA 72-4, AFP, AFP-L3%, beta-hCG, total hCG, beta-2 microglobulin, chromogranin A, calcitonin, thyroglobulin, NSE, HE4, SCC antigen, CYFRA 21-1, inhibin B, HER2 (serum), 5-HIAA (serum), gastrin; LDH and kappa/lambda free light chains are also included.
- Verification: tumor-marker codes checked against the HL7 mCODE tumor-marker value set; uncertain codes looked up individually; all 207 pass the LOINC mod-10 check digit (`tests/catcheck.js`).
- Matching: printed name normalized; specimen-aware (serum vs urine vs arterial/venous). Applied to printed/text imports, Claude-extracted labs, and any lab Observation arriving without a LOINC code. Help › LOINC Mapping Table lists the catalog.

## Patients
- File › Add New Patient…: last name, first name, date of birth, sex.
- Matching across files and manual entries: family name + first initial + DOB.
- Identity in PDF/text imports: labelled fields anywhere on a line, label above value, table header rows, banner lines with a DOB; candidates are scored and the result is shown in the import log. The found name is also used for de-identification.

## PDF layout handling (built-in rules)
- Page gaps, repeated headers/footers and "continued" markers are removed so tables, notes and key/value blocks flow across pages; page ranges are recorded.
- Reference ranges: "3.5 - 5.1", "3.5-5.1 mmol/L", "(136-145)", "Normal: 70-99", "0.45 to 4.50", "<200", ">= 40". Text-only ranges from C-CDA and FHIR are parsed into low/high as well.

## Trend graphs
- Click a lab or vital value to graph all values of the same item. Periods of 3 months to All, or a custom range; the default ends at the last value. Reference range shown as dotted red lines; unit conversion (kg/lb, cm/in, °C/°F); blood pressure as two series.

## Functional status
- The **Function** tab lists performance scales and other functional findings and graphs the scores over time. The latest score of each scale also appears on the Cover Sheet.
- Scales: ECOG (0-5, lower is better), Karnofsky (0-100%), Lansky play-performance (0-100%, for children 0-16) and the Palliative Performance Scale. Each score shows its standard description.
- Recognized by LOINC (ECOG 89247-1, Karnofsky 89243-0), the NCI code for Lansky (C38144), the LOINC ECOG answer codes, or the scale name (ECOG, Zubrod, KPS, Lansky, PPS). Scores outside a scale's range (ECOG 7, Karnofsky 77) are not read as scores.
- Stored as an Observation with a numeric `valueQuantity` (unit `{score}`); the original wording is kept in a note when it differs. Source forms read: FHIR integer / quantity / coded / text values, C-CDA Functional Status sections (and scale scores found in any other section), and printed text such as "ECOG: 1" or "Karnofsky 70%" in a Functional Status or Vital Signs section or at the start of a line.
- C-CDA functional-status findings that are not scale scores (for example "Dependence on cane", ADL items) are listed under "Other functional findings".
- The optional Claude extraction path returns `functional` items (scale ECOG, KARNOFSKY, LANSKY, PPS or OTHER). A score is accepted only if the number and the scale name are on the cited line and the score is valid for that scale; other findings (mobility, ADLs) need their name and result on the cited line. Anything else is kept as unverified text.
- Not covered: scores written inside free-text note bodies stay in the note.

## Known limits
- No OCR: scanned pages are flagged and never sent to Claude.
- Printed times carry no time zone; the viewer's local zone is assumed.
- FHIR STU3/DSTU2 are converted field by field to R4 (with a warning); FHIR XML is not read (the file is reported as unsupported). Resources marked entered-in-error and HL7 v2 results flagged deleted (OBX-11 D/W) are skipped with a warning.
- ZIP archives are limited (file count, total size, nesting) so a zip bomb cannot exhaust memory.
- Printed text: column positions are inferred from character offsets, so a table that a PDF extractor flattens badly can still be misread; every value keeps its source line so it can be checked.
- Synthea sample labs carry no reference ranges.
- LOINC mapping is name-based; tests outside the catalog keep only their printed name.

## C-CDA validation against vendor samples
The importer was run against 401 vendor-generated C-CDA R2.1 files (`jddamore/ccda-samples`, including Epic) and the full-document examples in `HL7/C-CDA-Examples`. Those files are not vendored here; `tests/unit/cda-realworld.test.js` holds small hand-written fixtures of each pattern they exposed:
- `displayName="null"` is treated as missing, and the narrative text referenced by `originalText` is used instead.
- "None" statements ("No known problems", "No information about procedures", nullFlavor "no known medications") are skipped and counted under `skipped.noneStatements`; the section narrative is still kept as unstructured text.
- A medication that was explicitly refused (negated real drug) is kept with status `not-taken` and hidden from the active medication list.
- Functional status, mental status and advance directives are filed as `survey` observations, and plan-of-treatment, goals and family-history sections are not filed as labs.
- A result whose value is narrative only (empty `ED`) keeps that text as its value; negated code-less "results not available" placeholders are dropped.
- Medications and immunizations wrapped in organizers or acts are found; free-text medications are kept.
The eHealth Exchange sample files (`CCDA_CCD_b1_*`) could not be fetched from the build workspace and are not covered.

## Cover Sheet layout
The Cover Sheet follows the CPRS arrangement: a top row of four panels (Active Problems, Allergies / Adverse Reactions, Recent Immunizations, Postings), then Active Medications, a middle panel and a reserved slot, then Recent Lab Results, Vitals and Appointments/Visits/Admissions, in three equal-height rows. CPRS shows Clinical Reminders in the middle slot of row two and Women's Health in the third; here Functional Status takes the first and the second is left blank for a future panel. The reserved slot is an ordinary panel titled "Reserved". Each panel has column headings and scrolls inside its frame. The list of imported files is under Reports, as "Data Sources (imported files)".

## Orders, medications and lab panels
**Orders tab.** Lists every order arranged by type: Medication, Laboratory, Imaging, Consult, Procedure, Diet / Nursing, Other (`ORDER_TYPES`, `orderTypeOf()` in `src/engine.js`). Medication orders are the `MedicationRequest` resources, which keep engine kind `med`, so they appear on the Meds tab and the Orders tab. Everything else is a `ServiceRequest` (DSTU2 `DiagnosticOrder` and STU3 `ProcedureRequest` are converted), kind `order`. The type comes from the category code (SNOMED 108252007 laboratory, 363679005 imaging, 3457005 referral, 387713003 procedure), then the order name, then the lab catalog. `describe()` adds `prescriber` (the requester) and `verifier` (the pharmacist: the `finalcheck` performer of a `MedicationDispense` that names the prescription, else `dispenseRequest.performer`). They are filled only when the source states them: FHIR requester and dispense, C-CDA medication author and supply performer, and "Provider:" / "Pharmacist:" lines in printed text. The Verified By column is shown for medication orders only.

**Meds tab.** The complete prescription: sig, quantity, refills, days supply, ordered and stop dates, last filled, Rx number, status. A filter shows All, Active, or Expired / Discontinued (completed, stopped, cancelled, or past its stop date).

**Lab panels.** `labPanels()` groups the lab Observations of a patient into pages by collection minute and standard panel; the Labs tab "Most Recent" view shows one page per panel with buttons for the other panels collected at the same time. A result is placed by (1) the DiagnosticReport or C-CDA organizer that lists it, when its name is a standard panel, else (2) its analyte: LOINC code, then the lab catalog (by code or printed name), then the printed name. Rules for overlapping panels: any differential results with CBC results make one CBC with Differential page (also when the CBC and the differential come as separate reports); five or more of the eight BMP analytes make a BMP, and with three or more liver analytes a CMP; liver analytes alone are a Hepatic Function panel (fewer than three are Other Chemistry); two or more of Na/K/Cl/CO2 are Electrolytes. PT/INR/aPTT and fibrinogen are Coagulation; lipids, thyroid/endocrine, cardiac, iron/vitamins, diabetes (HbA1c), blood gases, urinalysis and others use the catalog group. Urine, arterial and venous specimens never join the blood chemistry panels. Anything else is Other Tests; free-text report names are not used as page titles. The Cover Sheet lists the panels collected at each time.

**Surgery tab (placeholder).** The tab sits where CPRS puts it and lists resources whose engine kind is `surgery` (`PENDING_TABS` in `src/ui.html`), but the importer does not assign that kind yet, so it is empty and says so. To finish it: classify surgical procedures, operative notes and anesthesia records as `surgery` in `kindOf()`, `describe()` and the C-CDA section table, with tests. Also still to do for Orders: C-CDA plan-of-treatment orders, HL7 v2 ORM/OMG/OML order messages (ORC-11 verified by, ORC-12 ordering provider), `DeviceRequest` and `NutritionOrder`.

## Code types and provider identification
**Code types.** A problem's codes are listed as Code Type + Code (`codesOf()` / `codeSystemLabel()` in `src/engine.js`): ICD-10-CM first, then other ICD (ICD-10, ICD-9-CM, ICD-9, ICD-10-CA), then SNOMED CT, then everything else, keeping source order within a group. URIs, OIDs and short names are all recognised; an unknown system shows its OID or the last part of its URI. The Problems tab lists every code, one per line, and `d.code` (the single-code field) is the first one, so it is an ICD code whenever one exists. Matching and merging of duplicate problems still use the first SNOMED/LOINC code, not this order.

**Providers.** Wherever the source names a signing, ordering or endorsing person, `readProvider()` returns `{ name, degree, specialty, org }` and `providerText()` shows "Name, MD - Specialty - Institution", leaving out parts that are unknown. Sources: a FHIR Practitioner (suffix or qualification) with its PractitionerRole (specialty, organization), contained or in the bundle; a C-CDA author (name suffix, author code as specialty, representedOrganization), which the importer stores as a contained Practitioner + PractitionerRole so the detail survives export; and a degree written before or after a name in text or a display string (MD, DO, NP, PA-C, PharmD, RN and others; ambiguous words such as "Ms" or the surname "Do" are not treated as degrees). `d.provider` / `d.providerInfo` (problems: asserter, else recorder), `d.prescriberText` / `d.verifierText` (orders and medications), `d.authorText` (notes and other documents) carry the text; the plain `author`, `prescriber` and `verifier` fields keep the name as written. The institution of a problem is the provider's organization, else the facility the record was imported from. Not covered yet: the Claude extraction path and HL7 v2 importers do not capture a provider's specialty or institution, and Procedure / Encounter / lab performers are not shown with degree yet.

## Unified problems and Problems tab sorting
Duplicate matching of problems is unchanged (it is conservative and merges only records with the same code and date). Instead of merging more aggressively, the Problems tab shows each record as recorded, plus a **Unified Problem**: `problemGroups()` in `src/engine.js` puts problems in one group when they share a code (same system and code, whatever the spelling of the system), share an ICD category (first three characters of an ICD-10 disease code A-N or ICD-9 numeric code, so E11.9 and E11.65 are together; R, S-Z and other chapters are compared exactly), or use the same words in any order (small stop-words and bracketed text ignored). Groups can chain through shared keys. The group label is the most common recorded name; ties go to the name with the most words (so "Type 2 diabetes mellitus" beats "DM2"), then alphabetical. Nothing is merged or hidden, so the reader decides whether records are the same problem.

The **Sort by** choices are *Body system, then problem, then date*, *ICD code, then date*, *Unified problem, then date* (default: groups in alphabetical order, each group by date, with a rule between groups and a record count on the first row) and *Date, then unified problem* (ties by group, then name). **Date order** is newest first (default) or oldest first; undated problems are last either way. The Unified Problem and Onset / Recorded headers do not sort by themselves; other column headers sort that column alone until a Sort by choice is made again.

### Body systems and ICD ordering
The body system of a problem is the ICD-10 chapter of its code, with these decisions: neoplasms (C00-D49) get their own **Oncology** heading; D50-D89 is Blood and immune; the external-cause chapters (V-Y) are merged into Injury and poisoning; Z codes sit under the related system through a prefix table (`Z_SYSTEMS`, longest prefix wins, for example Z23 immunization under Infectious disease, Z79.4 long-term insulin under Endocrine, Z79.01 anticoagulants under Circulatory, Z87.1 history of digestive disease under Digestive). ICD-9 codes are placed by numeric range, with a small table for V codes. A group takes the system most of its ICD-coded records agree on.

Records with no ICD code are placed by `nameSystem()`, which looks for keywords in the problem name. It only answers when exactly one system matches (pregnancy and oncology words win over others; osteoporosis and pathologic fracture go to Musculoskeletal). If the guess is not clear, the problem goes to **Unclassified**, which is always last. The Body System column marks guesses with "(from name)" so a reader can tell them from coded placements.

*ICD code, then date* orders groups by their lead ICD-10 code, then groups with only ICD-9 codes, then groups with no ICD code; records within a group are by date.
