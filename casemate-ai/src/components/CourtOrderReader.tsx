import { useEffect, useRef, useState } from "react";
import { AlertCircle, Bot, Check, Loader2, Sparkles } from "lucide-react";
import {
  Button,
  Modal,
  inputClass,
} from "./ui";
import {
  api,
  type CaseRecord,
  type CourtOrderAnalysisRecord,
  type CourtOrderFindingRecord,
  type DocumentRecord,
} from "../services/api";

type ScalarFindingKey =
  | "case_number"
  | "court_name"
  | "court_location"
  | "petitioner_name"
  | "respondent_name"
  | "judge_name"
  | "order_date"
  | "next_hearing_date"
  | "hearing_purpose";

const SCALAR_FIELDS: Array<{ key: ScalarFindingKey; label: string }> = [
  { key: "case_number", label: "Case number" },
  { key: "court_name", label: "Court name" },
  { key: "court_location", label: "Court location" },
  { key: "petitioner_name", label: "Petitioner" },
  { key: "respondent_name", label: "Respondent" },
  { key: "judge_name", label: "Judge" },
  { key: "order_date", label: "Order date" },
  { key: "next_hearing_date", label: "Next hearing date" },
  { key: "hearing_purpose", label: "Hearing purpose" },
];

export function CourtOrderReader({
  open,
  cases,
  onClose,
  onDocumentsChanged,
}: {
  open: boolean;
  cases: CaseRecord[];
  onClose: () => void;
  onDocumentsChanged: (document: DocumentRecord) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedCaseId, setSelectedCaseId] = useState("");
  const [document, setDocument] = useState<DocumentRecord | null>(null);
  const [availablePdfs, setAvailablePdfs] = useState<DocumentRecord[]>([]);
  const [loadingPdfs, setLoadingPdfs] = useState(false);
  const [analysis, setAnalysis] = useState<CourtOrderAnalysisRecord | null>(null);
  const [disclaimer, setDisclaimer] = useState("");
  const [isMock, setIsMock] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const [confirmNextHearingDate, setConfirmNextHearingDate] = useState(false);
  const [verifiedNextHearingDate, setVerifiedNextHearingDate] = useState("");
  const [analysisAttempted, setAnalysisAttempted] = useState(false);

  useEffect(() => {
    if (!open) return;

    let active = true;
    setLoadingPdfs(true);
    api.documents
      .list({ file_type: "pdf", limit: 500 })
      .then((items) => {
        if (active) {
          setAvailablePdfs(
            items.filter(
              (item) =>
                item.original_filename.toLowerCase().endsWith(".pdf") &&
                item.content_type.toLowerCase() === "application/pdf",
            ),
          );
        }
      })
      .catch((err) => {
        if (active) {
          const message = err instanceof Error ? err.message : "Could not load stored PDFs.";
          setError(message);
        }
      })
      .finally(() => {
        if (active) setLoadingPdfs(false);
      });

    return () => {
      active = false;
    };
  }, [open]);

  const reset = () => {
    setFile(null);
    setSelectedCaseId("");
    setDocument(null);
    setAnalysis(null);
    setDisclaimer("");
    setIsMock(false);
    setUploading(false);
    setAnalyzing(false);
    setSaving(false);
    setError("");
    setSuccess("");
    setReviewConfirmed(false);
    setConfirmNextHearingDate(false);
    setVerifiedNextHearingDate("");
    setAnalysisAttempted(false);
  };

  const close = () => {
    reset();
    onClose();
  };

  const handleFileChange = (nextFile?: File) => {
    setError("");
    setSuccess("");
    if (!nextFile) {
      setFile(null);
      return;
    }
    if (
      !nextFile.name.toLowerCase().endsWith(".pdf") ||
      (nextFile.type &&
        !["application/pdf", "application/octet-stream"].includes(nextFile.type))
    ) {
      setError("Choose a PDF file. DOCX and other formats are not supported by this reader.");
      return;
    }
    if (nextFile.size === 0 || nextFile.size > 10 * 1024 * 1024) {
      setError("The PDF must be non-empty and no larger than 10 MB.");
      return;
    }
    setFile(nextFile);
    setDocument(null);
    setAnalysis(null);
    setReviewConfirmed(false);
    setAnalysisAttempted(false);
  };

  const handleExistingDocumentChange = (documentId: string) => {
    setError("");
    setSuccess("");
    setFile(null);
    setAnalysis(null);
    setReviewConfirmed(false);
    setAnalysisAttempted(false);
    const selected = availablePdfs.find((item) => String(item.id) === documentId) ?? null;
    setDocument(selected);
    if (selected?.case_id) setSelectedCaseId(String(selected.case_id));
  };

  const handleAnalyze = async () => {
    if (!selectedCaseId || (!file && !document)) {
      setError("Choose a PDF and the case it belongs to before analyzing.");
      return;
    }
    setError("");
    setSuccess("");
    setAnalyzing(true);
    setAnalysisAttempted(true);

    try {
      let uploadedDocument = document;
      if (!uploadedDocument && file) {
        setUploading(true);
        uploadedDocument = await api.documents.upload(file, {
          document_type: "Court order",
          description: "Uploaded for AI Court Order Reader",
        });
        setDocument(uploadedDocument);
        onDocumentsChanged(uploadedDocument);
      }
      if (!uploadedDocument) {
        throw new Error("The PDF could not be uploaded.");
      }

      const result = await api.ai.courtOrders.analyze({
        document_id: uploadedDocument.id,
        case_id: Number(selectedCaseId),
      });
      setAnalysis(result.analysis);
      setDisclaimer(result.disclaimer);
      setIsMock(result.is_mock);
      setReviewConfirmed(false);
      setConfirmNextHearingDate(false);
      setVerifiedNextHearingDate(result.analysis.next_hearing_date.value ?? "");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not analyze the court order.";
      setError(message);
    } finally {
      setUploading(false);
      setAnalyzing(false);
    }
  };

  const updateFinding = (key: ScalarFindingKey, patch: Partial<CourtOrderFindingRecord>) => {
    setAnalysis((current) =>
      current ? { ...current, [key]: { ...current[key], ...patch } } : current,
    );
  };

  const updateFindingValue = (key: ScalarFindingKey, value: string) => {
    updateFinding(key, {
      value: value || null,
      status: value.trim() ? "found" : "not_found",
      verified: false,
    });
  };

  const updateList = (
    key: "important_instructions" | "lawyer_action_items",
    text: string,
  ) => {
    setAnalysis((current) => {
      if (!current) return current;
      const previous = current[key];
      const next = text
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map((value, index) => {
          const existing = previous[index];
          const unchanged = existing?.value === value;
          return {
            value,
            status: "found" as const,
            page_numbers: unchanged ? existing.page_numbers : [],
            verified: unchanged && existing.verified,
          };
        });
      return { ...current, [key]: next };
    });
  };

  const verifyList = (
    key: "important_instructions" | "lawyer_action_items",
    verified: boolean,
  ) => {
    setAnalysis((current) =>
      current
        ? {
            ...current,
            [key]: current[key].map((finding) => ({
              ...finding,
              verified,
              status: verified ? "found" : finding.status,
            })),
          }
        : current,
    );
  };

  const handleApprove = async () => {
    if (!document || !analysis || !selectedCaseId) return;
    if (!reviewConfirmed) {
      setError("Review and confirm the findings before saving.");
      return;
    }
    if (confirmNextHearingDate && !verifiedNextHearingDate) {
      setError("Enter the next hearing date you have verified from the order.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const result = await api.ai.courtOrders.approve(document.id, {
        case_id: Number(selectedCaseId),
        analysis,
        lawyer_confirmed: true,
        confirm_next_hearing_date: confirmNextHearingDate,
        verified_next_hearing_date: confirmNextHearingDate
          ? verifiedNextHearingDate
          : null,
      });
      setSuccess(result.message);
      onDocumentsChanged({
        ...document,
        case_id: Number(selectedCaseId),
        case_number: cases.find((item) => item.id === Number(selectedCaseId))?.case_number ?? null,
      });
      setAnalysis(null);
      setFile(null);
      setDocument(null);
      setReviewConfirmed(false);
      setConfirmNextHearingDate(false);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not save the approved findings.";
      setError(message);
    } finally {
      setSaving(false);
    }
  };

  const busy = uploading || analyzing || saving;

  return (
    <Modal
      open={open}
      onClose={close}
      title="AI Court Order Reader"
      description="Upload a PDF, review its extracted facts, and approve only the information you verify."
      size="lg"
    >
      <div className="space-y-5 p-5">
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
          <strong>Lawyer review required.</strong> AI output is a draft, not legal advice or an official
          case record. Check each detail against the cited page before approving it.
        </div>

        {isMock && (
          <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">
            <Bot className="mt-0.5 size-4 shrink-0" />
            Mock provider is active. The displayed empty findings are test data, not an analysis of
            this document.
          </div>
        )}

        {success && (
          <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
            <Check className="mt-0.5 size-4 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-xs font-medium text-slate-600">
            Choose an existing PDF
            <select
              value={document && !file ? String(document.id) : ""}
              disabled={busy || Boolean(analysis)}
              onChange={(event) => handleExistingDocumentChange(event.target.value)}
              className={inputClass}
            >
              <option value="">
                {loadingPdfs ? "Loading stored PDFs..." : "Select a PDF from Documents"}
              </option>
              {availablePdfs
                .filter(
                  (item) =>
                    !selectedCaseId ||
                    !item.case_id ||
                    item.case_id === Number(selectedCaseId),
                )
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.original_filename}
                    {item.case_number ? ` — ${item.case_number}` : " — Unassigned"}
                  </option>
                ))}
            </select>
            <span className="mt-1 block font-normal text-slate-500">
              {availablePdfs.length
                ? `${availablePdfs.length} stored PDF${availablePdfs.length === 1 ? "" : "s"} available`
                : loadingPdfs
                  ? "Looking for uploaded PDFs..."
                  : "No stored PDFs found; upload a new one below."}
            </span>
          </label>

          <div className="block text-xs font-medium text-slate-600">
            <span>Or upload a new PDF</span>
            <div className="mt-2 flex min-w-0 items-center gap-3">
              <Button
                type="button"
                variant="secondary"
                disabled={busy || Boolean(document) || Boolean(analysis)}
                onClick={() => fileInputRef.current?.click()}
              >
                Choose PDF
              </Button>
              <span className="truncate font-normal text-slate-500">
                {file?.name ?? "No file selected"}
              </span>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf"
              disabled={busy || Boolean(document) || Boolean(analysis)}
              aria-label="Select a court order PDF"
              onChange={(event) => {
                handleFileChange(event.target.files?.[0]);
                event.currentTarget.value = "";
              }}
              className="sr-only"
            />
            <span className="mt-1 block font-normal text-slate-500">
              PDF only, maximum 10 MB. Scanned PDFs require OCR before analysis.
            </span>
          </div>

          <label className="block text-xs font-medium text-slate-600">
            Case to analyze *
            <select
              required
              value={selectedCaseId}
              disabled={busy || Boolean(analysis) || Boolean(document?.case_id)}
              onChange={(event) => setSelectedCaseId(event.target.value)}
              className={inputClass}
            >
              <option value="">Select a case</option>
              {cases.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.case_number} — {item.title}
                </option>
              ))}
            </select>
          </label>
        </div>

        {document && !success && (
          <p className="text-xs text-slate-500">
            Selected: <strong>{document.original_filename}</strong>.{" "}
            {document.case_id
              ? "This document is already linked to its case."
              : "It remains unassigned until you approve the analysis."}
          </p>
        )}

        {!analysis && (
          <div className="flex justify-end border-t border-slate-100 pt-4">
            <Button
              type="button"
              onClick={handleAnalyze}
              disabled={busy || !selectedCaseId || (!file && !document)}
            >
              {analyzing ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  {uploading ? "Uploading PDF..." : "Analyzing document..."}
                </>
              ) : (
                <>
                  <Sparkles className="size-4" />
                  {analysisAttempted
                    ? "Retry analysis"
                    : document
                      ? "Analyze selected PDF"
                      : "Analyze Document"}
                </>
              )}
            </Button>
          </div>
        )}

        {analysis && (
          <div className="space-y-5 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Extracted information</h3>
                <p className="mt-1 text-xs text-slate-500">
                  {document?.original_filename} · page references point to the uploaded PDF
                </p>
              </div>
              <span className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-800">
                {isMock ? "Mock result" : "AI draft"}
              </span>
            </div>

            {analysis.warnings.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-xs font-semibold text-amber-900">Needs attention</p>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-amber-800">
                  {analysis.warnings.map((warning, index) => (
                    <li key={`${warning}-${index}`}>{warning}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              {SCALAR_FIELDS.map(({ key, label }) => (
                <FindingEditor
                  key={key}
                  label={label}
                  finding={analysis[key]}
                  onValueChange={(value) => updateFindingValue(key, value)}
                  onVerify={(verified) =>
                    updateFinding(key, {
                      verified,
                      status: verified ? "found" : analysis[key].status,
                    })
                  }
                />
              ))}
            </div>

            <ListEditor
              label="Important instructions"
              findings={analysis.important_instructions}
              onTextChange={(text) => updateList("important_instructions", text)}
              onVerify={(verified) => verifyList("important_instructions", verified)}
            />

            <ListEditor
              label="Action items for the lawyer"
              findings={analysis.lawyer_action_items}
              onTextChange={(text) => updateList("lawyer_action_items", text)}
              onVerify={(verified) => verifyList("lawyer_action_items", verified)}
            />

            <section className="space-y-3 rounded-lg border border-slate-200 p-4">
              <h4 className="text-xs font-semibold text-slate-800">Case update</h4>
              <label className="flex items-start gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={confirmNextHearingDate}
                  onChange={(event) => setConfirmNextHearingDate(event.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  I verified this next hearing date and explicitly approve updating the selected
                  case's next hearing date.
                </span>
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Confirmed next hearing date
                <input
                  type="date"
                  min={localToday()}
                  disabled={!confirmNextHearingDate || busy}
                  value={verifiedNextHearingDate}
                  onChange={(event) => setVerifiedNextHearingDate(event.target.value)}
                  className={inputClass}
                />
              </label>
              <p className="text-[11px] leading-4 text-slate-500">
                No case information is updated unless you check the box above. Other case fields
                are never overwritten by this reader.
              </p>
            </section>

            <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-5 text-slate-700">
              <input
                type="checkbox"
                checked={reviewConfirmed}
                onChange={(event) => setReviewConfirmed(event.target.checked)}
                className="mt-1"
              />
              <span>
                I reviewed the extracted information, verified any fields I marked as verified
                against the original order, and understand that AI output is not legal advice.
              </span>
            </label>

            <p className="text-[11px] leading-4 text-slate-500">
              {disclaimer}
            </p>

            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
              <Button type="button" variant="secondary" onClick={close} disabled={busy}>
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleApprove}
                disabled={
                  busy ||
                  !reviewConfirmed ||
                  (confirmNextHearingDate && !verifiedNextHearingDate)
                }
              >
                {saving ? (
                  <>
                    <Loader2 className="size-4 animate-spin" /> Saving approved findings...
                  </>
                ) : (
                  <>
                    <Check className="size-4" /> Approve and Save
                  </>
                )}
              </Button>
            </div>
          </div>
        )}

        {!analysis && (
          <div className="flex justify-end border-t border-slate-100 pt-4">
            <Button type="button" variant="secondary" onClick={close} disabled={busy}>
              Cancel
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}

function FindingEditor({
  label,
  finding,
  onValueChange,
  onVerify,
}: {
  label: string;
  finding: CourtOrderFindingRecord;
  onValueChange: (value: string) => void;
  onVerify: (verified: boolean) => void;
}) {
  return (
    <div className="rounded-lg border border-slate-200 p-3">
      <label className="block text-xs font-semibold text-slate-700">
        {label}
        <input
          type="text"
          value={finding.value ?? ""}
          placeholder={finding.status === "not_found" ? "Not found in document" : "Review or correct this value"}
          onChange={(event) => onValueChange(event.target.value)}
          className={`${inputClass} font-normal`}
        />
      </label>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <span className={`text-[11px] ${finding.status === "uncertain" ? "text-amber-700" : "text-slate-500"}`}>
          {statusLabel(finding.status)}
          {finding.page_numbers.length > 0 && ` · Page${finding.page_numbers.length > 1 ? "s" : ""} ${finding.page_numbers.join(", ")}`}
        </span>
        <label className="flex items-center gap-1 text-[11px] text-slate-600">
          <input
            type="checkbox"
            checked={finding.verified}
            disabled={!finding.value}
            onChange={(event) => onVerify(event.target.checked)}
          />
          Verified
        </label>
      </div>
    </div>
  );
}

function ListEditor({
  label,
  findings,
  onTextChange,
  onVerify,
}: {
  label: string;
  findings: CourtOrderFindingRecord[];
  onTextChange: (text: string) => void;
  onVerify: (verified: boolean) => void;
}) {
  const hasUnverifiedFindings = findings.some((finding) => !finding.verified);
  return (
    <section className="rounded-lg border border-slate-200 p-3">
      <label className="block text-xs font-semibold text-slate-700">
        {label}
        <textarea
          rows={3}
          value={findings.map((finding) => finding.value ?? "").join("\n")}
          placeholder="One item per line. Leave empty if none were found."
          onChange={(event) => onTextChange(event.target.value)}
          className={`${inputClass} h-auto min-h-20 py-2 font-normal`}
        />
      </label>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] text-slate-500">
          {findings.length
            ? findings.map((finding) => finding.page_numbers.length
                ? `p. ${finding.page_numbers.join(", ")}`
                : "page not cited").join(" · ")
            : "No items found"}
        </span>
        <label className="flex items-center gap-1 text-[11px] text-slate-600">
          <input
            type="checkbox"
            checked={findings.length > 0 && !hasUnverifiedFindings}
            disabled={findings.length === 0}
            onChange={(event) => onVerify(event.target.checked)}
          />
          Verify all listed items
        </label>
      </div>
    </section>
  );
}

function statusLabel(status: CourtOrderFindingRecord["status"]) {
  if (status === "found") return "Found";
  if (status === "uncertain") return "Uncertain — check source";
  return "Not found";
}

function localToday() {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${today.getFullYear()}-${month}-${day}`;
}
