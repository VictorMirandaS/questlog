import { useState, useEffect, useRef } from "react";

const DIFFICULTIES = {
  easy: { label: "Fácil", xp: 50, color: "#4ade80", bg: "rgba(74,222,128,0.12)", icon: "⚡" },
  medium: { label: "Médio", xp: 120, color: "#facc15", bg: "rgba(250,204,21,0.12)", icon: "🔥" },
  hard: { label: "Difícil", xp: 250, color: "#f87171", bg: "rgba(248,113,113,0.12)", icon: "💀" },
};

const RANKS = [
  { name: "Recruta", min: 0, max: 499, icon: "🪨", color: "#9ca3af" },
  { name: "Aprendiz", min: 500, max: 1499, icon: "🥉", color: "#cd7f32" },
  { name: "Guerreiro", min: 1500, max: 3499, icon: "⚔️", color: "#6b7280" },
  { name: "Cavaleiro", min: 3500, max: 6999, icon: "🛡️", color: "#60a5fa" },
  { name: "Mestre", min: 7000, max: 12999, icon: "🔮", color: "#a78bfa" },
  { name: "Grão-Mestre", min: 13000, max: 24999, icon: "👑", color: "#facc15" },
  { name: "Lendário", min: 25000, max: Infinity, icon: "🌟", color: "#f97316" },
];

function getRank(xp) {
  return RANKS.find(r => xp >= r.min && xp <= r.max) || RANKS[0];
}

function getNextRank(xp) {
  const idx = RANKS.findIndex(r => xp >= r.min && xp <= r.max);
  return RANKS[idx + 1] || null;
}

function getLevelProgress(xp) {
  const rank = getRank(xp);
  const next = getNextRank(xp);
  if (!next) return 100;
  const range = next.min - rank.min;
  const progress = xp - rank.min;
  return Math.min(100, Math.floor((progress / range) * 100));
}

const TODAY = () => new Date().toISOString().split("T")[0];

const defaultProfile = {
  totalXP: 0,
  history: [],
  lastProcessed: null,
};

function loadProfile() {
  try {
    const raw = localStorage.getItem("ql_profile");
    return raw ? { ...defaultProfile, ...JSON.parse(raw) } : { ...defaultProfile };
  } catch { return { ...defaultProfile }; }
}

function saveProfile(p) {
  localStorage.setItem("ql_profile", JSON.stringify(p));
}

function loadTasks() {
  try {
    const raw = localStorage.getItem("ql_tasks_" + TODAY());
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

function saveTasks(tasks) {
  localStorage.setItem("ql_tasks_" + TODAY(), JSON.stringify(tasks));
}

function uid() { return Math.random().toString(36).slice(2, 9); }

// Sparkline chart component
function Sparkline({ data, color = "#C9A84C", height = 60 }) {
  if (!data || data.length < 2) return (
    <div style={{ height, display: "flex", alignItems: "center", justifyContent: "center", color: "#555", fontSize: 13 }}>
      Sem dados suficientes ainda
    </div>
  );
  const max = Math.max(...data.map(d => d.xp), 1);
  const min = 0;
  const w = 400, h = height;
  const pts = data.map((d, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = h - ((d.xp - min) / (max - min)) * (h - 10) - 5;
    return `${x},${y}`;
  }).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: "100%", height }} preserveAspectRatio="none">
      <defs>
        <linearGradient id="sg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.3" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polyline fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" points={pts} />
      {data.map((d, i) => {
        const x = (i / (data.length - 1)) * w;
        const y = h - ((d.xp - min) / (max - min)) * (h - 10) - 5;
        return <circle key={i} cx={x} cy={y} r="4" fill={color} opacity="0.9" />;
      })}
    </svg>
  );
}

export default function App() {
  const [profile, setProfile] = useState(loadProfile);
  const [tasks, setTasks] = useState(loadTasks);
  const [tab, setTab] = useState("today");
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ title: "", desc: "", diff: "medium" });
  const [toast, setToast] = useState(null);
  const [timeLeft, setTimeLeft] = useState("");
  const [xpAnim, setXpAnim] = useState(null);
  const toastRef = useRef();

  // Countdown to 23:59
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const end = new Date();
      end.setHours(23, 59, 0, 0);
      const diff = end - now;
      if (diff <= 0) { setTimeLeft("Processando..."); return; }
      const h = Math.floor(diff / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      setTimeLeft(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  // Auto-process at 23:59
  useEffect(() => {
    const check = setInterval(() => {
      const now = new Date();
      if (now.getHours() === 23 && now.getMinutes() === 59 && now.getSeconds() === 0) {
        processDay();
      }
    }, 1000);
    return () => clearInterval(check);
  }, [tasks, profile]);

  function showToast(msg, type = "info") {
    setToast({ msg, type });
    clearTimeout(toastRef.current);
    toastRef.current = setTimeout(() => setToast(null), 3500);
  }

  function persistProfile(p) {
    setProfile(p);
    saveProfile(p);
  }

  function persistTasks(t) {
    setTasks(t);
    saveTasks(t);
  }

  function addTask() {
    if (!form.title.trim()) { showToast("Digite um título para a missão!", "error"); return; }
    const task = { id: uid(), title: form.title.trim(), desc: form.desc.trim(), diff: form.diff, done: false, createdAt: Date.now() };
    const next = [...tasks, task];
    persistTasks(next);
    setForm({ title: "", desc: "", diff: "medium" });
    setShowAdd(false);
    showToast(`Missão adicionada! +${DIFFICULTIES[form.diff].xp} XP potencial`, "success");
  }

  function toggleTask(id) {
    const next = tasks.map(t => t.id === id ? { ...t, done: !t.done } : t);
    persistTasks(next);
  }

  function deleteTask(id) {
    persistTasks(tasks.filter(t => t.id !== id));
  }

  function processDay(manual = false) {
    const today = TODAY();
    if (profile.lastProcessed === today && !manual) return;
    let gained = 0, lost = 0;
    tasks.forEach(t => {
      const xp = DIFFICULTIES[t.diff].xp;
      if (t.done) gained += xp;
      else lost += Math.floor(xp * 0.5);
    });
    const delta = gained - lost;
    const newXP = Math.max(0, profile.totalXP + delta);
    const newHistory = [...(profile.history || []), { date: today, xp: newXP, gained, lost, tasks: tasks.length, done: tasks.filter(t => t.done).length }];
    const np = { ...profile, totalXP: newXP, history: newHistory, lastProcessed: today };
    persistProfile(np);
    setXpAnim(delta);
    setTimeout(() => setXpAnim(null), 3000);
    showToast(delta >= 0 ? `+${gained} XP ganho! -${lost} XP perdido. Saldo: ${delta >= 0 ? "+" : ""}${delta}` : `Dia difícil. Saldo: ${delta} XP`, delta >= 0 ? "success" : "error");
  }

  const rank = getRank(profile.totalXP);
  const nextRank = getNextRank(profile.totalXP);
  const progress = getLevelProgress(profile.totalXP);
  const todayXPPotential = tasks.reduce((s, t) => s + DIFFICULTIES[t.diff].xp, 0);
  const todayXPDone = tasks.filter(t => t.done).reduce((s, t) => s + DIFFICULTIES[t.diff].xp, 0);
  const recentHistory = (profile.history || []).slice(-10);

  const s = {
    app: { minHeight: "100vh", background: "#0A0A0A", color: "#F5F5F5", fontFamily: "'Inter', sans-serif", overflowX: "hidden" },
    header: { background: "linear-gradient(135deg, #111 0%, #1a1a1a 100%)", borderBottom: "1px solid rgba(201,168,76,0.2)", padding: "0 24px", position: "sticky", top: 0, zIndex: 100, backdropFilter: "blur(20px)" },
    headerInner: { maxWidth: 900, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", height: 64 },
    logo: { fontFamily: "Georgia, serif", fontSize: 22, fontWeight: 900, letterSpacing: 2, color: "#fff" },
    logoSpan: { color: "#C9A84C" },
    main: { maxWidth: 900, margin: "0 auto", padding: "24px 16px" },
    card: { background: "#111", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 12, padding: 24, marginBottom: 20 },
    rankBadge: { display: "inline-flex", alignItems: "center", gap: 8, background: "rgba(201,168,76,0.1)", border: "1px solid rgba(201,168,76,0.3)", borderRadius: 20, padding: "6px 14px", fontSize: 13, color: "#C9A84C", fontWeight: 600 },
    xpBig: { fontFamily: "Georgia, serif", fontSize: 48, fontWeight: 900, color: "#C9A84C", lineHeight: 1 },
    progressBar: { height: 8, background: "#222", borderRadius: 4, overflow: "hidden", marginTop: 10 },
    progressFill: (pct, color) => ({ height: "100%", width: `${pct}%`, background: `linear-gradient(90deg, ${color}, ${color}99)`, borderRadius: 4, transition: "width 1s ease" }),
    tabs: { display: "flex", gap: 4, background: "#111", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 10, padding: 4, marginBottom: 20 },
    tab: (active) => ({ flex: 1, padding: "10px 0", border: "none", borderRadius: 7, background: active ? "#C9A84C" : "transparent", color: active ? "#0A0A0A" : "#888", fontWeight: 600, fontSize: 13, cursor: "pointer", transition: "all 0.2s", letterSpacing: 0.5 }),
    taskCard: (done, color) => ({ background: done ? "rgba(255,255,255,0.02)" : "#161616", border: `1px solid ${done ? "rgba(255,255,255,0.05)" : color + "33"}`, borderRadius: 10, padding: "16px 18px", marginBottom: 10, display: "flex", alignItems: "flex-start", gap: 14, transition: "all 0.2s", opacity: done ? 0.6 : 1 }),
    checkbox: (done, color) => ({ width: 22, height: 22, borderRadius: 6, border: `2px solid ${done ? color : "#444"}`, background: done ? color : "transparent", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0, marginTop: 2, transition: "all 0.2s" }),
    diffBadge: (diff) => ({ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 8px", borderRadius: 10, background: DIFFICULTIES[diff].bg, color: DIFFICULTIES[diff].color, fontSize: 11, fontWeight: 700, letterSpacing: 0.5 }),
    input: { width: "100%", background: "#0A0A0A", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, color: "#F5F5F5", padding: "12px 14px", fontSize: 14, fontFamily: "Inter, sans-serif", outline: "none", boxSizing: "border-box" },
    btn: (variant) => ({
      padding: variant === "sm" ? "7px 16px" : "13px 28px",
      background: variant === "ghost" ? "transparent" : variant === "danger" ? "rgba(248,113,113,0.15)" : "#C9A84C",
      border: variant === "ghost" ? "1px solid rgba(255,255,255,0.1)" : variant === "danger" ? "1px solid rgba(248,113,113,0.3)" : "none",
      color: variant === "ghost" ? "#888" : variant === "danger" ? "#f87171" : "#0A0A0A",
      borderRadius: 8, fontWeight: 700, fontSize: variant === "sm" ? 12 : 14, cursor: "pointer", fontFamily: "Inter, sans-serif", transition: "all 0.2s", letterSpacing: 0.5
    }),
    statGrid: { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 20 },
    statCard: (color) => ({ background: "#111", border: `1px solid ${color}22`, borderRadius: 10, padding: "16px", textAlign: "center" }),
    toast: (type) => ({ position: "fixed", bottom: 24, left: "50%", transform: "translateX(-50%)", background: type === "success" ? "#1a2e1a" : type === "error" ? "#2e1a1a" : "#1a1a2e", border: `1px solid ${type === "success" ? "#4ade80" : type === "error" ? "#f87171" : "#60a5fa"}44`, color: type === "success" ? "#4ade80" : type === "error" ? "#f87171" : "#93c5fd", padding: "12px 24px", borderRadius: 10, fontSize: 14, fontWeight: 600, zIndex: 999, whiteSpace: "nowrap", maxWidth: "90vw", textAlign: "center" }),
  };

  return (
    <div style={s.app}>
      {/* HEADER */}
      <div style={s.header}>
        <div style={s.headerInner}>
          <div style={s.logo}>QUEST<span style={s.logoSpan}>LOG</span></div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ fontSize: 12, color: "#555", letterSpacing: 1 }}>ENCERRA EM</div>
            <div style={{ fontFamily: "monospace", fontSize: 16, color: "#C9A84C", fontWeight: 700 }}>{timeLeft}</div>
          </div>
        </div>
      </div>

      <div style={s.main}>
        {/* XP ANIM */}
        {xpAnim !== null && (
          <div style={{ position: "fixed", top: "30%", left: "50%", transform: "translateX(-50%)", fontFamily: "Georgia, serif", fontSize: 52, fontWeight: 900, color: xpAnim >= 0 ? "#4ade80" : "#f87171", zIndex: 998, pointerEvents: "none", animation: "fadeUp 3s ease forwards", textShadow: "0 0 30px currentColor" }}>
            {xpAnim >= 0 ? "+" : ""}{xpAnim} XP
          </div>
        )}

        {/* PROFILE CARD */}
        <div style={{ ...s.card, background: "linear-gradient(135deg, #111 0%, #161410 100%)", border: "1px solid rgba(201,168,76,0.2)" }}>
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
            <div>
              <div style={{ ...s.rankBadge, marginBottom: 12 }}>
                <span>{rank.icon}</span>
                <span>{rank.name}</span>
              </div>
              <div style={{ display: "flex", alignItems: "flex-end", gap: 12 }}>
                <div style={s.xpBig}>{profile.totalXP.toLocaleString()}</div>
                <div style={{ fontSize: 14, color: "#666", paddingBottom: 8 }}>XP total</div>
              </div>
              {nextRank && (
                <div style={{ marginTop: 12, minWidth: 260 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#666", marginBottom: 6 }}>
                    <span>Próximo: {nextRank.icon} {nextRank.name}</span>
                    <span style={{ color: "#C9A84C" }}>{progress}%</span>
                  </div>
                  <div style={s.progressBar}>
                    <div style={s.progressFill(progress, rank.color || "#C9A84C")} />
                  </div>
                  <div style={{ fontSize: 11, color: "#555", marginTop: 5 }}>
                    {(nextRank.min - profile.totalXP).toLocaleString()} XP para o próximo rank
                  </div>
                </div>
              )}
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: 11, color: "#555", letterSpacing: 2, textTransform: "uppercase", marginBottom: 8 }}>Hoje</div>
              <div style={{ fontSize: 28, fontFamily: "Georgia, serif", fontWeight: 700, color: "#facc15" }}>{todayXPDone}<span style={{ fontSize: 14, color: "#555" }}>/{todayXPPotential} XP</span></div>
              <div style={{ fontSize: 12, color: "#555", marginTop: 4 }}>{tasks.filter(t => t.done).length}/{tasks.length} missões</div>
              {profile.lastProcessed !== TODAY() && (
                <button style={{ ...s.btn("sm"), marginTop: 12, background: "rgba(201,168,76,0.15)", color: "#C9A84C", border: "1px solid rgba(201,168,76,0.3)" }} onClick={() => processDay(true)}>
                  ⚡ Processar Agora
                </button>
              )}
              {profile.lastProcessed === TODAY() && (
                <div style={{ fontSize: 11, color: "#4ade80", marginTop: 12 }}>✓ Dia processado</div>
              )}
            </div>
          </div>
        </div>

        {/* STATS */}
        <div style={s.statGrid}>
          <div style={s.statCard("#4ade80")}>
            <div style={{ fontSize: 24, marginBottom: 4 }}>🎯</div>
            <div style={{ fontSize: 22, fontWeight: 700, color: "#4ade80" }}>{tasks.filter(t => t.done).length}</div>
            <div style={{ fontSize: 11, color: "#555", letterSpacing: 1 }}>CONCLUÍDAS</div>
          </div>
          <div style={s.statCard("#facc15")}>
            <div style={{ fontSize: 24, marginBottom: 4 }}>⏳</div>
            <div style={{ fontSize: 22, fontWeight: 700, color: "#facc15" }}>{tasks.filter(t => !t.done).length}</div>
            <div style={{ fontSize: 11, color: "#555", letterSpacing: 1 }}>PENDENTES</div>
          </div>
          <div style={s.statCard("#a78bfa")}>
            <div style={{ fontSize: 24, marginBottom: 4 }}>📅</div>
            <div style={{ fontSize: 22, fontWeight: 700, color: "#a78bfa" }}>{(profile.history || []).length}</div>
            <div style={{ fontSize: 11, color: "#555", letterSpacing: 1 }}>DIAS ATIVOS</div>
          </div>
        </div>

        {/* TABS */}
        <div style={s.tabs}>
          {[["today", "⚔️ Missões de Hoje"], ["history", "📊 Progresso"], ["ranks", "🏆 Ranks"]].map(([k, label]) => (
            <button key={k} style={s.tab(tab === k)} onClick={() => setTab(k)}>{label}</button>
          ))}
        </div>

        {/* TAB: TODAY */}
        {tab === "today" && (
          <div>
            {/* ADD TASK */}
            {!showAdd ? (
              <button style={{ ...s.btn(), width: "100%", marginBottom: 20, borderRadius: 10 }} onClick={() => setShowAdd(true)}>
                + Nova Missão
              </button>
            ) : (
              <div style={{ ...s.card, border: "1px solid rgba(201,168,76,0.3)", marginBottom: 20 }}>
                <div style={{ fontSize: 13, color: "#C9A84C", fontWeight: 700, letterSpacing: 1, marginBottom: 16 }}>NOVA MISSÃO</div>
                <input style={{ ...s.input, marginBottom: 10 }} placeholder="Título da missão..." value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} onKeyDown={e => e.key === "Enter" && addTask()} autoFocus />
                <textarea style={{ ...s.input, minHeight: 70, resize: "vertical", marginBottom: 14 }} placeholder="Descrição (opcional)..." value={form.desc} onChange={e => setForm(f => ({ ...f, desc: e.target.value }))} />
                <div style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 12, color: "#666", marginBottom: 10, letterSpacing: 1 }}>DIFICULDADE</div>
                  <div style={{ display: "flex", gap: 8 }}>
                    {Object.entries(DIFFICULTIES).map(([k, d]) => (
                      <button key={k} style={{ flex: 1, padding: "10px 0", border: `2px solid ${form.diff === k ? d.color : "rgba(255,255,255,0.08)"}`, borderRadius: 8, background: form.diff === k ? d.bg : "transparent", color: form.diff === k ? d.color : "#666", fontWeight: 700, fontSize: 12, cursor: "pointer", transition: "all 0.2s" }} onClick={() => setForm(f => ({ ...f, diff: k }))}>
                        {d.icon} {d.label}<br />
                        <span style={{ fontSize: 10, opacity: 0.8 }}>{d.xp} XP</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 10 }}>
                  <button style={s.btn()} onClick={addTask}>Adicionar Missão</button>
                  <button style={s.btn("ghost")} onClick={() => { setShowAdd(false); setForm({ title: "", desc: "", diff: "medium" }); }}>Cancelar</button>
                </div>
              </div>
            )}

            {/* TASK LIST */}
            {tasks.length === 0 ? (
              <div style={{ textAlign: "center", padding: "60px 20px", color: "#333" }}>
                <div style={{ fontSize: 48, marginBottom: 16 }}>⚔️</div>
                <div style={{ fontSize: 16, fontWeight: 600 }}>Nenhuma missão hoje</div>
                <div style={{ fontSize: 13, marginTop: 8 }}>Adicione sua primeira missão do dia</div>
              </div>
            ) : (
              tasks.map(task => {
                const d = DIFFICULTIES[task.diff];
                return (
                  <div key={task.id} style={s.taskCard(task.done, d.color)}>
                    <div style={s.checkbox(task.done, d.color)} onClick={() => toggleTask(task.id)}>
                      {task.done && <span style={{ color: "#0A0A0A", fontSize: 13, fontWeight: 900 }}>✓</span>}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: task.desc ? 6 : 0 }}>
                        <span style={{ fontWeight: 600, fontSize: 15, textDecoration: task.done ? "line-through" : "none", color: task.done ? "#555" : "#F5F5F5" }}>{task.title}</span>
                        <span style={s.diffBadge(task.diff)}>{d.icon} {d.label}</span>
                        <span style={{ fontSize: 12, color: d.color, fontWeight: 700, marginLeft: "auto" }}>+{d.xp} XP</span>
                      </div>
                      {task.desc && <div style={{ fontSize: 13, color: "#666", lineHeight: 1.5 }}>{task.desc}</div>}
                      {!task.done && (
                        <div style={{ fontSize: 11, color: "#555", marginTop: 6 }}>
                          ⚠️ Se não completar: -{Math.floor(d.xp * 0.5)} XP
                        </div>
                      )}
                    </div>
                    <button style={{ background: "transparent", border: "none", color: "#444", cursor: "pointer", fontSize: 16, padding: "0 4px", flexShrink: 0 }} onClick={() => deleteTask(task.id)}>✕</button>
                  </div>
                );
              })
            )}

            {tasks.length > 0 && (
              <div style={{ ...s.card, marginTop: 10, background: "#0d0d0d" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 12, color: "#555", marginBottom: 4 }}>RESUMO DO DIA</div>
                    <div style={{ fontSize: 13, color: "#888" }}>
                      <span style={{ color: "#4ade80" }}>+{todayXPDone} XP</span> garantido
                      {tasks.filter(t => !t.done).length > 0 && (
                        <span style={{ color: "#f87171" }}> · -{tasks.filter(t => !t.done).reduce((s, t) => s + Math.floor(DIFFICULTIES[t.diff].xp * 0.5), 0)} XP em risco</span>
                      )}
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ height: 6, width: 160, background: "#222", borderRadius: 3, overflow: "hidden" }}>
                      <div style={{ height: "100%", width: `${tasks.length ? (tasks.filter(t => t.done).length / tasks.length) * 100 : 0}%`, background: "#4ade80", borderRadius: 3, transition: "width 0.5s" }} />
                    </div>
                    <div style={{ fontSize: 11, color: "#555", marginTop: 4 }}>{tasks.length ? Math.round((tasks.filter(t => t.done).length / tasks.length) * 100) : 0}% completo</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB: HISTORY */}
        {tab === "history" && (
          <div>
            <div style={s.card}>
              <div style={{ fontSize: 13, color: "#C9A84C", fontWeight: 700, letterSpacing: 1, marginBottom: 20 }}>XP AO LONGO DO TEMPO</div>
              <Sparkline data={recentHistory} color="#C9A84C" height={80} />
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8 }}>
                {recentHistory.slice(-6).map((h, i) => (
                  <div key={i} style={{ fontSize: 10, color: "#555", textAlign: "center" }}>
                    {h.date.slice(5)}
                  </div>
                ))}
              </div>
            </div>

            {recentHistory.length === 0 ? (
              <div style={{ textAlign: "center", padding: "40px", color: "#333" }}>
                <div style={{ fontSize: 40, marginBottom: 12 }}>📊</div>
                <div>Nenhum histórico ainda. Complete um dia primeiro!</div>
              </div>
            ) : (
              [...recentHistory].reverse().map((h, i) => (
                <div key={i} style={{ ...s.card, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
                  <div>
                    <div style={{ fontWeight: 600, marginBottom: 4 }}>{h.date}</div>
                    <div style={{ fontSize: 12, color: "#666" }}>{h.done}/{h.tasks} missões completadas</div>
                  </div>
                  <div style={{ display: "flex", gap: 20, alignItems: "center" }}>
                    <div style={{ textAlign: "center" }}>
                      <div style={{ fontSize: 14, fontWeight: 700, color: "#4ade80" }}>+{h.gained}</div>
                      <div style={{ fontSize: 10, color: "#555" }}>ganho</div>
                    </div>
                    <div style={{ textAlign: "center" }}>
                      <div style={{ fontSize: 14, fontWeight: 700, color: "#f87171" }}>-{h.lost}</div>
                      <div style={{ fontSize: 10, color: "#555" }}>perdido</div>
                    </div>
                    <div style={{ textAlign: "center" }}>
                      <div style={{ fontSize: 18, fontWeight: 900, color: "#C9A84C", fontFamily: "Georgia, serif" }}>{h.xp.toLocaleString()}</div>
                      <div style={{ fontSize: 10, color: "#555" }}>XP total</div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB: RANKS */}
        {tab === "ranks" && (
          <div>
            {RANKS.map((r, i) => {
              const isCurrentRank = profile.totalXP >= r.min && profile.totalXP <= r.max;
              const isUnlocked = profile.totalXP >= r.min;
              return (
                <div key={i} style={{ ...s.card, border: isCurrentRank ? `1px solid ${r.color}55` : "1px solid rgba(255,255,255,0.05)", background: isCurrentRank ? `rgba(${r.color.replace("#", "").match(/.{2}/g).map(x => parseInt(x, 16)).join(",")},0.05)` : "#111", display: "flex", alignItems: "center", gap: 16, opacity: isUnlocked ? 1 : 0.4 }}>
                  <div style={{ fontSize: 36, flexShrink: 0 }}>{r.icon}</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{ fontWeight: 700, fontSize: 16, color: isCurrentRank ? r.color : "#F5F5F5" }}>{r.name}</span>
                      {isCurrentRank && <span style={{ fontSize: 10, background: r.color, color: "#0A0A0A", padding: "2px 8px", borderRadius: 10, fontWeight: 700 }}>ATUAL</span>}
                    </div>
                    <div style={{ fontSize: 12, color: "#555", marginTop: 4 }}>
                      {r.max === Infinity ? `${r.min.toLocaleString()}+ XP` : `${r.min.toLocaleString()} – ${r.max.toLocaleString()} XP`}
                    </div>
                    {isCurrentRank && nextRank && (
                      <div style={{ marginTop: 8 }}>
                        <div style={s.progressBar}>
                          <div style={s.progressFill(progress, r.color)} />
                        </div>
                        <div style={{ fontSize: 11, color: "#555", marginTop: 4 }}>{progress}% para {nextRank.name}</div>
                      </div>
                    )}
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    {isUnlocked ? <span style={{ color: "#4ade80", fontSize: 20 }}>✓</span> : <span style={{ color: "#333", fontSize: 14 }}>🔒</span>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* TOAST */}
      {toast && <div style={s.toast(toast.type)}>{toast.msg}</div>}

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap');
        * { box-sizing: border-box; }
        @keyframes fadeUp {
          0% { opacity: 1; transform: translateX(-50%) translateY(0); }
          100% { opacity: 0; transform: translateX(-50%) translateY(-80px); }
        }
        input::placeholder, textarea::placeholder { color: #444; }
        input:focus, textarea:focus { border-color: rgba(201,168,76,0.5) !important; }
        button:hover { opacity: 0.88; }
        select { background: #0A0A0A; color: #F5F5F5; border: 1px solid rgba(255,255,255,0.1); border-radius: 8px; padding: 12px 14px; font-size: 14px; font-family: Inter,sans-serif; outline: none; }
      `}</style>
    </div>
  );
}