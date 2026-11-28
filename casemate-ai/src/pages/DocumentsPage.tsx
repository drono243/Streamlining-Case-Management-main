import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Bot,
  Check,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { Button, EmptyState, Modal, PageHeader, SearchInput, inputClass } from "../components/ui";
import { api, type DocumentRecord, type CaseRecord } from "../services/api";
import { CourtOrderReader } from "../components/CourtOrderReader";

const ALLOWED_EXTENSIONS = ["PDF", "DOCX"];
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

const isPdfDocument = (document: DocumentRecord) =>
  document.content_type.toLowerCase() === "application/pdf" ||
  document.original_filename.toLowerCase().endsWith(".pdf");

export function DocumentsPage() {
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [search, setSearch] = useState("");
  const [fileTypeFilter, setFileTypeFilter] = useState("All types");
  const [categoryFilter, setCategoryFilter] = useState("All categories");

  // Preview & Summary Modals
  const [selected, setSelected] = useState<DocumentRecord | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [summaryDoc, setSummaryDoc] = useState<DocumentRecord | null>(null);

  // Upload Modal State
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [documentType, setDocumentType] = useState("Working document");
  const [linkedCaseId, setLinkedCaseId] = useState("");
  const [description, setDescription] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [courtOrderReaderOpen, setCourtOrderReaderOpen] = useState(false);

  // Delete Confirmation Modal State
  const [deletingDoc, setDeletingDoc] = useState<DocumentRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadData = async () => {
    setLoading(true);
    setError("");
    try {
      const [fetchedDocs, fetchedCases] = await Promise.all([
        api.documents.list(),
        api.cases.list(),
      ]);
      setDocuments(fetchedDocs);
      setCases(fetchedCases);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load documents from backend.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!selected || !isPdfDocument(selected)) {
      setPreviewUrl(null);
      setPreviewError("");
      setPreviewLoading(false);
      return;
    }

    let active = true;
    let objectUrl: string | null = null;
    setPreviewUrl(null);
    setPreviewError("");
    setPreviewLoading(true);

    api.documents
      .preview(selected.id)
      .then((url) => {
        objectUrl = url;
        if (active) setPreviewUrl(url);
        else URL.revokeObjectURL(url);
      })
      .catch((err) => {
        if (active) {
          setPreviewError(err instanceof Error ? err.message : "Could not load the PDF preview.");
        }
      })
      .finally(() => {
        if (active) setPreviewLoading(false);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [selected]);

  const showSuccessBanner = (msg: string) => {
    setSuccess(msg);
    window.setTimeout(() => setSuccess(""), 4000);
  };

  const filtered = useMemo(() => {
    const query = search.toLowerCase().trim();
    return documents.filter((doc) => {
      const docName = doc.original_filename || doc.name || "";
      const docCase = doc.case_title || doc.case || "";
      const docCaseNum = doc.case_number || doc.caseId || "";
      const docCategory = doc.document_type || doc.category || "";
      const docType = doc.type || (docName.split(".").pop()?.toUpperCase() ?? "");

      const matchesQuery =
        !query ||
        [docName, docCase, docCaseNum, docCategory].some((val) =>
          val.toLowerCase().includes(query)
        );

      const matchesType =
        fileTypeFilter === "All types" ||
        docType === fileTypeFilter ||
        docName.toUpperCase().endsWith(`.${fileTypeFilter}`);

      const matchesCategory =
        categoryFilter === "All categories" || docCategory === categoryFilter;

      return matchesQuery && matchesType && matchesCategory;
    });
  }, [documents, search, fileTypeFilter, categoryFilter]);

  // Open upload modal with file picked
  const handleFileSelect = (files: FileList | null) => {
    if (!files || !files.length) return;
    const file = files[0];
    const ext = file.name.split(".").pop()?.toUpperCase() || "";

    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      setError("Security Policy: Only PDF and DOCX files are supported.");
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setError("File exceeds the maximum allowed size of 10 MB.");
      return;
    }

    setUploadFile(file);
    setUploadError("");
    setUploadModalOpen(true);
  };

  // Submit file upload to backend API
  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) {
      setUploadError("Please select a file to upload.");
      return;
    }

    setUploading(true);
    setUploadError("");

    try {
      const newDoc = await api.documents.upload(uploadFile, {
        document_type: documentType,
        case_id: linkedCaseId || undefined,
        description: description.trim() || undefined,
      });

      setDocuments((prev) => [newDoc, ...prev]);
      showSuccessBanner(`Document "${newDoc.original_filename}" uploaded successfully.`);
      setUploadModalOpen(false);
      setUploadFile(null);
      setDescription("");
      setLinkedCaseId("");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to upload document.";
      setUploadError(msg);
    } finally {
      setUploading(false);
    }
  };

  // Download document from backend
  const handleDownload = async (doc: DocumentRecord) => {
    try {
      await api.documents.download(doc.id, doc.original_filename);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to download document.";
      setError(msg);
    }
  };

  // Delete document permanently
  const handleDeleteConfirm = async () => {
    if (!deletingDoc) return;
    setDeleting(true);
    try {
      await api.documents.delete(deletingDoc.id);
      setDocuments((prev) => prev.filter((d) => d.id !== deletingDoc.id));
      showSuccessBanner(`Document "${deletingDoc.original_filename}" deleted.`);
      setDeletingDoc(null);
      if (selected?.id === deletingDoc.id) setSelected(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to delete document.";
      setError(msg);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Documents"
        description="Organize matter files, pleadings, and legal briefs directly in secure storage."
        action={
          <>
            <Button variant="secondary" onClick={() => setCourtOrderReaderOpen(true)}>
              <Sparkles className="size-4" /> AI Court Order Reader
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="hidden"
              onChange={(e) => {
                handleFileSelect(e.target.files);
                if (fileInputRef.current) fileInputRef.current.value = "";
              }}
            />
            <Button onClick={() => fileInputRef.current?.click()}>
              <Upload className="size-4" /> Upload document
            </Button>
          </>
        }
      />

      {success && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
          <Check className="size-4" />
          {success}
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            <span>{error}</span>
          </div>
          <Button variant="secondary" onClick={loadData} className="h-8 px-2.5 text-xs">
            <RefreshCw className="mr-1 size-3" /> Retry
          </Button>
        </div>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search documents or cases..."
            className="w-full sm:max-w-sm"
          />
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 outline-none"
            >
              <option value="All categories">All categories</option>
              <option value="Court filing">Court filing</option>
              <option value="Contract">Contract</option>
              <option value="Pleading">Pleading</option>
              <option value="Evidence">Evidence</option>
              <option value="Working document">Working document</option>
              <option value="Other">Other</option>
            </select>
            <select
              value={fileTypeFilter}
              onChange={(e) => setFileTypeFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 outline-none"
            >
              <option value="All types">All formats</option>
              <option value="PDF">PDF</option>
              <option value="DOCX">DOCX</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center p-20 text-sm text-slate-500">
            <Loader2 className="mr-2 size-5 animate-spin text-blue-700" />
            Loading documents from backend storage...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-left">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Filename</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Related case</th>
                  <th className="px-4 py-3">Upload date</th>
                  <th className="px-4 py-3">Size</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((document) => {
                  const docExt =
                    document.type ||
                    document.original_filename.split(".").pop()?.toUpperCase() ||
                    "PDF";
                  const Icon = docExt === "DOCX" ? FileSpreadsheet : FileText;

                  return (
                    <tr key={document.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div className="rounded-lg bg-blue-50 p-2 text-blue-700">
                            <Icon className="size-4" />
                          </div>
                          <div>
                            <p className="text-sm font-medium text-slate-900">
                              {document.original_filename || document.name}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {document.document_type || document.category || "Working document"}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4 text-xs font-semibold text-slate-600">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">
                          {docExt}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-sm text-slate-600">
                        {document.case_number || document.caseId ? (
                          <span>
                            <strong className="text-blue-700 font-medium mr-1">
                              {document.case_number || document.caseId}:
                            </strong>
                            {document.case_title || document.case}
                          </span>
                        ) : (
                          <span className="text-slate-400 italic">Unassigned</span>
                        )}
                      </td>
                      <td className="px-4 py-4 text-sm text-slate-500">
                        {document.modified ||
                          new Date(document.uploaded_at).toLocaleDateString("en-US", {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })}
                      </td>
                      <td className="px-4 py-4 text-sm text-slate-500">
                        {document.size || `${Math.round(document.file_size / 1024)} KB`}
                      </td>
                      <td className="px-4 py-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => setSelected(document)}
                            title="Preview Details"
                            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-blue-700 transition-colors"
                          >
                            <Eye className="size-4" />
                          </button>
                          <button
                            onClick={() => handleDownload(document)}
                            title="Download Document"
                            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-blue-700 transition-colors"
                          >
                            <Download className="size-4" />
                          </button>
                          <button
                            onClick={() => setDeletingDoc(document)}
                            title="Delete Document"
                            className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors"
                          >
                            <Trash2 className="size-4" />
                          </button>
                          <Button
                            variant="ghost"
                            className="h-8 px-2 text-xs"
                            onClick={() => setSummaryDoc(document)}
                          >
                            <Bot className="size-3.5 mr-1" /> AI summary
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!filtered.length && (
              <EmptyState>No documents match your search.</EmptyState>
            )}
          </div>
        )}
      </section>

      {/* Upload Document Modal */}
      <Modal
        open={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        title="Upload Legal Document"
        description="Securely upload and index a PDF or DOCX matter file (max 10 MB)."
      >
        <form onSubmit={handleUploadSubmit} className="space-y-4 p-5">
          <div>
            <label className="block text-xs font-medium text-slate-600">Selected File *</label>
            <div className="mt-1 flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
              <span className="font-medium text-slate-800 truncate">{uploadFile?.name}</span>
              <span className="text-xs text-slate-500 shrink-0 ml-2">
                {uploadFile ? `${Math.round(uploadFile.size / 1024)} KB` : ""}
              </span>
            </div>
          </div>

          <label className="block text-xs font-medium text-slate-600">
            Document Category *
            <select
              value={documentType}
              onChange={(e) => setDocumentType(e.target.value)}
              className={inputClass}
            >
              <option value="Working document">Working document</option>
              <option value="Court filing">Court filing</option>
              <option value="Contract">Contract</option>
              <option value="Pleading">Pleading</option>
              <option value="Evidence">Evidence</option>
              <option value="Other">Other</option>
            </select>
          </label>

          <label className="block text-xs font-medium text-slate-600">
            Link to Case Matter (Optional)
            <select
              value={linkedCaseId}
              onChange={(e) => setLinkedCaseId(e.target.value)}
              className={inputClass}
            >
              <option value="">Unassigned (No related case)</option>
              {cases
                .filter((c) => c.status !== "Closed")
                .map((c) => (
                  <option key={c.id} value={c.case_number}>
                    {c.case_number} — {c.title}
                  </option>
                ))}
            </select>
          </label>

          <label className="block text-xs font-medium text-slate-600">
            Description / Notes (Optional)
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={inputClass}
              placeholder="Add docket notes or filing context..."
            />
          </label>

          {uploadError && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
              <AlertCircle className="size-4 shrink-0" />
              <span>{uploadError}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setUploadModalOpen(false)}
              disabled={uploading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={uploading}>
              {uploading ? (
                <>
                  <Loader2 className="mr-1.5 size-4 animate-spin" /> Uploading to Storage...
                </>
              ) : (
                "Upload & Save"
              )}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Document Details Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? (selected.original_filename || selected.name || "Document Details") : "Document Details"}
        description="Preview the document and review its details."
      >
        {selected && (
          <div className="space-y-4 p-5">
            {isPdfDocument(selected) ? (
              <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                {previewLoading && (
                  <div className="flex h-64 items-center justify-center gap-2 text-sm text-slate-500">
                    <Loader2 className="size-4 animate-spin" />
                    Loading PDF preview...
                  </div>
                )}
                {previewError && (
                  <p role="alert" className="p-4 text-sm text-rose-700">
                    {previewError}
                  </p>
                )}
                {previewUrl && (
                  <iframe
                    src={previewUrl}
                    title={`PDF preview: ${selected.original_filename}`}
                    className="h-[60vh] w-full bg-white"
                  />
                )}
              </div>
            ) : (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
                Preview is available for PDF files. Download this file to view it.
              </div>
            )}

            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 p-6 text-center">
              <FileText className="size-10 text-blue-700" />
              <h4 className="mt-2 text-base font-semibold text-slate-900">
                {selected.original_filename || selected.name}
              </h4>
              <p className="mt-1 text-xs text-slate-500">
                {selected.document_type || selected.category} · {selected.size || `${Math.round(selected.file_size / 1024)} KB`}
              </p>
            </div>

            <div className="space-y-2 rounded-lg border border-slate-100 bg-slate-50 p-4 text-xs text-slate-700">
              <p>
                <strong>Related Case:</strong>{" "}
                {selected.case_number
                  ? `${selected.case_number} — ${selected.case_title}`
                  : selected.case || "Unassigned"}
              </p>
              {selected.client_name && (
                <p>
                  <strong>Client:</strong> {selected.client_name}
                </p>
              )}
              <p>
                <strong>Upload Date:</strong>{" "}
                {selected.modified ||
                  new Date(selected.uploaded_at).toLocaleString("en-US")}
              </p>
              {selected.description && (
                <p>
                  <strong>Description:</strong> {selected.description}
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setSelected(null)}>
                Close
              </Button>
              <Button onClick={() => handleDownload(selected)}>
                <Download className="mr-1.5 size-4" /> Download File
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deletingDoc)}
        onClose={() => setDeletingDoc(null)}
        title="Delete Document"
        description="Are you sure you want to permanently delete this document and remove its file from storage?"
      >
        <div className="space-y-4 p-5">
          <p className="text-sm text-slate-700">
            Document: <strong>{deletingDoc?.original_filename || deletingDoc?.name}</strong>
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="secondary"
              onClick={() => setDeletingDoc(null)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              onClick={handleDeleteConfirm}
              disabled={deleting}
              className="bg-rose-600 hover:bg-rose-700 text-white"
            >
              {deleting ? "Deleting..." : "Delete Permanently"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* AI Summary Notice Modal */}
      <Modal
        open={Boolean(summaryDoc)}
        onClose={() => setSummaryDoc(null)}
        title="AI Document Intelligence"
        description="Automated clause extraction and legal document summarization."
      >
        {summaryDoc && (
          <div className="space-y-4 p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-900 truncate">
                {summaryDoc.original_filename || summaryDoc.name}
              </p>
              <span className="rounded bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-800">
                Phase 2
              </span>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs leading-5 text-slate-600">
              <p className="font-semibold text-slate-800">Document Analysis Pipeline</p>
              <p className="mt-1">
                Document is securely stored on disk and linked to{" "}
                <strong>{summaryDoc.case_number || summaryDoc.case || "matter"}</strong>. Deep AI
                summarization, clause extraction, and risk assessment are scheduled in the upcoming
                AI integration phase.
              </p>
            </div>
            <div className="flex justify-end">
              <Button onClick={() => setSummaryDoc(null)}>Understood</Button>
            </div>
          </div>
        )}
      </Modal>

      <CourtOrderReader
        open={courtOrderReaderOpen}
        cases={cases}
        onClose={() => setCourtOrderReaderOpen(false)}
        onDocumentsChanged={(document) => {
          setDocuments((previous) => [
            document,
            ...previous.filter((item) => item.id !== document.id),
          ]);
        }}
      />
    </div>
  );
}
