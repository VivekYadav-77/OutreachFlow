import React from "react";
import { useNavigate } from "react-router-dom";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import UnderlineExtension from "@tiptap/extension-underline";
import TextAlign from "@tiptap/extension-text-align";
import { Color } from "@tiptap/extension-color";
import Highlight from "@tiptap/extension-highlight";
import LinkExtension from "@tiptap/extension-link";
import ImageExtension from "@tiptap/extension-image";
import { TextStyle } from "@tiptap/extension-text-style";
import { FileText, RefreshCw, Save, Sparkles, Upload } from "lucide-react";
import { api } from "../api/client";
import { Page } from "../components/Page";
import { ComposerToolbar } from "../components/ComposerToolbar";

function emailTextFromHtml(html: string) {
  const element = document.createElement("div");
  element.innerHTML = html;
  return element.textContent?.replace(/\s+/g, " ").trim() ?? "";
}

export function CoverLetterGenerator() {
  const [activeResume, setActiveResume] = React.useState<any>(null);
  const [loadingResume, setLoadingResume] = React.useState(true);
  const [uploading, setUploading] = React.useState(false);
  const [generating, setGenerating] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");
  const [saveStatus, setSaveStatus] = React.useState("");
  const [mode, setMode] = React.useState<"specific" | "general">("specific");
  const navigate = useNavigate();

  const [form, setForm] = React.useState({
    role: "",
    company: "",
    tone: "Professional & Formal",
    jobDescription: "",
    focusSkills: ""
  });

  const [subject, setSubject] = React.useState("");
  const [saveName, setSaveName] = React.useState("");

  const editor = useEditor({
    extensions: [
      StarterKit,
      UnderlineExtension,
      TextStyle,
      Color,
      Highlight.configure({ multicolor: true }),
      LinkExtension.configure({ openOnClick: false }),
      ImageExtension,
      TextAlign.configure({ types: ["heading", "paragraph"] })
    ],
    content: "",
    editorProps: { attributes: { class: "composer-editor-content" } }
  });

  React.useEffect(() => {
    fetchActiveResume();
  }, []);

  const fetchActiveResume = async () => {
    setLoadingResume(true);
    try {
      const res = await api<any>("/api/uploads/resume/active");
      setActiveResume(res);
    } catch (err) {
      console.error("Failed to load active resume:", err);
      setActiveResume(null);
    } finally {
      setLoadingResume(false);
    }
  };

  const uploadResume = async (file: File) => {
    setUploading(true);
    setError("");
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await api<any>("/api/uploads/resume", { method: "POST", body });
      setActiveResume(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload resume");
    } finally {
      setUploading(false);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeResume) {
      setError("Please upload a resume first");
      return;
    }
    setGenerating(true);
    setError("");
    setSaveStatus("");
    try {
      const skillsArray = form.focusSkills
        ? form.focusSkills.split(",").map((s) => s.trim()).filter(Boolean)
        : [];

      const result = await api<{ subject: string; html: string }>("/api/cover-letter/generate", {
        method: "POST",
        body: JSON.stringify({
          role: mode === "specific" ? form.role : undefined,
          company: mode === "specific" ? form.company : undefined,
          tone: form.tone,
          jobDescription: form.jobDescription,
          focusSkills: skillsArray
        })
      });

      setSubject(result.subject);
      setSaveName(mode === "specific" ? `Cover Letter - ${form.role} - ${form.company}` : `General Cover Letter Template - ${form.tone}`);
      editor?.commands.setContent(result.html);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generation failed. Check that GEMINI_API_KEY is configured.");
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveTemplate = async () => {
    if (!editor || !subject.trim() || !saveName.trim()) {
      setError("Please generate a cover letter first and provide a template name");
      return;
    }
    setSaving(true);
    setError("");
    setSaveStatus("Saving...");
    try {
      const html = editor.getHTML();
      const saved = await api<any>("/api/templates", {
        method: "POST",
        body: JSON.stringify({
          name: saveName,
          subjectTemplate: subject,
          htmlTemplate: html,
          textTemplate: emailTextFromHtml(html),
          attachmentIds: []
        })
      });
      setSaveStatus("Saved successfully! Redirecting...");
      setTimeout(() => {
        navigate("/compose", { state: { selectTemplateId: saved.id } });
      }, 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save template");
      setSaveStatus("Save failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Page title="AI Cover Letter Generator">
      {error && <p className="error" style={{ marginBottom: "16px" }}>{error}</p>}

      <div className="cover-letter-layout">
        {/* Left Side: Setup & Input */}
        <div className="stack" style={{ gap: "18px" }}>
          <section className="panel" style={{ marginBottom: 0 }}>
            <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <FileText size={18} style={{ color: "var(--primary-dark)" }} />
              Active Resume
            </h2>
            {loadingResume ? (
              <p className="note-text">Loading active resume...</p>
            ) : activeResume ? (
              <div className="resume-active-card">
                <div style={{ minWidth: 0 }}>
                  <strong style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {activeResume.originalName}
                  </strong>
                  <span>Uploaded {new Date(activeResume.createdAt).toLocaleDateString()}</span>
                </div>
                <label className={`button secondary ${uploading ? "disabled" : ""}`} style={{ minHeight: "34px", padding: "0 12px", fontSize: "13px", margin: 0 }}>
                  {uploading ? <RefreshCw size={13} className="refresh-spin" /> : <Upload size={13} />}
                  Replace
                  <input hidden type="file" accept=".pdf" disabled={uploading} onChange={(e) => e.target.files?.[0] && uploadResume(e.target.files[0])} />
                </label>
              </div>
            ) : (
              <div className="resume-empty-dropzone">
                <p style={{ margin: "0 0 12px 0" }}>No PDF resume uploaded yet</p>
                <label className={`button ${uploading ? "disabled" : ""}`}>
                  {uploading ? <RefreshCw size={14} className="refresh-spin" /> : <Upload size={14} />}
                  Upload PDF Resume
                  <input hidden type="file" accept=".pdf" disabled={uploading} onChange={(e) => e.target.files?.[0] && uploadResume(e.target.files[0])} />
                </label>
              </div>
            )}
          </section>

          <section className="panel" style={{ marginBottom: 0 }}>
            <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Sparkles size={18} style={{ color: "var(--brand-indigo)" }} />
              Generation Settings
            </h2>

            <div className="mode-segmented" role="tablist" aria-label="Cover letter mode">
              <button
                type="button"
                role="tab"
                aria-selected={mode === "specific"}
                className={mode === "specific" ? "active" : ""}
                onClick={() => setMode("specific")}
              >
                Target Specific Job
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "general"}
                className={mode === "general" ? "active" : ""}
                onClick={() => setMode("general")}
              >
                General Template
              </button>
            </div>

            <form className="stack" onSubmit={handleGenerate}>
              {mode === "specific" && (
                <>
                  <label htmlFor="gen-role">
                    <span>Target Job Role<span className="required-star">*</span></span>
                    <input
                      id="gen-role"
                      required
                      placeholder="e.g. Senior React Developer"
                      value={form.role}
                      onChange={(e) => setForm({ ...form, role: e.target.value })}
                    />
                  </label>

                  <label htmlFor="gen-company">
                    <span>Target Company Name<span className="required-star">*</span></span>
                    <input
                      id="gen-company"
                      required
                      placeholder="e.g. Google"
                      value={form.company}
                      onChange={(e) => setForm({ ...form, company: e.target.value })}
                    />
                  </label>
                </>
              )}

              <label htmlFor="gen-tone">
                <span>Template Style / Tone<span className="required-star">*</span></span>
                <select
                  id="gen-tone"
                  required
                  value={form.tone}
                  onChange={(e) => setForm({ ...form, tone: e.target.value })}
                >
                  <option value="Professional & Formal">Professional &amp; Formal (Structured, polite, standard layout)</option>
                  <option value="Short & Crisp">Short &amp; Crisp (Concise email focus, quick reading)</option>
                  <option value="Story-Driven">Story-Driven (Highlights personal story, connection to mission)</option>
                  <option value="Technical & Skills Focus">Technical &amp; Skills Focus (Dives deep into scale, frameworks, and architecture)</option>
                  <option value="Bold & Persuasive">Bold &amp; Persuasive (Confident, clear value-proposition)</option>
                </select>
              </label>

              <label htmlFor="gen-skills">
                <span>Focus Skills (Comma-separated)</span>
                <input
                  id="gen-skills"
                  placeholder="e.g. React, Node.js, GraphQL, AWS"
                  value={form.focusSkills}
                  onChange={(e) => setForm({ ...form, focusSkills: e.target.value })}
                />
              </label>

              <label htmlFor="gen-description">
                <span>Job Description / Context (Optional)</span>
                <textarea
                  id="gen-description"
                  placeholder="Paste target job description snippet here..."
                  rows={5}
                  value={form.jobDescription}
                  onChange={(e) => setForm({ ...form, jobDescription: e.target.value })}
                />
              </label>

              <button type="submit" disabled={generating || !activeResume} style={{ width: "100%", marginTop: 4 }}>
                {generating ? (
                  <>
                    <RefreshCw size={14} className="refresh-spin" />
                    Generating Cover Letter...
                  </>
                ) : (
                  <>
                    <Sparkles size={15} />
                    Generate Cover Letter
                  </>
                )}
              </button>
            </form>
          </section>
        </div>

        {/* Right Side: Generated Content & Editor */}
        <section className="composer-shell">
          <div style={{ padding: "18px 20px 14px", borderBottom: "1px solid var(--border-lighter)" }}>
            <h2 style={{ margin: 0 }}>Generated Cover Letter</h2>
          </div>

          {editor ? (
            <>
              <input
                type="text"
                className="subject-input"
                placeholder="Subject line..."
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              />
              <ComposerToolbar editor={editor} />
              <div className="composer-editor">
                <EditorContent editor={editor} />
              </div>
            </>
          ) : (
            <div style={{ padding: 24 }}>
              <p className="note-text">Initializing editor...</p>
            </div>
          )}

          {editor?.getHTML() && subject.trim() && (
            <div className="composer-footer" style={{ flexDirection: "column", alignItems: "stretch", gap: 10 }}>
              <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
                <label htmlFor="save-name" style={{ flex: 1, minWidth: 220, display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5, fontWeight: 600, color: "var(--text-secondary)" }}>
                  <span>Save as Template Name</span>
                  <input
                    id="save-name"
                    placeholder="e.g. Google React Dev Cover Letter"
                    value={saveName}
                    onChange={(e) => setSaveName(e.target.value)}
                  />
                </label>
                <button type="button" onClick={handleSaveTemplate} disabled={saving}>
                  {saving ? <RefreshCw size={14} className="refresh-spin" /> : <Save size={15} />}
                  Save as Template
                </button>
              </div>
              {saveStatus && (
                <p
                  style={{
                    margin: 0,
                    fontSize: 13,
                    fontWeight: 600,
                    color: saveStatus.includes("successfully") ? "var(--success-text)" : "var(--error-text)"
                  }}
                >
                  {saveStatus}
                </p>
              )}
            </div>
          )}
        </section>
      </div>
    </Page>
  );
}
