import JSZip from "jszip";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import * as XLSX from "xlsx";
import PptxGenJS from "pptxgenjs";

export type OtexDocFormat = "pdf" | "docx" | "xlsx" | "pptx" | "csv" | "md" | "txt" | "zip";

export interface GeneratedDocResult {
  buffer: Buffer;
  filename: string;
  mimeType: string;
  format: OtexDocFormat;
}

function safeBaseName(title: string): string {
  return (
    String(title || "oten-document")
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "oten-document"
  );
}

function sanitizePdfText(text: string): string {
  // pdf-lib StandardFonts (WinAnsi) only encodes Latin-1 characters cleanly; replace unsupported glyphs safely.
  return String(text || "").replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, " ");
}

function wrapText(text: string, maxChars: number): string[] {
  const result: string[] = [];
  for (const rawLine of String(text || "").split(/\r?\n/)) {
    if (!rawLine.trim()) {
      result.push("");
      continue;
    }
    const words = rawLine.split(/\s+/);
    let current = "";
    for (const w of words) {
      if ((current + " " + w).trim().length <= maxChars) {
        current = (current + " " + w).trim();
      } else {
        if (current) result.push(current);
        current = w.slice(0, maxChars);
      }
    }
    if (current) result.push(current);
  }
  return result;
}

export async function generateOtexDocument(params: {
  format: OtexDocFormat;
  title: string;
  content: string;
  files?: Array<{ path: string; content: string }>;
  tableRows?: Array<Record<string, unknown>>;
}): Promise<GeneratedDocResult> {
  const base = safeBaseName(params.title);
  const title = String(params.title || "OTen Code Document").trim().slice(0, 140);
  const content = String(params.content || "").trim();

  if (params.format === "md") {
    const md = content.startsWith("#") ? content : `# ${title}\n\n${content}\n`;
    return { buffer: Buffer.from(md, "utf-8"), filename: `${base}.md`, mimeType: "text/markdown; charset=utf-8", format: "md" };
  }

  if (params.format === "txt") {
    const txt = `${title}\n${"=".repeat(Math.min(60, title.length))}\n\n${content}\n`;
    return { buffer: Buffer.from(txt, "utf-8"), filename: `${base}.txt`, mimeType: "text/plain; charset=utf-8", format: "txt" };
  }

  if (params.format === "zip") {
    const zip = new JSZip();
    const list = params.files && params.files.length > 0 ? params.files : [{ path: "README.md", content: `# ${title}\n\n${content}\n` }];
    for (const f of list) {
      const cleanPath = String(f.path || "").replace(/\\/g, "/").replace(/^\/+/, "");
      if (!cleanPath || cleanPath.includes("..")) continue;
      zip.file(cleanPath, f.content ?? "");
    }
    const buf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    return { buffer: buf, filename: `${base}.zip`, mimeType: "application/zip", format: "zip" };
  }

  if (params.format === "csv") {
    let csv = "";
    if (params.tableRows && params.tableRows.length > 0) {
      const ws = XLSX.utils.json_to_sheet(params.tableRows);
      csv = XLSX.utils.sheet_to_csv(ws);
    } else {
      const rows = content
        .split(/\r?\n/)
        .filter((ln) => ln.trim())
        .map((ln, idx) => ({ Line: idx + 1, Content: ln.replace(/^[-*#]+\s*/, "") }));
      const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ Title: title, Notes: "" }]);
      csv = XLSX.utils.sheet_to_csv(ws);
    }
    return { buffer: Buffer.from(csv, "utf-8"), filename: `${base}.csv`, mimeType: "text/csv; charset=utf-8", format: "csv" };
  }

  if (params.format === "xlsx") {
    const wb = XLSX.utils.book_new();
    const rows =
      params.tableRows && params.tableRows.length > 0
        ? params.tableRows
        : content
            .split(/\r?\n/)
            .filter((ln) => ln.trim())
            .map((ln, idx) => ({ "#": idx + 1, Section: title, Content: ln }));
    const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ Title: title, Content: content }]);
    XLSX.utils.book_append_sheet(wb, ws, "Report");
    if (params.files && params.files.length > 0) {
      const fileWs = XLSX.utils.json_to_sheet(
        params.files.map((f) => ({
          Path: f.path,
          Bytes: Buffer.byteLength(f.content || "", "utf-8"),
          Lines: (f.content || "").split("\n").length,
        }))
      );
      XLSX.utils.book_append_sheet(wb, fileWs, "Files");
    }
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    return {
      buffer: Buffer.from(buf),
      filename: `${base}.xlsx`,
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      format: "xlsx",
    };
  }

  if (params.format === "docx") {
    const paragraphs: Paragraph[] = [
      new Paragraph({ text: title, heading: HeadingLevel.HEADING_1, spacing: { after: 240 } }),
    ];
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) {
        paragraphs.push(new Paragraph({ text: "" }));
      } else if (trimmed.startsWith("## ")) {
        paragraphs.push(new Paragraph({ text: trimmed.slice(3), heading: HeadingLevel.HEADING_2, spacing: { before: 160, after: 80 } }));
      } else if (trimmed.startsWith("# ")) {
        paragraphs.push(new Paragraph({ text: trimmed.slice(2), heading: HeadingLevel.HEADING_1, spacing: { before: 200, after: 100 } }));
      } else if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
        paragraphs.push(new Paragraph({ text: trimmed.slice(2), bullet: { level: 0 } }));
      } else {
        paragraphs.push(new Paragraph({ children: [new TextRun(trimmed)] }));
      }
    }
    const doc = new Document({ sections: [{ children: paragraphs }] });
    const buf = await Packer.toBuffer(doc);
    return {
      buffer: buf,
      filename: `${base}.docx`,
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      format: "docx",
    };
  }

  if (params.format === "pptx") {
    const pptx = new PptxGenJS();
    pptx.title = title;
    const titleSlide = pptx.addSlide();
    titleSlide.background = { color: "0F1115" };
    titleSlide.addText(title, { x: 0.7, y: 2.0, w: 8.6, h: 1.2, fontSize: 32, bold: true, color: "FFFFFF" });
    titleSlide.addText("Generated by OTen Studio", { x: 0.7, y: 3.3, w: 8.6, h: 0.5, fontSize: 14, color: "A1A1AA" });

    const blocks = content
      .split(/\n{2,}/)
      .map((b) => b.trim())
      .filter(Boolean)
      .slice(0, 12);
    for (let i = 0; i < blocks.length; i += 2) {
      const slide = pptx.addSlide();
      slide.background = { color: "FFFFFF" };
      const heading = blocks[i].split("\n")[0].replace(/^#+\s*/, "").slice(0, 80);
      const body = [blocks[i], blocks[i + 1] || ""].join("\n\n").slice(0, 1200);
      slide.addText(heading || `Section ${i / 2 + 1}`, { x: 0.6, y: 0.5, w: 8.8, h: 0.7, fontSize: 22, bold: true, color: "111827" });
      slide.addText(body, { x: 0.6, y: 1.4, w: 8.8, h: 3.6, fontSize: 13, color: "374151", valign: "top" });
    }
    const arr = (await pptx.write({ outputType: "nodebuffer" })) as Buffer;
    return {
      buffer: Buffer.from(arr),
      filename: `${base}.pptx`,
      mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      format: "pptx",
    };
  }

  // Default: PDF via pdf-lib
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const pageSize: [number, number] = [595.28, 841.89]; // A4
  const margin = 48;
  let page = pdfDoc.addPage(pageSize);
  let y = pageSize[1] - margin;

  page.drawText(sanitizePdfText(title), { x: margin, y, size: 18, font: fontBold, color: rgb(0.08, 0.09, 0.12) });
  y -= 28;
  page.drawLine({
    start: { x: margin, y: y + 6 },
    end: { x: pageSize[0] - margin, y: y + 6 },
    thickness: 0.75,
    color: rgb(0.82, 0.84, 0.88),
  });
  y -= 10;

  const lines = wrapText(sanitizePdfText(content), 88);
  for (const ln of lines) {
    if (y < margin + 20) {
      page = pdfDoc.addPage(pageSize);
      y = pageSize[1] - margin;
    }
    if (!ln) {
      y -= 9;
      continue;
    }
    const isHeading = ln.startsWith("#");
    page.drawText(isHeading ? ln.replace(/^#+\s*/, "") : ln, {
      x: margin,
      y,
      size: isHeading ? 12.5 : 10,
      font: isHeading ? fontBold : fontRegular,
      color: rgb(0.15, 0.17, 0.2),
    });
    y -= isHeading ? 18 : 14;
  }

  const bytes = await pdfDoc.save();
  return { buffer: Buffer.from(bytes), filename: `${base}.pdf`, mimeType: "application/pdf", format: "pdf" };
}

export interface BinaryInspectionReport {
  filename: string;
  size_bytes: number;
  format: string;
  architecture: string;
  subsystem: string;
  signature_status: string;
  timestamp_utc: string | null;
  sections: string[];
  printable_hints: string[];
  capabilities_note: string;
}

export function inspectBinaryMetadata(filename: string, buffer: Buffer): BinaryInspectionReport {
  const size = buffer.length;
  const asciiHints: string[] = [];
  let current = "";
  const scanLimit = Math.min(size, 512 * 1024);
  for (let i = 0; i < scanLimit && asciiHints.length < 40; i++) {
    const ch = buffer[i];
    if (ch >= 32 && ch <= 126) {
      current += String.fromCharCode(ch);
    } else {
      if (current.length >= 6 && current.length <= 80 && /[A-Za-z]{3,}/.test(current)) {
        if (/version|copyright|product|company|microsoft|electron|node|python|unity|unreal|http|\.dll|\.so/i.test(current)) {
          if (!asciiHints.includes(current)) asciiHints.push(current);
        }
      }
      current = "";
    }
  }

  // PE (Windows EXE / DLL)
  if (size >= 64 && buffer[0] === 0x4d && buffer[1] === 0x5a) {
    const peOffset = buffer.readUInt32LE(0x3c);
    if (peOffset > 0 && peOffset + 24 < size && buffer.toString("ascii", peOffset, peOffset + 4) === "PE\0\0") {
      const machine = buffer.readUInt16LE(peOffset + 4);
      const numSections = buffer.readUInt16LE(peOffset + 6);
      const ts = buffer.readUInt32LE(peOffset + 8);
      const optHeaderSize = buffer.readUInt16LE(peOffset + 20);
      const archMap: Record<number, string> = {
        0x014c: "x86 (32-bit)",
        0x8664: "x64 (AMD64)",
        0xaa64: "ARM64",
        0x01c4: "ARMv7",
      };
      let subsystem = "Unknown";
      if (peOffset + 24 + 70 < size) {
        const sub = buffer.readUInt16LE(peOffset + 24 + 68);
        subsystem =
          sub === 2 ? "Windows GUI" : sub === 3 ? "Windows Console (CLI)" : sub === 1 ? "Native" : `Code ${sub}`;
      }
      const sections: string[] = [];
      const secStart = peOffset + 24 + optHeaderSize;
      for (let i = 0; i < Math.min(numSections, 16); i++) {
        const off = secStart + i * 40;
        if (off + 8 <= size) {
          const secName = buffer.toString("ascii", off, off + 8).replace(/\0/g, "").trim();
          if (secName) sections.push(secName);
        }
      }
      let sigStatus = "Unsigned / not embedded";
      if (peOffset + 24 + 136 <= size) {
        const magic = buffer.readUInt16LE(peOffset + 24);
        const certDirOff = magic === 0x20b ? peOffset + 24 + 144 : peOffset + 24 + 128;
        if (certDirOff + 8 <= size) {
          const certRva = buffer.readUInt32LE(certDirOff);
          const certSize = buffer.readUInt32LE(certDirOff + 4);
          if (certRva > 0 && certSize > 0) sigStatus = `Embedded signature table (${certSize} bytes; chain not verified)`;
        }
      }
      return {
        filename,
        size_bytes: size,
        format: "Windows PE Executable (EXE/DLL)",
        architecture: archMap[machine] || `Machine 0x${machine.toString(16)}`,
        subsystem,
        signature_status: sigStatus,
        timestamp_utc: ts > 0 && ts < 4_100_000_000 ? new Date(ts * 1000).toISOString() : null,
        sections,
        printable_hints: asciiHints.slice(0, 20),
        capabilities_note:
          "Read-only static PE header inspection. Binary was NOT executed. Full cryptographic signature verification and decompilation are not performed.",
      };
    }
  }

  // ELF (Linux)
  if (size >= 20 && buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46) {
    const cls = buffer[4] === 2 ? "64-bit" : "32-bit";
    const machine = buffer.readUInt16LE(18);
    const arch = machine === 62 ? "x86_64" : machine === 183 ? "ARM64" : machine === 3 ? "x86" : `Machine ${machine}`;
    return {
      filename,
      size_bytes: size,
      format: `Linux ELF Binary (${cls})`,
      architecture: arch,
      subsystem: "POSIX / Linux",
      signature_status: "Not applicable (no embedded PE signature)",
      timestamp_utc: null,
      sections: [],
      printable_hints: asciiHints.slice(0, 20),
      capabilities_note: "Read-only static ELF header inspection. Binary was NOT executed.",
    };
  }

  // ZIP / APK / DOCX / XLSX / JAR
  if (size >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04) {
    return {
      filename,
      size_bytes: size,
      format: "ZIP-based Archive / Package (ZIP, APK, JAR, DOCX, XLSX)",
      architecture: "Archive container",
      subsystem: "Cross-platform",
      signature_status: "Inspect archive manifest for signatures",
      timestamp_utc: null,
      sections: [],
      printable_hints: asciiHints.slice(0, 15),
      capabilities_note: "Use Archive Import to safely list and extract text/source files inside .zip containers.",
    };
  }

  // PDF
  if (size >= 5 && buffer.toString("ascii", 0, 5) === "%PDF-") {
    const ver = buffer.toString("ascii", 5, Math.min(size, 8)).trim();
    return {
      filename,
      size_bytes: size,
      format: `PDF Document (v${ver})`,
      architecture: "Document",
      subsystem: "Portable Document Format",
      signature_status: "Not checked",
      timestamp_utc: null,
      sections: [],
      printable_hints: asciiHints.slice(0, 15),
      capabilities_note: "PDF metadata header detected safely without executing embedded scripts.",
    };
  }

  return {
    filename,
    size_bytes: size,
    format: "Binary / Unknown format",
    architecture: "Unknown",
    subsystem: "Unknown",
    signature_status: "Not available",
    timestamp_utc: null,
    sections: [],
    printable_hints: asciiHints.slice(0, 15),
    capabilities_note: "Only safe static header inspection is supported. Unknown binaries are never executed.",
  };
}

export async function inspectZipBuffer(buffer: Buffer): Promise<{
  entries: Array<{ path: string; size: number; is_dir: boolean; text_preview?: string }>;
  extractable_files: Array<{ path: string; content: string }>;
}> {
  const zip = await JSZip.loadAsync(buffer);
  const entries: Array<{ path: string; size: number; is_dir: boolean }> = [];
  const extractable: Array<{ path: string; content: string }> = [];
  const ignoredRe = /(^|\/)(node_modules|\.git|dist|build|__pycache__)\//i;
  const textExtRe = /\.(ts|tsx|js|jsx|mjs|cjs|py|json|md|txt|css|scss|html|htm|sql|yaml|yml|toml|xml|svg|csv|sh|env\.example|rs|go|java|kt|cs|cpp|c|h|php|rb)$/i;

  for (const [entryName, obj] of Object.entries(zip.files)) {
    const clean = entryName.replace(/\\/g, "/").replace(/^\/+/, "");
    if (!clean || clean.includes("..")) continue;
    entries.push({ path: clean, size: 0, is_dir: obj.dir });
    if (obj.dir || ignoredRe.test(clean) || extractable.length >= 60) continue;
    if (!textExtRe.test(clean)) continue;
    try {
      const content = await obj.async("string");
      if (content.includes("\0") || Buffer.byteLength(content, "utf-8") > 256 * 1024) continue;
      extractable.push({ path: clean, content });
    } catch {
      // ignore unreadable entry
    }
  }
  return { entries: entries.slice(0, 250), extractable_files: extractable };
}

const MAX_SPREADSHEET_BUFFER_BYTES = 5 * 1024 * 1024;
const UNSAFE_OBJECT_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function sanitizeSpreadsheetRow(row: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = Object.create(null);
  let cols = 0;
  for (const [k, v] of Object.entries(row)) {
    if (cols >= 30) break;
    const key = String(k).slice(0, 80);
    if (!key || UNSAFE_OBJECT_KEYS.has(key) || /^(?:__proto__|constructor|prototype)(?:_NaN)?$/i.test(key)) continue;
    clean[key] = typeof v === "string" ? v.slice(0, 500) : v;
    cols += 1;
  }
  return { ...clean };
}

export function parseSpreadsheetBuffer(buffer: Buffer): {
  sheets: Array<{ name: string; rows: number; columns: string[]; preview: Array<Record<string, unknown>> }>;
} {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error("Empty spreadsheet file.");
  }
  if (buffer.length > MAX_SPREADSHEET_BUFFER_BYTES) {
    throw new Error("Spreadsheet exceeds the 5 MB inspection limit.");
  }
  const wb = XLSX.read(buffer, {
    type: "buffer",
    sheetRows: 500,
    cellFormula: false,
    cellHTML: false,
    cellNF: false,
    cellStyles: false,
  });
  const sheets = wb.SheetNames.slice(0, 10).map((rawName) => {
    const name = String(rawName || "Sheet").slice(0, 64);
    const ws = wb.Sheets[rawName];
    const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: "" });
    const safeRows = json.map(sanitizeSpreadsheetRow);
    const columns = safeRows[0] ? Object.keys(safeRows[0]).slice(0, 30) : [];
    return { name, rows: safeRows.length, columns, preview: safeRows.slice(0, 25) };
  });
  return { sheets };
}
