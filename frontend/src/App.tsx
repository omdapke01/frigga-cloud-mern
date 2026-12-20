import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Braces, Check, FileCode2, GitBranch, LogOut, PanelLeft, PanelRight, Save, X } from "lucide-react";
import { Sidebar } from "./components/Sidebar";
import { EditorTabs } from "./components/EditorTabs";
import type { Review } from "./components/Editor";
import { Intelligence } from "./components/Intelligence";
import { api } from "./api";
import type { Project } from "./types";

const Editor = lazy(() => import("./components/Editor").then(module => ({ default: module.Editor })));

function Brand() {
  return <div className="brand"><Braces size={24}/> NinjaClaw</div>;
}

function Login({ onLogin }: { onLogin: () => void }) {
  const [register, setRegister] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return <main className="gate">
    <form onSubmit={async event => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(event.currentTarget));
      setBusy(true);
      try {
        const result = await api<{ token: string }>("/auth/" + (register ? "register" : "login"), "POST", data);
        sessionStorage.setItem("jwt", result.token);
        onLogin();
      } catch (err) { setError((err as Error).message); }
      finally { setBusy(false); }
    }}>
      <Brand/>
      <h1>{register ? "Create your account" : "Welcome back"}</h1>
      <p>Write code, trace imports and review AI edits in one workspace.</p>
      <label>Email<input name="email" type="email" autoComplete="email" placeholder="you@example.com" required/></label>
      <label>Password<input name="password" type="password" placeholder="At least 8 characters" required minLength={8}
        autoComplete={register ? "new-password" : "current-password"}/></label>
      {error && <p role="alert" className="notice">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? "Please wait…" : register ? "Create account" : "Sign in"}</button>
      <button className="switch" type="button" onClick={() => { setRegister(!register); setError(""); }}>
        {register ? "Already have an account? Sign in" : "Create a new account"}</button>
    </form>
  </main>;
}

export default function App() {
  const [signedIn, setSignedIn] = useState(Boolean(sessionStorage.getItem("jwt")));
  function logout() {
    sessionStorage.removeItem("jwt");
    setSignedIn(false);
  }
  return signedIn ? <Workspace logout={logout}/> : <Login onLogin={() => setSignedIn(true)}/>;
}

type Dialog = { title: string; initial?: string; danger?: boolean; submit: (value: string) => Promise<void> };

function Workspace({ logout }: { logout: () => void }) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [id, setId] = useState("");
  const [path, setPath] = useState("");
  const [tabs, setTabs] = useState<string[]>([]);
  const [draft, setDraft] = useState<string>();
  const [review, setReview] = useState<Review>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [left, setLeft] = useState(window.innerWidth >= 1000);
  const [right, setRight] = useState(window.innerWidth >= 760);
  const [dialog, setDialog] = useState<Dialog>();
  const modal = useRef<HTMLDialogElement>(null);
  const project = projects.find(p => p.id === id);
  const file = project?.entries.find(f => f.path === path && f.type === "file");
  const saved = file?.content ?? "";
  const value = draft ?? saved;
  const dirty = saved !== value;
  const canLeave = () => !busy && (!(dirty || review) || confirm("Discard unsaved changes or the pending review?"));

  function select(p?: Project, preferred?: string) {
    const next = p?.entries.find(f => f.path === preferred && f.type === "file")?.path ||
      p?.entries.find(f => f.type === "file")?.path || "";
    setId(p?.id || "");
    setPath(next);
    setTabs(next ? [next] : []);
    setDraft(undefined);
    setReview(undefined);
    setError("");
  }
  function open(next: string) {
    if (next === path || !canLeave()) return;
    setPath(next);
    setDraft(undefined);
    setReview(undefined);
    setError("");
    if (next && !tabs.includes(next)) setTabs([...tabs, next]);
    if (window.innerWidth < 760) { setLeft(false); setRight(false); }
  }
  function close(target: string) {
    const remaining = tabs.filter(t => t !== target);
    if (target === path) {
      if (!canLeave()) return;
      setDraft(undefined);
      setReview(undefined);
      setPath(remaining.at(-1) || "");
    }
    setTabs(remaining);
  }

  useEffect(() => {
    let live = true;
    api<Project[]>("/projects").then(all => {
      if (live) { setProjects(all); select(all[0]); }
    }).catch(err => {
      if (!live) return;
      if (err.message === "Please sign in again.") logout();
      else setError(err.message);
    }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    const expired = () => setError("Session expired. Copy unsaved code before signing out.");
    const unload = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (dirty && !busy && !dialog && !review) void save(value);
      }
    };
    window.addEventListener("expired", expired);
    window.addEventListener("beforeunload", unload);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("expired", expired);
      window.removeEventListener("beforeunload", unload);
      window.removeEventListener("keydown", key, true);
    };
  });
  useEffect(() => { if (dialog) modal.current?.showModal(); }, [dialog]);

  async function perform(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try { await fn(); setDialog(undefined); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  function ask(action: Dialog) {
    if (busy) return;
    if (dirty || review) { setError("Finish your review or save changes before managing files."); return; }
    setError("");
    setDialog(action);
  }
  async function create(name: string, sample = false) {
    const next = await api<Project>("/projects", "POST", { name, sample });
    setProjects([next, ...projects]);
    select(next);
  }
  async function edit(operation: object, preferred = path) {
    if (!project) return;
    const next = await api<Project>("/projects/" + id, "PATCH", { revision: project.revision, ...operation });
    setProjects(projects.map(p => p.id === id ? next : p));
    if (preferred !== path || !next.entries.some(f => f.path === path)) select(next, preferred);
    else {
      setTabs(tabs.filter(t => next.entries.some(f => f.path === t)));
      setDraft(undefined);
      setReview(undefined);
    }
  }
  const save = (content: string) => perform(() => edit({ action: "save", path, content }));
  const add = (type: "file" | "folder") => ask({ title: "New " + type, initial: "",
    submit: name => edit({ action: "create", path: name, type }, type === "file" ? name : path) });

  return <main className="workspace">
    <header>
      <Brand/>
      <button title="Toggle explorer" onClick={() => { setLeft(!left); if (innerWidth < 760) setRight(false); }}><PanelLeft size={17}/></button>
      <span className="title">{project?.name}</span>
      <button title="Toggle intelligence" onClick={() => { setRight(!right); if (innerWidth < 760) setLeft(false); }}><PanelRight size={17}/></button>
      <button onClick={() => canLeave() && logout()} title="Sign out"><LogOut size={16}/></button>
    </header>
    {error && !dialog && <button className="notice" role="alert" onClick={() => setError("")}>{error} ×</button>}
    <div className="panes">
      {left && <div className="explorer"><Sidebar projects={projects} activeProject={project || null} files={project?.entries || []}
        activeFile={path} onChooseProject={p => { if (canLeave()) select(p); }} onChooseFile={open}
        onCreateProject={() => ask({ title: "New project", initial: "", submit: name => create(name) })}
        onCreateFile={() => add("file")} onCreateFolder={() => add("folder")}
        onRenameEntry={target => ask({ title: "Rename or move", initial: target,
          submit: name => edit({ action: "rename", path: target, newPath: name },
            path === target || path.startsWith(target + "/") ? name + path.slice(target.length) : path) })}
        onDeleteEntry={target => ask({ title: "Delete " + target + " and its contents?", danger: true,
          submit: () => edit({ action: "delete", path: target }) })}
        onDeleteProject={target => ask({ title: "Delete project and all its files?", danger: true, submit: async () => {
          const victim = projects.find(p => p.id === target)!;
          await api("/projects/" + target, "DELETE", { revision: victim.revision });
          const rest = projects.filter(p => p.id !== target);
          setProjects(rest);
          if (id === target) select(rest[0]);
        } })}/></div>}
      <section className="work">
        <EditorTabs openFiles={tabs} activeFile={path} onTabSelect={open} onTabClose={close}/>
        {file && project ? <>
          <div className="toolbar">
            <span>{dirty ? "● " : ""}{path}</span>
            {review ? <>
              <small>+{review.stats.added} −{review.stats.removed}</small>
              <button onClick={() => setReview(undefined)} disabled={busy}><X size={14}/>Reject</button>
              <button className="primary" onClick={() => save(review.patchedContent)} disabled={busy}><Check size={14}/>Accept & save</button>
            </> : <button disabled={busy || !dirty} onClick={() => save(value)}><Save size={14}/>{busy ? "Saving…" : dirty ? "Save" : "Saved"}</button>}
          </div>
          <div className="editor">
            <Suspense fallback={<p className="p-4">Opening editor…</p>}>
              <Editor key={id + ":" + path} path={path} value={value} review={review} busy={busy} onEdit={setDraft}/>
            </Suspense>
          </div>
        </> : <div className="empty">
          <GitBranch size={40}/>
          <h1>{loading ? "Loading…" : project ? "Open a file" : "Start a workspace"}</h1>
          {!loading && (project ? <button className="primary" onClick={() => add("file")}>New file</button> : <>
            <p>Explore how a checkout function uses two other files, or start with a blank project.</p>
            <button className="primary" disabled={busy} onClick={() => perform(() => create("Checkout example", true))}>Open sample project</button>
            <button className="chip" onClick={() => ask({ title: "New project", initial: "", submit: name => create(name) })}>New project</button>
          </>)}
        </div>}
      </section>
      {file && project && <div className={right ? "right" : "hidden"}>
        <Intelligence key={id + ":" + path} project={project} path={path} content={saved} dirty={dirty}
          reviewing={!!review} onOpen={open} onReview={setReview}/>
      </div>}
    </div>
    <footer><FileCode2 size={14}/>{file ? path : "NinjaClaw"}<span>{project && "Revision " + project.revision}</span></footer>
    {dialog && <dialog ref={modal} onCancel={e => { e.preventDefault(); if (!busy) setDialog(undefined); }}>
      <form onSubmit={e => {
        e.preventDefault();
        const name = String(new FormData(e.currentTarget).get("name") || "").trim();
        void perform(() => dialog.submit(name));
      }}>
        <h2>{dialog.title}</h2>
        {!dialog.danger && <input name="name" autoFocus required defaultValue={dialog.initial} aria-label="Name"
          placeholder={dialog.title.includes("project") ? "Project name" : "Path, e.g. src/cart.js"}/>}
        {error && <p className="notice">{error}</p>}
        <div className="row">
          <button type="button" disabled={busy} onClick={() => { setError(""); setDialog(undefined); }}>Cancel</button>
          <button className={dialog.danger ? "danger" : "primary"} disabled={busy}>{dialog.danger ? "Delete" : "Confirm"}</button>
        </div>
      </form>
    </dialog>}
  </main>;
}
