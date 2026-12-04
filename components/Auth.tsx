"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { KeyRound, LoaderCircle, LogIn, UserPlus, WifiOff } from "lucide-react";

type Ctx = { email: string; sair: () => Promise<void> };
const AuthCtx = createContext<Ctx | null>(null);
export const useAuth = () => { const c = useContext(AuthCtx); if (!c) throw new Error("useAuth fora do AuthGate"); return c; };

const post = async (url: string, corpo: unknown) => {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, erro: j.erro as string | undefined, dados: j };
};

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const [email, setEmail] = useState<string | null | undefined>(undefined);
  const [fora, setFora] = useState(false);
  const [token, setToken] = useState<string | null>(null);

  const verificar = useCallback(async () => {
    try {
      const r = await fetch("/api/auth/eu", { cache: "no-store" });
      if (r.status === 503) { setFora(true); setEmail(null); return; }
      const j = await r.json(); setFora(false); setEmail(j.email || null);
    } catch { setFora(true); setEmail(null); }
  }, []);

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("nova-senha");
    if (t) setToken(t);
    verificar();
    const expirou = () => setEmail(null);
    window.addEventListener("fsw:sessao-expirada", expirou);
    return () => window.removeEventListener("fsw:sessao-expirada", expirou);
  }, [verificar]);

  const sair = async () => { await fetch("/api/auth/sair", { method: "POST" }); setEmail(null); };

  if (token) return <NovaSenha token={token} fim={() => { setToken(null); window.history.replaceState(null, "", "/"); verificar(); }} />;
  if (email === undefined) return <div className="loading"><LoaderCircle className="spin" /></div>;
  if (fora) return <div className="login-wrap"><div className="login"><WifiOff style={{ width: 40, height: 40 }} /><h1>Sem conexão com o servidor</h1><p className="muted">Verifique a internet e tente de novo em alguns segundos.</p><button className="btn primary" onClick={verificar}>Tentar de novo</button></div></div>;
  if (!email) return <Login entrou={verificar} />;
  return <AuthCtx.Provider value={{ email, sair }}>{children}</AuthCtx.Provider>;
}

function Login({ entrou }: { entrou: () => void }) {
  const [modo, setModo] = useState<"entrar" | "criar" | "esqueci">("entrar");
  const [email, setEmail] = useState(""), [senha, setSenha] = useState(""), [senha2, setSenha2] = useState("");
  const [msg, setMsg] = useState<{ t: "bad" | "ok" | "info"; s: string } | null>(null), [busy, setBusy] = useState(false);
  async function enviar(e: React.FormEvent) {
    e.preventDefault(); setMsg(null);
    if (modo === "esqueci") { setMsg({ t: "info", s: "Peça para outra pessoa com acesso abrir Empresa → Pessoas com acesso e clicar em “Link de nova senha” ao lado do seu e-mail. Ela te manda o link pelo WhatsApp." }); return; }
    if (modo === "criar" && senha !== senha2) { setMsg({ t: "bad", s: "As duas senhas não são iguais." }); return; }
    setBusy(true);
    const r = await post(modo === "entrar" ? "/api/auth/entrar" : "/api/auth/criar", { email: email.trim(), senha });
    setBusy(false);
    if (!r.ok) setMsg({ t: "bad", s: r.erro || "Não foi possível entrar." }); else entrou();
  }
  return <div className="login-wrap"><form className="login" onSubmit={enviar}>
    <div className="row"><div className="brand-mark">F</div><div><h1>Falcão SH · Work</h1><span className="muted">Licitações, documentos e orçamentos</span></div></div>
    {modo !== "esqueci" && <div className="tabs"><button type="button" className={modo === "entrar" ? "active" : ""} onClick={() => setModo("entrar")}>Entrar</button><button type="button" className={modo === "criar" ? "active" : ""} onClick={() => setModo("criar")}>Primeiro acesso</button></div>}
    {modo === "criar" && <p className="help">Use o e-mail que foi liberado pela empresa e escolha uma senha.</p>}
    {modo !== "esqueci" && <>
      <label className="field">E-mail<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
      <label className="field">Senha<input type="password" required minLength={6} autoComplete={modo === "criar" ? "new-password" : "current-password"} value={senha} onChange={e => setSenha(e.target.value)} /></label>
      {modo === "criar" && <label className="field">Repita a senha<input type="password" required minLength={6} autoComplete="new-password" value={senha2} onChange={e => setSenha2(e.target.value)} /></label>}
    </>}
    {msg && <div className={`notice ${msg.t}`}>{msg.s}</div>}
    {modo !== "esqueci" ? <button className="btn primary big" disabled={busy}>{busy ? <LoaderCircle className="spin" /> : modo === "entrar" ? <LogIn /> : <UserPlus />}{modo === "entrar" ? "Entrar" : "Criar minha senha"}</button>
      : <button className="btn primary big"><KeyRound /> Como recuperar a senha</button>}
    {modo === "entrar" ? <button type="button" className="btn small" onClick={() => { setModo("esqueci"); setMsg(null); }}>Esqueci minha senha</button> : modo === "esqueci" ? <button type="button" className="btn small" onClick={() => { setModo("entrar"); setMsg(null); }}>Voltar</button> : null}
  </form></div>;
}

function NovaSenha({ token, fim }: { token: string; fim: () => void }) {
  const [s, setS] = useState(""), [s2, setS2] = useState(""), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  return <div className="login-wrap"><form className="login" onSubmit={async e => {
    e.preventDefault(); setMsg("");
    if (s !== s2) { setMsg("As duas senhas não são iguais."); return; }
    setBusy(true); const r = await post("/api/auth/nova-senha", { token, senha: s }); setBusy(false);
    if (!r.ok) setMsg(r.erro || "Não foi possível trocar a senha."); else fim();
  }}>
    <h1>Criar nova senha</h1>
    <label className="field">Nova senha<input type="password" minLength={6} required autoComplete="new-password" value={s} onChange={e => setS(e.target.value)} /></label>
    <label className="field">Repita a nova senha<input type="password" minLength={6} required autoComplete="new-password" value={s2} onChange={e => setS2(e.target.value)} /></label>
    {msg && <div className="notice bad">{msg}</div>}
    <button className="btn primary big" disabled={busy}>{busy ? <LoaderCircle className="spin" /> : <KeyRound />} Salvar senha</button>
  </form></div>;
}
