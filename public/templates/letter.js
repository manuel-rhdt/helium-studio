// A letter in the layout of DIN 5008 (form B): the sender at the top, the recipient's address where the
// window of a DL envelope is, fold marks. The sender is set in the Style sidebar; the letter itself is
// Markdown (see `example`).
(function (root) {
  (root.HELIUM_TEMPLATES ??= []).push({
    id: "letter",
    name: "Letter (DIN 5008)",
    css: String.raw`/* @settings
name: Sender
id: sender
settings:
  - title: The first paragraph of the letter is the recipient's address (end its lines with a backslash), the second the place and date.
    type: info-text
  - id: sender-name
    title: Name
    type: variable-text
    quotes: true
    default: Max Mustermann
  - id: sender-street
    title: Street
    type: variable-text
    quotes: true
    default: Beispielweg 3
  - id: sender-city
    title: Postcode and city
    type: variable-text
    quotes: true
    default: 10115 Berlin
  - id: sender-contact
    title: Phone, e-mail
    type: variable-text
    quotes: true
    default: max@example.org
  - id: return-address
    title: Return address above the recipient
    type: class-toggle
    default: true
*/

/* @settings
name: Text
id: text
settings:
  - id: font
    title: Font
    type: variable-select
    default: '"TeX Gyre Heros", sans-serif'
    options:
      - label: TeX Gyre Heros (sans)
        value: '"TeX Gyre Heros", sans-serif'
      - label: TeX Gyre Termes (serif)
        value: '"TeX Gyre Termes", serif'
  - id: size
    title: Font size
    type: variable-number
    default: 11
    min: 9
    max: 13
    step: 0.5
    format: pt
  - id: accent
    title: Name color
    type: variable-color
    default: '#1f3a5f'
  - id: align
    title: Alignment
    type: variable-select
    default: left
    options:
      - label: Left
        value: left
      - label: Justified
        value: justify
  - id: fold-marks
    title: Fold and punch marks
    type: class-toggle
    default: true
*/

/* DIN 5008: text from 25 mm on the left; the address field of form B starts 45 mm from the top and
   20 mm from the left and is 85 mm × 45 mm, its first 5 mm for the return address. */
@page {
  margin: 20mm 20mm 20mm 25mm;
  @bottom-right { content: counter(page) " / " counter(pages); font-family: var(--font); font-size: 8pt; color: #777777; }
}
@page :first { @bottom-right { content: none; } }

body {
  margin: 0;
  font-family: var(--font);
  font-size: var(--size);
  line-height: 1.4;
  color: #111111;
}

/* the letterhead takes 25 mm, so that the address field begins 45 mm from the top of the page: the
   name on the left, the address of the sender on the right */
body::before {
  display: block;
  height: 25mm;
  font-size: 16pt;
  font-weight: bold;
  line-height: 1.2;
  color: var(--accent);
  content: var(--sender-name);
}
main { position: relative; }
main::before {
  position: absolute;
  top: -25mm;
  right: 0;
  text-align: right;
  white-space: pre-line;
  font-size: 9pt;
  line-height: 1.35;
  color: #444444;
  content: var(--sender-street) "\a" var(--sender-city) "\a" var(--sender-contact);
}

/* the recipient */
main > p:first-child {
  position: relative;
  margin: 0 0 0 -5mm;
  width: 85mm;
  height: 45mm;
  padding-top: 17.7mm;
  box-sizing: border-box;
  text-align: left;
}
body.return-address main > p:first-child::after {
  position: absolute;
  top: 0;
  left: 0;
  width: 85mm;
  padding-bottom: 0.5mm;
  border-bottom: 0.4pt solid #888888;
  font-size: 7pt;
  color: #555555;
  content: var(--sender-name) " · " var(--sender-street) " · " var(--sender-city);
}

/* place and date, then the subject */
main > p:first-child + p { margin: 8.46mm 0 8.46mm 0; text-align: right; }

p { margin: 0 0 1em 0; text-align: var(--align); }
strong, b { font-weight: bold; }
em, i { font-style: italic; }
a { color: inherit; text-decoration: none; }
ul, ol { margin: 0 0 1em 0; }

/* the name under the closing: room for the signature */
main > p:last-child { margin-top: 12mm; }

/* fold marks at 105 mm and 210 mm, the punch mark at 148.5 mm from the top (on the first page) */
body.fold-marks::after {
  position: fixed;
  left: -20mm;
  top: 85mm;
  width: 5mm;
  height: 105mm;
  border-top: 0.4pt solid #999999;
  border-bottom: 0.4pt solid #999999;
  content: "";
}
/* main begins 45 mm from the top and 25 mm from the left of the page */
body.fold-marks main::after {
  position: absolute;
  left: -20mm;
  top: 103.5mm;
  width: 8mm;
  border-top: 0.4pt solid #999999;
  content: "";
}

h1, h2, h3 { font-size: var(--size); font-weight: bold; margin: 1em 0 0.3em 0; }
`,
    example: String.raw`Erika Mustermann\
Musterstraße 12\
12345 Musterstadt

Berlin, 28 November 2026

**Your enquiry of 14 November 2026**

Dear Ms Mustermann,

thank you for your letter. This template follows DIN 5008: your address and name are in the
**Style** panel, the recipient's address is the first paragraph (one line per line, each but the
last ending in a backslash), the place and date the second.

The address sits where the window of a DL envelope is, and the marks on the left edge show where
to fold the page.

Kind regards

Max Mustermann
`,
  });
})(typeof self !== "undefined" ? self : globalThis);
