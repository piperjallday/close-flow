"use client";

import { useState } from "react";
import { Upload, FileText, X, Sparkles, Loader2, Check } from "lucide-react";

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseCsvText(text: string) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]).map((h) =>
    h.toLowerCase().replace(/[^a-z0-9]/g, "")
  );

  const findCol = (candidates: string[]) =>
    headers.findIndex((h) => candidates.some((c) => h.includes(c)));

  const fullNameIdx = findCol(["fullname", "contactname", "leadname", "name"]);
  const firstNameIdx = findCol(["firstname", "first", "fname"]);
  const lastNameIdx = findCol(["lastname", "last", "lname"]);
  const emailIdx = findCol(["email", "mail"]);
  const phoneIdx = findCol(["phone", "mobile", "cell", "tel"]);
  const locationIdx = findCol(["location", "address", "city", "area", "zip"]);
  const valueIdx = findCol(["price", "budget", "value", "amount"]);
  const notesIdx = findCol(["note", "comment", "summary", "description"]);

  const parsed: any[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.every((c) => !c)) continue;

    const combinedName = [
      firstNameIdx >= 0 ? cols[firstNameIdx] : "",
      lastNameIdx >= 0 ? cols[lastNameIdx] : "",
    ]
      .filter(Boolean)
      .join(" ")
      .trim();

    const full_name =
      combinedName ||
      (fullNameIdx >= 0 ? cols[fullNameIdx] : "") ||
      cols[0] ||
      "Imported Lead";

    const email = emailIdx >= 0 ? cols[emailIdx] : "";
    const phone = phoneIdx >= 0 ? cols[phoneIdx] : "";
    if (!full_name && !email && !phone) continue;

    const rawVal = valueIdx >= 0 ? cols[valueIdx] : "0";
    const estimated_value =
      Number(String(rawVal).replace(/[^0-9.]/g, "")) || 0;

    parsed.push({
      full_name,
      email,
      phone,
      location: locationIdx >= 0 ? cols[locationIdx] : "",
      estimated_value,
      notes: notesIdx >= 0 ? cols[notesIdx] : "",
    });
  }

  return parsed;
}

export default function CsvImportModal({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: (newLeads: any[]) => void;
}) {
  const [fileName, setFileName] = useState("");
  const [parsedLeads, setParsedLeads] = useState<any[]>([]);
  const [sourceLabel, setSourceLabel] = useState("CSV Cold Revival");
  const [sendRevivalEmail, setSendRevivalEmail] = useState(true);
  const [sendRevivalSms, setSendRevivalSms] = useState(false);
  const [importing, setImporting] = useState(false);
  const [resultMsg, setResultMsg] = useState("");
  const [error, setError] = useState("");

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setError("");
    setResultMsg("");

    const text = await file.text();
    const rows = parseCsvText(text);
    if (rows.length === 0) {
      setError(
        "Could not detect rows. Make sure row 1 has headers like Name, Email, Phone, City, Budget."
      );
      setParsedLeads([]);
      return;
    }
    setParsedLeads(rows);
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedLeads.length === 0) return;

    setImporting(true);
    setError("");
    try {
      const res = await fetch("/api/leads/import-csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leads: parsedLeads,
          sourceLabel,
          sendRevivalEmail,
          sendRevivalSms,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Import failed");

      if (Array.isArray(data.leads) && data.leads.length > 0) {
        onImported(data.leads);
      }
      setResultMsg(
        `Imported ${data.importedCount} leads! (${data.emailsSent} revival emails, ${data.smsSent} texts sent)`
      );
      setTimeout(() => onClose(), 1800);
    } catch (err: any) {
      setError(err.message || "Failed to import CSV.");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center z-50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-[#24282B] border border-gray-800 rounded-xl w-full max-w-lg p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-gray-800 pb-3">
          <div>
            <h3 className="text-base font-semibold text-white">
              Import Cold Leads CSV &amp; Instant Revival
            </h3>
            <p className="text-xs text-gray-400">
              Upload old CRM spreadsheets (Name, Email, Phone, City, Budget) and wake up dead leads automatically
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-white cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleImport} className="space-y-4 text-xs">
          <label className="block border-2 border-dashed border-gray-700 hover:border-green-500 rounded-xl p-5 text-center cursor-pointer bg-[#111315] transition">
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="hidden"
            />
            <Upload size={22} className="mx-auto mb-2 text-green-400" />
            {fileName ? (
              <div className="space-y-1">
                <div className="font-semibold text-white flex items-center justify-center gap-1.5">
                  <FileText size={14} />
                  <span>{fileName}</span>
                </div>
                <div className="text-green-400 font-medium">
                  {parsedLeads.length} leads ready to import
                </div>
              </div>
            ) : (
              <div>
                <div className="font-semibold text-white">
                  Click to choose a .CSV file
                </div>
                <div className="text-gray-400 mt-0.5">
                  Auto-maps Name, First/Last Name, Email, Phone, Location, and Budget
                </div>
              </div>
            )}
          </label>

          <div>
            <label className="block text-gray-400 mb-1">Lead Source Tag</label>
            <input
              type="text"
              value={sourceLabel}
              onChange={(e) => setSourceLabel(e.target.value)}
              placeholder="e.g. Old Zillow CSV, Past Open Houses"
              className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-green-500"
            />
          </div>

          <div className="bg-[#1A1D1F] border border-gray-800 rounded-lg p-3.5 space-y-2.5">
            <div className="font-semibold text-white flex items-center gap-1.5">
              <Sparkles size={14} className="text-green-400" />
              <span>1-Click Database Revival Options</span>
            </div>

            <label className="flex items-start gap-2 text-gray-300 cursor-pointer">
              <input
                type="checkbox"
                checked={sendRevivalEmail}
                onChange={(e) => setSendRevivalEmail(e.target.checked)}
                className="mt-0.5 rounded"
              />
              <span>
                Send warm &ldquo;Still looking to make a move?&rdquo; check-in <strong>Email</strong> immediately on import
              </span>
            </label>

            <label className="flex items-start gap-2 text-gray-300 cursor-pointer">
              <input
                type="checkbox"
                checked={sendRevivalSms}
                onChange={(e) => setSendRevivalSms(e.target.checked)}
                className="mt-0.5 rounded"
              />
              <span>
                These contacts already opted into SMS (TCPA) — also send revival <strong>SMS</strong> via Twilio
              </span>
            </label>
          </div>

          {error && <p className="text-red-400 font-medium">{error}</p>}
          {resultMsg && (
            <p className="text-green-400 font-semibold flex items-center gap-1.5">
              <Check size={14} /> {resultMsg}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-gray-400 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={parsedLeads.length === 0 || importing}
              className="bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white font-semibold px-4 py-2 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              {importing && <Loader2 size={14} className="animate-spin" />}
              <span>
                {importing
                  ? "Importing..."
                  : `Import ${parsedLeads.length || ""} Leads`}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}