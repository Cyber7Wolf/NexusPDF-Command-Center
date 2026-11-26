import JSZip from 'jszip';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

/**
 * Generates a realistic 2-page business invoice PDF (`Invoice_Demo.pdf`) in browser memory
 * with company header, itemized pricing table, subtotal/tax figures, and signature block.
 */
export async function createSampleInvoicePdfFile(): Promise<File> {
  const doc = await PDFDocument.create();
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const mono = await doc.embedFont(StandardFonts.Courier);

  // Page 1: Invoice Summary & Itemized Pricing Table
  const p1 = doc.addPage([612, 792]);

  // Top Header Band
  p1.drawRectangle({ x: 0, y: 704, width: 612, height: 88, color: rgb(0.04, 0.06, 0.1) });
  p1.drawText('NORTHSTAR CLOUD SYSTEMS INC.', {
    x: 48,
    y: 748,
    size: 16,
    font: bold,
    color: rgb(0.02, 0.71, 0.83),
  });
  p1.drawText('440 Market Street, Suite 1800, San Francisco, CA 94111', {
    x: 48,
    y: 728,
    size: 9.5,
    font: regular,
    color: rgb(0.75, 0.82, 0.9),
  });
  p1.drawText('INVOICE #INV-2026-0842', {
    x: 404,
    y: 748,
    size: 13,
    font: bold,
    color: rgb(0.97, 0.98, 0.99),
  });
  p1.drawText('Issued: Nov 18, 2026  |  Due: Dec 18, 2026', {
    x: 376,
    y: 728,
    size: 9,
    font: regular,
    color: rgb(0.65, 0.74, 0.84),
  });

  // Bill To / Metadata Block
  p1.drawText('BILL TO:', { x: 48, y: 668, size: 9, font: bold, color: rgb(0.35, 0.42, 0.5) });
  p1.drawText('Meridian BioLabs Corp.', { x: 48, y: 650, size: 12, font: bold, color: rgb(0.08, 0.12, 0.2) });
  p1.drawText('Attn: Elena Rostova, VP of Procurement', { x: 48, y: 634, size: 10, font: regular, color: rgb(0.25, 0.3, 0.38) });
  p1.drawText('800 Kendall Square, Cambridge, MA 02139', { x: 48, y: 618, size: 10, font: regular, color: rgb(0.25, 0.3, 0.38) });

  p1.drawText('PROJECT REFERENCE:', { x: 360, y: 668, size: 9, font: bold, color: rgb(0.35, 0.42, 0.5) });
  p1.drawText('Q4 Zero-Trust Archive Migration', { x: 360, y: 650, size: 10.5, font: bold, color: rgb(0.08, 0.12, 0.2) });
  p1.drawText('PO Number: PO-99412-MB', { x: 360, y: 634, size: 10, font: mono, color: rgb(0.25, 0.3, 0.38) });
  p1.drawText('Payment Terms: Net 30 (ACH / Wire)', { x: 360, y: 618, size: 10, font: regular, color: rgb(0.25, 0.3, 0.38) });

  // Line-Item Pricing Table
  const tableTop = 574;
  p1.drawRectangle({ x: 48, y: tableTop - 26, width: 516, height: 26, color: rgb(0.93, 0.96, 0.98) });
  p1.drawText('DESCRIPTION', { x: 58, y: tableTop - 17, size: 9, font: bold, color: rgb(0.15, 0.22, 0.32) });
  p1.drawText('QTY', { x: 342, y: tableTop - 17, size: 9, font: bold, color: rgb(0.15, 0.22, 0.32) });
  p1.drawText('UNIT PRICE', { x: 402, y: tableTop - 17, size: 9, font: bold, color: rgb(0.15, 0.22, 0.32) });
  p1.drawText('AMOUNT', { x: 496, y: tableTop - 17, size: 9, font: bold, color: rgb(0.15, 0.22, 0.32) });

  const lineItems = [
    ['Enterprise PDF Redaction & Audit Pipeline Setup', '1', '$3,200.00', '$3,200.00'],
    ['Dedicated EU/US Encrypted Storage Nodes (Annual)', '12', '$280.00', '$3,360.00'],
    ['Client-Side OCR & Table Extraction Licensing', '25', '$64.00', '$1,600.00'],
    ['Security Architecture Review & Pen-Test Signoff', '8', '$225.00', '$1,800.00'],
  ];

  let rowY = tableTop - 52;
  for (const [desc, qty, unit, amt] of lineItems) {
    p1.drawText(desc, { x: 58, y: rowY, size: 10, font: regular, color: rgb(0.1, 0.15, 0.22) });
    p1.drawText(qty, { x: 348, y: rowY, size: 10, font: mono, color: rgb(0.2, 0.25, 0.32) });
    p1.drawText(unit, { x: 404, y: rowY, size: 10, font: mono, color: rgb(0.2, 0.25, 0.32) });
    p1.drawText(amt, { x: 496, y: rowY, size: 10, font: mono, color: rgb(0.08, 0.12, 0.2) });
    p1.drawLine({
      start: { x: 48, y: rowY - 12 },
      end: { x: 564, y: rowY - 12 },
      thickness: 0.6,
      color: rgb(0.86, 0.89, 0.93),
    });
    rowY -= 36;
  }

  // Totals Block
  const totY = rowY - 16;
  p1.drawText('Subtotal:', { x: 402, y: totY, size: 10.5, font: regular, color: rgb(0.3, 0.35, 0.42) });
  p1.drawText('$9,960.00', { x: 496, y: totY, size: 10.5, font: mono, color: rgb(0.1, 0.15, 0.22) });

  p1.drawText('Tax (8.25%):', { x: 402, y: totY - 22, size: 10.5, font: regular, color: rgb(0.3, 0.35, 0.42) });
  p1.drawText('$821.70', { x: 502, y: totY - 22, size: 10.5, font: mono, color: rgb(0.1, 0.15, 0.22) });

  p1.drawRectangle({ x: 392, y: totY - 60, width: 172, height: 28, color: rgb(0.04, 0.06, 0.1) });
  p1.drawText('TOTAL DUE:', { x: 402, y: totY - 50, size: 10.5, font: bold, color: rgb(0.06, 0.72, 0.51) });
  p1.drawText('$10,781.70', { x: 488, y: totY - 50, size: 11, font: bold, color: rgb(0.98, 0.99, 1) });

  // Signature & Approval Block
  p1.drawText('AUTHORIZED APPROVAL & E-SIGNATURE BLOCK:', {
    x: 48,
    y: 196,
    size: 9.5,
    font: bold,
    color: rgb(0.3, 0.36, 0.44),
  });
  p1.drawRectangle({
    x: 48,
    y: 104,
    width: 300,
    height: 82,
    borderWidth: 1,
    borderColor: rgb(0.75, 0.8, 0.86),
    color: rgb(0.98, 0.99, 1),
  });
  p1.drawText('Drop signature or APPROVED stamp inside this box', {
    x: 64,
    y: 142,
    size: 9.5,
    font: regular,
    color: rgb(0.55, 0.62, 0.7),
  });
  p1.drawText('Page 1 of 2 — Invoice_Demo.pdf', {
    x: 48,
    y: 44,
    size: 8.5,
    font: regular,
    color: rgb(0.5, 0.56, 0.64),
  });

  // Page 2: Remittance & Terms
  const p2 = doc.addPage([612, 792]);
  p2.drawText('REMITTANCE INSTRUCTIONS & SERVICE TERMS', {
    x: 48,
    y: 726,
    size: 14,
    font: bold,
    color: rgb(0.06, 0.1, 0.18),
  });
  p2.drawLine({
    start: { x: 48, y: 714 },
    end: { x: 564, y: 714 },
    thickness: 1,
    color: rgb(0.02, 0.71, 0.83),
  });

  const notes = [
    '1. Wire / ACH Remittance: Silicon Commercial Bank | Routing: 121000358 | Account: 9842-0019-3310',
    '2. Please cite Invoice #INV-2026-0842 on all electronic remittance advices.',
    '3. Billing Support: accounts@northstar-cloud.example | +1 (415) 555-0194',
    '4. Service Level Guarantee: All client-side processing modules carry 99.98% uptime and zero server retention.',
    '5. Late Balances: Invoices past 30 days are subject to a 1.5% monthly administrative service fee.',
  ];
  let ny = 678;
  for (const line of notes) {
    p2.drawText(line, { x: 48, y: ny, size: 10, font: regular, color: rgb(0.2, 0.25, 0.34), maxWidth: 516 });
    ny -= 32;
  }

  p2.drawText('Acceptance Date: _______________________   Signer Title: _______________________', {
    x: 48,
    y: 440,
    size: 10.5,
    font: regular,
    color: rgb(0.15, 0.2, 0.28),
  });
  p2.drawText('Page 2 of 2 — Invoice_Demo.pdf', {
    x: 48,
    y: 44,
    size: 8.5,
    font: regular,
    color: rgb(0.5, 0.56, 0.64),
  });

  const bytes = await doc.save();
  return new File([new Uint8Array(bytes)], 'Invoice_Demo.pdf', { type: 'application/pdf' });
}

/**
 * Generates a valid 3-chapter EPUB 3 e-book (`Future_Tech_Guide.epub`) in memory via JSZip
 * including cover metadata, table of contents, and formatted technical chapters.
 */
export async function createSampleTechEpubBuffer(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`
  );

  const coverSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="840" viewBox="0 0 600 840">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#090D16"/>
      <stop offset="100%" stop-color="#0F293A"/>
    </linearGradient>
  </defs>
  <rect width="600" height="840" fill="url(#g)"/>
  <circle cx="470" cy="170" r="145" fill="#06B6D4" fill-opacity="0.16"/>
  <circle cx="130" cy="690" r="170" fill="#10B981" fill-opacity="0.14"/>
  <rect x="44" y="44" width="512" height="752" fill="none" stroke="#06B6D4" stroke-opacity="0.4" stroke-width="2"/>
  <text x="76" y="240" font-family="sans-serif" font-size="42" font-weight="bold" fill="#F8FAFC">Future Tech Guide</text>
  <text x="76" y="298" font-family="sans-serif" font-size="24" font-weight="bold" fill="#22D3EE">Local-First Software &amp; Edge AI</text>
  <text x="76" y="366" font-family="sans-serif" font-size="18" fill="#94A3B8">3-Chapter Interactive Edition</text>
  <text x="76" y="716" font-family="sans-serif" font-size="20" fill="#34D399">NexusPDF Research Press</text>
</svg>`;
  zip.file('OEBPS/cover.svg', coverSvg);

  zip.file(
    'OEBPS/chapter1.xhtml',
    `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>Chapter 1: Local-First Computing</title></head>
<body>
  <h1>Chapter 1: Local-First Computing</h1>
  <p>Modern knowledge tools are shifting computation from distant cloud queues directly back into the browser sandbox. With WebAssembly, IndexedDB, and Web Crypto APIs, gigabyte-scale document engines now execute offline at native frame rates.</p>
  <p>Keeping files in local browser custody eliminates upload bottlenecks and ensures confidential contracts, medical records, and financial ledgers never touch third-party servers unnecessarily.</p>
  <p>Try toggling Bionic Reading or switching between Dark Neon, True OLED, Sepia Paper, and Daylight themes in the top toolbar to see instant typography adaptation.</p>
</body>
</html>`
  );

  zip.file(
    'OEBPS/chapter2.xhtml',
    `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>Chapter 2: Cognitive Ergonomics &amp; Bionic Reading</title></head>
<body>
  <h1>Chapter 2: Cognitive Ergonomics &amp; Bionic Reading</h1>
  <p>Dense technical manuals strain visual tracking when every line carries uniform weight. Highlighting the opening syllables of each word creates deterministic fixation anchors so the human visual cortex recognizes concepts smoothly.</p>
  <p>Combined with customizable line spacing, persistent text highlights, and built-in Read-Aloud voice synthesis, long-form engineering guides become effortless to review on desktop or mobile.</p>
</body>
</html>`
  );

  zip.file(
    'OEBPS/chapter3.xhtml',
    `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>Chapter 3: Hybrid Edge AI &amp; Verifiable Citations</title></head>
<body>
  <h1>Chapter 3: Hybrid Edge AI &amp; Verifiable Citations</h1>
  <p>Generative AI reaches true enterprise reliability only when every synthesized claim points back to a verifiable page number and verbatim quote inside the source file.</p>
  <p>By pairing local client-side document rendering with structured JSON citation schemas and permanent raster redaction for sensitive identifiers, teams gain both speed and audit-grade trust.</p>
</body>
</html>`
  );

  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>Table of Contents</title></head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Contents</h1>
    <ol>
      <li><a href="chapter1.xhtml">Chapter 1: Local-First Computing</a></li>
      <li><a href="chapter2.xhtml">Chapter 2: Cognitive Ergonomics &amp; Bionic Reading</a></li>
      <li><a href="chapter3.xhtml">Chapter 3: Hybrid Edge AI &amp; Verifiable Citations</a></li>
    </ol>
  </nav>
</body>
</html>`
  );

  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">urn:uuid:nexuspdf-future-tech-guide-2026</dc:identifier>
    <dc:title>Future Tech Guide: Local-First &amp; Edge AI</dc:title>
    <dc:creator>NexusPDF Research Press</dc:creator>
    <dc:language>en</dc:language>
    <meta property="dcterms:modified">2026-11-26T00:00:00Z</meta>
    <meta name="cover" content="cover-img"/>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="cover-img" href="cover.svg" media-type="image/svg+xml" properties="cover-image"/>
    <item id="ch1" href="chapter1.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch2" href="chapter2.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch3" href="chapter3.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
    <itemref idref="ch2"/>
    <itemref idref="ch3"/>
  </spine>
</package>`
  );

  return zip.generateAsync({ type: 'arraybuffer' });
}

export async function createSampleTechEpubFile(): Promise<File> {
  const buf = await createSampleTechEpubBuffer();
  return new File([buf], 'Future_Tech_Guide.epub', { type: 'application/epub+zip' });
}

/**
 * Generates a realistic 3-page Mutual NDA Contract PDF (`NDA_Agreement.pdf`) containing
 * structured legal clauses and placeholder sensitive details (SSN, escrow account, routing numbers)
 * ideal for testing clickable Gemini AI citations or permanent Black-Box Redaction.
 */
export async function createSampleContractPdfFile(): Promise<File> {
  const doc = await PDFDocument.create();
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const mono = await doc.embedFont(StandardFonts.Courier);

  // Page 1: Parties, Purpose & Confidential Information Definition
  const p1 = doc.addPage([612, 792]);
  p1.drawText('MUTUAL NON-DISCLOSURE AGREEMENT (NDA)', {
    x: 48,
    y: 734,
    size: 16,
    font: bold,
    color: rgb(0.06, 0.1, 0.18),
  });
  p1.drawText('Contract ID: NDA-2026-4410  |  Effective Date: November 20, 2026', {
    x: 48,
    y: 712,
    size: 9.5,
    font: mono,
    color: rgb(0.35, 0.42, 0.5),
  });
  p1.drawLine({
    start: { x: 48, y: 700 },
    end: { x: 564, y: 700 },
    thickness: 1.2,
    color: rgb(0.02, 0.71, 0.83),
  });

  const p1Sections: Array<[string, string]> = [
    [
      '1. PARTIES & DESIGNATED REPRESENTATIVES',
      'This Mutual Non-Disclosure Agreement ("Agreement") is entered into between Horizon Quantum Labs LLC ("Disclosing Party") and Apex Robotics Holdings Inc. ("Receiving Party") to evaluate a prospective strategic licensing partnership.',
    ],
    [
      '2. CONFIDENTIAL & SENSITIVE IDENTIFIER SCHEDULE',
      'For escrow verification and regulatory compliance clearance, the Parties record the following restricted identifiers (redact prior to external distribution):',
    ],
  ];

  let y1 = 668;
  for (const [heading, body] of p1Sections) {
    p1.drawText(heading, { x: 48, y: y1, size: 11, font: bold, color: rgb(0.08, 0.12, 0.2) });
    y1 -= 18;
    p1.drawText(body, {
      x: 48,
      y: y1,
      size: 10,
      font: regular,
      color: rgb(0.2, 0.25, 0.34),
      maxWidth: 516,
      lineHeight: 15,
    });
    y1 -= 54;
  }

  // Highlighted Sensitive Data Box on Page 1 (great target for Black-Box Redaction & AI Extraction)
  p1.drawRectangle({
    x: 48,
    y: 448,
    width: 516,
    height: 92,
    color: rgb(0.97, 0.96, 0.96),
    borderWidth: 1,
    borderColor: rgb(0.85, 0.72, 0.72),
  });
  p1.drawText('RESTRICTED IDENTIFIERS — SENSITIVE DATA SCHEDULE', {
    x: 62,
    y: 520,
    size: 9,
    font: bold,
    color: rgb(0.7, 0.14, 0.2),
  });
  p1.drawText('Primary Signatory SSN (Placeholder): 000-48-9214', {
    x: 62,
    y: 500,
    size: 10,
    font: mono,
    color: rgb(0.1, 0.12, 0.16),
  });
  p1.drawText('Escrow Settlement Account: 4419-8802-7731  |  ABA Routing: 021000021', {
    x: 62,
    y: 480,
    size: 10,
    font: mono,
    color: rgb(0.1, 0.12, 0.16),
  });
  p1.drawText('Executive Direct Line: +1 (650) 555-0188  |  Tax EIN: 94-3829104', {
    x: 62,
    y: 460,
    size: 10,
    font: mono,
    color: rgb(0.1, 0.12, 0.16),
  });

  p1.drawText('3. DEFINITION OF CONFIDENTIAL INFORMATION', {
    x: 48,
    y: 412,
    size: 11,
    font: bold,
    color: rgb(0.08, 0.12, 0.2),
  });
  p1.drawText(
    '"Confidential Information" means all non-public source code, cryptographic key architectures, financial projections, customer lists, hardware schematics, and pricing schedules disclosed orally or in writing, whether marked confidential or reasonably understood as proprietary.',
    {
      x: 48,
      y: 392,
      size: 10,
      font: regular,
      color: rgb(0.2, 0.25, 0.34),
      maxWidth: 516,
      lineHeight: 15,
    }
  );
  p1.drawText('Page 1 of 3 — NDA_Agreement.pdf', {
    x: 48,
    y: 44,
    size: 8.5,
    font: regular,
    color: rgb(0.5, 0.56, 0.64),
  });

  // Page 2: Obligations, Exclusions & Term
  const p2 = doc.addPage([612, 792]);
  const p2Clauses: Array<[string, string]> = [
    [
      '4. NON-DISCLOSURE & STANDARD OF CARE',
      'Each Receiving Party shall protect Confidential Information using at least the same degree of care it uses to protect its own sensitive records, and never less than reasonable care. Access shall be restricted strictly to employees, legal counsel, and auditors bound by written confidentiality obligations.',
    ],
    [
      '5. PERMITTED EXCLUSIONS',
      'Confidentiality obligations do not apply to information that: (a) becomes publicly available without breach of this Agreement; (b) was lawfully known to Receiving Party prior to disclosure; or (c) is independently developed without reference to Disclosing Party materials.',
    ],
    [
      '6. TERM, SURVIVAL & DESTRUCTION OF RECORDS',
      'This Agreement remains in force for three (3) years from the Effective Date. Upon written request, Receiving Party shall return or permanently destroy all copies within fifteen (15) business days and certify destruction in writing. Trade secret obligations survive indefinitely.',
    ],
    [
      '7. COMPELLED DISCLOSURE & INJUNCTIVE RELIEF',
      'If compelled by court order, Receiving Party shall give prompt prior notice to permit protective relief. The Parties agree that unauthorized disclosure causes irreparable harm entitling the Disclosing Party to immediate injunctive relief in addition to monetary damages.',
    ],
  ];

  let y2 = 720;
  for (const [heading, body] of p2Clauses) {
    p2.drawText(heading, { x: 48, y: y2, size: 11, font: bold, color: rgb(0.08, 0.12, 0.2) });
    y2 -= 20;
    p2.drawText(body, {
      x: 48,
      y: y2,
      size: 10,
      font: regular,
      color: rgb(0.2, 0.25, 0.34),
      maxWidth: 516,
      lineHeight: 15,
    });
    y2 -= 92;
  }
  p2.drawText('Page 2 of 3 — NDA_Agreement.pdf', {
    x: 48,
    y: 44,
    size: 8.5,
    font: regular,
    color: rgb(0.5, 0.56, 0.64),
  });

  // Page 3: Governing Law, Liability Cap & Execution Signatures
  const p3 = doc.addPage([612, 792]);
  p3.drawText('8. GOVERNING LAW, VENUE & REMEDIES', {
    x: 48,
    y: 720,
    size: 11,
    font: bold,
    color: rgb(0.08, 0.12, 0.2),
  });
  p3.drawText(
    'This Agreement shall be governed by the laws of the State of Delaware, without regard to conflict-of-law principles. Any disputes arising hereunder shall be resolved exclusively in state or federal courts located in Wilmington, Delaware. Maximum aggregate liquidated indemnification for accidental administrative notice delay is capped at $250,000 USD.',
    {
      x: 48,
      y: 700,
      size: 10,
      font: regular,
      color: rgb(0.2, 0.25, 0.34),
      maxWidth: 516,
      lineHeight: 15,
    }
  );

  p3.drawText('9. AUTHORIZED SIGNATORIES', {
    x: 48,
    y: 590,
    size: 11,
    font: bold,
    color: rgb(0.08, 0.12, 0.2),
  });
  p3.drawText('Horizon Quantum Labs LLC                       Apex Robotics Holdings Inc.', {
    x: 48,
    y: 556,
    size: 10,
    font: bold,
    color: rgb(0.15, 0.2, 0.28),
  });
  p3.drawText('Signature: _________________________          Signature: _________________________', {
    x: 48,
    y: 512,
    size: 10,
    font: regular,
    color: rgb(0.2, 0.25, 0.34),
  });
  p3.drawText('Name: Marcus Vance, General Counsel            Name: Priya Nair, Chief Operating Officer', {
    x: 48,
    y: 486,
    size: 9.5,
    font: regular,
    color: rgb(0.3, 0.36, 0.44),
  });
  p3.drawText('Page 3 of 3 — NDA_Agreement.pdf', {
    x: 48,
    y: 44,
    size: 8.5,
    font: regular,
    color: rgb(0.5, 0.56, 0.64),
  });

  const bytes = await doc.save();
  return new File([new Uint8Array(bytes)], 'NDA_Agreement.pdf', { type: 'application/pdf' });
}
