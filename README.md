✨ Why NexusPDF Command Center?

Most online PDF tools force you to upload confidential contracts, invoices, and IDs to external servers—or lock basic text editing and signing behind expensive monthly subscriptions.

NexusPDF Command Center takes a hybrid Local-First + Secure AI architecture:

100% Client-Side Core Tools: Every PDF edit, signature, redaction, merge, split, OCR scan, format conversion, and e-book reading session executes directly inside your browser via WebAssembly and HTML5 Canvas. Your files never leave your device.

Works Completely Offline (PWA): Installable on Windows, macOS, Linux, iOS, and Android via Service Worker precaching—engineered to remain operational even during network outages.

Opt-In Multimodal AI: When online, connect to server-protected Gemini AI endpoints for clickable page citations, table-to-Excel extraction, inline text rewrites, and automated study flashcards.

🚀 Key Modules & Features

1. 🖋️ Acrobat-Grade Visual PDF Editor, Sign & Forms Studio

Click-to-Edit Existing Text: Automatically detects PDF text blocks and coordinates so you can fix typos, edit invoice numbers, and reformat text directly on the page.

Fill & Sign + Stamps: Draw, type (calligraphic script), or upload reusable transparent signatures, plus quick approval stamps (APPROVED, PAID, CONFIDENTIAL, DRAFT, VOID, dynamic dates).

Interactive Form Creator (AcroForm): Place fillable text inputs, checkboxes, radio button groups, and dropdown menus onto static PDFs, live-test them in the browser, and export as fillable or flattened PDFs.

Markup & Page Geometry: Highlighters, sticky notes, freehand drawing, QR code/image insertion, visual page cropping, headers/footers, Bates numbering, and drag-and-drop page reordering.

2. 🔒 Privacy, Redaction & Encryption Vault

True Black-Box Redaction: Flattens redacted regions into high-DPI page images so underlying sensitive text is permanently destroyed and unsearchable.

Metadata Scrubber: Strips hidden author names, creation software tags, and document history in one click.

AES-256 Offline File Locker: Encrypts or decrypts any file (.pdf, .docx, .zip, images) locally using native browser Web Crypto (AES-GCM).

3. 📚 Offline E-Book & Document Reader Studio

Multi-Format Library: Import .epub, .pdf, .md, and .txt files into persistent browser IndexedDB storage with cover cards and progress tracking.

Distraction-Free Reading: Switch between Dark Neon, True OLED Black, Sepia Paper, and Daylight themes with adjustable typography and Bionic Reading mode.

Annotations & Read-Aloud: Colored highlights, bookmarks, and an offline voice narrator powered by speechSynthesis.

4. 🔄 Universal File Converters, Client-Side OCR & Archives

Bidirectional Office Conversion: Convert .docx ↔ .pdf and .xlsx/.csv → .pdf locally without external conversion servers.

Client-Side OCR (Tesseract.js): Extracts text from scanned PDFs and photos in a background Web Worker and generates searchable PDFs.

ZIP Explorer & Camera Scanner: Inspect/create .zip archives (JSZip) and scan physical documents via webcam/phone camera with high-contrast filters.

5. 🧠 Gemini AI Intelligence & Batch Workflow Pipelines

Click-to-Verify Citations: Ask questions across documents and click [Page X] badges to jump directly to the cited source passage.

Multimodal Table X-Ray: Extracts complex financial tables and scanned receipts directly into downloadable .xlsx spreadsheets.

Inline AI Magic Rewrite: Select any text block in the PDF Editor to fix grammar, adjust tone, or translate in place.

Visual Workflow Pipelines & Ctrl+K Command Palette: Chain multiple actions (e.g., OCR → Scrub Metadata → Watermark → Compress → Export ZIP) into reusable one-click batch recipes, and export full JSON workspace backups anytime.

🛡️ Security & EU/German Compliance Architecture

Zero Client Secret Exposure: All @google/genai requests execute strictly server-side on Node.js / Google Cloud Run with IP rate limiting, payload caps, and XML prompt-injection guardrails.

XSS & Archive Hardening: Uses DOMPurify on rendered document HTML/EPUBs, filename sanitization, and decompression limits against ZIP bombs.

German & EU Regulatory Ready: Built with § 5 DDG Impressum, Art. 13 DSGVO / GDPR privacy transparency, § 25 Abs. 2 TDDDG zero-tracking storage compliance, an 18+ AI processing consent gate, and EU AI Act Art. 50 AI-output labeling.


🛠️ Tech StackLayerTechnologiesFrontend & UIReact, TypeScript, Tailwind CSS, Lucide Icons, Vite PWAPDF & Document Enginespdf-lib, pdfjs-dist, @pdf-lib/fontkit, epubjs, mammoth, docx, xlsx (SheetJS), jszipClient-Side OCR & Securitytesseract.js (WebAssembly Worker), DOMPurify, Web Crypto API (AES-GCM), IndexedDBBackend & AINode.js / Express, @google/genai (Google Gemini), Google Cloud Run


💻 Local Development

Clone the repository:

git clone https://github.com/Cyber7Wolf/NexusPDF-Command-Center.git
cd NexusPDF-Command-Center


Install dependencies:

npm install


Configure environment variables:
Create a .env file in the root directory (never commit .env to version control):

GEMINI_API_KEY=your_google_gemini_api_key_here


Start the development server:

npm run dev


📄 License

This project is open-source under the MIT License. See LICENSE for details.
