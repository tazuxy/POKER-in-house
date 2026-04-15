"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import { db } from "../lib/firebase";
import { ref, set, onValue, off, push, get, remove } from "firebase/database";

// ── Constants ──
const FELT_DARK = "#0f3d1a";
const GOLD = "#d4a24e";
const GOLD_LIGHT = "#e8c87a";
const RED = "#c0392b";
const CARD_WHITE = "#f5f0e8";
const CHIP_COLORS = ["#d4a24e","#2a6496","#a83232","#2ecc71","#9b59b6","#e67e22","#1abc9c","#e84393","#636e72"];

function genId() { return Math.random().toString(36).substr(2, 9); }
function genRoomCode() { return Math.random().toString(36).substr(2, 6).toUpperCase(); }

// ── Tiny Components ──
function ChipIcon({ color = GOLD, size = 20 }) {
  return <div style={{ width: size, height: size, borderRadius: "50%", background: `radial-gradient(circle at 35% 35%, ${color}ee, ${color}88)`, border: `2px dashed ${color}55`, boxShadow: `0 1px 3px rgba(0,0,0,0.4), inset 0 1px 2px rgba(255,255,255,0.2)`, flexShrink: 0 }} />;
}

function NumberStepper({ value, onChange, min = 0, step = 1, label }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <label style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: 1.5, color: GOLD_LIGHT, fontFamily: "monospace" }}>{label}</label>
      <div style={{ display: "flex", alignItems: "center" }}>
        <button onClick={() => onChange(Math.max(min, value - step))} style={stepBtnStyle("left")}>−</button>
        <input type="number" value={value} onChange={(e) => { const v = parseInt(e.target.value); if (!isNaN(v) && v >= min) onChange(v); }} style={stepInputStyle} />
        <button onClick={() => onChange(value + step)} style={stepBtnStyle("right")}>+</button>
      </div>
    </div>
  );
}
const stepBtnStyle = (side) => ({ width: 32, height: 36, background: "rgba(255,255,255,0.08)", border: `1px solid ${GOLD}44`, borderLeft: side === "right" ? "none" : undefined, borderRight: side === "left" ? "none" : undefined, borderRadius: side === "left" ? "6px 0 0 6px" : "0 6px 6px 0", color: GOLD, fontSize: 18, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" });
const stepInputStyle = { width: 80, height: 36, background: "rgba(0,0,0,0.3)", border: `1px solid ${GOLD}44`, color: CARD_WHITE, textAlign: "center", fontSize: 16, fontFamily: "monospace", outline: "none" };
const panelStyle = { background: "rgba(0,0,0,0.25)", borderRadius: 12, padding: 20, marginBottom: 20, border: `1px solid ${GOLD}22` };
const sectionTitle = { fontSize: 12, textTransform: "uppercase", letterSpacing: 2, color: GOLD, marginBottom: 14, fontFamily: "monospace" };
const goldBtnStyle = { width: "100%", padding: "14px 0", background: `linear-gradient(135deg, ${GOLD}, ${GOLD_LIGHT})`, border: "none", borderRadius: 10, color: FELT_DARK, fontSize: 16, fontWeight: "bold", letterSpacing: 3, textTransform: "uppercase", cursor: "pointer", boxShadow: `0 4px 20px ${GOLD}44`, fontFamily: "monospace" };
const subBtnStyle = { width: "100%", padding: "12px 0", background: "rgba(255,255,255,0.06)", border: `1px solid ${GOLD}33`, borderRadius: 10, color: GOLD, fontSize: 14, cursor: "pointer", fontFamily: "monospace", letterSpacing: 1, marginTop: 12 };

// ══════════════════════════════════════
//  MAIN APP
// ══════════════════════════════════════
export default function PokerApp() {
  const [phase, setPhase] = useState("lobby"); // lobby | setup | playing | history
  const [myName, setMyName] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [isHost, setIsHost] = useState(false);
  const [myId] = useState(() => genId());
  const [error, setError] = useState("");

  // Game state (synced via Firebase)
  const [gameState, setGameState] = useState(null);
  const [gameHistory, setGameHistory] = useState([]);

  // UI state (local only)
  const [editingChips, setEditingChips] = useState({});
  const [bustModalPlayer, setBustModalPlayer] = useState(null);
  const [endGameModal, setEndGameModal] = useState(false);
  const [showRoundLog, setShowRoundLog] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [selectedHistoryGame, setSelectedHistoryGame] = useState(null);

  const listenerRef = useRef(null);
  const historyListenerRef = useRef(null);

  // Load saved name
  useEffect(() => {
    try { const n = localStorage.getItem("poker-myname"); if (n) setMyName(n); } catch {}
  }, []);

  // Save name
  const saveMyName = (name) => {
    setMyName(name);
    try { localStorage.setItem("poker-myname", name); } catch {}
  };

  // ── Firebase listeners ──
  const subscribeToRoom = useCallback((code) => {
    if (listenerRef.current) off(listenerRef.current);
    const roomRef = ref(db, `rooms/${code}`);
    listenerRef.current = roomRef;
    onValue(roomRef, (snapshot) => {
      const data = snapshot.val();
      if (data) {
        setGameState(data);
        if (data.phase === "playing" || data.phase === "setup") {
          setPhase(data.phase);
        }
      }
    });
  }, []);

  const subscribeToHistory = useCallback((code) => {
    if (historyListenerRef.current) off(historyListenerRef.current);
    const histRef = ref(db, `history/${code}`);
    historyListenerRef.current = histRef;
    onValue(histRef, (snapshot) => {
      const data = snapshot.val();
      if (data) {
        const arr = Object.values(data).sort((a, b) => new Date(b.date) - new Date(a.date));
        setGameHistory(arr);
      } else {
        setGameHistory([]);
      }
    });
  }, []);

  useEffect(() => {
    return () => {
      if (listenerRef.current) off(listenerRef.current);
      if (historyListenerRef.current) off(historyListenerRef.current);
    };
  }, []);

  // ── Room actions ──
  const createRoom = async () => {
    if (!myName.trim()) { setError("名前を入力してください"); return; }
    setError("");
    const code = genRoomCode();
    const initialState = {
      phase: "setup",
      host: myId,
      settings: { initialChips: 1500, smallBlind: 10, bigBlind: 20, ante: 0 },
      players: { [myId]: { name: myName.trim(), id: myId, order: 0 } },
      chips: {},
      scoreHistory: [],
      roundNumber: 1,
      createdAt: new Date().toISOString(),
    };
    await set(ref(db, `rooms/${code}`), initialState);
    setRoomCode(code);
    setIsHost(true);
    subscribeToRoom(code);
    subscribeToHistory(code);
    setPhase("setup");
  };

  const joinRoom = async () => {
    if (!myName.trim()) { setError("名前を入力してください"); return; }
    if (!joinCode.trim()) { setError("ルームコードを入力してください"); return; }
    setError("");
    const code = joinCode.trim().toUpperCase();
    const snapshot = await get(ref(db, `rooms/${code}`));
    if (!snapshot.exists()) { setError("ルームが見つかりません"); return; }
    const data = snapshot.val();
    const playerCount = data.players ? Object.keys(data.players).length : 0;
    if (playerCount >= 9) { setError("ルームが満員です"); return; }

    await set(ref(db, `rooms/${code}/players/${myId}`), {
      name: myName.trim(), id: myId, order: playerCount,
    });
    setRoomCode(code);
    setIsHost(data.host === myId);
    subscribeToRoom(code);
    subscribeToHistory(code);
  };

  // ── Firebase write helpers ──
  const updateRoom = async (path, value) => {
    await set(ref(db, `rooms/${roomCode}/${path}`), value);
  };

  const updateSetting = async (key, value) => {
    await updateRoom(`settings/${key}`, value);
  };

  const startGame = async () => {
    const players = gameState.players || {};
    const chips = {};
    Object.keys(players).forEach((pid) => {
      chips[pid] = gameState.settings.initialChips;
    });
    await set(ref(db, `rooms/${roomCode}`), {
      ...gameState,
      phase: "playing",
      chips,
      scoreHistory: [],
      roundNumber: 1,
    });
  };

  const updateChips = async (playerId, newValue) => {
    await updateRoom(`chips/${playerId}`, Math.max(0, newValue));
  };

  const confirmBust = async () => {
    const bustedId = bustModalPlayer;
    const chips = gameState.chips || {};
    const players = gameState.players || {};
    const initChips = gameState.settings.initialChips;

    const roundScore = {};
    Object.keys(players).forEach((pid) => {
      roundScore[pid] = (chips[pid] || 0) - initChips;
    });

    const entry = {
      round: gameState.roundNumber || 1,
      bustedPlayer: bustedId,
      bustedName: players[bustedId]?.name || "?",
      scores: roundScore,
      timestamp: new Date().toLocaleTimeString(),
    };

    const history = gameState.scoreHistory ? [...gameState.scoreHistory, entry] : [entry];
    const resetChips = {};
    Object.keys(players).forEach((pid) => { resetChips[pid] = initChips; });

    await set(ref(db, `rooms/${roomCode}`), {
      ...gameState,
      chips: resetChips,
      scoreHistory: history,
      roundNumber: (gameState.roundNumber || 1) + 1,
    });
    setBustModalPlayer(null);
  };

  const endGame = async () => {
    const players = gameState.players || {};
    const chips = gameState.chips || {};
    const initChips = gameState.settings.initialChips;
    const history = gameState.scoreHistory || [];

    const cumScores = {};
    Object.keys(players).forEach((pid) => { cumScores[pid] = 0; });
    history.forEach((entry) => {
      Object.keys(players).forEach((pid) => {
        if (entry.scores?.[pid] !== undefined) cumScores[pid] += entry.scores[pid];
      });
    });
    // Add current unreset chips
    Object.keys(players).forEach((pid) => {
      cumScores[pid] += (chips[pid] || 0) - initChips;
    });

    const sortedPids = Object.keys(players).sort((a, b) => cumScores[b] - cumScores[a]);
    const now = new Date();
    const gameRecord = {
      id: genId(),
      date: now.toISOString(),
      dateDisplay: `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, "0")}/${String(now.getDate()).padStart(2, "0")}`,
      settings: { ...gameState.settings },
      players: sortedPids.map((pid) => ({ name: players[pid].name, finalScore: cumScores[pid] })),
      rounds: history.length,
      roundDetails: history.map((e) => ({
        round: e.round,
        bustedName: e.bustedName,
        timestamp: e.timestamp,
        playerScores: Object.keys(players).map((pid) => ({ name: players[pid].name, score: e.scores?.[pid] || 0 })),
      })),
    };

    await push(ref(db, `history/${roomCode}`), gameRecord);

    // Reset room to setup
    const resetState = {
      ...gameState,
      phase: "setup",
      chips: {},
      scoreHistory: [],
      roundNumber: 1,
    };
    await set(ref(db, `rooms/${roomCode}`), resetState);
    setEndGameModal(false);
  };

  const leaveRoom = () => {
    if (listenerRef.current) off(listenerRef.current);
    if (historyListenerRef.current) off(historyListenerRef.current);
    setRoomCode("");
    setGameState(null);
    setPhase("lobby");
  };

  const removePlayer = async (pid) => {
    await remove(ref(db, `rooms/${roomCode}/players/${pid}`));
    await remove(ref(db, `rooms/${roomCode}/chips/${pid}`));
  };

  // ── Derived state ──
  const players = gameState?.players || {};
  const playerList = Object.values(players).sort((a, b) => (a.order || 0) - (b.order || 0));
  const chips = gameState?.chips || {};
  const settings = gameState?.settings || { initialChips: 1500, smallBlind: 10, bigBlind: 20, ante: 0 };
  const scoreHistoryArr = gameState?.scoreHistory || [];
  const totalChipsInPlay = Object.values(chips).reduce((a, b) => a + b, 0);

  const getCumulativeScores = useCallback(() => {
    const totals = {};
    Object.keys(players).forEach((pid) => { totals[pid] = 0; });
    scoreHistoryArr.forEach((entry) => {
      Object.keys(players).forEach((pid) => {
        if (entry.scores?.[pid] !== undefined) totals[pid] += entry.scores[pid];
      });
    });
    return totals;
  }, [players, scoreHistoryArr]);

  // ── Chip editing (local) ──
  const startEditChips = (pid) => setEditingChips((p) => ({ ...p, [pid]: chips[pid] || 0 }));
  const updateEditChips = (pid, val) => setEditingChips((p) => ({ ...p, [pid]: val }));
  const confirmEditChips = async (pid) => {
    const val = parseInt(editingChips[pid]);
    if (!isNaN(val) && val >= 0) await updateChips(pid, val);
    setEditingChips((p) => { const n = { ...p }; delete n[pid]; return n; });
  };
  const cancelEditChips = (pid) => setEditingChips((p) => { const n = { ...p }; delete n[pid]; return n; });

  // ══════════════════════════
  //  LOBBY
  // ══════════════════════════
  if (phase === "lobby") {
    return (
      <div style={{ minHeight: "100vh", padding: "24px 16px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <div style={{ width: "100%", maxWidth: 400 }}>
          {/* Header */}
          <div style={{ textAlign: "center", marginBottom: 40 }}>
            <div style={{ display: "flex", justifyContent: "center", gap: 6, marginBottom: 8 }}>
              {["♠","♥","♦","♣"].map((s, i) => (<span key={i} style={{ fontSize: 20, color: i % 2 === 0 ? "#222" : RED }}>{s}</span>))}
            </div>
            <h1 style={{ fontSize: 28, fontWeight: "normal", color: GOLD, margin: 0, letterSpacing: 3, textTransform: "uppercase", textShadow: "0 2px 8px rgba(0,0,0,0.5)" }}>Poker Night</h1>
            <div style={{ fontSize: 11, letterSpacing: 4, color: GOLD_LIGHT, opacity: 0.6, marginTop: 4, fontFamily: "monospace" }}>SCORE MANAGER</div>
          </div>

          {/* Name input */}
          <div style={{ marginBottom: 24 }}>
            <label style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: 1.5, color: GOLD_LIGHT, fontFamily: "monospace", display: "block", marginBottom: 6 }}>あなたの名前</label>
            <input
              value={myName}
              onChange={(e) => saveMyName(e.target.value)}
              placeholder="名前を入力"
              style={{ width: "100%", padding: "12px 16px", background: "rgba(0,0,0,0.3)", border: `1px solid ${GOLD}44`, borderRadius: 8, color: CARD_WHITE, fontSize: 16, outline: "none", fontFamily: "'Georgia', serif" }}
            />
          </div>

          {error && <div style={{ background: `${RED}33`, border: `1px solid ${RED}55`, borderRadius: 8, padding: "10px 14px", marginBottom: 16, color: "#ff8888", fontSize: 13 }}>{error}</div>}

          {/* Create room */}
          <button onClick={createRoom} style={goldBtnStyle}>ルームを作成</button>

          {/* Divider */}
          <div style={{ display: "flex", alignItems: "center", margin: "24px 0", gap: 12 }}>
            <div style={{ flex: 1, height: 1, background: `${GOLD}33` }} />
            <span style={{ color: GOLD_LIGHT, opacity: 0.5, fontSize: 12, fontFamily: "monospace" }}>OR</span>
            <div style={{ flex: 1, height: 1, background: `${GOLD}33` }} />
          </div>

          {/* Join room */}
          <div style={{ display: "flex", gap: 10 }}>
            <input
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="ルームコード"
              maxLength={6}
              style={{ flex: 1, padding: "12px 16px", background: "rgba(0,0,0,0.3)", border: `1px solid ${GOLD}44`, borderRadius: 8, color: CARD_WHITE, fontSize: 18, fontFamily: "monospace", textAlign: "center", letterSpacing: 4, outline: "none", textTransform: "uppercase" }}
            />
            <button onClick={joinRoom} style={{ padding: "12px 24px", background: `${GOLD}22`, border: `1px solid ${GOLD}55`, borderRadius: 8, color: GOLD, fontSize: 14, cursor: "pointer", fontFamily: "monospace", fontWeight: "bold" }}>参加</button>
          </div>
        </div>
      </div>
    );
  }

  // ══════════════════════════
  //  HISTORY
  // ══════════════════════════
  if (phase === "history") {
    return (
      <div style={{ minHeight: "100vh", padding: "24px 16px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
          <h1 style={{ fontSize: 22, color: GOLD, margin: 0, letterSpacing: 2 }}>GAME HISTORY</h1>
          <button onClick={() => setPhase(gameState?.phase || "setup")} style={{ background: "rgba(255,255,255,0.08)", border: `1px solid ${GOLD}33`, borderRadius: 8, color: GOLD, padding: "8px 16px", fontSize: 13, cursor: "pointer", fontFamily: "monospace" }}>← BACK</button>
        </div>
        {gameHistory.length === 0 ? (
          <div style={{ textAlign: "center", padding: 40, opacity: 0.5 }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>🃏</div>
            <div>まだ履歴がありません</div>
          </div>
        ) : selectedHistoryGame ? (
          <div>
            <button onClick={() => setSelectedHistoryGame(null)} style={{ background: "none", border: "none", color: GOLD, fontSize: 13, cursor: "pointer", fontFamily: "monospace", marginBottom: 16, padding: 0 }}>← 一覧に戻る</button>
            <div style={panelStyle}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                <div style={{ fontSize: 18, color: GOLD, fontFamily: "monospace" }}>{selectedHistoryGame.dateDisplay}</div>
                <div style={{ fontSize: 12, color: GOLD_LIGHT, opacity: 0.6, fontFamily: "monospace" }}>{selectedHistoryGame.players.length}人 · {selectedHistoryGame.rounds}R</div>
              </div>
              <div style={sectionTitle}>♛ Final Standings</div>
              {selectedHistoryGame.players.map((p, rank) => (
                <div key={rank} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: rank < selectedHistoryGame.players.length - 1 ? "1px solid rgba(255,255,255,0.06)" : "none" }}>
                  <span style={{ fontSize: 15, color: rank === 0 ? GOLD : CARD_WHITE }}>{rank === 0 ? "👑 " : `${rank + 1}. `}{p.name}</span>
                  <span style={{ fontFamily: "monospace", fontSize: 15, fontWeight: 600, color: p.finalScore > 0 ? "#2ecc71" : p.finalScore < 0 ? RED : CARD_WHITE }}>{p.finalScore > 0 ? "+" : ""}{p.finalScore.toLocaleString()}</span>
                </div>
              ))}
            </div>
            {selectedHistoryGame.roundDetails?.length > 0 && (
              <div style={panelStyle}>
                <div style={sectionTitle}>♦ Round Details</div>
                {selectedHistoryGame.roundDetails.map((entry, idx) => (
                  <div key={idx} style={{ marginBottom: 12, paddingBottom: 12, borderBottom: idx < selectedHistoryGame.roundDetails.length - 1 ? "1px solid rgba(255,255,255,0.06)" : "none" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                      <span style={{ fontSize: 12, color: GOLD_LIGHT, fontFamily: "monospace" }}>Round {entry.round}</span>
                      <span style={{ fontSize: 11, color: CARD_WHITE, opacity: 0.4, fontFamily: "monospace" }}>{entry.timestamp}</span>
                    </div>
                    <div style={{ fontSize: 12, color: "#ff8888", marginBottom: 4 }}>✕ {entry.bustedName} busted</div>
                    {entry.playerScores?.map((ps) => (
                      <div key={ps.name} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontFamily: "monospace", color: ps.score > 0 ? "#2ecc71" : ps.score < 0 ? RED : CARD_WHITE, opacity: 0.8, padding: "1px 0" }}>
                        <span>{ps.name}</span>
                        <span>{ps.score > 0 ? "+" : ""}{ps.score.toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {gameHistory.map((g) => (
              <div key={g.id} onClick={() => setSelectedHistoryGame(g)} style={{ ...panelStyle, marginBottom: 0, cursor: "pointer" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <div style={{ fontSize: 16, color: GOLD, fontFamily: "monospace" }}>{g.dateDisplay}</div>
                  <div style={{ fontSize: 12, color: GOLD_LIGHT, opacity: 0.5, fontFamily: "monospace" }}>{g.players.length}人 · {g.rounds}R</div>
                </div>
                <div style={{ fontSize: 14 }}>
                  <span style={{ color: GOLD }}>👑 {g.players[0]?.name}</span>
                  <span style={{ color: "#2ecc71", fontFamily: "monospace", marginLeft: 8, fontSize: 13 }}>+{g.players[0]?.finalScore?.toLocaleString()}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ══════════════════════════
  //  SETUP (waiting room)
  // ══════════════════════════
  if (phase === "setup") {
    const amHost = gameState?.host === myId;
    return (
      <div style={{ minHeight: "100vh", padding: "24px 16px" }}>
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <h1 style={{ fontSize: 24, color: GOLD, margin: 0, letterSpacing: 2 }}>POKER NIGHT</h1>
          <div style={{ marginTop: 8, display: "inline-block", background: "rgba(0,0,0,0.3)", padding: "8px 24px", borderRadius: 8, border: `1px solid ${GOLD}44` }}>
            <div style={{ fontSize: 10, color: GOLD_LIGHT, opacity: 0.6, fontFamily: "monospace", marginBottom: 2 }}>ROOM CODE</div>
            <div style={{ fontSize: 28, fontFamily: "monospace", letterSpacing: 6, color: GOLD, fontWeight: "bold" }}>{roomCode}</div>
          </div>
          <div style={{ fontSize: 12, color: CARD_WHITE, opacity: 0.5, marginTop: 8 }}>このコードを友達にシェアしてください</div>
        </div>

        {/* Settings (host only) */}
        {amHost && (
          <div style={panelStyle}>
            <div style={sectionTitle}>⚙ Game Settings</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              <NumberStepper label="Initial Chips" value={settings.initialChips} onChange={(v) => updateSetting("initialChips", v)} step={100} min={100} />
              <NumberStepper label="Ante" value={settings.ante} onChange={(v) => updateSetting("ante", v)} step={5} min={0} />
              <NumberStepper label="Small Blind" value={settings.smallBlind} onChange={(v) => updateSetting("smallBlind", v)} step={5} min={5} />
              <NumberStepper label="Big Blind" value={settings.bigBlind} onChange={(v) => updateSetting("bigBlind", v)} step={5} min={5} />
            </div>
          </div>
        )}

        {/* Players */}
        <div style={panelStyle}>
          <div style={sectionTitle}>♠ Players ({playerList.length})</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {playerList.map((p, i) => (
              <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <ChipIcon color={CHIP_COLORS[i]} size={24} />
                <span style={{ flex: 1, fontSize: 15, color: p.id === myId ? GOLD : CARD_WHITE }}>
                  {p.name} {p.id === myId ? "(あなた)" : ""} {p.id === gameState?.host ? "👑" : ""}
                </span>
                {amHost && p.id !== myId && (
                  <button onClick={() => removePlayer(p.id)} style={{ width: 28, height: 28, background: `${RED}33`, border: `1px solid ${RED}44`, borderRadius: 6, color: RED, fontSize: 14, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>×</button>
                )}
              </div>
            ))}
          </div>
          {playerList.length < 2 && <div style={{ fontSize: 13, color: GOLD_LIGHT, opacity: 0.5, marginTop: 12, textAlign: "center" }}>最低2人必要です</div>}
        </div>

        {/* Buttons */}
        {amHost && playerList.length >= 2 && (
          <button onClick={startGame} style={goldBtnStyle}>DEAL ♠</button>
        )}
        {!amHost && <div style={{ textAlign: "center", fontSize: 14, color: GOLD_LIGHT, opacity: 0.6, padding: 16 }}>ホストがゲームを開始するのを待っています...</div>}

        {gameHistory.length > 0 && (
          <button onClick={() => { setSelectedHistoryGame(null); setPhase("history"); }} style={subBtnStyle}>📋 GAME HISTORY ({gameHistory.length})</button>
        )}
        <button onClick={leaveRoom} style={{ ...subBtnStyle, color: "#ff8888", borderColor: `${RED}33` }}>退出</button>
      </div>
    );
  }

  // ══════════════════════════
  //  PLAYING
  // ══════════════════════════
  const cumulativeScores = getCumulativeScores();
  const sortedByScore = [...playerList].sort((a, b) => (cumulativeScores[b.id] || 0) - (cumulativeScores[a.id] || 0));

  return (
    <div style={{ minHeight: "100vh", padding: "16px 12px" }}>
      {/* Top bar */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <div>
          <div style={{ fontSize: 18, color: GOLD, letterSpacing: 2 }}>POKER NIGHT</div>
          <div style={{ fontSize: 11, color: GOLD_LIGHT, opacity: 0.5, fontFamily: "monospace" }}>
            R{gameState?.roundNumber || 1} · {settings.smallBlind}/{settings.bigBlind}{settings.ante > 0 ? ` · Ante ${settings.ante}` : ""} · {roomCode}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {gameState?.host === myId && (
            <button onClick={() => setShowSettings(!showSettings)} style={{ background: "rgba(255,255,255,0.08)", border: `1px solid ${GOLD}33`, borderRadius: 8, color: GOLD, padding: "6px 10px", fontSize: 14, cursor: "pointer" }}>⚙</button>
          )}
          <button onClick={() => setShowRoundLog(!showRoundLog)} style={{ background: "rgba(255,255,255,0.08)", border: `1px solid ${GOLD}33`, borderRadius: 8, color: GOLD, padding: "6px 10px", fontSize: 12, cursor: "pointer", fontFamily: "monospace" }}>LOG</button>
        </div>
      </div>

      {/* Settings */}
      {showSettings && gameState?.host === myId && (
        <div style={{ background: "rgba(0,0,0,0.4)", borderRadius: 10, padding: 16, marginBottom: 16, border: `1px solid ${GOLD}22` }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <NumberStepper label="Initial Chips" value={settings.initialChips} onChange={(v) => updateSetting("initialChips", v)} step={100} min={100} />
            <NumberStepper label="Ante" value={settings.ante} onChange={(v) => updateSetting("ante", v)} step={5} min={0} />
            <NumberStepper label="SB" value={settings.smallBlind} onChange={(v) => updateSetting("smallBlind", v)} step={5} min={5} />
            <NumberStepper label="BB" value={settings.bigBlind} onChange={(v) => updateSetting("bigBlind", v)} step={5} min={5} />
          </div>
        </div>
      )}

      {/* Total chips */}
      <div style={{ textAlign: "center", marginBottom: 16, padding: "8px 0", background: "rgba(0,0,0,0.15)", borderRadius: 8 }}>
        <span style={{ fontSize: 11, letterSpacing: 2, color: GOLD_LIGHT, opacity: 0.5, fontFamily: "monospace" }}>CHIPS IN PLAY</span>
        <div style={{ fontSize: 22, color: GOLD, fontFamily: "monospace", fontWeight: 600 }}>{totalChipsInPlay.toLocaleString()}</div>
      </div>

      {/* Player cards */}
      <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 16 }}>
        {playerList.map((p, i) => {
          const pChips = chips[p.id] || 0;
          const cumScore = cumulativeScores[p.id] || 0;
          const isEditing = editingChips[p.id] !== undefined;
          const isBusted = pChips === 0;
          return (
            <div key={p.id} style={{ background: isBusted ? "rgba(192,57,43,0.15)" : "rgba(0,0,0,0.25)", borderRadius: 12, padding: "14px 16px", border: `1px solid ${isBusted ? `${RED}44` : `${GOLD}18`}`, position: "relative", overflow: "hidden" }}>
              <div style={{ position: "absolute", top: 10, right: 12, opacity: 0.15 }}><ChipIcon color={CHIP_COLORS[i]} size={40} /></div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <ChipIcon color={CHIP_COLORS[i]} size={18} />
                  <span style={{ fontSize: 16, color: p.id === myId ? GOLD : CARD_WHITE }}>{p.name}{p.id === myId ? " ★" : ""}</span>
                </div>
                <div style={{ fontSize: 13, fontFamily: "monospace", color: cumScore > 0 ? "#2ecc71" : cumScore < 0 ? RED : GOLD_LIGHT }}>{cumScore > 0 ? "+" : ""}{cumScore.toLocaleString()} pts</div>
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                {isEditing ? (
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <input type="number" value={editingChips[p.id]} onChange={(e) => updateEditChips(p.id, e.target.value)} autoFocus onKeyDown={(e) => { if (e.key === "Enter") confirmEditChips(p.id); if (e.key === "Escape") cancelEditChips(p.id); }} style={{ width: 100, padding: "6px 10px", background: "rgba(0,0,0,0.4)", border: `1px solid ${GOLD}66`, borderRadius: 6, color: GOLD, fontSize: 18, fontFamily: "monospace", fontWeight: 600, outline: "none", textAlign: "center" }} />
                    <button onClick={() => confirmEditChips(p.id)} style={{ background: `${GOLD}33`, border: `1px solid ${GOLD}55`, borderRadius: 6, color: GOLD, padding: "6px 10px", fontSize: 13, cursor: "pointer" }}>✓</button>
                    <button onClick={() => cancelEditChips(p.id)} style={{ background: "rgba(255,255,255,0.05)", border: `1px solid ${GOLD}33`, borderRadius: 6, color: CARD_WHITE, padding: "6px 10px", fontSize: 13, cursor: "pointer", opacity: 0.6 }}>✕</button>
                  </div>
                ) : (
                  <div onClick={() => startEditChips(p.id)} style={{ fontSize: 24, fontFamily: "monospace", fontWeight: 600, color: isBusted ? RED : GOLD, cursor: "pointer", padding: "2px 8px", borderRadius: 6, background: "rgba(255,255,255,0.03)" }}>{pChips.toLocaleString()}</div>
                )}
                <div style={{ display: "flex", gap: 6 }}>
                  {!isEditing && (
                    <>
                      <button onClick={() => updateChips(p.id, (chips[p.id] || 0) - settings.bigBlind)} style={{ background: "rgba(255,255,255,0.06)", border: `1px solid ${GOLD}22`, borderRadius: 6, color: CARD_WHITE, padding: "6px 10px", fontSize: 12, cursor: "pointer", fontFamily: "monospace", opacity: 0.7 }}>−BB</button>
                      <button onClick={() => updateChips(p.id, (chips[p.id] || 0) + settings.bigBlind)} style={{ background: "rgba(255,255,255,0.06)", border: `1px solid ${GOLD}22`, borderRadius: 6, color: CARD_WHITE, padding: "6px 10px", fontSize: 12, cursor: "pointer", fontFamily: "monospace", opacity: 0.7 }}>+BB</button>
                      <button onClick={() => setBustModalPlayer(p.id)} style={{ background: `${RED}33`, border: `1px solid ${RED}55`, borderRadius: 6, color: "#ff8888", padding: "6px 10px", fontSize: 12, cursor: "pointer", fontFamily: "monospace", fontWeight: 600 }}>BUST</button>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Standings */}
      {scoreHistoryArr.length > 0 && (
        <div style={{ background: "rgba(0,0,0,0.3)", borderRadius: 12, padding: 16, marginBottom: 16, border: `1px solid ${GOLD}18` }}>
          <div style={sectionTitle}>♛ Standings</div>
          {sortedByScore.map((p, rank) => {
            const score = cumulativeScores[p.id] || 0;
            return (
              <div key={p.id} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: rank < sortedByScore.length - 1 ? "1px solid rgba(255,255,255,0.05)" : "none" }}>
                <span style={{ fontSize: 14, color: rank === 0 ? GOLD : CARD_WHITE }}>{rank + 1}. {p.name}</span>
                <span style={{ fontFamily: "monospace", fontSize: 14, fontWeight: 600, color: score > 0 ? "#2ecc71" : score < 0 ? RED : CARD_WHITE }}>{score > 0 ? "+" : ""}{score.toLocaleString()}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* Round log */}
      {showRoundLog && scoreHistoryArr.length > 0 && (
        <div style={{ background: "rgba(0,0,0,0.35)", borderRadius: 12, padding: 16, marginBottom: 16, border: `1px solid ${GOLD}18` }}>
          <div style={sectionTitle}>♦ Round History</div>
          {scoreHistoryArr.map((entry, idx) => (
            <div key={idx} style={{ marginBottom: 12, paddingBottom: 12, borderBottom: idx < scoreHistoryArr.length - 1 ? "1px solid rgba(255,255,255,0.06)" : "none" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                <span style={{ fontSize: 12, color: GOLD_LIGHT, fontFamily: "monospace" }}>Round {entry.round}</span>
                <span style={{ fontSize: 11, color: CARD_WHITE, opacity: 0.4, fontFamily: "monospace" }}>{entry.timestamp}</span>
              </div>
              <div style={{ fontSize: 12, color: "#ff8888", marginBottom: 4 }}>✕ {entry.bustedName} busted</div>
              {playerList.map((p) => {
                const s = entry.scores?.[p.id];
                if (s === undefined) return null;
                return (
                  <div key={p.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontFamily: "monospace", color: s > 0 ? "#2ecc71" : s < 0 ? RED : CARD_WHITE, opacity: 0.8 }}>
                    <span>{p.name}</span>
                    <span>{s > 0 ? "+" : ""}{s.toLocaleString()}</span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {/* End game (host only) */}
      {gameState?.host === myId && (
        <button onClick={() => setEndGameModal(true)} style={{ width: "100%", padding: "12px 0", background: "rgba(255,255,255,0.06)", border: `1px solid ${GOLD}22`, borderRadius: 10, color: CARD_WHITE, fontSize: 13, cursor: "pointer", fontFamily: "monospace", opacity: 0.6 }}>END GAME</button>
      )}

      {/* Bust modal */}
      {bustModalPlayer && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 20 }} onClick={() => setBustModalPlayer(null)}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: `linear-gradient(170deg, #1a3a20, ${FELT_DARK})`, borderRadius: 16, padding: 24, width: "100%", maxWidth: 360, border: `1px solid ${GOLD}33`, boxShadow: "0 20px 60px rgba(0,0,0,0.6)" }}>
            <div style={{ textAlign: "center", marginBottom: 20 }}>
              <div style={{ fontSize: 32, marginBottom: 8 }}>💥</div>
              <div style={{ fontSize: 18, color: CARD_WHITE }}><strong style={{ color: RED }}>{players[bustModalPlayer]?.name}</strong> is busted!</div>
              <div style={{ fontSize: 12, color: GOLD_LIGHT, opacity: 0.6, fontFamily: "monospace", marginTop: 4 }}>スコア記録 & チップリセット</div>
            </div>
            <div style={{ background: "rgba(0,0,0,0.3)", borderRadius: 8, padding: 12, marginBottom: 20 }}>
              <div style={{ fontSize: 11, letterSpacing: 1.5, color: GOLD, marginBottom: 8, fontFamily: "monospace" }}>SCORE CHANGES</div>
              {playerList.map((p) => {
                const diff = (chips[p.id] || 0) - settings.initialChips;
                return (
                  <div key={p.id} style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", fontSize: 14, fontFamily: "monospace" }}>
                    <span style={{ color: CARD_WHITE }}>{p.name}</span>
                    <span style={{ color: diff > 0 ? "#2ecc71" : diff < 0 ? RED : CARD_WHITE, fontWeight: 600 }}>{diff > 0 ? "+" : ""}{diff.toLocaleString()}</span>
                  </div>
                );
              })}
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => setBustModalPlayer(null)} style={{ flex: 1, padding: "12px 0", background: "rgba(255,255,255,0.08)", border: `1px solid ${GOLD}33`, borderRadius: 8, color: CARD_WHITE, fontSize: 14, cursor: "pointer" }}>Cancel</button>
              <button onClick={confirmBust} style={{ flex: 1, padding: "12px 0", background: `linear-gradient(135deg, ${GOLD}, ${GOLD_LIGHT})`, border: "none", borderRadius: 8, color: FELT_DARK, fontSize: 14, fontWeight: "bold", cursor: "pointer" }}>CONFIRM</button>
            </div>
          </div>
        </div>
      )}

      {/* End game modal */}
      {endGameModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 20 }} onClick={() => setEndGameModal(false)}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: `linear-gradient(170deg, #1a3a20, ${FELT_DARK})`, borderRadius: 16, padding: 24, width: "100%", maxWidth: 360, border: `1px solid ${GOLD}33`, boxShadow: "0 20px 60px rgba(0,0,0,0.6)" }}>
            <div style={{ textAlign: "center", marginBottom: 20 }}>
              <div style={{ fontSize: 32, marginBottom: 8 }}>🏆</div>
              <div style={{ fontSize: 18, color: GOLD }}>ゲーム終了</div>
            </div>
            <div style={{ background: "rgba(0,0,0,0.3)", borderRadius: 8, padding: 12, marginBottom: 20 }}>
              <div style={{ fontSize: 11, letterSpacing: 1.5, color: GOLD, marginBottom: 8, fontFamily: "monospace" }}>FINAL SCORES</div>
              {(() => {
                const fs = {};
                playerList.forEach((p) => { fs[p.id] = (cumulativeScores[p.id] || 0) + ((chips[p.id] || 0) - settings.initialChips); });
                return [...playerList].sort((a, b) => fs[b.id] - fs[a.id]).map((p, rank) => (
                  <div key={p.id} style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", fontSize: 14, fontFamily: "monospace" }}>
                    <span style={{ color: rank === 0 ? GOLD : CARD_WHITE }}>{rank === 0 ? "👑 " : `${rank + 1}. `}{p.name}</span>
                    <span style={{ color: fs[p.id] > 0 ? "#2ecc71" : fs[p.id] < 0 ? RED : CARD_WHITE, fontWeight: 600 }}>{fs[p.id] > 0 ? "+" : ""}{fs[p.id].toLocaleString()}</span>
                  </div>
                ));
              })()}
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => setEndGameModal(false)} style={{ flex: 1, padding: "12px 0", background: "rgba(255,255,255,0.08)", border: `1px solid ${GOLD}33`, borderRadius: 8, color: CARD_WHITE, fontSize: 14, cursor: "pointer" }}>続ける</button>
              <button onClick={endGame} style={{ flex: 1, padding: "12px 0", background: `linear-gradient(135deg, ${GOLD}, ${GOLD_LIGHT})`, border: "none", borderRadius: 8, color: FELT_DARK, fontSize: 14, fontWeight: "bold", cursor: "pointer" }}>保存して終了</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
