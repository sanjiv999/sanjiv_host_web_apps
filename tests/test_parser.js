#!/usr/bin/env node
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const FP = require('../feds-parser.js');

let passed = 0;
function test(name, fn) {
    try {
        fn();
        passed++;
        console.log(`  PASS  ${name}`);
    } catch (err) {
        console.error(`  FAIL  ${name}`);
        console.error(err);
        process.exitCode = 1;
    }
}

console.log(`Running FEDS Shared Parser regression tests (${FP.PARSER_VERSION})...`);

test('validateRtfInput rejects empty, docx, pdf, binary doc, and html files cleanly', () => {
    assert.strictEqual(FP.validateRtfInput('', 'empty.rtf').ok, false);
    const docx = FP.validateRtfInput('PK\u0003\u0004fake-docx', 'cv.rtf');
    assert.strictEqual(docx.ok, false);
    assert(/docx/i.test(docx.error));
    const pdf = FP.validateRtfInput('%PDF-1.7 fake', 'cv.rtf');
    assert.strictEqual(pdf.ok, false);
    assert(/PDF/i.test(pdf.error));
    const doc = FP.validateRtfInput('\u00D0\u00CF\u0011\u00E0binary', 'cv.rtf');
    assert.strictEqual(doc.ok, false);
    const html = FP.validateRtfInput('<!DOCTYPE html><html></html>', 'cv.rtf');
    assert.strictEqual(html.ok, false);
    const plain = FP.validateRtfInput('Curriculum Vitae\nJane Doe, MD', 'cv.txt');
    assert.strictEqual(plain.ok, true);
    assert.strictEqual(plain.isRtf, false);
    assert.ok(plain.warning);
    const valid = FP.validateRtfInput('{\\rtf1\\ansi Curriculum Vitae}', 'cv.rtf');
    assert.strictEqual(valid.ok, true);
    assert.strictEqual(valid.isRtf, true);
    assert.strictEqual(valid.warning, null);
});

test('rtfToText strips metadata destinations, decodes UTF-8 + CP1252, and preserves words without bogus spaces', () => {
    const rtf = `{\\rtf1\\ansi\\deff0
{\\fonttbl{\\f0 MS Sans Serif;}{\\f17{\\*\\fname Arial;}Arial;}}
{\\colortbl;\\red0\\green0\\blue0;}
{\\info{\\title Paggard}{\\author paggard}{\\operator paggard@dlight.ru}}
{\\header \\pard Jane Doe, MD Page \\chpgn}
\\pard UNIVERSITY OF PENNSYLVANIA - PERELMAN SCHOOL OF MEDICINE\\par
\\ul Curriculum Vitae\\ul0\\par
Date\\'3A 09\\'2F11\\'2F2026\\par
Jane Doe\\'2C MD\\par
\\trowd\\intbl \\ql 2024\\cell \\ql Boston Children{\\f17\\'27}s Hospital & Ram{\\f17\\'ed}rez MM \\'28ISBN\\'3A \\'E2\\'80\\'8E 978-1\\'29\\cell \\row
\\trowd\\intbl \\ql 2025\\cell \\ql Single-cell RNA sequencing and front-row outcomes in sickle cell disease\\cell \\row
}`;
    const withTabs = FP.rtfToText(rtf, { preserveTabs: true });
    assert(!withTabs.includes('MS Sans Serif'), 'fonttbl leaked');
    assert(!withTabs.includes('Paggard'), 'info leaked');
    assert(!withTabs.includes('Page'), 'header leaked');
    assert(withTabs.includes("2024\tBoston Children's Hospital & Ramírez MM (ISBN: 978-1)"), `Unexpected row: ${withTabs}`);
    assert(!withTabs.includes('â€'), 'UTF-8 mojibake leaked');
    assert(withTabs.includes('Single-cell RNA sequencing and front-row outcomes in sickle cell disease'), 'medical words cell/row corrupted');
});

test('rtfToText decodes MacRoman (\\mac / \\ansicpg10000) and Word \\uN / \\listtext escapes', () => {
    const macRtf = `{\\rtf1\\mac\\ansicpg10000
Curriculum Vitae\\par
Jos\\'8e Garc\\'92a, MD\\par
Lectures by Invitation:\\par
May 2024 \\'d2Smart Quotes\\'d3 \\'d0 Keynote\\par
Research Publications, peer-reviewed (print or other media):\\par
{\\listtext 1.\\tab}Garc\\'92a J: Title with unicode \\u8212?dash. Pediatrics 150(1): 1-5, May 2024.\\par
}`;
    assert.strictEqual(FP.getRTFCodePage(macRtf), 10000);
    const txt = FP.rtfToText(macRtf, { preserveTabs: true });
    assert(txt.includes('José García, MD'), `MacRoman name failed: ${txt}`);
    assert(txt.includes('“Smart Quotes” – Keynote'), `MacRoman punctuation failed: ${txt}`);
    const { sections } = FP.splitSections(txt);
    const entries = FP.extractNumberedEntries(sections.peerReviewed.text);
    assert.strictEqual(entries.length, 1);
    assert(entries[0].text.includes('Title with unicode —dash'), `Unicode \\u8212 failed: ${entries[0].text}`);
});

test('table-aware assembleDateLed keeps unquoted descriptions starting with a year intact', () => {
    const rtf = `{\\rtf1\\ansi
Major Academic and Clinical Teaching Responsibilities:\\par
\\trowd\\intbl \\ql 2016\\cell \\ql 2015 AHA/ILCOR Guidelines Update: Post-Arrest Management, CICU Journal Club\\cell \\row
\\trowd\\intbl \\ql 2020-present\\cell \\ql 2020 Bedside Ultrasound Curriculum, Children\\'27s Hospital of Philadelphia\\cell \\row
}`;
    const txt = FP.rtfToText(rtf, { preserveTabs: true });
    const { sections } = FP.splitSections(txt);
    const rows = FP.assembleDateLed(sections.teaching.text, { yearMode: 'fy', currentYear: 2026, presentBucket: 2027 });
    assert.strictEqual(rows.length, 2, `Expected 2 rows, got ${rows.length}`);
    assert.strictEqual(rows[0].period, '2016');
    assert(rows[0].description.startsWith('2015 AHA/ILCOR Guidelines Update'));
    assert.strictEqual(rows[1].period, '2020-present');
    assert(rows[1].description.startsWith('2020 Bedside Ultrasound Curriculum'));
});

test('parsePeriodSpan handles FY & CY modes, -present through presentBucket, single years without double counting, and month/numeric ranges', () => {
    const fyOpts = { yearMode: 'fy', currentYear: 2026, presentBucket: 2027 };
    const cyOpts = { yearMode: 'cy', currentYear: 2026, presentBucket: 2026 };

    // Single bare year maps to exactly ONE bucket (never double-counted)
    const singleFY = FP.parsePeriodSpan('2024', fyOpts);
    assert.deepStrictEqual(singleFY.activeBuckets, [2024]);
    assert.strictEqual(singleFY.startBucket, 2024);
    assert.strictEqual(singleFY.endBucket, 2024);

    // -present extends cleanly through FY27
    const presFY = FP.parsePeriodSpan('2024-present', fyOpts);
    assert.deepStrictEqual(presFY.activeBuckets, [2025, 2026, 2027]);

    // 2026-present in FY27 -> [2027]
    const newPresFY = FP.parsePeriodSpan('2026-present', fyOpts);
    assert.deepStrictEqual(newPresFY.activeBuckets, [2027]);

    // Academic year range 2020-2021 -> [FY21]
    assert.deepStrictEqual(FP.parsePeriodSpan('2020-2021', fyOpts).activeBuckets, [2021]);
    // CY mode 2020-2021 -> [2020, 2021]
    assert.deepStrictEqual(FP.parsePeriodSpan('2020-2021', cyOpts).activeBuckets, [2020, 2021]);

    // Month-year range
    assert.deepStrictEqual(FP.parsePeriodSpan('Jul 2022 - Jun 2024', fyOpts).activeBuckets, [2023, 2024]);
    assert.deepStrictEqual(FP.parsePeriodSpan('Jul, 2024 - present', fyOpts).activeBuckets, [2025, 2026, 2027]);

    // Numeric MM/YYYY range & MM/DD/YYYY
    assert.deepStrictEqual(FP.parsePeriodSpan('07/2021 - 06/2023', fyOpts).activeBuckets, [2022, 2023]);
    assert.deepStrictEqual(FP.parsePeriodSpan('09/15/2024', fyOpts).activeBuckets, [2025]);
    assert.deepStrictEqual(FP.parsePeriodSpan('09/15/2024', cyOpts).activeBuckets, [2024]);
});

test('section boundaries prevent Grants and Other Appointments from bleeding into Organizing Roles or Hospital Appointments', () => {
    const text = [
        'Faculty Appointments:',
        '2020-2026\tAssistant Professor (Secondary)',
        '2026-present\tAssociate Professor of Clinical Pediatrics',
        'Hospital and/or Administrative Appointments:',
        '2022-present\tMedical Director, PICU, CHOP',
        'Other Appointments:',
        '2010-2014\tClinical Fellow, Harvard Medical School',
        'Organizing Roles in Scientific Meetings (Last 5 years):',
        'Jan, 2025\tSession Chair, SCCM Congress',
        'Grants:',
        '2023-2027\tNIH R01 Pediatric Sepsis Study',
        'Research Publications, peer-reviewed reviews:',
        '1. Doe J: State-of-the-art review. Pediatrics 152(1): 1-10, Jul 2024.',
        'Research Publications, peer-reviewed (print or other media):',
        '1. Doe J: Original study. JAMA 330(2): 100-108, Aug 2024.'
    ].join('\n');

    const { sections } = FP.splitSections(text);
    const fac = FP.assembleDateLed(sections.facultyAppointments.text, { yearMode: 'fy', currentYear: 2026, presentBucket: 2027 });
    assert.strictEqual(FP.detectFacultyYearFromText(sections), 2020);
    assert(FP.selectPrimaryCurrentAppointment(fac, 2020).includes('Associate Professor'));
    assert.strictEqual(FP.assembleDateLed(sections.hospitalAppointments.text).length, 1);
    assert.strictEqual(FP.assembleDateLed(sections.otherAppointments.text).length, 1);
    assert.strictEqual(FP.assembleDateLed(sections.organizingRoles.text).length, 1);
    assert.strictEqual(FP.extractNumberedEntries(sections.peerReviewedReviews.text).length, 1);
    assert.strictEqual(FP.extractNumberedEntries(sections.peerReviewed.text).length, 1);
});

test('citation & abstract parser handles pasted PMID prefixes, ? titles, quoted abstracts, epub, and Under review', () => {
    const pubPmid = FP.parseCitation({
        number: 17,
        text: 'Lintner-Rivera M, Kozyak BW, Su E; PeRCCUS Proposing EPAs: A Modified Delphi Consensus Approach. Pediatr Crit Care Med. 2026 Feb 1;27(2):235-243. doi: 10.1097/PCC.0000000000003886. PMID: 41642061.: Proposing Entrustable Professional Activities for Pediatric Critical Care Ultrasound: A Modified Delphi Consensus Approach. Pediatr Crit Care Med 27(2): 235-243, Feb 2026.'
    }, 'peerReviewed', { yearMode: 'fy', lastName: 'Kozyak' });
    assert(pubPmid.title.startsWith('Proposing Entrustable Professional Activities'));
    assert.strictEqual(pubPmid.journal, 'Pediatr Crit Care Med');
    assert.strictEqual(pubPmid.position, 'middle');

    const pubUnderRev = FP.parseCitation({
        number: 20,
        text: 'Belfer SJ, Kozyak BW, Stinson HR: Cangrelor in Pediatric Neurovascular Procedures: Case Series and Dosing Framework Under review (Neurology) Submitted manuscript 2026.'
    }, 'peerReviewed', { yearMode: 'fy' });
    assert.strictEqual(pubUnderRev.title, 'Cangrelor in Pediatric Neurovascular Procedures: Case Series and Dosing Framework');
    assert.strictEqual(pubUnderRev.journal, 'Neurology (Under review)');

    const absQ = FP.parseCitation({
        number: 5,
        text: 'Stedman HH, Kozyak BW: Why Has Dystrophin Remained the Same Size for 600 Million Years? Molecular Therapy 32(4S1): 337, Apr 2024.'
    }, 'abstracts', { yearMode: 'fy' });
    assert.strictEqual(absQ.title, 'Why Has Dystrophin Remained the Same Size for 600 Million Years?');
    assert.strictEqual(absQ.journal, 'Molecular Therapy');

    const absQuoted = FP.parseCitation({
        number: 6,
        text: 'Eichner JR, Kozyak BW: "Creating an Intensive Care Unit for Pediatric Patients" PCICS Annual Meeting, San Diego, CA Nov 2024 Notes: Poster presentation.'
    }, 'abstracts', { yearMode: 'fy' });
    assert.strictEqual(absQuoted.title, 'Creating an Intensive Care Unit for Pediatric Patients');
    assert.strictEqual(absQuoted.journal, 'PCICS Annual Meeting, San Diego, CA');

    const chap = FP.parseCitation({
        number: 4,
        text: "Will EP, Kozyak BW, Fraga MV: Chapter 27: Ultrasound-Guided Vascular Access. MacDonald's Atlas of Procedures in Neonatology, 7th Edition. Ramasethu J (eds.). LWW, Aug 2026 Notes: ISBN-13: 978-1975237905."
    }, 'editorials', { yearMode: 'fy' });
    assert.strictEqual(chap.acPubSubcat, 'bookChapters');
    assert.strictEqual(chap.bucketYear, 2027);

    // Mid-title '?' followed by subtitle ending in '.'
    const midQ = FP.parseCitation({
        number: 4,
        text: 'Lockwood JM, Bajaj L, Mehta SD: Do Emergency Transfers Reflect Hospital Quality? Preventable Harm and the Next 100 000 Lives. Hosp Pediatr 15(11): e540-4542, November 2025.'
    }, 'editorials', { yearMode: 'fy', lastName: 'Mehta' });
    assert.strictEqual(midQ.title, 'Do Emergency Transfers Reflect Hospital Quality? Preventable Harm and the Next 100 000 Lives');
    assert.strictEqual(midQ.journal, 'Hosp Pediatr');
    assert.strictEqual(midQ.position, 'last');

    // Bare volume/article numbers without colon/issue & zero-width spaces
    const bareVol = FP.parseCitation({
        number: 30,
        text: 'Lewis A, Mehta SD, Kirschen MP: Large language model responses. Journal of the Neurological Sciences 490, November 2026.'
    }, 'peerReviewed', { yearMode: 'fy', lastName: 'Mehta' });
    assert.strictEqual(bareVol.journal, 'Journal of the Neurological Sciences');

    const bareArt = FP.parseCitation({
        number: 2,
        text: 'Balcarcel DR, Mehta SD, Yehya N: Feedback loops in ICU models. The Lancet Digital Health 100880, July 2025.'
    }, 'editorials', { yearMode: 'fy', lastName: 'Mehta' });
    assert.strictEqual(bareArt.journal, 'The Lancet Digital Health');

    // Semicolon-separated author list vs trailing consortium clause
    const semiAuthors = FP.parseCitation({
        number: 13,
        text: 'Magee, Paula; Yehya, Nadir; Mehta, Sanjiv: NEIGHBORHOOD FACTORS. Critical Care Medicine 54(3S), March 2026.'
    }, 'abstracts', { yearMode: 'fy', lastName: 'Mehta' });
    assert.strictEqual(semiAuthors.position, 'last');

    const consortium = FP.parseCitation({
        number: 16,
        text: "Mehta SD, Gathers CA, Sutton RM; American Heart Association's Get With The Guidelines-Resuscitation Investigators: Prearrest vital sign abnormalities. Resuscitation 216: 110846, November 2025."
    }, 'peerReviewed', { yearMode: 'fy', lastName: 'Mehta' });
    assert.strictEqual(consortium.position, 'first');

    assert.strictEqual(FP.cleanLine('Rasooly IR\u200B: \u200BA Multicenter Study\u200B'), 'Rasooly IR: A Multicenter Study');
});

test('parseEducation handles tab-separated FEDS tables and paragraph layouts', () => {
    const edTable = FP.parseEducation('2002\tBA\tAmherst College (Neuroscience)\n2008\tMD\tUniversity of Pennsylvania');
    assert.strictEqual(edTable.length, 2);
    assert.deepStrictEqual(edTable[0], { year: 2002, degree: 'BA', institution: 'Amherst College (Neuroscience)', raw: '2002 BA Amherst College (Neuroscience)' });

    const edLines = FP.parseEducation('2002\nBA\nAmherst College\n2008\nMD\nPenn');
    assert.strictEqual(edLines.length, 2);
    assert.strictEqual(edLines[1].degree, 'MD');
});

test('recomputeBuckets switches an already-parsed CV cleanly between FY and CY modes', () => {
    const data = {
        cvDate: { year: 2026, month: 9, day: 11, raw: '09/11/2026' },
        facultyStartYear: 2020,
        facultyStartBucket: 2021,
        facultyAppointments: [{ period: '2020-present', raw: '2020-present Asst Prof' }],
        teaching: [{ period: '2024', raw: '2024 Lecture' }],
        lectures: [{ period: 'Jul, 2025', raw: 'Jul, 2025 Talk' }],
        organizingRoles: [],
        committees: [{ period: '2021-present', raw: '2021-present Comm' }],
        hospitalAppointments: [],
        otherAppointments: [],
        awards: [],
        memberships: [],
        allPublications: [{ year: 2025, month: 10, bucketYear: 2026, activeBuckets: [2026] }],
        abstracts: []
    };
    FP.recomputeBuckets(data, 'cy');
    assert.strictEqual(data.facultyStartBucket, 2020);
    assert.strictEqual(data.lectures[0].bucketYear, 2025);
    assert.strictEqual(data.allPublications[0].bucketYear, 2025);
    assert.deepStrictEqual(data.committees[0].activeBuckets, [2021, 2022, 2023, 2024, 2025, 2026]);

    FP.recomputeBuckets(data, 'fy');
    assert.strictEqual(data.facultyStartBucket, 2021);
    assert.strictEqual(data.lectures[0].bucketYear, 2026);
    assert.strictEqual(data.allPublications[0].bucketYear, 2026);
    assert(data.committees[0].activeBuckets.includes(2027));
});

test('both AC and CE HTML dashboards have valid inline JavaScript syntax and reference shared assets', () => {
    const repoRoot = path.resolve(__dirname, '..');
    for (const file of ['FEDS AC CV Visualization.html', 'FEDS CE CV Visuzalization.html']) {
        const html = fs.readFileSync(path.join(repoRoot, file), 'utf8');
        assert(html.includes('src="feds-parser.js"'), `${file} missing feds-parser.js import`);
        assert(html.includes('src="vendor/chart.umd.min.js"'), `${file} missing vendored Chart.js import`);
        const m = html.match(/<script>([\s\S]*?)<\/script>/);
        assert(m, `${file} missing inline <script>`);
        new Function(m[1]);
    }
    assert(fs.existsSync(path.join(repoRoot, 'vendor/chart.umd.min.js')), 'vendor/chart.umd.min.js missing');
});

console.log(`\nCompleted ${passed} test suites.`);
