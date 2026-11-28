import { useState, useEffect, useRef } from "react";
import {
  AlertCircle,
  Bot,
  Calendar,
  FileSearch,
  FileText,
  Loader2,
  Plus,
  Send,
  Sparkles,
  Trash2,
  UserRound,
} from "lucide-react";
import { Button, PageHeader } from "../components/ui";
import {
  api,
  CaseRecord,
  DocumentRecord,
  ConversationRecord,
  ChatMessageRecord,
  SourceRef,
  AIConfigStatus,
  ExtractedDateRecord,
} from "../services/api";

type UIMessage = {
  id?: number;
  role: "assistant" | "user";
  content: string;
  sources?: SourceRef[];
  isError?: boolean;
};

const suggestions = [
  "Summarize the selected case",
  "Extract important dates",
  "Find upcoming deadlines",
  "Draft a client status update",
  "Summarize uploaded documents",
  "Generate a case timeline",
];

export function AIAssistant() {
  // Cases & Documents from API
  const [caseList, setCaseList] = useState<CaseRecord[]>([]);
  const [docList, setDocList] = useState<DocumentRecord[]>([]);
  const [selectedCaseId, setSelectedCaseId] = useState<string>("");
  const [selectedDocId, setSelectedDocId] = useState<string>("");

  // AI Configuration status
  const [configStatus, setConfigStatus] = useState<AIConfigStatus | null>(null);

  // Conversations list & active conversation
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<number | null>(null);

  // Messages state
  const [messages, setMessages] = useState<UIMessage[]>([
    {
      role: "assistant",
      content:
        "Good day. I am CaseMate AI, your administrative drafting and research assistant. Select a case or document below to ground my answers in your verified files. All AI outputs require lawyer review.",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  // Summarization / Date Extraction view
  const [activeTab, setActiveTab] = useState<"chat" | "dates" | "summary">("chat");
  const [extractedDates, setExtractedDates] = useState<ExtractedDateRecord[]>([]);
  const [extractedDocName, setExtractedDocName] = useState<string>("");
  const [summaryText, setSummaryText] = useState<string>("");
  const [summaryDocName, setSummaryDocName] = useState<string>("");

  const chatEndRef = useRef<HTMLDivElement>(null);

  // Scroll chat to bottom on new messages
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  // Load initial cases, documents, config, and conversation list
  useEffect(() => {
    let isMounted = true;

    async function loadInitialData() {
      try {
        const [casesRes, docsRes, cfgRes, convsRes] = await Promise.allSettled([
          api.cases.list({ limit: 100 }),
          api.documents.list({ limit: 100 }),
          api.ai.getConfigStatus(),
          api.ai.conversations.list(),
        ]);

        if (!isMounted) return;

        if (casesRes.status === "fulfilled") {
          setCaseList(casesRes.value);
          const activeCases = casesRes.value.filter((c) => c.status !== "Closed");
          if (activeCases.length > 0 && !selectedCaseId) {
            setSelectedCaseId(String(activeCases[0].id));
          }
        }

        if (docsRes.status === "fulfilled") {
          setDocList(docsRes.value);
        }

        if (cfgRes.status === "fulfilled") {
          setConfigStatus(cfgRes.value);
        }

        if (convsRes.status === "fulfilled") {
          setConversations(convsRes.value);
        }
      } catch (err) {
        console.error("Failed to load AI Assistant initial data", err);
      }
    }

    loadInitialData();

    return () => {
      isMounted = false;
    };
  }, []);

  // When active conversation changes, load its messages
  const handleSelectConversation = async (convId: number) => {
    try {
      setLoading(true);
      const conv = await api.ai.conversations.get(convId);
      setActiveConversationId(conv.id);
      if (conv.case_id) {
        setSelectedCaseId(String(conv.case_id));
      }
      const mapped: UIMessage[] = conv.messages.map((m: ChatMessageRecord) => ({
        id: m.id,
        role: m.role as "assistant" | "user",
        content: m.content,
        sources: m.sources,
      }));
      setMessages(
        mapped.length > 0
          ? mapped
          : [
              {
                role: "assistant",
                content: `Conversation "${conv.title}" loaded. Ask your question below.`,
              },
            ]
      );
    } catch (err) {
      console.error("Failed to load conversation", err);
    } finally {
      setLoading(false);
    }
  };

  // Start a new conversation
  const handleNewConversation = () => {
    setActiveConversationId(null);
    setMessages([
      {
        role: "assistant",
        content:
          "Started a new conversation. Ground your queries by selecting a case context on the right.",
      },
    ]);
  };

  // Delete conversation
  const handleDeleteConversation = async (e: React.MouseEvent, convId: number) => {
    e.stopPropagation();
    try {
      await api.ai.conversations.delete(convId);
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      if (activeConversationId === convId) {
        handleNewConversation();
      }
    } catch (err) {
      console.error("Failed to delete conversation", err);
    }
  };

  // Filter documents linked to currently selected case
  const relatedDocuments = docList.filter((doc) => {
    if (!selectedCaseId) return false;
    return String(doc.case_id) === String(selectedCaseId);
  });

  // Selected case object
  const currentCase = caseList.find(
    (c) => String(c.id) === String(selectedCaseId) || c.case_number === selectedCaseId
  );

  // Send message to real AI backend
  const send = async (text = input) => {
    const clean = text.trim();
    if (!clean || loading) return;

    const userMessage: UIMessage = { role: "user", content: clean };
    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setLoading(true);
    setActiveTab("chat");

    try {
      const caseIdNum = selectedCaseId ? Number(selectedCaseId) : undefined;
      const docIdNum = selectedDocId ? Number(selectedDocId) : undefined;

      const resp = await api.ai.chat({
        message: clean,
        conversation_id: activeConversationId,
        case_id: isNaN(caseIdNum as number) ? undefined : caseIdNum,
        document_id: isNaN(docIdNum as number) ? undefined : docIdNum,
      });

      setActiveConversationId(resp.conversation_id);

      // Refresh conversations list to update title/count
      api.ai.conversations.list().then(setConversations).catch(() => {});

      const assistantMessage: UIMessage = {
        role: "assistant",
        content: resp.message,
        sources: resp.sources,
      };
      setMessages((prev) => [...prev, assistantMessage]);
    } catch (err: unknown) {
      const errorMsg =
        err instanceof Error ? err.message : "Failed to receive response from AI backend.";
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `⚠️ Error: ${errorMsg}`,
          isError: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  // Run Document Summarization
  const handleSummarizeDoc = async (docId: number) => {
    setActionLoading(`summarize-${docId}`);
    try {
      const res = await api.ai.documents.summarize(docId);
      setSummaryText(res.summary);
      setSummaryDocName(res.document_name);
      setActiveTab("summary");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to summarize document";
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `⚠️ Document Summarization Notice: ${msg}`,
          isError: true,
        },
      ]);
      setActiveTab("chat");
    } finally {
      setActionLoading(null);
    }
  };

  // Run Important Date Extraction
  const handleExtractDates = async (docId: number) => {
    setActionLoading(`dates-${docId}`);
    try {
      const res = await api.ai.documents.extractDates(docId);
      setExtractedDates(res.dates);
      setExtractedDocName(res.document_name);
      setActiveTab("dates");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to extract dates";
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `⚠️ Date Extraction Notice: ${msg}`,
          isError: true,
        },
      ]);
      setActiveTab("chat");
    } finally {
      setActionLoading(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Assistant"
        description="Administrative drafting and RAG document intelligence. All output requires lawyer review."
      />

      {/* Configuration notice if AI is not configured */}
      {configStatus && !configStatus.configured && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          <AlertCircle className="size-4 shrink-0 text-amber-600 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">AI Provider Configuration Notice</p>
            <p>
              No external LLM credentials configured. To enable full AI capabilities, set{" "}
              <code className="font-mono bg-amber-100 px-1 py-0.5 rounded">AI_API_KEY</code> in{" "}
              <code className="font-mono bg-amber-100 px-1 py-0.5 rounded">backend/.env</code> for
              Gemini, OpenAI, Groq, OpenRouter, or xAI. Set{" "}
              <code className="font-mono bg-amber-100 px-1 py-0.5 rounded">AI_PROVIDER=mock</code>{" "}
              for offline testing.
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
        {/* Main Panel */}
        <section className="flex min-h-[640px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          {/* Header Bar with Tabs */}
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-blue-700 p-2 text-white">
                <Sparkles className="size-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-slate-900">CaseMate AI Assistant</p>
                  <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700 border border-blue-200">
                    {configStatus?.provider || "OpenAI-compatible"}
                  </span>
                </div>
                <p className="text-xs text-amber-600">Administrative drafts · Lawyer review required</p>
              </div>
            </div>

            {/* View switcher tabs */}
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 text-xs">
              <button
                onClick={() => setActiveTab("chat")}
                className={`rounded-md px-3 py-1 font-medium transition ${
                  activeTab === "chat"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Chat
              </button>
              <button
                onClick={() => setActiveTab("summary")}
                className={`rounded-md px-3 py-1 font-medium transition ${
                  activeTab === "summary"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Summary {summaryText && "•"}
              </button>
              <button
                onClick={() => setActiveTab("dates")}
                className={`rounded-md px-3 py-1 font-medium transition ${
                  activeTab === "dates"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Dates ({extractedDates.length})
              </button>
            </div>
          </div>

          {/* Active Tab: Summary View */}
          {activeTab === "summary" && (
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <FileText className="size-4 text-blue-700" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    Document Summary: {summaryDocName || "No document selected"}
                  </h3>
                </div>
                <button
                  onClick={() => setActiveTab("chat")}
                  className="text-xs text-blue-600 hover:underline"
                >
                  Return to Chat
                </button>
              </div>
              {summaryText ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm leading-relaxed text-slate-800 whitespace-pre-wrap">
                  {summaryText}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-12 text-center text-slate-400">
                  <FileText className="size-8 mb-2 stroke-1" />
                  <p className="text-sm">No document summarized yet.</p>
                  <p className="text-xs text-slate-400 mt-1">
                    Select a document in the right sidebar and click "Summarize".
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Active Tab: Dates View */}
          {activeTab === "dates" && (
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Calendar className="size-4 text-blue-700" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    Extracted Dates: {extractedDocName || "No document analyzed"}
                  </h3>
                </div>
                <button
                  onClick={() => setActiveTab("chat")}
                  className="text-xs text-blue-600 hover:underline"
                >
                  Return to Chat
                </button>
              </div>
              {extractedDates.length > 0 ? (
                <div className="space-y-3">
                  <div className="rounded-lg bg-blue-50 border border-blue-100 p-3 text-xs text-blue-800">
                    ⚠️ <strong>Lawyer Review Required:</strong> These dates were extracted from file
                    text. CaseMate AI never modifies Calendar or Case hearing dates automatically.
                    Confirm each date against the original file before calendaring.
                  </div>
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {extractedDates.map((d, idx) => (
                      <div key={idx} className="p-4 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-sm text-slate-900">{d.date}</span>
                          <span className="text-xs font-medium text-slate-500">
                            {d.description}
                          </span>
                        </div>
                        {d.context && (
                          <p className="text-xs text-slate-600 italic bg-slate-50 p-2 rounded">
                            "{d.context}"
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-12 text-center text-slate-400">
                  <Calendar className="size-8 mb-2 stroke-1" />
                  <p className="text-sm">No dates extracted yet.</p>
                  <p className="text-xs text-slate-400 mt-1">
                    Select a document on the right and click "Dates".
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Active Tab: Chat View */}
          {activeTab === "chat" && (
            <>
              <div className="flex-1 space-y-5 overflow-y-auto p-5">
                {messages.map((message, index) => (
                  <div
                    key={index}
                    className={`flex gap-3 ${
                      message.role === "user" ? "flex-row-reverse" : ""
                    }`}
                  >
                    <div
                      className={`flex size-8 shrink-0 items-center justify-center rounded-full ${
                        message.role === "assistant"
                          ? message.isError
                            ? "bg-red-50 text-red-600"
                            : "bg-blue-50 text-blue-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {message.role === "assistant" ? (
                        message.isError ? (
                          <AlertCircle className="size-4" />
                        ) : (
                          <Bot className="size-4" />
                        )
                      ) : (
                        <UserRound className="size-4" />
                      )}
                    </div>
                    <div className="max-w-[78%] space-y-2">
                      <div
                        className={`rounded-xl px-4 py-3 text-sm leading-6 whitespace-pre-wrap ${
                          message.role === "assistant"
                            ? message.isError
                              ? "bg-red-50 text-red-800 border border-red-200"
                              : "bg-slate-50 text-slate-800 border border-slate-100"
                            : "bg-blue-700 text-white"
                        }`}
                      >
                        {message.content}
                      </div>

                      {/* Cited Sources Card */}
                      {message.sources && message.sources.length > 0 && (
                        <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1.5 shadow-2xs">
                          <p className="text-[11px] font-semibold text-slate-700 flex items-center gap-1.5">
                            <FileSearch className="size-3 text-blue-600" />
                            Supporting Document Sources:
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {message.sources.map((src, sIdx) => (
                              <span
                                key={sIdx}
                                className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700 border border-slate-200"
                                title={src.chunk_preview}
                              >
                                📄 {src.document_name}
                                {src.page && ` (p. ${src.page})`}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {loading && (
                  <div className="flex gap-3">
                    <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-700">
                      <Bot className="size-4" />
                    </div>
                    <div className="rounded-xl border border-slate-100 bg-slate-50 px-4 py-3 flex items-center gap-2 text-xs text-slate-500">
                      <Loader2 className="size-4 animate-spin text-blue-600" />
                      Retrieving context & generating answer...
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Chat Input */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  send();
                }}
                className="border-t border-slate-200 p-4"
              >
                <div className="flex items-end gap-2 rounded-xl border border-slate-200 bg-white p-2 focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100">
                  <textarea
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        send();
                      }
                    }}
                    rows={2}
                    placeholder={
                      currentCase
                        ? `Ask about ${currentCase.case_number} (${currentCase.title})...`
                        : "Ask about any case, document, or deadline..."
                    }
                    className="min-h-12 flex-1 resize-none px-2 py-1 text-sm outline-none"
                    disabled={loading}
                  />
                  <Button
                    type="submit"
                    className="size-9 px-0"
                    aria-label="Send message"
                    disabled={loading || !input.trim()}
                  >
                    {loading ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Send className="size-4" />
                    )}
                  </Button>
                </div>
                <p className="mt-2 text-center text-[11px] text-slate-400">
                  AI responses may contain errors. Review legal work before use.
                </p>
              </form>
            </>
          )}
        </section>

        {/* Sidebar Controls */}
        <aside className="space-y-4">
          {/* Case Context Selector */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <h2 className="text-sm font-semibold text-slate-900">Case context</h2>
            <select
              value={selectedCaseId}
              onChange={(e) => {
                setSelectedCaseId(e.target.value);
                setSelectedDocId("");
              }}
              className="mt-3 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 outline-none focus:border-blue-500"
            >
              <option value="">All workspace matters</option>
              {caseList
                .filter((item) => item.status !== "Closed")
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.case_number} · {item.title}
                  </option>
                ))}
            </select>

            {currentCase && (
              <div className="mt-3 space-y-1.5 rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-600 border border-slate-100">
                <p>
                  <strong>Type:</strong> {currentCase.case_type}
                </p>
                <p>
                  <strong>Client:</strong> {currentCase.client_name || currentCase.client}
                </p>
                <p>
                  <strong>Next hearing:</strong>{" "}
                  {currentCase.next_hearing_date || "None scheduled"}
                </p>
              </div>
            )}
          </div>

          {/* Linked Documents & Direct Actions */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Matter Documents</h2>
              <span className="text-[11px] text-slate-400">{relatedDocuments.length} files</span>
            </div>

            {relatedDocuments.length > 0 ? (
              <div className="mt-3 space-y-2">
                {relatedDocuments.map((doc) => (
                  <div
                    key={doc.id}
                    className="rounded-lg border border-slate-200 p-2.5 text-xs text-slate-700 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-1">
                      <span className="font-medium truncate" title={doc.original_filename}>
                        {doc.original_filename}
                      </span>
                      <span className="text-[10px] uppercase font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                        {doc.content_type.includes("pdf") ? "PDF" : "DOCX"}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 pt-1">
                      <button
                        onClick={() => handleSummarizeDoc(doc.id)}
                        disabled={actionLoading === `summarize-${doc.id}`}
                        className="flex-1 rounded border border-slate-200 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        {actionLoading === `summarize-${doc.id}` ? "..." : "Summarize"}
                      </button>
                      <button
                        onClick={() => handleExtractDates(doc.id)}
                        disabled={actionLoading === `dates-${doc.id}`}
                        className="flex-1 rounded border border-slate-200 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        {actionLoading === `dates-${doc.id}` ? "..." : "Dates"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-400">
                {selectedCaseId
                  ? "No documents linked to this case yet."
                  : "Select a case to view linked documents."}
              </p>
            )}
          </div>

          {/* Conversations History */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Conversations</h2>
              <button
                onClick={handleNewConversation}
                className="flex items-center gap-1 text-xs text-blue-600 hover:underline font-medium"
              >
                <Plus className="size-3" /> New
              </button>
            </div>
            <div className="mt-3 space-y-1.5 max-h-40 overflow-y-auto">
              {conversations.length > 0 ? (
                conversations.map((conv) => (
                  <div
                    key={conv.id}
                    onClick={() => handleSelectConversation(conv.id)}
                    className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-xs cursor-pointer border transition ${
                      activeConversationId === conv.id
                        ? "border-blue-300 bg-blue-50 text-blue-900 font-medium"
                        : "border-slate-100 hover:bg-slate-50 text-slate-700"
                    }`}
                  >
                    <span className="truncate pr-2" title={conv.title}>
                      {conv.title}
                    </span>
                    <button
                      onClick={(e) => handleDeleteConversation(e, conv.id)}
                      className="text-slate-400 hover:text-red-600 p-0.5 shrink-0"
                      title="Delete conversation"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </div>
                ))
              ) : (
                <p className="text-xs text-slate-400">No previous conversations.</p>
              )}
            </div>
          </div>

          {/* Suggested Prompts */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <h2 className="text-sm font-semibold text-slate-900">Suggested prompts</h2>
            <div className="mt-3 space-y-2">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  onClick={() => send(suggestion)}
                  disabled={loading}
                  className="w-full rounded-lg border border-slate-200 p-3 text-left text-xs leading-5 text-slate-600 hover:border-blue-200 hover:bg-blue-50 disabled:opacity-50 transition"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>

          {/* Workspace Context */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <FileSearch className="size-4 text-blue-700" /> Workspace context
            </div>
            <p className="mt-2 text-xs leading-5 text-slate-500">
              {caseList.length} cases and {docList.length} documents live in backend database.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
