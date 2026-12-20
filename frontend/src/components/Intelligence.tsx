import { useEffect, useState } from "react";
import { ArrowUp, ChevronRight, Dna, FileCode2, GitBranch, Sparkles } from "lucide-react";
import { api } from "../api";
import { parseAiDiffResponse } from "../lib/diffParser";
import type { Analysis, Project } from "../types";
import type { Review } from "./Editor";

type Props = {
  project: Project; path: string; dirty: boolean; content: string; reviewing: boolean;
  onOpen: (path: string) => void; onReview: (change: Review) => void;
};

type Turn = { question: string; reply: string; revision: number };

export function Intelligence({ project, path, dirty, content, reviewing, onOpen, onReview }: Props) {
  const [tab, setTab] = useState<"context" | "chat">("context");
  const [analysis, setAnalysis] = useState<Analysis>();
  const [problem, setProblem] = useState("");
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const route = "/projects/" + project.id;
  const revision = project.revision;

  useEffect(() => {
    let ignore = false;
    setAnalysis(undefined);
    setProblem("");
    api<Analysis>(route + "/context", "POST", { path, revision })
      .then(data => { if (!ignore) setAnalysis(data); })
      .catch(err => { if (!ignore) setProblem(err.message); });
    return () => { ignore = true; };
  }, [route, path, revision]);

  const disabled = dirty || reviewing || !analysis || sending;
  async function send() {
    if (disabled || !question.trim()) return;
    setError("");
    setSending(true);
    try {
      const { reply } = await api<{ reply: string }>(route + "/chat", "POST", { path, revision, message: question });
      setTurns(old => [{ question, reply, revision }, ...old]);
      setQuestion("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }
  const style = analysis?.conventions;
  const related = analysis?.dependencies || [];
  const deps = related.filter(d => d.hop === 1).flatMap(parent =>
    [parent, ...related.filter(child => child.hop === 2 && child.via === parent.filePath)]);
  return <aside className="insights">
    <nav>
      <button className={tab === "context" ? "selected" : ""} onClick={() => setTab("context")}><GitBranch size={15}/>Context Preview</button>
      <button className={tab === "chat" ? "selected" : ""} onClick={() => setTab("chat")}><Sparkles size={15}/>AI Chat</button>
    </nav>
    {dirty && <p className="notice">Unsaved changes. Save to refresh context and chat.</p>}
    {problem && <p className="notice">{problem}</p>}
    {tab === "context" ? <div className="scroll">
      {!analysis && !problem && <p>Reading saved imports…</p>}
      {analysis && <>
        <div className="row"><h3>Dependency graph</h3><small>{deps.length} related</small></div>
        <div className="tree">
          <div className="source"><FileCode2 size={17}/><b>{path}</b><small>Active</small></div>
          {deps.map(d => <button className={"dep hop" + d.hop} key={d.filePath} onClick={() => onOpen(d.filePath)}>
            <div className="row"><strong>{d.filePath}</strong><ChevronRight size={15}/></div>
            <span>{d.hop === 1 ? "Direct import" : "Via " + d.via}</span>
            <code>{d.signaturesSummary}</code>
          </button>)}
        </div>
        {!deps.length && <p>No relative imports resolved. Try a JavaScript or TypeScript file with local imports.</p>}
        <p>Chat includes the saved file and signatures from up to two levels of relative imports.</p>
        {style && <section className="dna">
          <h3><Dna size={16}/>Style DNA</h3>
          <dl>{[["Structure", style.oopAndPatterns.primaryParadigm], ["Guards", style.edgeCasesAndGuards.guardClauseStyle],
            ["Errors", style.errorHandling.strategy]].map(([label, value]) =>
            <div key={label}><dt>{label}</dt><dd>{value.replaceAll("_", " ")}</dd></div>)}</dl>
          {Boolean(analysis.examples.length) && <p>Possible style examples from {analysis.examples.join(", ")}</p>}
        </section>}
      </>}
    </div> : <>
      <div className="scroll">
        <h3>Ask about {path}</h3>
        <p>Each question sends this saved file, dependency signatures and selected style examples to Gemini. Don’t include secrets.</p>
        {["Explain this file", "Suggest a fix as a diff"].map(q =>
          <button className="chip" key={q} onClick={() => setQuestion(q)}>{q}</button>)}
        {turns.map((turn, index) => {
          const diff = parseAiDiffResponse(content, turn.reply);
          return <article key={turns.length - index}><strong>{turn.question}</strong>
            {diff.ok && <button className="primary" disabled={disabled || revision !== turn.revision}
              onClick={() => onReview(diff)}>Review diff</button>}
            {!diff.ok && turn.reply.includes("<<<<<<< SEARCH") && <p className="notice">{diff.error}</p>}
            <pre>{turn.reply}</pre></article>;
        })}
      </div>
      <form className="composer" onSubmit={event => { event.preventDefault(); void send(); }}>
        {error && <p className="notice">{error}</p>}
        <textarea placeholder="Ask about your code…" value={question} disabled={sending} maxLength={3000}
          onChange={e => setQuestion(e.target.value)} />
        <button className="primary" disabled={disabled || !question.trim()}>{sending ? "Thinking…" : "Send"} <ArrowUp size={14}/></button>
      </form>
    </>}
  </aside>;
}
