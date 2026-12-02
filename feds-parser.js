/**
 * Shared UPenn / FEDS RTF CV Parser (Browser + Node.js UMD)
 * Single source of truth for both Academic Clinician (AC) and Clinician Educator (CE) CV Dashboards.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.FEDSParser = factory();
    }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    const PARSER_VERSION = '2026.12.02-shared-v1.1';

    const MONTH_MAP = {
        january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
        july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
        jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12
    };

    const SECTION_ALIASES = [
        ['education', 'Education', [/^Education:?$/i]],
        ['training', 'Postgraduate Training', [/^Postgraduate Training/i]],
        ['militaryService', 'Military Service', [/^Military Service:?$/i]],
        ['facultyAppointments', 'Faculty Appointments', [
            /^Faculty Appointments\b/i,
            /^Penn Med Faculty Appointments\b/i,
            /^Academic Appointments\b/i
        ]],
        ['hospitalAppointments', 'Hospital and/or Administrative Appointments', [
            /^Hospital and\/or Administrative Appointments\b/i,
            /^Hospital and Administrative Appointments\b/i,
            /^Hospital Appointments\b/i,
            /^Administrative Appointments\b/i,
            /^Penn Other Appointments and Professional Positions\b/i
        ]],
        ['otherAppointments', 'Other Appointments', [/^Other Appointments:?$/i]],
        ['certifications', 'Specialty Certification', [/^Specialty Certification/i, /^Board Certification/i]],
        ['licensure', 'Licensure', [/^Licensure:?$/i]],
        ['awards', 'Awards, Honors and Membership in Honorary Societies', [
            /^Awards,\s*Honors/i,
            /^Awards and Honors/i,
            /^Honors and Awards/i
        ]],
        ['memberships', 'Memberships in Professional and Scientific Societies and Other Professional Activities', [
            /^Memberships in Professional and Scientific Societies/i,
            /^Memberships in Professional Societies/i,
            /^Professional and Scientific Societies/i
        ]],
        ['editorialPositions', 'Editorial Positions', [/^Editorial Positions\b/i]],
        ['committees', 'Academic and Institutional Committees', [
            /^Academic and Institutional Committees\b/i,
            /^Institutional Committees\b/i,
            /^Major Committee Assignments\b/i
        ]],
        ['teaching', 'Major Academic and Clinical Teaching Responsibilities', [
            /^Major Academic and Clinical Teaching/i,
            /^Major Teaching and Clinical/i,
            /^Teaching Responsibilities\b/i
        ]],
        ['invitedLectures', 'Lectures by Invitation', [
            /^Lectures by Invitation/i,
            /^Invited Lectures/i,
            /^Invited Presentations/i
        ]],
        ['organizingRoles', 'Organizing Roles in Scientific Meetings', [
            /^Organizing Roles in (?:Scientific )?Meetings\b/i,
            /^Meeting Organizing Roles\b/i
        ]],
        ['grants', 'Grants', [
            /^(?:(?:Current|Past|Pending|Active|Completed|External|Internal)\s+)?Grants(?:\s+and\s+Contracts)?\b/i,
            /^Research Support\b/i,
            /^Grant Support\b/i,
            /^Funded Research\b/i
        ]],
        ['bibliography', 'Bibliography', [/^Bibliography:?$/i]],
        // NOTE: peerReviewedReviews MUST come before peerReviewed so "peer-reviewed reviews" matches specifically
        ['peerReviewedReviews', 'Research Publications, peer-reviewed reviews', [
            /^Research Publications,\s*peer[- ]reviewed\s+reviews/i,
            /^Peer[- ]Reviewed\s+Reviews/i
        ]],
        ['peerReviewed', 'Research Publications, peer reviewed', [
            /^Research Publications,\s*peer[- ]reviewed/i,
            /^Peer[- ]Reviewed\s+(?:Research\s+)?Publications/i,
            /^Peer[- ]Reviewed\s+Original\s+Research/i
        ]],
        ['contributionsCited', 'Contributions to peer-reviewed research publications', [
            /^Contributions to peer[- ]reviewed research publications/i
        ]],
        ['nonPeerReviewed', 'Research Publications, non-peer reviewed', [
            /^Research Publications,\s*non[- ]peer[- ]reviewed/i
        ]],
        ['abstracts', 'Abstracts', [/^Abstracts\b/i, /^Conference Abstracts\b/i, /^Scientific Abstracts\b/i]],
        ['editorials', 'Editorials, Reviews, Chapters', [
            /^Editorials,\s*Reviews,\s*Chapters/i,
            /^Reports,\s*Editorials,\s*Chapters/i
        ]],
        ['books', 'Books', [/^Books(?:\s+and\s+Monographs)?(?:\s*\([^)]*\))?:?$/i]],
        ['altMedia', 'Alternative Media', [/^Alternative Media\b/i]],
        ['patents', 'Patents', [/^Patents(?:\s+and\s+Inventions)?(?:\s*\([^)]*\))?:?$/i]]
    ].map(x => ({ key: x[0], label: x[1], patterns: x[2] }));

    const CP1252_MAP = {
        0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡',
        0x88: 'ˆ', 0x89: '‰', 0x8A: 'Š', 0x8B: '‹', 0x8C: 'Œ', 0x8E: 'Ž',
        0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—',
        0x98: '˜', 0x99: '™', 0x9A: 'š', 0x9B: '›', 0x9C: 'œ', 0x9E: 'ž', 0x9F: 'Ÿ',
        0xA0: ' '
    };

    // MacRoman 0x80–0xFF mapping for macOS Word / TextEdit RTFs (\mac or \ansicpg10000)
    const MACROMAN_CHARS =
        'ÄÅÇÉÑÖÜáàâäãåçéèêëíìîïñóòôöõúùûü' +
        '†°¢£§•¶ß®©™´¨≠ÆØ∞±≤≥¥µ∂∑∏π∫ªºΩæø' +
        '¿¡¬√ƒ≈∆«»… ÀÃÕŒœ–—“”‘’÷◊ÿŸ⁄€‹›ﬁﬂ' +
        '‡·‚„‰ÂÊÁËÈÍÎÏÌÓÔÒÚÛÙıˆ˜¯˘˙˚¸˝˛ˇ';

    const RTF_SKIP_DESTS = new Set([
        '*', 'fonttbl', 'colortbl', 'stylesheet', 'info', 'header', 'headerl', 'headerr', 'headerf',
        'footer', 'footerl', 'footerr', 'footerf', 'pict', 'shppict', 'object', 'objdata', 'fldinst',
        'listtable', 'listoverridetable', 'revtbl', 'rsidtbl', 'mmathPr', 'generator', 'xmlnstbl',
        'latentstyles', 'datastore', 'themedata', 'colorschememapping', 'pgdsctbl', 'aftncn',
        'aftnsep', 'aftnsepc', 'annotation', 'atnauthor', 'atndate', 'atnicn', 'atnid', 'atnparent',
        'atnref', 'atntime', 'author', 'background', 'bkmkend', 'bkmkstart', 'buptim', 'category',
        'company', 'creatim', 'datafield', 'doccomm', 'docvar', 'filetbl', 'fname', 'fontemb',
        'fontfile', 'ftncn', 'ftnsep', 'ftnsepc', 'htmltag', 'hlinkbase', 'keycode', 'keywords',
        'levelnumbers', 'leveltext', 'listlevel', 'listname', 'listoverride', 'manager', 'mhtmltag',
        'nesttableprops', 'objalias', 'objclass', 'objname', 'objsect', 'objtime', 'oleclsid',
        'operator', 'panose', 'password', 'passwordhash', 'pgptbl', 'picprop', 'pn', 'pnseclvl',
        'pntxta', 'pntxtb', 'printim', 'private', 'propname', 'revtim', 'rxe', 'shpinst', 'subject',
        'tc', 'template', 'title', 'txe', 'userprops', 'xe'
    ]);

    function cleanLine(line) {
        return String(line || '')
            .replace(/\b(?:ltrrow|rtlrow|trowd)\b/g, ' ')
            .replace(/[\u200B-\u200F\uFEFF]/g, '')
            .replace(/[ \t]+/g, ' ')
            .trim();
    }

    function cleanCell(cell) {
        return String(cell || '')
            .replace(/\b(?:ltrrow|rtlrow|trowd)\b/g, ' ')
            .replace(/[\u200B-\u200F\uFEFF]/g, '')
            .replace(/[ ]+/g, ' ')
            .trim();
    }

    function validateRtfInput(content, fileName) {
        const raw = String(content || '');
        const label = fileName ? `"${fileName}"` : 'This file';
        if (!raw.trim()) {
            return { ok: false, error: `${label} appears to be empty.` };
        }
        if (raw.startsWith('PK\u0003\u0004')) {
            return {
                ok: false,
                error: `${label} is a Word .docx / ZIP archive rather than a Rich Text Format (.rtf) file. Please export directly as .rtf from FEDS or use "Save As → Rich Text Format (.rtf)" in Word.`
            };
        }
        if (/^\s*%PDF-/i.test(raw)) {
            return {
                ok: false,
                error: `${label} is a PDF file, not an RTF CV. Please upload the .rtf export from FEDS.`
            };
        }
        if (raw.startsWith('\u00D0\u00CF\u0011\u00E0')) {
            return {
                ok: false,
                error: `${label} is a binary Word (.doc) file, not an RTF file. Please export as .rtf from FEDS or save as Rich Text Format (.rtf).`
            };
        }
        if (/^\s*(?:<!doctype\s+html|<html\b)/i.test(raw)) {
            return {
                ok: false,
                error: `${label} is an HTML web page rather than a FEDS .rtf CV export.`
            };
        }
        const isRtf = /^\s*\{\\rtf(?![a-z])/i.test(raw);
        return {
            ok: true,
            isRtf,
            warning: isRtf ? null : `${label} does not begin with a standard {\\rtf header; parsed as plain text.`
        };
    }

    function getRTFCodePage(rtf) {
        const s = String(rtf || '');
        const m = s.match(/\\ansicpg(\d+)/i);
        if (m) return parseInt(m[1], 10);
        if (/\\mac(?![a-zA-Z0-9])/i.test(s.slice(0, 500))) return 10000;
        return null;
    }

    function stripRtfDestinations(s) {
        let out = '';
        let i = 0;
        const n = s.length;
        while (i < n) {
            if (s[i] === '{') {
                let j = i + 1;
                while (j < n && (s[j] === ' ' || s[j] === '\r' || s[j] === '\n')) j++;
                if (s[j] === '\\') {
                    let dest = '';
                    if (s[j + 1] === '*') {
                        dest = '*';
                    } else {
                        let k = j + 1;
                        while (k < n && /[a-zA-Z]/.test(s[k])) k++;
                        dest = s.slice(j + 1, k).toLowerCase();
                    }
                    if (RTF_SKIP_DESTS.has(dest)) {
                        let depth = 1;
                        i++;
                        while (i < n && depth > 0) {
                            if (s[i] === '\\' && i + 1 < n) { i += 2; continue; }
                            if (s[i] === '{') depth++;
                            else if (s[i] === '}') depth--;
                            i++;
                        }
                        continue;
                    }
                }
            }
            out += s[i++];
        }
        return out;
    }

    function decodeSingleByte(b, codePage) {
        if (b < 0x80) return String.fromCharCode(b);
        if (codePage === 10000) {
            return MACROMAN_CHARS[b - 0x80] || String.fromCharCode(b);
        }
        return CP1252_MAP[b] ?? String.fromCharCode(b);
    }

    function decodeRtfHexBytes(bytes, codePage) {
        let out = '';
        let i = 0;
        while (i < bytes.length) {
            const b = bytes[i];
            if (b < 0x80) {
                out += String.fromCharCode(b);
                i++;
            } else if ((b & 0xE0) === 0xC0 && i + 1 < bytes.length && (bytes[i + 1] & 0xC0) === 0x80) {
                const cp = ((b & 0x1F) << 6) | (bytes[i + 1] & 0x3F);
                if (cp >= 0x80) { out += String.fromCodePoint(cp); i += 2; continue; }
                out += decodeSingleByte(b, codePage);
                i++;
            } else if ((b & 0xF0) === 0xE0 && i + 2 < bytes.length && (bytes[i + 1] & 0xC0) === 0x80 && (bytes[i + 2] & 0xC0) === 0x80) {
                const cp = ((b & 0x0F) << 12) | ((bytes[i + 1] & 0x3F) << 6) | (bytes[i + 2] & 0x3F);
                if (cp >= 0x800) { out += String.fromCodePoint(cp); i += 3; continue; }
                out += decodeSingleByte(b, codePage);
                i++;
            } else if ((b & 0xF8) === 0xF0 && i + 3 < bytes.length && (bytes[i + 1] & 0xC0) === 0x80 && (bytes[i + 2] & 0xC0) === 0x80 && (bytes[i + 3] & 0xC0) === 0x80) {
                const cp = ((b & 0x07) << 18) | ((bytes[i + 1] & 0x3F) << 12) | ((bytes[i + 2] & 0x3F) << 6) | (bytes[i + 3] & 0x3F);
                if (cp >= 0x10000 && cp <= 0x10FFFF) { out += String.fromCodePoint(cp); i += 4; continue; }
                out += decodeSingleByte(b, codePage);
                i++;
            } else {
                out += decodeSingleByte(b, codePage);
                i++;
            }
        }
        return out;
    }

    /**
     * Converts RTF to normalized text while preserving table columns via `\t` (\cell -> \t, \row/\par/\line -> \n).
     * Pass { preserveTabs: false } to flatten tabs to spaces (e.g. for human-readable previews).
     */
    function rtfToText(rtf, opts = {}) {
        const preserveTabs = opts.preserveTabs !== false;
        let t = String(rtf || '');
        const isRtf = /^\s*\{\\rtf(?![a-z])/i.test(t);
        const codePage = getRTFCodePage(t);

        if (!isRtf) {
            return t
                .replace(/\r\n?|\u2028|\u2029/g, '\n')
                .split(/\n+/)
                .map(line => preserveTabs
                    ? line.split('\t').map(cleanCell).filter(Boolean).join('\t')
                    : cleanLine(line))
                .filter(Boolean)
                .join('\n');
        }

        // 1. Strip non-body destinations (fonttbl, colortbl, info, running headers/footers, \* ignorable groups)
        t = stripRtfDestinations(t);

        // 2. Preserve escaped literal braces/backslashes, escaped newlines (\<CR/LF> = \par per RTF spec), and RTF specials
        t = t.replace(/\\\\/g, '\uE001')
            .replace(/\\\{/g, '\uE002')
            .replace(/\\\}/g, '\uE003')
            .replace(/\\\r\n|\\\r|\\\n/g, '\uE004')
            .replace(/\\~/g, ' ')
            .replace(/\\_/g, '-')
            .replace(/\\-/g, '');

        // 3. Per RTF 1.9 spec, CR/LF right after a control word terminates the control word (like a space);
        //    other bare unescaped CR/LF are ignored formatting whitespace in RTF source.
        t = t.replace(/(\\[a-zA-Z]+(?:-?\d+)?)(?:\r\n|\r|\n)+/g, '$1 ');
        t = t.replace(/\r\n|\r|\n/g, '');
        t = t.replace(/\uE004/g, '\n');

        // 4. Track \ucN Unicode fallback count
        let unicodeFallbackChars = 1;
        t = t.replace(/\\uc(\d+)[ ]?/gi, (_, n) => {
            unicodeFallbackChars = Math.max(0, parseInt(n, 10) || 0);
            return '';
        });

        // 5. Structural tokens: \cell & \tab keep column boundaries (\t); \row, \par, \line end rows/lines (\n)
        t = t.replace(/\\cell(?![a-zA-Z0-9])[ ]?/gi, '\t')
            .replace(/\\(?:row|par|line)(?![a-zA-Z0-9])[ ]?/gi, '\n')
            .replace(/\\tab(?![a-zA-Z0-9])[ ]?/gi, '\t')
            .replace(/\\emdash(?![a-zA-Z0-9])[ ]?/gi, '—')
            .replace(/\\endash(?![a-zA-Z0-9])[ ]?/gi, '–')
            .replace(/\\lquote(?![a-zA-Z0-9])[ ]?/gi, '‘')
            .replace(/\\rquote(?![a-zA-Z0-9])[ ]?/gi, '’')
            .replace(/\\ldblquote(?![a-zA-Z0-9])[ ]?/gi, '“')
            .replace(/\\rdblquote(?![a-zA-Z0-9])[ ]?/gi, '”')
            .replace(/\\bullet(?![a-zA-Z0-9])[ ]?/gi, '•');

        // 6. Decode \uN Unicode escapes and skip fallback chars
        t = t.replace(/\\u(-?\d+)[ ]?/g, (_, code) => {
            let n = parseInt(code, 10);
            if (n < 0) n += 65536;
            return String.fromCharCode(n) + '\u0000'.repeat(unicodeFallbackChars);
        });
        if (unicodeFallbackChars) {
            let skip = 0, rebuilt = '';
            for (let i = 0; i < t.length; i++) {
                if (t[i] === '\u0000') { skip = unicodeFallbackChars; continue; }
                if (skip > 0) {
                    if (t[i] === '\\' && t[i + 1] === "'" && /^[0-9a-fA-F]{2}$/.test(t.slice(i + 2, i + 4))) i += 3;
                    skip--;
                    continue;
                }
                rebuilt += t[i];
            }
            t = rebuilt;
        }

        // 7. Decode consecutive \'xx hex sequences (UTF-8 aware + CP1252 / MacRoman fallback)
        t = t.replace(/(?:\\'[0-9a-fA-F]{2})+/g, seq => {
            const bytes = [];
            for (let i = 0; i < seq.length; i += 4) bytes.push(parseInt(seq.slice(i + 2, i + 4), 16));
            return decodeRtfHexBytes(bytes, codePage);
        });

        // 8. Strip remaining RTF control words (removing only optional RTF delimiter space) and group braces without inserting spaces
        t = t.replace(/\\[a-zA-Z]+(?:-?\d+)?[ ]?/g, '').replace(/[{}]/g, '');

        // 9. Restore escaped literals & strip invisible bidi/BOM marks
        t = t.replace(/\uE001/g, '\\').replace(/\uE002/g, '{').replace(/\uE003/g, '}');
        t = t.replace(/[\u200B-\u200F\uFEFF]/g, '');

        // 10. Normalize Unicode line/paragraph separators and clean each row while preserving non-empty cells
        t = t.replace(/\u2028|\u2029|[\u0007\u000b\ufff9\ufffa\ufffb]/g, '\n');
        const residue = /^(?:e?ftab\d+|(?:part)?tightenfactor\d+|pardeftab\d+)$/i;
        return t
            .split(/\n+/)
            .map(line => {
                if (preserveTabs) {
                    return line.split('\t').map(cleanCell).filter(c => c && !residue.test(c)).join('\t');
                }
                return cleanLine(line);
            })
            .filter(x => x && !residue.test(x))
            .join('\n');
    }

    function matchSectionLine(line) {
        const trimmed = cleanLine(line);
        for (const s of SECTION_ALIASES) {
            if (s.patterns.some(re => re.test(trimmed))) return s;
        }
        return null;
    }

    function splitSections(text) {
        const lines = String(text || '').split('\n');
        const starts = [];
        lines.forEach((line, i) => {
            const s = matchSectionLine(line);
            if (s) starts.push({ key: s.key, label: s.label, title: cleanLine(line), line: i });
        });
        const sections = {};
        starts.forEach((st, i) => {
            const end = i + 1 < starts.length ? starts[i + 1].line : lines.length;
            const chunk = lines.slice(st.line + 1, end).join('\n').trim();
            if (sections[st.key]) {
                sections[st.key].text = (sections[st.key].text + '\n' + chunk).trim();
            } else {
                sections[st.key] = { ...st, text: chunk };
            }
        });
        return { sections, starts };
    }

    function lookupMonth(str) {
        const k = String(str || '').toLowerCase().replace(/\.$/, '');
        return MONTH_MAP[k] || MONTH_MAP[k.slice(0, 4)] || MONTH_MAP[k.slice(0, 3)] || 1;
    }

    function toBucketYear(year, month, yearMode = 'fy') {
        if (!year) return null;
        if (yearMode === 'cy') return year;
        return month >= 7 ? year + 1 : year;
    }

    function bucketLabel(yr, startBucket, yearMode = 'fy') {
        const rel = yr - startBucket + 1;
        if (yearMode === 'cy') {
            return rel >= 1 ? `${yr} (Yr ${rel})` : `${yr}`;
        }
        return rel >= 1 ? `FY${String(yr).slice(-2)} (Yr ${rel})` : `FY${String(yr).slice(-2)}`;
    }

    function makeBucketRange(startB, endB) {
        if (!startB && !endB) return [];
        const lo = Math.min(startB || endB, endB || startB);
        const hi = Math.max(startB || endB, endB || startB);
        const out = [];
        for (let y = lo; y <= hi; y++) out.push(y);
        return out;
    }

    function parsePeriodSpan(periodStr, opts = {}) {
        const s = String(periodStr || '').trim();
        if (!s) return { startYear: null, endYear: null, month: 1, startBucket: null, endBucket: null, activeBuckets: [] };

        const yearMode = opts.yearMode || 'fy';
        const now = new Date();
        const curYr = opts.currentYear || now.getFullYear();
        const curBucket = opts.presentBucket || toBucketYear(curYr, now.getMonth() + 1, yearMode);
        const isPresent = /\b(?:present|current|ongoing)\b|[-–—]\s*$/i.test(s);
        const MO_RE = '(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)';

        // 1. Month-Year RANGE: "Jul 2022 - Jun 2024", "Jul, 2022 - present"
        const mMonthRange = s.match(new RegExp(
            `^(${MO_RE})\\.?\\s*(?:\\d{1,2}(?:\\s*[-–—]\\s*\\d{1,2})?)?,?\\s*(\\d{4})\\s*[-–—]\\s*(?:(${MO_RE})\\.?\\s*(?:\\d{1,2})?,?\\s*(\\d{4})|(present|current|ongoing))$`,
            'i'
        ));
        if (mMonthRange) {
            const startMo = lookupMonth(mMonthRange[1]);
            const startY = +mMonthRange[2];
            const startB = toBucketYear(startY, startMo, yearMode);
            if (mMonthRange[5]) {
                const endY = Math.max(startY, curYr);
                const endB = Math.max(startB, curBucket);
                return { startYear: startY, endYear: endY, month: startMo, startBucket: startB, endBucket: endB, activeBuckets: makeBucketRange(startB, endB) };
            }
            const endMo = lookupMonth(mMonthRange[3]);
            const endY = +mMonthRange[4];
            const endB = toBucketYear(endY, endMo, yearMode);
            return { startYear: startY, endYear: endY, month: startMo, startBucket: startB, endBucket: endB, activeBuckets: makeBucketRange(startB, endB) };
        }

        // 2. Single Month + Year (with optional day or day range): "Jul, 2021", "January 15, 2024"
        const mMonthYr = s.match(new RegExp(
            `^(${MO_RE})\\.?(?:\\s+\\d{1,2}(?:\\s*[-–—]\\s*\\d{1,2})?)?,?\\s+(\\d{4})$`,
            'i'
        ));
        if (mMonthYr) {
            const mo = lookupMonth(mMonthYr[1]);
            const yr = +mMonthYr[2];
            const bYr = toBucketYear(yr, mo, yearMode);
            return { startYear: yr, endYear: yr, month: mo, startBucket: bYr, endBucket: bYr, activeBuckets: [bYr] };
        }

        // 3. Numeric MM/DD/YYYY
        const mMDY = s.match(/^(\d{1,2})\/\d{1,2}\/((?:19|20)\d{2})$/);
        if (mMDY) {
            const mo = Math.min(12, Math.max(1, +mMDY[1]));
            const yr = +mMDY[2];
            const bYr = toBucketYear(yr, mo, yearMode);
            return { startYear: yr, endYear: yr, month: mo, startBucket: bYr, endBucket: bYr, activeBuckets: [bYr] };
        }

        // 4. Numeric MM/YYYY range or single: "07/2021 - 06/2023", "07/2021 - present", "07/2021"
        const mNumRange = s.match(/^(\d{1,2})\/((?:19|20)\d{2})(?:\s*[-–—]\s*(?:(\d{1,2})\/((?:19|20)\d{2})|((?:19|20)\d{2})|(present|current|ongoing)))?$/i);
        if (mNumRange) {
            const startMo = Math.min(12, Math.max(1, +mNumRange[1]));
            const startY = +mNumRange[2];
            const startB = toBucketYear(startY, startMo, yearMode);
            if (mNumRange[6]) {
                const endY = Math.max(startY, curYr);
                const endB = Math.max(startB, curBucket);
                return { startYear: startY, endYear: endY, month: startMo, startBucket: startB, endBucket: endB, activeBuckets: makeBucketRange(startB, endB) };
            }
            if (mNumRange[4]) {
                const endMo = Math.min(12, Math.max(1, +mNumRange[3]));
                const endY = +mNumRange[4];
                const endB = toBucketYear(endY, endMo, yearMode);
                return { startYear: startY, endYear: endY, month: startMo, startBucket: startB, endBucket: endB, activeBuckets: makeBucketRange(startB, endB) };
            }
            if (mNumRange[5]) {
                const endY = +mNumRange[5];
                const endB = toBucketYear(endY, 6, yearMode);
                return { startYear: startY, endYear: endY, month: startMo, startBucket: startB, endBucket: endB, activeBuckets: makeBucketRange(startB, endB) };
            }
            return { startYear: startY, endYear: startY, month: startMo, startBucket: startB, endBucket: startB, activeBuckets: [startB] };
        }

        // 5. Bare Year or Year Range: "2024", "2020-2026", "2020-present"
        const years = [...s.matchAll(/\b(19\d{2}|20\d{2})\b/g)].map(m => +m[1]);
        if (years.length >= 1) {
            const startY = years[0];
            if (isPresent) {
                const endY = Math.max(startY, curYr);
                const startB = toBucketYear(startY, 7, yearMode);
                const endB = Math.max(startB, curBucket);
                return { startYear: startY, endYear: endY, month: 7, startBucket: startB, endBucket: endB, activeBuckets: makeBucketRange(startB, endB) };
            }
            if (years.length === 1 || years[1] === startY) {
                const bYr = toBucketYear(startY, 1, yearMode);
                return { startYear: startY, endYear: startY, month: 1, startBucket: bYr, endBucket: bYr, activeBuckets: [bYr] };
            }
            const endY = Math.max(startY, years[1]);
            const startB = toBucketYear(startY, 7, yearMode);
            const endB = toBucketYear(endY, 6, yearMode);
            return { startYear: startY, endYear: endY, month: 7, startBucket: Math.min(startB, endB), endBucket: Math.max(startB, endB), activeBuckets: makeBucketRange(startB, endB) };
        }

        return { startYear: null, endYear: null, month: 1, startBucket: null, endBucket: null, activeBuckets: [] };
    }

    function dateLead(line) {
        const s = String(line || '').trim();
        const MO = '(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)';
        const SINGLE_MO_YR = `${MO}\\.?(?:\\s+\\d{1,2}(?:\\s*[-–—]\\s*\\d{1,2})?)?,?\\s+(?:19|20)\\d{2}`;
        const MO_RANGE = `${SINGLE_MO_YR}(?:\\s*[-–—]\\s*(?:${SINGLE_MO_YR}|present|current|ongoing))?`;
        const NUM_DATE = `(?:\\d{1,2}\\/)?(?:\\d{1,2}\\/)?(?:19|20)\\d{2}(?:\\s*[-–—]\\s*(?:(?:\\d{1,2}\\/)?(?:19|20)\\d{2}|present|current|ongoing))?`;
        const m = s.match(new RegExp(`^(${MO_RANGE}|${NUM_DATE})(?:\\s+(.+))?$`, 'i'));
        if (!m) return null;
        return {
            period: m[1].replace(/\s*[–—]\s*/g, '-').trim(),
            rest: cleanLine(m[2] || '')
        };
    }

    const SCOPE_HEADER_RE = /^(?:National(?:\s*\/\s*International)?|International(?:\s*\/\s*National)?|Local(?:\s*\/\s*Regional)?|Regional(?:\s*\/\s*Local)?|State|Institutional|Departmental|Hospital|Extramural|Intramural|Other Professional Activities|National Societies|International Societies|Local Societies|Regional Societies):?$/i;

    /**
     * Assembles date-led FEDS records.
     * Table-aware: when a line has `\t`-separated cells (from \cell -> \t), cell[0] is checked as the date column
     * and remaining cells become the description directly — preventing unquoted descriptions starting with a year
     * (e.g. "2015 AHA Guidelines Update") from ever being mistaken for a new dated row.
     */
    function assembleDateLed(txt, opts = {}) {
        const rawLines = String(txt || '')
            .split('\n')
            .map(l => l.trim())
            .filter(l => {
                const flat = cleanLine(l);
                return flat && !/^\[?none\]?$/i.test(flat);
            });

        const out = [];
        let current = null;
        let currentScopeHeader = '';

        const flush = () => {
            if (current) {
                current.description = cleanLine(current.parts.join(' '));
                current.raw = cleanLine([current.period, current.description].filter(Boolean).join(' '));
                if (current.description || current.period) {
                    const span = parsePeriodSpan(current.period || current.description, opts);
                    out.push({
                        ...current,
                        scopeHeader: current.scopeHeader || '',
                        ...span
                    });
                }
                current = null;
            }
        };

        for (const rawLine of rawLines) {
            const flatLine = cleanLine(rawLine);
            if (SCOPE_HEADER_RE.test(flatLine)) {
                flush();
                currentScopeHeader = flatLine.replace(/:$/, '').trim();
                continue;
            }

            // Table-row fast path: "<dateCell>\t<descriptionCell(s)>"
            if (rawLine.includes('\t')) {
                const cells = rawLine.split('\t').map(cleanCell).filter(Boolean);
                if (cells.length >= 2) {
                    const cellDate = dateLead(cells[0]);
                    if (cellDate && !cellDate.rest) {
                        flush();
                        current = {
                            period: cellDate.period,
                            parts: [cleanLine(cells.slice(1).join(' '))],
                            scopeHeader: currentScopeHeader
                        };
                        continue;
                    }
                }
            }

            const d = dateLead(flatLine);
            if (d) {
                flush();
                current = { period: d.period, parts: d.rest ? [d.rest] : [], scopeHeader: currentScopeHeader };
            } else if (current) {
                if (/^[•\-]\s+/.test(flatLine)) {
                    const prevPeriod = current.period;
                    flush();
                    current = { period: prevPeriod, parts: [flatLine.replace(/^[•\-]\s+/, '')], scopeHeader: currentScopeHeader };
                } else {
                    current.parts.push(flatLine);
                }
            } else {
                const fallbackYears = [...flatLine.matchAll(/\b(19\d{2}|20\d{2})\b/g)].map(m => +m[1]);
                const fy = fallbackYears.length ? fallbackYears[fallbackYears.length - 1] : null;
                const span = fy ? parsePeriodSpan(String(fy), opts) : { startYear: null, endYear: null, month: 1, startBucket: null, endBucket: null, activeBuckets: [] };
                out.push({ period: fy ? String(fy) : '', description: flatLine, raw: flatLine, scopeHeader: currentScopeHeader, ...span });
            }
        }
        flush();
        return out;
    }

    function extractNumberedEntries(txt) {
        txt = String(txt || '').trim();
        if (!txt || /^\[?none\]?$/i.test(cleanLine(txt))) return [];
        const re = /(^|\n)\s*(\d+)\.\s+/g;
        const ms = [...txt.matchAll(re)];
        if (!ms.length) {
            return txt.split('\n').map(cleanLine).filter(x => x && !/^\[?none\]?$/i.test(x)).map((line, idx) => ({ number: idx + 1, text: line }));
        }
        return ms.map((m, i) => {
            const start = m.index + m[0].length;
            const end = i + 1 < ms.length ? ms[i + 1].index : txt.length;
            return { number: +m[2], text: cleanLine(txt.slice(start, end).replace(/\n+/g, ' ')) };
        }).filter(x => x.text && !/^\[?none\]?$/i.test(x.text));
    }

    function extractYearMonth(text) {
        const mainText = String(text || '').replace(/\bNotes:\s*.*$/i, '');
        const moMatches = [...mainText.matchAll(/\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?,?\s+(\d{4})\b/gi)];
        if (moMatches.length) {
            const m = moMatches[moMatches.length - 1];
            return { month: lookupMonth(m[1]), year: +m[2] };
        }
        const ys = [...mainText.matchAll(/\b(19\d{2}|20\d{2})\b/g)].map(x => +x[1]);
        if (ys.length) return { month: 1, year: ys[ys.length - 1] };
        const fallbackYs = [...String(text || '').matchAll(/\b(19\d{2}|20\d{2})\b/g)].map(x => +x[1]);
        return { month: 1, year: fallbackYs.length ? fallbackYs[fallbackYs.length - 1] : null };
    }

    function cleanJournalName(rawJournal) {
        let j = String(rawJournal || '').trim();
        const MO = '(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)';
        j = j.replace(/\s+Notes:\s*.+$/i, '')
            .replace(/\s+\d+\s*\(.+$/, '')
            .replace(/\s+\d+[:(].+$/, '')
            .replace(/,\s*\d+\s*\(.+$/, '')
            .replace(new RegExp(`(?:,\\s*|\\s+)${MO}[a-z]*\\.?\\s+\\d{4}.*$`, 'i'), '')
            .replace(/\s+(?:Accepted|Submitted)\s+manuscript(?:\s+\d{4})?\.?$/i, '')
            .replace(/\s+In\s+press(?:\s+\d{4})?\.?$/i, '')
            .replace(/,?\s*Page:\s*[a-zA-Z]?\d[\w\s\-–]*.*$/i, '')
            .replace(/\s+(?:19|20)\d{2}\.?$/, '')
            .replace(/,?\s+\d{1,7}$/, '')
            .replace(/[,;:\s.]+$/, '')
            .trim();
        return j;
    }

    function splitTitleJournal(rest) {
        rest = cleanLine(rest);
        // 1. Quoted title followed by meeting/venue
        const qm = rest.match(/^["“]([^"”]+)["”]\s*[,.;:-]?\s*(.*)$/);
        if (qm) {
            return {
                title: qm[1].replace(/[,;]\s*$/, '').trim(),
                journal: cleanJournalName(qm[2])
            };
        }
        // 2a. Prefer period boundary (. ) when it precedes the journal/volume/year
        //     (preserves titles with mid-title '?' followed by a subtitle ending in '.')
        const dotMatch = rest.match(/^(.+?)\.\s+(.+)$/);
        const hasCitationInLeft = s => /\b\d+\s*\(\d+[A-Za-z0-9]*\)\s*:|\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+(?:19|20)\d{2}\b/i.test(s);
        if (dotMatch && !hasCitationInLeft(dotMatch[1])) {
            const title = dotMatch[1].trim();
            const after = dotMatch[2].trim();
            const ur = after.match(/^Under\s+review\s*\(([^)]+)\)/i);
            if (ur) {
                return { title, journal: `${ur[1].trim()} (Under review)` };
            }
            return { title, journal: cleanJournalName(after) };
        }
        // 2b. Titles ending in '?' or '!' without a period before journal
        const qBangMatch = rest.match(/^(.+?[?!])\s+(.+)$/);
        if (qBangMatch) {
            const title = qBangMatch[1].trim();
            const after = qBangMatch[2].trim();
            const ur = after.match(/^Under\s+review\s*\(([^)]+)\)/i);
            if (ur) {
                return { title, journal: `${ur[1].trim()} (Under review)` };
            }
            return { title, journal: cleanJournalName(after) };
        }
        // 3. Inline manuscript status without period
        const inlineStatus = rest.match(/^(.+?)\s+(Under\s+review(?:\s*\([^)]+\))|Under\s+review\b|Submitted\s+manuscript\b|Accepted\s+manuscript\b|In\s+press\b)(.*)$/i);
        if (inlineStatus) {
            const statusMatch = inlineStatus[2].match(/Under\s+review\s*\(([^)]+)\)/i);
            return {
                title: inlineStatus[1].replace(/[,;.\s]+$/, '').trim(),
                journal: statusMatch ? `${statusMatch[1].trim()} (Under review)` : inlineStatus[2].trim()
            };
        }
        return { title: rest.slice(0, 220), journal: '' };
    }

    function classifyEditorialReviewChapter(rawText, sourceKey) {
        if (sourceKey === 'books') return 'bookChapters';
        if (sourceKey === 'peerReviewedReviews') return 'peerReviewed';
        const s = String(rawText || '');
        if (/\bIn:\s+[A-Z]|\b(?:Eds?|Editors?)\b\.?|\bChapter\b|\bEdition\b|\bpp\.?\s*\d+|\b(?:Springer|Elsevier|Wolters Kluwer|Lippincott|LWW|Saunders|McGraw-Hill|Oxford University Press|Cambridge University Press|Academic Press|Wiley)\b/i.test(s)) {
            return 'bookChapters';
        }
        if (/\b(?:Systematic Review|Literature Review|Narrative Review|Scoping Review|State[- ]of[- ]the[- ]Art|Review of|Current Opinion|Clinics of North America|UpToDate|StatPearls|Pediatrics in Review|Comprehensive Review)\b/i.test(s)) {
            return 'reviewArticles';
        }
        return 'editorials';
    }

    function findAuthorTitleSplitIndex(raw) {
        const dotColonIdx = raw.indexOf('.: ');
        if (dotColonIdx > 10 && dotColonIdx < raw.length - 15) {
            const before = raw.slice(0, dotColonIdx);
            const firstColon = raw.indexOf(':');
            if (firstColon === -1 || firstColon < dotColonIdx) {
                if (/\b(?:PMID|doi|Epub)\b/i.test(before) || before.length > 180) {
                    return dotColonIdx + 1;
                }
            }
        }
        const re = /:\s+/g;
        let m;
        while ((m = re.exec(raw)) !== null) {
            if (m.index > 700) break;
            const prefix = raw.slice(Math.max(0, m.index - 12), m.index).toLowerCase();
            if (/\b(?:notes|doi|pmid|page|isbn(?:-13|-10)?|http|https)$/.test(prefix.trim())) continue;
            return m.index;
        }
        return -1;
    }

    function detectAuthorPosition(authors, lastName) {
        if (!authors || !lastName) return 'unknown';
        const ln = lastName.toLowerCase();
        const cleaned = String(authors).replace(/^[•\s]+/, '').trim();
        const semiSegments = cleaned.split(';').map(x => x.trim()).filter(Boolean);
        const isGroupSegment = seg => /\b(?:Investigators?|Consortium|Network|Collaborative|Study\s+Group|Working\s+Group|Committee|Guidelines|Association|Society|Group|Team|Registry|Alliance)\b/i.test(seg);
        const authorSegments = semiSegments.filter(seg => !isGroupSegment(seg));

        const isSemicolonAuthorList = authorSegments.length >= 2 &&
            authorSegments.every(seg => (seg.match(/,/g) || []).length <= 1 && !/\b(?:doi|pmid|(?:19|20)\d{2})\b/i.test(seg));

        let parts;
        if (isSemicolonAuthorList) {
            // Semicolon-separated author list (e.g., "Magee, Paula; Yehya, Nadir; Mehta, Sanjiv")
            parts = authorSegments;
        } else {
            const primary = authorSegments[0] || semiSegments[0] || '';
            parts = primary.split(',').map(x => x.trim()).filter(Boolean);
        }
        if (!parts.length) return 'unknown';
        if (parts[0].toLowerCase().includes(ln)) return 'first';
        if (parts[parts.length - 1].toLowerCase().includes(ln)) return 'last';
        if (parts.some(p => p.toLowerCase().includes(ln))) return 'middle';
        return 'unknown';
    }

    function parseCitation(item, sectionKey, opts = {}) {
        const yearMode = opts.yearMode || 'fy';
        const raw = cleanLine(item.text);
        const d = extractYearMonth(raw);
        let authors = '', rest = raw;
        const c = findAuthorTitleSplitIndex(raw);
        if (c > 0) {
            authors = raw.slice(0, c).replace(/[,\s]+$/, '').trim();
            rest = raw.slice(c + 1).trim();
        }
        const tj = splitTitleJournal(rest);
        const bucketYr = d.year ? toBucketYear(d.year, d.month, yearMode) : null;
        const fiscalYr = d.year ? toBucketYear(d.year, d.month, 'fy') : null;

        let acPubSubcat = sectionKey;
        if (sectionKey === 'editorials' || sectionKey === 'books') {
            acPubSubcat = classifyEditorialReviewChapter(raw, sectionKey);
        }

        const out = {
            id: `${sectionKey}-${item.number}-${Math.random().toString(36).slice(2, 6)}`,
            number: item.number,
            raw,
            authors,
            title: tj.title || raw.slice(0, 180),
            journal: tj.journal,
            year: d.year,
            month: d.month,
            bucketYear: bucketYr,
            fiscalYear: fiscalYr,
            activeBuckets: bucketYr ? [bucketYr] : [],
            sectionKey,
            category: sectionKey,
            acPubSubcat
        };
        if (opts.lastName !== undefined) {
            out.position = detectAuthorPosition(authors, opts.lastName);
        }
        return out;
    }

    function detectCVDateFromText(text) {
        const lines = String(text || '').split('\n').slice(0, 25).map(cleanLine);
        for (const l of lines) {
            const mNum = l.match(/^\s*Date:\s*(\d{1,2})\/(\d{1,2})\/((?:19|20)\d{2})/i);
            if (mNum) {
                return { month: +mNum[1], day: +mNum[2], year: +mNum[3], raw: `${mNum[1]}/${mNum[2]}/${mNum[3]}` };
            }
            const mWord = l.match(/^\s*Date:\s*([A-Za-z]+)\.?\s+(\d{1,2}),?\s+((?:19|20)\d{2})/i);
            if (mWord) {
                return { month: lookupMonth(mWord[1]), day: +mWord[2], year: +mWord[3], raw: l.replace(/^\s*Date:\s*/i, '').trim() };
            }
        }
        return null;
    }

    function detectNameFromText(text, fallback = 'Unknown Faculty') {
        const lines = String(text || '').split('\n').map(cleanLine).filter(Boolean);
        const isNonName = l => /^(?:Date:|Address:|Phone:|Email:|Fax:|UNIVERSITY OF PENNSYLVANIA|PERELMAN SCHOOL OF MEDICINE|CURRICULUM VITAE|If you are not|Page\b)/i.test(l);
        const isNameLike = l => /\b(MD|DO|PhD|MBE|MSCE|MPH|MHS|MBA|RN|MSEd|MS|MBBS|FACC|FAAP|FCCM)\b/i.test(l) || /^[A-Z][A-Za-z'\-]+(?:\s+[A-Z]\.?)?\s+[A-Z][A-Za-z'\-]+/.test(l);

        const idx = lines.findIndex(l => /Curriculum Vitae/i.test(l));
        if (idx >= 0) {
            for (let i = idx + 1; i < Math.min(idx + 12, lines.length); i++) {
                const l = lines[i];
                if (isNonName(l)) continue;
                if (isNameLike(l)) return l.replace(/\\+\s*$/, '').trim();
            }
        }
        for (let i = 0; i < Math.min(12, lines.length); i++) {
            const l = lines[i];
            if (isNonName(l) || matchSectionLine(l)) continue;
            if (/\b(MD|DO|PhD|MBE|MSCE|MPH|MHS|MBA|RN|MSEd|MS)\b/.test(l)) {
                return l.replace(/\\+\s*$/, '').trim();
            }
        }
        return fallback;
    }

    function detectLastName(name) {
        const w = String(name || '').split(',')[0].trim().split(/\s+/).filter(Boolean);
        return w.length ? w[w.length - 1] : '';
    }

    function detectFacultyYearFromText(sections) {
        const txt = sections.facultyAppointments?.text || '';
        const rangeYs = [...txt.matchAll(/\b(19\d{2}|20\d{2})\s*[-–—]\s*(?:present|current|ongoing|\d{4}|\s*$)/gim)].map(x => +x[1]);
        if (rangeYs.length) return Math.min(...rangeYs);
        const anyYs = [...txt.matchAll(/\b(19\d{2}|20\d{2})\b/g)].map(x => +x[1]);
        return anyYs.length ? Math.min(...anyYs) : null;
    }

    function selectPrimaryCurrentAppointment(facultyAppointments, fallbackStartYear) {
        if (!facultyAppointments || !facultyAppointments.length) {
            return `Faculty Appointment (${fallbackStartYear}–present)`;
        }
        const scored = facultyAppointments.map((app, idx) => {
            const isPresent = /\b(?:present|current|ongoing)\b/i.test(app.period || '');
            const isSecondary = /\(\s*secondary\s*\)|\bsecondary\s+appointment\b/i.test(app.description || app.raw || '');
            const endY = app.endYear || app.startYear || 0;
            const startY = app.startYear || 0;
            return { app, idx, isPresent, isSecondary, endY, startY };
        });
        scored.sort((a, b) =>
            (Number(b.isPresent) - Number(a.isPresent)) ||
            (b.endY - a.endY) ||
            (Number(a.isSecondary) - Number(b.isSecondary)) ||
            (b.startY - a.startY) ||
            (b.idx - a.idx)
        );
        return scored[0].app.raw;
    }

    function parseLectures(txt, opts = {}) {
        const yearMode = opts.yearMode || 'fy';
        const rows = assembleDateLed(txt, opts);
        return rows.map((r, idx) => {
            const desc = r.description || r.raw || '';
            const tm = desc.match(/^["“]([^"”]+)["”]/);
            let title = '';
            let venue = '';
            if (tm) {
                title = tm[1].replace(/[,;]\s*$/, '').trim();
                venue = desc.slice(tm[0].length)
                    .replace(/^[\s,;:\-–—]+/, '')
                    .replace(/^["“”]\s*/, '')
                    .replace(/(^|[^"])"(?=,|\s|$)/g, '$1')
                    .trim();
            } else {
                const commaIdx = desc.indexOf(',');
                if (commaIdx > 0) {
                    title = desc.slice(0, commaIdx).replace(/^["“]|["”]$/g, '').trim();
                    venue = desc.slice(commaIdx + 1).trim();
                } else {
                    title = desc.replace(/^["“]|["”]$/g, '').trim();
                    venue = '';
                }
            }
            const yr = r.startYear || null;
            const mo = r.month || 1;
            const fiscalYear = yr ? toBucketYear(yr, mo, 'fy') : null;
            const bucketYear = r.startBucket || (yr ? toBucketYear(yr, mo, yearMode) : null);
            return {
                id: `talk-${idx + 1}`,
                period: r.period || (yr ? String(yr) : ''),
                date: r.period || (yr ? String(yr) : ''),
                title: title || desc,
                venue: venue || '',
                description: desc,
                raw: r.raw,
                scopeHeader: r.scopeHeader || '',
                year: yr,
                month: mo,
                startYear: r.startYear,
                endYear: r.endYear,
                fiscalYear,
                bucketYear,
                activeBuckets: r.activeBuckets?.length ? r.activeBuckets : (bucketYear ? [bucketYear] : []),
                categoryLabel: 'Invited Talk'
            };
        });
    }

    function parseEducation(txt) {
        const rawLines = String(txt || '').split('\n').map(l => l.trim()).filter(Boolean);
        const out = [];
        for (let i = 0; i < rawLines.length;) {
            const rawLine = rawLines[i];
            const flat = cleanLine(rawLine);
            if (!flat || /^\[?none\]?$/i.test(flat)) { i++; continue; }

            // Table-row path: "2002\tBA\tAmherst College (Neuroscience)"
            if (rawLine.includes('\t')) {
                const cells = rawLine.split('\t').map(cleanCell).filter(Boolean);
                if (cells.length >= 2 && /^\d{4}$/.test(cells[0])) {
                    const year = +cells[0];
                    const hasDegree = cells.length >= 3 && cells[1].length <= 20;
                    const degree = hasDegree ? cells[1] : '';
                    const institution = cleanLine(cells.slice(hasDegree ? 2 : 1).join(' '));
                    out.push({ year, degree, institution, raw: cleanLine(cells.join(' ')) });
                    i++;
                    continue;
                }
            }

            const same = flat.match(/^(\d{4})\s+([A-Z][A-Z0-9.\-]{1,11})\s+(.+)$/);
            if (same) {
                out.push({ year: +same[1], degree: same[2], institution: same[3], raw: flat });
                i++;
                continue;
            }
            if (/^\d{4}$/.test(flat)) {
                const year = +flat;
                i++;
                let degree = '';
                if (i < rawLines.length) {
                    const nextFlat = cleanLine(rawLines[i]);
                    if (/^[A-Z][A-Z0-9.\-]{1,11}$/.test(nextFlat) && !/^\d{4}$/.test(nextFlat)) {
                        degree = nextFlat;
                        i++;
                    }
                }
                const parts = [];
                while (i < rawLines.length && !/^\d{4}$/.test(cleanLine(rawLines[i]))) {
                    parts.push(cleanLine(rawLines[i++]));
                }
                const institution = cleanLine(parts.join(' '));
                out.push({ year, degree, institution, raw: cleanLine([year, degree, institution].filter(Boolean).join(' ')) });
                continue;
            }
            out.push({ year: null, degree: '', institution: flat, raw: flat });
            i++;
        }
        return out.filter(e => e.institution || e.degree);
    }

    /**
     * Recomputes all FY / CY buckets on an already-parsed AC CV object (or restored JSON snapshot)
     * so users can toggle Academic Fiscal Year <-> Calendar Year live on the dashboard.
     */
    function recomputeBuckets(data, targetYearMode = 'fy') {
        if (!data) return data;
        const now = new Date();
        const currentYear = Math.max(now.getFullYear(), data.cvDate?.year || 0);
        const nowBucket = toBucketYear(now.getFullYear(), now.getMonth() + 1, targetYearMode);
        const cvBucket = data.cvDate ? toBucketYear(data.cvDate.year, data.cvDate.month, targetYearMode) : 0;
        const presentBucket = Math.max(nowBucket, cvBucket);

        data.presentBucket = presentBucket;
        data.facultyStartBucket = toBucketYear(data.facultyStartYear, 7, targetYearMode);

        const spanOpts = { yearMode: targetYearMode, currentYear, presentBucket };
        const spanLists = [
            data.facultyAppointments,
            data.teaching,
            data.lectures,
            data.organizingRoles,
            data.committees,
            data.hospitalAppointments,
            data.otherAppointments,
            data.awards,
            data.memberships
        ];
        spanLists.forEach(list => {
            (list || []).forEach(item => {
                const span = parsePeriodSpan(item.period || item.raw || '', spanOpts);
                item.startYear = span.startYear;
                item.endYear = span.endYear;
                item.month = span.month;
                item.startBucket = span.startBucket;
                item.endBucket = span.endBucket;
                item.bucketYear = span.startBucket;
                item.activeBuckets = span.activeBuckets;
            });
        });

        const pubLists = [
            data.allPublications,
            data.abstracts
        ];
        pubLists.forEach(list => {
            (list || []).forEach(item => {
                const bYr = item.year ? toBucketYear(item.year, item.month || 1, targetYearMode) : null;
                item.bucketYear = bYr;
                item.activeBuckets = bYr ? [bYr] : [];
            });
        });

        return data;
    }

    return {
        PARSER_VERSION,
        MONTH_MAP,
        SECTION_ALIASES,
        cleanLine,
        cleanCell,
        validateRtfInput,
        getRTFCodePage,
        stripRtfDestinations,
        decodeRtfHexBytes,
        rtfToText,
        matchSectionLine,
        splitSections,
        lookupMonth,
        toBucketYear,
        bucketLabel,
        parsePeriodSpan,
        dateLead,
        assembleDateLed,
        extractNumberedEntries,
        extractYearMonth,
        cleanJournalName,
        splitTitleJournal,
        classifyEditorialReviewChapter,
        findAuthorTitleSplitIndex,
        detectAuthorPosition,
        parseCitation,
        detectCVDateFromText,
        detectNameFromText,
        detectLastName,
        detectFacultyYearFromText,
        selectPrimaryCurrentAppointment,
        parseLectures,
        parseEducation,
        recomputeBuckets
    };
}));
