import { supabase, testSupabaseConnection } from "./supabase-client.js?v=290";
import { BUILTIN_TEMPLATES, TEMPLATE_CATEGORIES, AVATARS, BOT_PLAYERS, BOT_CAPTIONS } from "./templates.js?v=290";
import { getTemplateBoxes, DEFAULT_BOXES } from "./layouts.js?v=290";

// ==================== STATE ====================
const state = {
  isDemo: false,
  playerId: getOrCreatePlayerId(),
  playerName: localStorage.getItem("mk_name") || "",
  playerAvatar: localStorage.getItem("mk_avatar") || AVATARS[0],
  room: null,
  players: [],
  customTemplates: [],
  memes: [],
  votes: [],
  channel: null,
  timerInterval: null,
  voteTimerInterval: null,
  assignedTemplate: null,
  rerollsLeft: 1,
  submittedThisRound: false,
  buddyUsedThisRound: false,
  activeCategory: "all",
  templateSearch: "",
  editorTexts: [],
  editorCustomBoxes: null,
  editorStickers: [],
  drawMode: false,
  hasDrawing: false,
  voteTime: parseInt(localStorage.getItem("mk_vote_time") || "0", 10) || 0,
  soundEnabled: localStorage.getItem("mk_sound") !== "off",
  lastBestMeme: null,
};

function getOrCreatePlayerId() {
  let id = sessionStorage.getItem("mk_player_id");
  if (!id) {
    id = crypto.randomUUID ? crypto.randomUUID() : "p-" + Math.random().toString(36).slice(2, 12);
    sessionStorage.setItem("mk_player_id", id);
  }
  return id;
}

function generateRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

// ==================== DOM HELPERS ====================
const $ = (id) => document.getElementById(id);

function showScreen(screenId) {
  document.querySelectorAll(".screen").forEach((el) => el.classList.remove("active"));
  $(screenId).classList.add("active");
}

function toast(msg, type = "info") {
  const container = $("toast-container");
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

function getAllTemplates() {
  return [
    ...BUILTIN_TEMPLATES,
    ...state.customTemplates.map((t) => ({
      id: t.id,
      name: t.name,
      category: "custom",
      imageUrl: t.image_url,
      boxes: Array.isArray(t.boxes) && t.boxes.length > 0 ? t.boxes : null,
      isCustom: true,
    })),
  ];
}

function getBoxesForTemplate(templateId) {
  const custom = state.customTemplates.find((t) => t.id === templateId);
  if (custom && Array.isArray(custom.boxes) && custom.boxes.length > 0) {
    return custom.boxes;
  }
  return getTemplateBoxes(templateId);
}

function getMemeImageUrl(meme) {
  if (!meme) return "";
  if (meme.image_url && meme.image_url !== "builtin") return meme.image_url;
  const builtin = BUILTIN_TEMPLATES.find((t) => t.id === meme.template_id);
  return builtin ? builtin.imageUrl : (meme.image_url || "");
}

function getDisabledSet() {
  const arr = Array.isArray(state.room?.disabled_templates) ? state.room.disabled_templates : [];
  return new Set(arr);
}

function getEnabledTemplates() {
  const disabled = getDisabledSet();
  return getAllTemplates().filter((t) => !disabled.has(t.id));
}

function isHost() {
  return state.room && state.room.host_id === state.playerId;
}

// ==================== INIT ====================
async function init() {
  renderAvatarPicker();
  $("input-player-name").value = state.playerName;

  const params = new URLSearchParams(window.location.search);
  const urlRoom = params.get("room");
  if (urlRoom) {
    $("input-room-code").value = urlRoom.toUpperCase().slice(0, 6);
  }

  bindEvents();
  await refreshConnectionBadge();
  await loadPublicLobbies();
}

async function cleanupExpiredRooms() {
  if (!supabase) return;
  const now = Date.now();
  const thirtyMinAgo = new Date(now - 30 * 60 * 1000).toISOString();
  const tenMinAgo = new Date(now - 10 * 60 * 1000).toISOString();

  await Promise.all([
    supabase.from("rooms").delete().lt("created_at", thirtyMinAgo),
    supabase.from("rooms").delete().eq("status", "lobby").lt("created_at", tenMinAgo),
  ]).catch(() => {});
}

async function loadPublicLobbies() {
  const container = $("public-lobbies-list");
  if (!container) return;
  if (!supabase) {
    container.innerHTML = `<p class="muted-text">Supabase nicht verbunden.</p>`;
    return;
  }

  try {
    await cleanupExpiredRooms();
    const tenMinAgoMs = Date.now() - 10 * 60 * 1000;

    const { data: rooms, error } = await supabase
      .from("rooms")
      .select("*")
      .eq("status", "lobby")
      .order("created_at", { ascending: false })
      .limit(12);

    if (error) {
      container.innerHTML = `<p class="muted-text">Lobbys konnten nicht geladen werden.</p>`;
      return;
    }

    const visible = (rooms || []).filter(
      (r) => r.is_public !== false && new Date(r.created_at).getTime() > tenMinAgoMs
    );
    await renderPublicLobbiesList(visible);
  } catch {
    container.innerHTML = `<p class="muted-text">Lobbys konnten nicht geladen werden.</p>`;
  }
}

async function renderPublicLobbiesList(rooms) {
  const container = $("public-lobbies-list");
  if (!rooms || rooms.length === 0) {
    container.innerHTML = `<p class="muted-text">Gerade keine offenen Lobbys. Erstelle einfach einen neuen Klassenraum!</p>`;
    return;
  }

  const roomIds = rooms.map((r) => r.id);
  const { data: players } = await supabase
    .from("players")
    .select("room_id, kicked")
    .in("room_id", roomIds);

  const counts = {};
  (players || []).forEach((p) => {
    if (!p.kicked) counts[p.room_id] = (counts[p.room_id] || 0) + 1;
  });

  // Leere Räume (niemand mehr drin, älter als 90s) automatisch löschen
  const nowMs = Date.now();
  const emptyOldIds = rooms
    .filter((r) => (counts[r.id] || 0) === 0 && (nowMs - new Date(r.created_at).getTime()) > 90 * 1000)
    .map((r) => r.id);
  if (emptyOldIds.length > 0) {
    supabase.from("rooms").delete().in("id", emptyOldIds).then(() => {});
  }

  const activeRooms = rooms.filter((r) => (counts[r.id] || 0) > 0);
  if (activeRooms.length === 0) {
    container.innerHTML = `<p class="muted-text">Gerade keine offenen Lobbys. Erstelle einfach einen neuen Klassenraum!</p>`;
    return;
  }

  const modeNames = {
    normal: "🎲 Normal",
    same_meme: "👯 Gleiches Meme",
    relaxed: "☕ Entspannt",
    tournament: "🏆 K.O.-Turnier",
  };

  container.innerHTML = "";
  activeRooms.forEach((r) => {
    const pCount = counts[r.id] || 0;
    const card = document.createElement("div");
    card.className = "public-lobby-card";
    card.innerHTML = `
      <div class="public-lobby-top">
        <span>Raum ${escapeHtml(r.code)}</span>
        <span class="badge badge-blue">${pCount} Spieler</span>
      </div>
      <div class="muted-text">${modeNames[r.mode] || r.mode} • ${r.total_rounds} Runden</div>
    `;
    const joinBtn = document.createElement("button");
    joinBtn.type = "button";
    joinBtn.className = "btn btn-sm btn-secondary";
    joinBtn.textContent = "Beitreten →";
    joinBtn.addEventListener("click", () => {
      $("input-room-code").value = r.code;
      handleJoinRoom();
    });
    card.appendChild(joinBtn);
    container.appendChild(card);
  });
}

async function refreshConnectionBadge() {
  const badge = $("connection-badge");
  const res = await testSupabaseConnection();
  if (res.ok) {
    badge.textContent = "🟢 Supabase bereit";
    badge.className = "badge badge-ok";
  } else {
    badge.textContent = "🟡 Setup nötig / Demo bereit";
    badge.className = "badge badge-warn";
    badge.title = res.message;
  }
}

function renderAvatarPicker() {
  const grid = $("avatar-picker");
  grid.innerHTML = "";
  AVATARS.forEach((av) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `avatar-btn ${av === state.playerAvatar ? "selected" : ""}`;
    btn.textContent = av;
    btn.addEventListener("click", () => {
      state.playerAvatar = av;
      localStorage.setItem("mk_avatar", av);
      renderAvatarPicker();
    });
    grid.appendChild(btn);
  });
}

// ==================== EVENTS ====================
function bindEvents() {
  $("brand-home").addEventListener("click", () => {
    if (state.room && !confirm("Aktuelles Spiel verlassen und zur Startseite?")) return;
    leaveRoom();
  });

  const RANDOM_NAMES = [
    "LustigerFuchs", "PausenbrotProfi", "MatheMuffel", "MemeMeister",
    "Klassenclown", "KaffeeJunkie", "HausaufgabenHeld", "TafelWischer",
    "SchulbusNinja", "KreideKönig", "PauseGenießer", "WLANJäger"
  ];
  $("btn-random-name").addEventListener("click", () => {
    const pick = RANDOM_NAMES[Math.floor(Math.random() * RANDOM_NAMES.length)];
    $("input-player-name").value = pick;
    playSound("pop");
  });

  $("btn-create-room").addEventListener("click", handleCreateRoom);
  $("btn-join-room").addEventListener("click", handleJoinRoom);
  $("btn-solo-demo").addEventListener("click", startSoloDemo);
  $("input-room-code").addEventListener("keydown", (e) => {
    if (e.key === "Enter") handleJoinRoom();
  });
  $("input-player-name").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      if ($("input-room-code").value.trim().length >= 4) handleJoinRoom();
      else handleCreateRoom();
    }
  });

  const soundBtn = $("btn-toggle-sound");
  const syncSoundBtn = () => {
    soundBtn.textContent = state.soundEnabled ? "🔊 Ton" : "🔇 Stumm";
  };
  syncSoundBtn();
  soundBtn.addEventListener("click", () => {
    state.soundEnabled = !state.soundEnabled;
    localStorage.setItem("mk_sound", state.soundEnabled ? "on" : "off");
    syncSoundBtn();
    if (state.soundEnabled) playSound("pop");
  });

  $("btn-download-best-meme").addEventListener("click", () => {
    if (state.lastBestMeme) downloadMemeAsPng(state.lastBestMeme);
  });

  $("lobby-room-code").addEventListener("click", () => $("btn-copy-code").click());
  $("btn-copy-code").addEventListener("click", () => {
    if (!state.room) return;
    navigator.clipboard?.writeText(state.room.code);
    toast(`Raumcode ${state.room.code} kopiert!`, "success");
  });

  $("btn-copy-link").addEventListener("click", () => {
    if (!state.room) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${state.room.code}`;
    navigator.clipboard?.writeText(url);
    toast("Einladungslink kopiert!", "success");
  });

  $("btn-leave-room").addEventListener("click", leaveRoom);

  // Host settings
  $("btn-refresh-lobbies").addEventListener("click", async () => {
    await loadPublicLobbies();
    toast("Lobby-Liste aktualisiert!", "info");
  });

  $("lobby-qr-box").addEventListener("click", openQrModal);
  $("btn-close-qr").addEventListener("click", () => $("modal-qr").classList.add("hidden"));
  $("modal-qr").querySelector(".modal-backdrop").addEventListener("click", () => $("modal-qr").classList.add("hidden"));

  $("select-mode").addEventListener("change", updateHostSettings);
  $("select-rounds").addEventListener("change", updateHostSettings);
  $("select-time").addEventListener("change", updateHostSettings);
  $("select-rerolls").addEventListener("change", updateHostSettings);
  $("checkbox-is-public").addEventListener("change", updateHostSettings);
  $("checkbox-anon-voting").addEventListener("change", updateHostSettings);
  $("select-vote-time").value = String(state.voteTime);
  $("select-vote-time").addEventListener("change", (e) => {
    state.voteTime = parseInt(e.target.value, 10) || 0;
    localStorage.setItem("mk_vote_time", String(state.voteTime));
  });
  $("btn-start-game").addEventListener("click", handleStartGame);

  // Template uploads & category toggles
  $("input-upload-template").addEventListener("change", handleFileUpload);
  $("btn-add-external-url").addEventListener("click", handleAddExternalUrl);
  $("btn-random-20").addEventListener("click", enableRandom20Templates);
  $("btn-enable-category").addEventListener("click", () => setCategoryEnabled(true));
  $("btn-disable-category").addEventListener("click", () => setCategoryEnabled(false));
  $("input-template-search").addEventListener("input", (e) => {
    state.templateSearch = e.target.value.trim().toLowerCase();
    renderTemplateGallery();
  });

  // Editor
  $("select-caption-style").addEventListener("change", updateEditorPreview);
  $("select-text-color").addEventListener("change", updateEditorPreview);
  $("select-font-family").addEventListener("change", updateEditorPreview);
  $("input-font-size").addEventListener("input", () => {
    $("font-size-label").textContent = $("input-font-size").value;
    updateEditorPreview();
  });
  $("btn-edit-meme-boxes").addEventListener("click", () => {
    if (!state.assignedTemplate) return;
    openBoxEditor(state.assignedTemplate, "meme");
  });
  $("btn-reroll-template").addEventListener("click", handleRerollTemplate);
  $("btn-submit-meme").addEventListener("click", handleSubmitMeme);

  // Draw & Sticker Toolbar
  initDrawCanvas();
  $("btn-toggle-draw").addEventListener("click", () => {
    state.drawMode = !state.drawMode;
    $("btn-toggle-draw").textContent = state.drawMode ? "✏️ Zeichnen: An" : "✏️ Zeichnen: Aus";
    $("btn-toggle-draw").classList.toggle("btn-accent", state.drawMode);
    $("editor-draw-canvas").classList.toggle("drawing-active", state.drawMode);
  });
  $("btn-undo-draw").addEventListener("click", undoLastDrawStroke);
  $("btn-clear-draw").addEventListener("click", clearEditorDrawAndStickers);
  document.querySelectorAll(".sticker-pick").forEach((btn) => {
    btn.addEventListener("click", () => addEditorSticker(btn.dataset.sticker));
  });

  // Box Editor Modal
  bindBoxEditorEvents();

  // Voting & Live Reactions & 1v1 Duel
  document.querySelectorAll(".vote-btn").forEach((btn) => {
    btn.addEventListener("click", () => handleVote(btn.dataset.reaction));
  });
  document.querySelectorAll(".live-react-btn").forEach((btn) => {
    btn.addEventListener("click", () => sendLiveReaction(btn.dataset.emoji));
  });
  $("btn-duel-left").addEventListener("click", () => handleDuelVote("left"));
  $("btn-duel-right").addEventListener("click", () => handleDuelVote("right"));
  $("btn-skip-meme").addEventListener("click", handleSkipMeme);
  $("btn-next-meme").addEventListener("click", handleNextMeme);
  $("btn-download-vote-meme").addEventListener("click", () => {
    const activeMemes = getActiveMemesForRound();
    const meme = activeMemes[state.room?.current_meme_index || 0];
    if (meme) downloadMemeAsPng(meme);
  });

  // Podium
  $("btn-next-round").addEventListener("click", handleNextRound);
  $("btn-play-again").addEventListener("click", handlePlayAgain);
  $("btn-back-home").addEventListener("click", leaveRoom);

  // Help modal
  $("btn-open-help").addEventListener("click", () => $("modal-help").classList.remove("hidden"));
  $("btn-close-help").addEventListener("click", () => $("modal-help").classList.add("hidden"));
  $("modal-help").querySelector(".modal-backdrop").addEventListener("click", () => $("modal-help").classList.add("hidden"));
  $("btn-test-supabase").addEventListener("click", async () => {
    const res = await testSupabaseConnection();
    toast(res.message, res.ok ? "success" : "error");
    await refreshConnectionBadge();
  });
}

function readProfileInputs() {
  const name = $("input-player-name").value.trim();
  if (!name) {
    toast("Bitte gib zuerst einen Spitznamen ein!", "error");
    $("input-player-name").focus();
    return null;
  }
  state.playerName = name;
  localStorage.setItem("mk_name", name);
  return name;
}

// ==================== SUPABASE ROOM FLOW ====================
function getPlayerIdForRoom(code) {
  const key = `mk_player_id_${code}`;
  let id = sessionStorage.getItem(key);
  if (!id) {
    id = crypto.randomUUID ? crypto.randomUUID() : "p-" + Math.random().toString(36).slice(2, 12) + "-" + Date.now();
    sessionStorage.setItem(key, id);
  }
  return id;
}

async function handleCreateRoom() {
  const name = readProfileInputs();
  if (!name) return;

  const check = await testSupabaseConnection();
  if (!check.ok) {
    toast(check.message, "error");
    $("modal-help").classList.remove("hidden");
    return;
  }

  state.isDemo = false;
  const code = generateRoomCode();
  state.playerId = getPlayerIdForRoom(code);

  // Abgelaufene Räume (> 30 Min. bzw. ungestartete Lobbys > 10 Min.) automatisch löschen
  cleanupExpiredRooms();

  const { data: room, error: roomErr } = await supabase
    .from("rooms")
    .insert({
      code,
      host_id: state.playerId,
      status: "lobby",
      mode: "normal",
      round_time: 60,
      total_rounds: 3,
      current_round: 1,
    })
    .select()
    .single();

  if (roomErr) {
    toast(`Fehler beim Erstellen: ${roomErr.message}`, "error");
    return;
  }

  const { error: playerErr } = await supabase.from("players").upsert(
    {
      id: state.playerId,
      room_id: room.id,
      name: state.playerName,
      avatar: state.playerAvatar,
      is_host: true,
      kicked: false,
    },
    { onConflict: "id" }
  );

  if (playerErr) {
    toast(`Fehler beim Beitreten: ${playerErr.message}`, "error");
    return;
  }

  await enterRoom(room);
}

async function handleJoinRoom() {
  const name = readProfileInputs();
  if (!name) return;

  const code = $("input-room-code").value.trim().toUpperCase();
  if (code.length < 4) {
    toast("Bitte gib einen gültigen Raumcode ein!", "error");
    return;
  }

  const check = await testSupabaseConnection();
  if (!check.ok) {
    toast(check.message, "error");
    $("modal-help").classList.remove("hidden");
    return;
  }

  state.isDemo = false;
  const { data: room, error: roomErr } = await supabase
    .from("rooms")
    .select("*")
    .eq("code", code)
    .maybeSingle();

  if (roomErr || !room) {
    toast("Raum nicht gefunden! Prüfe den Code.", "error");
    return;
  }

  state.playerId = getPlayerIdForRoom(code);

  const { error: playerErr } = await supabase.from("players").upsert(
    {
      id: state.playerId,
      room_id: room.id,
      name: state.playerName,
      avatar: state.playerAvatar,
      is_host: room.host_id === state.playerId,
      kicked: false,
    },
    { onConflict: "id" }
  );

  if (playerErr) {
    toast(`Fehler beim Beitreten: ${playerErr.message}`, "error");
    return;
  }

  await enterRoom(room);
}

async function enterRoom(room) {
  state.room = room;
  await fetchRoomData();
  subscribeToRoom(room.id);
  syncUIWithRoom();
}

async function fetchRoomData() {
  if (state.isDemo || !state.room) return;
  const rid = state.room.id;

  const [rRes, pRes, tRes, mRes, vRes] = await Promise.all([
    supabase.from("rooms").select("*").eq("id", rid).single(),
    supabase.from("players").select("*").eq("room_id", rid).order("joined_at", { ascending: true }),
    supabase.from("custom_templates").select("*").eq("room_id", rid).order("created_at", { ascending: true }),
    supabase.from("memes").select("*").eq("room_id", rid).eq("round", state.room.current_round).order("created_at", { ascending: true }),
    supabase.from("votes").select("*").eq("room_id", rid).eq("round", state.room.current_round),
  ]);

  if (rRes.data) {
    const prevDisabled = state.room?.disabled_templates;
    const prevRerolls = state.room?.max_rerolls;
    state.room = rRes.data;
    if (state.room.disabled_templates === undefined && Array.isArray(prevDisabled)) {
      state.room.disabled_templates = prevDisabled;
    }
    if (state.room.max_rerolls === undefined && prevRerolls !== undefined) {
      state.room.max_rerolls = prevRerolls;
    }
  }
  if (pRes.data) state.players = pRes.data;
  if (tRes.data) state.customTemplates = tRes.data;
  if (mRes.data) state.memes = mRes.data;
  if (vRes.data) state.votes = vRes.data;

  // Check if current player was kicked
  const me = state.players.find((p) => p.id === state.playerId);
  if (me && me.kicked) {
    toast("Du wurdest vom Host aus dem Raum entfernt.", "error");
    leaveRoom();
  }
}

function upsertById(arr, item) {
  if (!item || !item.id) return arr;
  const idx = arr.findIndex((x) => x.id === item.id);
  if (idx >= 0) {
    const copy = [...arr];
    copy[idx] = { ...copy[idx], ...item };
    return copy;
  }
  return [...arr, item];
}

function subscribeToRoom(roomId) {
  if (state.channel) {
    supabase.removeChannel(state.channel);
  }
  state.channel = supabase
    .channel(`room-${roomId}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "rooms", filter: `id=eq.${roomId}` }, (payload) => {
      if (payload.eventType === "DELETE") {
        toast("Der Raum wurde geschlossen.", "info");
        leaveRoom();
        return;
      }
      if (payload.new) {
        const prevRound = state.room?.current_round;
        const prevDisabled = state.room?.disabled_templates;
        const prevRerolls = state.room?.max_rerolls;
        state.room = { ...state.room, ...payload.new };
        if (state.room.disabled_templates === undefined && Array.isArray(prevDisabled)) {
          state.room.disabled_templates = prevDisabled;
        }
        if (state.room.max_rerolls === undefined && prevRerolls !== undefined) {
          state.room.max_rerolls = prevRerolls;
        }
        if (payload.new.current_round && payload.new.current_round !== prevRound) {
          state.memes = [];
          state.votes = [];
        }
        syncUIWithRoom();
      }
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "players", filter: `room_id=eq.${roomId}` }, (payload) => {
      if (payload.eventType === "DELETE" && payload.old?.id) {
        state.players = state.players.filter((p) => p.id !== payload.old.id);
      } else if (payload.new) {
        state.players = upsertById(state.players, payload.new);
        if (payload.new.id === state.playerId && payload.new.kicked) {
          toast("Du wurdest vom Host aus dem Raum entfernt.", "error");
          leaveRoom();
          return;
        }
      }
      if (state.room?.status === "lobby") renderLobby();
      else if (state.room?.status === "round_end" || state.room?.status === "podium") renderPodiumScreen();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "custom_templates", filter: `room_id=eq.${roomId}` }, (payload) => {
      if (payload.eventType === "DELETE" && payload.old?.id) {
        state.customTemplates = state.customTemplates.filter((t) => t.id !== payload.old.id);
      } else if (payload.new) {
        state.customTemplates = upsertById(state.customTemplates, payload.new);
      }
      renderTemplateGallery();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "memes", filter: `room_id=eq.${roomId}` }, (payload) => {
      if (payload.eventType === "DELETE" && payload.old?.id) {
        state.memes = state.memes.filter((m) => m.id !== payload.old.id);
      } else if (payload.new && payload.new.round === state.room?.current_round) {
        state.memes = upsertById(state.memes, payload.new);
      }
      if (state.room?.status === "creating") {
        updateCreateProgress();
        checkAutoAdvanceToVoting();
      } else if (state.room?.status === "voting") {
        renderVotingScreen();
      }
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "votes", filter: `room_id=eq.${roomId}` }, (payload) => {
      if (payload.eventType === "DELETE" && payload.old?.id) {
        state.votes = state.votes.filter((v) => v.id !== payload.old.id);
      } else if (payload.new && payload.new.round === state.room?.current_round) {
        state.votes = upsertById(state.votes, payload.new);
      }
      if (state.room?.status === "voting") renderVotingScreen();
    })
    .on("broadcast", { event: "reaction" }, ({ payload }) => {
      if (payload?.emoji) spawnFloatingEmoji(payload.emoji);
    })
    .subscribe();
}

async function cleanupOnLeave(room, playerId, players) {
  if (!room || !supabase) return;
  const remainingOthers = players.filter((p) => !p.kicked && p.id !== playerId).length;
  const shouldDeleteRoom = remainingOthers === 0 || (room.host_id === playerId && room.status === "podium");

  try {
    if (shouldDeleteRoom) {
      await supabase.from("rooms").delete().eq("id", room.id);
    } else {
      await supabase.from("players").delete().eq("id", playerId);
    }
  } catch {
    // ignore cleanup errors
  }
}

window.addEventListener("pagehide", () => {
  if (state.isDemo || !state.room) return;
  const cfg = window.MEMEKLASSE_CONFIG || {};
  if (!cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) return;

  const remainingOthers = state.players.filter((p) => !p.kicked && p.id !== state.playerId).length;
  const shouldDeleteRoom = remainingOthers === 0 || (state.room.host_id === state.playerId && state.room.status === "podium");
  const url = shouldDeleteRoom
    ? `${cfg.SUPABASE_URL}/rest/v1/rooms?id=eq.${state.room.id}`
    : `${cfg.SUPABASE_URL}/rest/v1/players?id=eq.${state.playerId}`;

  fetch(url, {
    method: "DELETE",
    keepalive: true,
    headers: {
      apikey: cfg.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${cfg.SUPABASE_ANON_KEY}`,
    },
  }).catch(() => {});
});

async function leaveRoom() {
  clearInterval(state.timerInterval);
  clearInterval(state.voteTimerInterval);
  if (state.channel && supabase) {
    supabase.removeChannel(state.channel);
  }
  const prevRoom = state.room;
  const prevPlayers = state.players;
  const prevIsDemo = state.isDemo;

  state.channel = null;
  state.room = null;
  state.players = [];
  state.memes = [];
  state.votes = [];
  state.customTemplates = [];
  state.isDemo = false;
  showScreen("screen-home");

  if (!prevIsDemo && prevRoom) {
    await cleanupOnLeave(prevRoom, state.playerId, prevPlayers);
  }
  loadPublicLobbies();
}

// ==================== SOLO BOT DEMO MODE ====================
function startSoloDemo() {
  const name = $("input-player-name").value.trim() || "Du";
  state.playerName = name;
  state.isDemo = true;

  const roomId = "demo-room";
  state.room = {
    id: roomId,
    code: "DEMO99",
    host_id: state.playerId,
    status: "lobby",
    mode: "normal",
    round_time: 45,
    total_rounds: 3,
    current_round: 1,
    phase_ends_at: null,
    shared_template_id: null,
    current_meme_index: 0,
  };

  state.players = [
    { id: state.playerId, room_id: roomId, name: state.playerName, avatar: state.playerAvatar, score: 0, is_host: true, kicked: false },
    ...BOT_PLAYERS.map((b, i) => ({
      id: `bot-${i}`,
      room_id: roomId,
      name: b.name,
      avatar: b.avatar,
      score: 0,
      is_host: false,
      kicked: false,
    })),
  ];
  state.customTemplates = [];
  state.memes = [];
  state.votes = [];
  toast("Solo-Test mit 3 Klassen-Bots gestartet!", "success");
  syncUIWithRoom();
}

// ==================== UI SYNC ====================
let lastRenderedStatus = "";
let lastRenderedRound = 0;

function syncUIWithRoom() {
  const room = state.room;
  if (!room) return;

  const phaseChanged = room.status !== lastRenderedStatus || room.current_round !== lastRenderedRound;
  lastRenderedStatus = room.status;
  lastRenderedRound = room.current_round;

  if (room.status === "lobby") {
    showScreen("screen-lobby");
    renderLobby();
  } else if (room.status === "creating") {
    showScreen("screen-create");
    if (phaseChanged) initCreatePhase();
    updateCreateProgress();
  } else if (room.status === "voting") {
    showScreen("screen-vote");
    renderVotingScreen();
  } else if (room.status === "round_end" || room.status === "podium") {
    showScreen("screen-podium");
    renderPodiumScreen();
  }
}

function drawQrToCanvas(canvas, text) {
  if (!canvas || typeof window.qrcode !== "function") return;
  const qr = window.qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  const size = canvas.width;
  const pad = 6;
  const cell = (size - pad * 2) / count;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "#18181B";
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.isDark(r, c)) {
        ctx.fillRect(Math.floor(pad + c * cell), Math.floor(pad + r * cell), Math.ceil(cell), Math.ceil(cell));
      }
    }
  }
}

function getRoomInviteUrl() {
  if (!state.room) return window.location.href;
  return `${window.location.origin}${window.location.pathname}?room=${state.room.code}`;
}

function openQrModal() {
  if (!state.room) return;
  $("modal-qr-code-text").textContent = state.room.code;
  drawQrToCanvas($("modal-qr-canvas"), getRoomInviteUrl());
  $("modal-qr").classList.remove("hidden");
}

// ==================== LOBBY ====================
function renderLobby() {
  const room = state.room;
  const activePlayers = state.players.filter((p) => !p.kicked);

  $("lobby-room-code").textContent = room.code;
  drawQrToCanvas($("lobby-qr-canvas"), getRoomInviteUrl());
  $("lobby-player-count").textContent = activePlayers.length;
  $("lobby-host-hint").textContent = isHost() ? "👑 Du bist Host" : "Spieler";

  const list = $("lobby-player-list");
  list.innerHTML = "";
  activePlayers.forEach((p) => {
    const li = document.createElement("li");
    li.className = "player-item";
    li.innerHTML = `
      <div class="player-item-left">
        <span class="player-avatar">${p.avatar}</span>
        <span>${escapeHtml(p.name)} ${p.id === room.host_id ? "👑" : ""} ${p.id === state.playerId ? "(Du)" : ""}</span>
      </div>
    `;
    if (isHost() && p.id !== state.playerId) {
      const kickBtn = document.createElement("button");
      kickBtn.className = "btn btn-sm btn-danger";
      kickBtn.textContent = "Kicken";
      kickBtn.addEventListener("click", () => kickPlayer(p.id));
      li.appendChild(kickBtn);
    }
    list.appendChild(li);
  });

  if (isHost()) {
    $("host-settings-panel").classList.remove("hidden");
    $("guest-waiting-panel").classList.add("hidden");
    $("select-mode").value = room.mode;
    $("select-rounds").value = String(room.total_rounds);
    $("select-time").value = String(room.round_time);
    $("select-rerolls").value = String(room.max_rerolls ?? 1);
    $("checkbox-is-public").checked = room.is_public !== false;
    $("checkbox-anon-voting").checked = room.anon_voting !== false;
  } else {
    $("host-settings-panel").classList.add("hidden");
    $("guest-waiting-panel").classList.remove("hidden");
    const modeLabel = { normal: "Normal", same_meme: "Gleiches Meme", relaxed: "Entspannt", tournament: "K.O.-Turnier" }[room.mode] || room.mode;
    const rerollsVal = room.mode === "relaxed" ? 99 : (room.max_rerolls ?? 1);
    const rerollLabel = rerollsVal > 10 ? "∞" : `${rerollsVal}x`;
    const anonLabel = room.anon_voting !== false ? "Anonym 🙈" : "Offen";
    $("guest-settings-summary").textContent = `Modus: ${modeLabel} • ${room.total_rounds} Runden • ${room.round_time === 0 ? "Kein Limit" : room.round_time + "s"} • Wechsel: ${rerollLabel} • Voting: ${anonLabel}`;
  }

  renderTemplateGallery();
}

function renderTemplateGallery() {
  const all = getAllTemplates();
  const disabled = getDisabledSet();
  const enabledCount = all.filter((t) => !disabled.has(t.id)).length;

  const countBadge = $("template-count");
  countBadge.textContent = `${enabledCount} / ${all.length} aktiv`;
  countBadge.className = `badge ${enabledCount > 0 ? "badge-ok" : "badge-warn"}`;

  // Category tabs with counts
  const tabsEl = $("template-category-tabs");
  tabsEl.innerHTML = "";
  TEMPLATE_CATEGORIES.forEach((cat) => {
    const inCat = cat.id === "all" ? all : all.filter((t) => t.category === cat.id);
    const activeInCat = inCat.filter((t) => !disabled.has(t.id)).length;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `cat-tab ${state.activeCategory === cat.id ? "active" : ""}`;
    btn.textContent = `${cat.label} (${activeInCat}/${inCat.length})`;
    btn.addEventListener("click", () => {
      state.activeCategory = cat.id;
      renderTemplateGallery();
    });
    tabsEl.appendChild(btn);
  });

  $("btn-random-20").classList.toggle("hidden", !isHost());
  $("btn-enable-category").classList.toggle("hidden", !isHost());
  $("btn-disable-category").classList.toggle("hidden", !isHost());

  let filtered = state.activeCategory === "all"
    ? all
    : all.filter((t) => t.category === state.activeCategory);

  if (state.templateSearch) {
    filtered = filtered.filter((t) => t.name.toLowerCase().includes(state.templateSearch));
  }

  const gal = $("lobby-template-gallery");
  gal.innerHTML = "";
  if (filtered.length === 0) {
    gal.innerHTML = `<p class="muted-text">Keine Vorlagen gefunden.</p>`;
    return;
  }

  filtered.forEach((t) => {
    const isOff = disabled.has(t.id);
    const card = document.createElement("div");
    card.className = `template-thumb ${isOff ? "disabled" : ""} ${isHost() ? "clickable" : ""}`;
    card.title = isHost() ? "Klicken zum Aktivieren/Deaktivieren" : t.name;
    card.innerHTML = `
      <span class="template-status-pill">${isOff ? "Aus" : "Aktiv"}</span>
      <img src="${escapeHtml(t.imageUrl)}" alt="${escapeHtml(t.name)}" loading="lazy" />
      <div class="template-thumb-name">${t.isCustom ? "⭐ " : ""}${escapeHtml(t.name)}</div>
    `;
    if (t.isCustom) {
      if (isHost()) {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "template-del-btn";
        delBtn.textContent = "🗑️";
        delBtn.title = "Eigene Vorlage löschen";
        delBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          deleteCustomTemplate(t.id);
        });
        card.appendChild(delBtn);
      }
      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "template-edit-btn";
      editBtn.textContent = "📐 Textfelder";
      editBtn.title = "Textfelder für dieses Bild einstellen";
      editBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        openBoxEditor(t);
      });
      card.appendChild(editBtn);
    }
    if (isHost()) {
      card.addEventListener("click", () => toggleTemplateEnabled(t.id));
    }
    gal.appendChild(card);
  });
}

async function enableRandom20Templates() {
  if (!isHost()) return;
  const all = getAllTemplates();
  const shuffled = [...all].sort(() => Math.random() - 0.5);
  const picked = new Set(shuffled.slice(0, 20).map((t) => t.id));
  const nextDisabled = new Set(all.filter((t) => !picked.has(t.id)).map((t) => t.id));
  await saveDisabledTemplates(nextDisabled);
  toast("20 zufällige Vorlagen aktiviert!", "success");
}

// ==================== CUSTOM TEMPLATE BOX EDITOR ====================
const boxEditor = {
  templateId: null,
  boxes: [],
  selectedIdx: 0,
};

function bindBoxEditorEvents() {
  $("btn-close-box-editor").addEventListener("click", closeBoxEditor);
  $("modal-box-editor").querySelector(".modal-backdrop").addEventListener("click", closeBoxEditor);

  document.querySelectorAll("[data-preset]").forEach((btn) => {
    btn.addEventListener("click", () => applyBoxPreset(btn.dataset.preset));
  });

  $("btn-add-custom-box").addEventListener("click", () => {
    if (boxEditor.boxes.length >= 6) {
      toast("Maximal 6 Textfelder pro Vorlage!", "error");
      return;
    }
    boxEditor.boxes.push({
      label: `Feld ${boxEditor.boxes.length + 1}`,
      placeholder: "Text...",
      x: 20,
      y: 35,
      w: 50,
      h: 22,
      color: "#FFFFFF",
      stroke: true,
    });
    boxEditor.selectedIdx = boxEditor.boxes.length - 1;
    renderBoxEditorUI();
  });

  $("btn-delete-custom-box").addEventListener("click", () => {
    if (boxEditor.boxes.length <= 1) {
      toast("Mindestens 1 Textfeld muss bleiben!", "error");
      return;
    }
    boxEditor.boxes.splice(boxEditor.selectedIdx, 1);
    boxEditor.selectedIdx = Math.max(0, boxEditor.selectedIdx - 1);
    renderBoxEditorUI();
  });

  const bindField = (id, prop, isNum = false, isBool = false) => {
    $(id).addEventListener("input", (e) => {
      const box = boxEditor.boxes[boxEditor.selectedIdx];
      if (!box) return;
      let val = e.target.value;
      if (isNum) val = parseInt(val, 10);
      if (isBool) val = val === "true";
      box[prop] = val;
      if (prop === "stroke") box.color = val ? "#FFFFFF" : "#18181B";
      renderBoxEditorPreview();
      if (prop === "label") renderBoxEditorTabs();
      updateBoxSlidersLabels();
    });
  };

  bindField("input-box-label", "label");
  bindField("input-box-x", "x", true);
  bindField("input-box-y", "y", true);
  bindField("input-box-w", "w", true);
  bindField("input-box-h", "h", true);
  bindField("select-box-stroke", "stroke", false, true);

  $("box-editor-stage").addEventListener("click", (e) => {
    const rect = $("box-editor-stage").getBoundingClientRect();
    const clickX = ((e.clientX - rect.left) / rect.width) * 100;
    const clickY = ((e.clientY - rect.top) / rect.height) * 100;
    const box = boxEditor.boxes[boxEditor.selectedIdx];
    if (!box) return;
    box.x = Math.max(0, Math.min(85, Math.round(clickX - box.w / 2)));
    box.y = Math.max(0, Math.min(85, Math.round(clickY - box.h / 2)));
    renderBoxEditorUI();
  });

  $("btn-save-custom-boxes").addEventListener("click", saveCustomBoxes);
}

function openBoxEditor(tpl, mode = "template") {
  boxEditor.mode = mode;
  boxEditor.templateId = tpl.id;
  const sourceBoxes = mode === "meme" && state.editorCustomBoxes
    ? state.editorCustomBoxes
    : getBoxesForTemplate(tpl.id);
  boxEditor.boxes = JSON.parse(JSON.stringify(sourceBoxes));
  boxEditor.selectedIdx = 0;
  $("box-editor-tpl-name").textContent = tpl.name;
  $("box-editor-img").src = tpl.imageUrl;
  $("modal-box-editor").classList.remove("hidden");
  renderBoxEditorUI();
}

function closeBoxEditor() {
  $("modal-box-editor").classList.add("hidden");
}

function applyBoxPreset(preset) {
  if (preset === "classic") {
    boxEditor.boxes = JSON.parse(JSON.stringify(DEFAULT_BOXES));
  } else if (preset === "split-lr") {
    boxEditor.boxes = [
      { label: "Links", placeholder: "Linke Seite", x: 3, y: 6, w: 45, h: 28, color: "#FFFFFF", stroke: true },
      { label: "Rechts", placeholder: "Rechte Seite", x: 52, y: 6, w: 45, h: 28, color: "#FFFFFF", stroke: true },
    ];
  } else if (preset === "drake") {
    boxEditor.boxes = [
      { label: "Oben rechts", placeholder: "Nein", x: 51, y: 5, w: 46, h: 40, color: "#18181B", stroke: false },
      { label: "Unten rechts", placeholder: "Ja", x: 51, y: 55, w: 46, h: 40, color: "#18181B", stroke: false },
    ];
  } else if (preset === "three") {
    boxEditor.boxes = [
      { label: "Oben", placeholder: "1. Text", x: 4, y: 4, w: 92, h: 24, color: "#FFFFFF", stroke: true },
      { label: "Mitte", placeholder: "2. Text", x: 4, y: 38, w: 92, h: 24, color: "#FFFFFF", stroke: true },
      { label: "Unten", placeholder: "3. Text", x: 4, y: 72, w: 92, h: 24, color: "#FFFFFF", stroke: true },
    ];
  } else if (preset === "grid4") {
    boxEditor.boxes = [
      { label: "Oben links", placeholder: "1", x: 3, y: 4, w: 45, h: 40, color: "#FFFFFF", stroke: true },
      { label: "Oben rechts", placeholder: "2", x: 52, y: 4, w: 45, h: 40, color: "#FFFFFF", stroke: true },
      { label: "Unten links", placeholder: "3", x: 3, y: 55, w: 45, h: 40, color: "#FFFFFF", stroke: true },
      { label: "Unten rechts", placeholder: "4", x: 52, y: 55, w: 45, h: 40, color: "#FFFFFF", stroke: true },
    ];
  }
  boxEditor.selectedIdx = 0;
  renderBoxEditorUI();
}

function renderBoxEditorUI() {
  $("box-editor-count-label").textContent = `Felder (${boxEditor.boxes.length})`;
  renderBoxEditorTabs();
  const box = boxEditor.boxes[boxEditor.selectedIdx];
  if (box) {
    $("input-box-label").value = box.label;
    $("input-box-x").value = box.x;
    $("input-box-y").value = box.y;
    $("input-box-w").value = box.w;
    $("input-box-h").value = box.h;
    $("select-box-stroke").value = String(Boolean(box.stroke));
    updateBoxSlidersLabels();
  }
  renderBoxEditorPreview();
}

function updateBoxSlidersLabels() {
  const box = boxEditor.boxes[boxEditor.selectedIdx];
  if (!box) return;
  $("lbl-box-x").textContent = box.x;
  $("lbl-box-y").textContent = box.y;
  $("lbl-box-w").textContent = box.w;
  $("lbl-box-h").textContent = box.h;
}

function renderBoxEditorTabs() {
  const tabs = $("box-editor-tabs");
  tabs.innerHTML = "";
  boxEditor.boxes.forEach((b, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `cat-tab ${idx === boxEditor.selectedIdx ? "active" : ""}`;
    btn.textContent = `${idx + 1}. ${b.label}`;
    btn.addEventListener("click", () => {
      boxEditor.selectedIdx = idx;
      renderBoxEditorUI();
    });
    tabs.appendChild(btn);
  });
}

function renderBoxEditorPreview() {
  const layer = $("box-editor-layer");
  layer.innerHTML = "";
  boxEditor.boxes.forEach((b, idx) => {
    const div = document.createElement("div");
    div.className = `meme-box-text ${b.stroke ? "has-stroke" : "no-stroke"} box-editor-outline ${idx === boxEditor.selectedIdx ? "selected-box" : ""}`;
    div.style.left = `${b.x}%`;
    div.style.top = `${b.y}%`;
    div.style.width = `${b.w}%`;
    div.style.height = `${b.h}%`;
    div.style.fontSize = "16px";
    div.textContent = b.label;
    layer.appendChild(div);
  });
}

async function saveCustomBoxes() {
  if (boxEditor.mode === "meme") {
    state.editorCustomBoxes = JSON.parse(JSON.stringify(boxEditor.boxes));
    state.editorTexts = state.editorCustomBoxes.map((_, i) => state.editorTexts[i] || "");
    buildEditorInputs(state.editorCustomBoxes);
    updateEditorPreview();
    closeBoxEditor();
    toast("Textfelder für dein Meme angepasst!", "success");
    return;
  }

  const tpl = state.customTemplates.find((t) => t.id === boxEditor.templateId);
  if (tpl) {
    tpl.boxes = boxEditor.boxes;
  }
  if (!state.isDemo && tpl) {
    const { error } = await supabase
      .from("custom_templates")
      .update({ boxes: boxEditor.boxes })
      .eq("id", tpl.id);
    if (error && error.message?.includes("boxes")) {
      toast("Hinweis: Führe schema.sql aus, um Textfelder in Supabase zu speichern.", "error");
    }
  }
  closeBoxEditor();
  toast("Textfelder gespeichert!", "success");
}

async function deleteCustomTemplate(id) {
  if (!isHost()) return;
  if (state.isDemo) {
    state.customTemplates = state.customTemplates.filter((t) => t.id !== id);
    renderTemplateGallery();
    return;
  }
  await supabase.from("custom_templates").delete().eq("id", id);
}

async function saveDisabledTemplates(nextSet) {
  const arr = Array.from(nextSet);
  state.room.disabled_templates = arr;
  renderTemplateGallery();

  if (!state.isDemo) {
    const { error } = await supabase
      .from("rooms")
      .update({ disabled_templates: arr })
      .eq("id", state.room.id);
    if (error && error.message?.includes("disabled_templates")) {
      toast("Hinweis: Führe das aktualisierte schema.sql in Supabase aus, um Vorlagen-Filter für alle zu speichern.", "error");
    }
  }
}

async function toggleTemplateEnabled(templateId) {
  if (!isHost()) return;
  const disabled = getDisabledSet();
  if (disabled.has(templateId)) {
    disabled.delete(templateId);
  } else {
    disabled.add(templateId);
  }
  await saveDisabledTemplates(disabled);
}

async function setCategoryEnabled(enable) {
  if (!isHost()) return;
  const all = getAllTemplates();
  const targets = state.activeCategory === "all"
    ? all
    : all.filter((t) => t.category === state.activeCategory);

  const disabled = getDisabledSet();
  targets.forEach((t) => {
    if (enable) disabled.delete(t.id);
    else disabled.add(t.id);
  });
  await saveDisabledTemplates(disabled);
}

async function updateHostSettings() {
  if (!isHost()) return;
  const mode = $("select-mode").value;
  const total_rounds = parseInt($("select-rounds").value, 10);
  const round_time = mode === "relaxed" ? 0 : parseInt($("select-time").value, 10);
  const max_rerolls = parseInt($("select-rerolls").value, 10);
  const is_public = $("checkbox-is-public").checked;
  const anon_voting = $("checkbox-anon-voting").checked;

  state.room.mode = mode;
  state.room.total_rounds = total_rounds;
  state.room.round_time = round_time;
  state.room.max_rerolls = isNaN(max_rerolls) ? 1 : max_rerolls;
  state.room.is_public = is_public;
  state.room.anon_voting = anon_voting;

  if (!state.isDemo) {
    const { error } = await supabase
      .from("rooms")
      .update({ mode, total_rounds, round_time, max_rerolls: state.room.max_rerolls, is_public, anon_voting })
      .eq("id", state.room.id);
    if (error) {
      await supabase.from("rooms").update({ mode, total_rounds, round_time }).eq("id", state.room.id);
    }
  }
}

async function kickPlayer(playerId) {
  if (!isHost()) return;
  if (state.isDemo) {
    state.players = state.players.filter((p) => p.id !== playerId);
    renderLobby();
    return;
  }
  await supabase.from("players").update({ kicked: true }).eq("id", playerId);
}

// ==================== CUSTOM TEMPLATE UPLOADS ====================
async function handleFileUpload(e) {
  const files = Array.from(e.target.files || []);
  if (files.length === 0) return;

  let uploaded = 0;
  for (const file of files) {
    try {
      const dataUrl = await compressImageToDataUrl(file, 480);
      const name = file.name.replace(/\.[^.]+$/, "").slice(0, 26) || "Eigenes Bild";
      await addCustomTemplate(name, dataUrl);
      uploaded++;
    } catch (err) {
      // skip invalid file
    }
  }
  if (uploaded > 0) {
    toast(`${uploaded} eigene Vorlage(n) hochgeladen!`, "success");
    state.activeCategory = "custom";
    renderTemplateGallery();
  } else {
    toast("Bild(er) konnten nicht geladen werden.", "error");
  }
  e.target.value = "";
}

async function handleAddExternalUrl() {
  const url = $("input-external-url").value.trim();
  const name = $("input-external-name").value.trim() || "Externes GIF/Bild";
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    toast("Bitte gib eine gültige https:// Bild- oder GIF-URL ein.", "error");
    return;
  }
  await addCustomTemplate(name, url);
  $("input-external-url").value = "";
  $("input-external-name").value = "";
  toast("Externe Vorlage hinzugefügt!", "success");
}

async function addCustomTemplate(name, imageUrl) {
  if (state.isDemo) {
    state.customTemplates.push({
      id: "custom-" + Date.now(),
      room_id: state.room.id,
      name,
      image_url: imageUrl,
      created_by: state.playerName,
    });
    renderTemplateGallery();
    return;
  }

  const { error } = await supabase.from("custom_templates").insert({
    room_id: state.room.id,
    name,
    image_url: imageUrl,
    created_by: state.playerName,
  });
  if (error) toast(`Fehler beim Speichern: ${error.message}`, "error");
}

function compressImageToDataUrl(file, maxSize) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.7));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// ==================== GAME START & CREATE PHASE ====================
async function handleStartGame() {
  if (!isHost()) return;
  const activePlayers = state.players.filter((p) => !p.kicked);
  if (activePlayers.length < 2) {
    toast("Mindestens 2 Spieler nötig! (Oder nutze Solo-Test mit Bots)", "error");
    return;
  }
  if (getEnabledTemplates().length === 0) {
    toast("Bitte aktiviere mindestens 1 Meme-Vorlage!", "error");
    return;
  }

  await startRound(1);
}

async function startRound(roundNum) {
  const pool = getEnabledTemplates();
  const all = pool.length > 0 ? pool : getAllTemplates();
  const shared = all[Math.floor(Math.random() * all.length)];
  const endsAt = state.room.round_time > 0
    ? new Date(Date.now() + state.room.round_time * 1000).toISOString()
    : null;

  state.memes = [];
  state.votes = [];
  state.submittedThisRound = false;
  state.buddyUsedThisRound = false;

  if (state.isDemo) {
    state.room.status = "creating";
    state.room.current_round = roundNum;
    state.room.shared_template_id = shared.id;
    state.room.phase_ends_at = endsAt;
    state.room.current_meme_index = 0;
    generateBotMemes(roundNum, shared);
    syncUIWithRoom();
    return;
  }

  await supabase
    .from("rooms")
    .update({
      status: "creating",
      current_round: roundNum,
      shared_template_id: shared.id,
      phase_ends_at: endsAt,
      current_meme_index: 0,
    })
    .eq("id", state.room.id);
}

function generateBotMemes(roundNum, sharedTemplate) {
  const pool = getEnabledTemplates();
  const all = pool.length > 0 ? pool : getAllTemplates();
  state.players
    .filter((p) => p.id.startsWith("bot-"))
    .forEach((bot) => {
      const tpl = state.room.mode === "same_meme" ? sharedTemplate : all[Math.floor(Math.random() * all.length)];
      const cap = BOT_CAPTIONS[Math.floor(Math.random() * BOT_CAPTIONS.length)];
      state.memes.push({
        id: `meme-${bot.id}-r${roundNum}`,
        room_id: state.room.id,
        round: roundNum,
        player_id: bot.id,
        template_id: tpl.id,
        image_url: tpl.imageUrl,
        top_text: cap.top,
        bottom_text: cap.bottom,
        caption_style: "classic",
        font_size: 30,
        skipped: false,
      });
    });
}

function encodeMemeTexts(texts, color = "auto", font = "impact", drawing = "", stickers = [], customBoxes = null) {
  return JSON.stringify({ v: 2, texts, color, font, drawing, stickers, customBoxes });
}

function decodeMemeMeta(meme) {
  if (!meme) return { texts: [], color: "auto", font: "impact", drawing: "", stickers: [], customBoxes: null };
  if (typeof meme.top_text === "string" && meme.top_text.startsWith('{"v":2,')) {
    try {
      const parsed = JSON.parse(meme.top_text);
      if (Array.isArray(parsed.texts)) {
        return {
          texts: parsed.texts,
          color: parsed.color || "auto",
          font: parsed.font || "impact",
          drawing: parsed.drawing || "",
          stickers: Array.isArray(parsed.stickers) ? parsed.stickers : [],
          customBoxes: Array.isArray(parsed.customBoxes) ? parsed.customBoxes : null,
        };
      }
    } catch {
      // fallback
    }
  }
  return { texts: [meme.top_text || "", meme.bottom_text || ""], color: "auto", font: "impact", drawing: "", stickers: [], customBoxes: null };
}

function decodeMemeTexts(meme) {
  return decodeMemeMeta(meme).texts;
}

// ==================== DRAW & STICKERS ====================
let drawHistory = [];

function initDrawCanvas() {
  const canvas = $("editor-draw-canvas");
  let drawing = false;

  const getPos = (e) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  canvas.addEventListener("pointerdown", (e) => {
    if (!state.drawMode) return;
    if (canvas.width !== canvas.clientWidth || canvas.height !== canvas.clientHeight) {
      canvas.width = canvas.clientWidth || 480;
      canvas.height = canvas.clientHeight || 360;
    }
    const ctx = canvas.getContext("2d");
    drawHistory.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    if (drawHistory.length > 20) drawHistory.shift();

    drawing = true;
    state.hasDrawing = true;
    const pos = getPos(e);
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
    ctx.strokeStyle = $("input-draw-color").value || "#FF4D4D";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    canvas.setPointerCapture?.(e.pointerId);
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!drawing || !state.drawMode) return;
    const ctx = canvas.getContext("2d");
    const pos = getPos(e);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
  });

  const endDraw = () => { drawing = false; };
  canvas.addEventListener("pointerup", endDraw);
  canvas.addEventListener("pointercancel", endDraw);
}

function undoLastDrawStroke() {
  const canvas = $("editor-draw-canvas");
  if (!canvas.width || !canvas.height) return;
  const ctx = canvas.getContext("2d");
  const prev = drawHistory.pop();
  if (prev) {
    ctx.putImageData(prev, 0, 0);
  } else {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    state.hasDrawing = false;
  }
}

function addEditorSticker(emoji) {
  state.editorStickers.push({
    emoji,
    x: Math.round(35 + Math.random() * 30),
    y: Math.round(35 + Math.random() * 30),
  });
  renderEditorStickers();
  playSound("pop");
}

function renderEditorStickers() {
  const layer = $("editor-stickers-layer");
  layer.innerHTML = "";
  state.editorStickers.forEach((st, idx) => {
    const span = document.createElement("span");
    span.className = "meme-sticker-item removable";
    span.style.left = `${st.x}%`;
    span.style.top = `${st.y}%`;
    span.textContent = st.emoji;
    span.title = "Klicken zum Entfernen";
    span.addEventListener("click", () => {
      state.editorStickers.splice(idx, 1);
      renderEditorStickers();
    });
    layer.appendChild(span);
  });
}

function clearEditorDrawAndStickers() {
  const canvas = $("editor-draw-canvas");
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawHistory = [];
  state.hasDrawing = false;
  state.editorStickers = [];
  renderEditorStickers();
}

function getEditorDrawingDataUrl() {
  if (!state.hasDrawing) return "";
  const canvas = $("editor-draw-canvas");
  if (!canvas.width || !canvas.height) return "";
  const webp = canvas.toDataURL("image/webp", 0.65);
  return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/png");
}

function fitBoxText(div, startSize) {
  let size = startSize;
  div.style.fontSize = `${size}px`;
  // Shrink font size step by step if text overflows box width or height
  while (size > 9 && (div.scrollHeight > div.clientHeight + 1 || div.scrollWidth > div.clientWidth + 1)) {
    size -= 1;
    div.style.fontSize = `${size}px`;
  }
}

function fitAllBoxesInLayer(layer, startSize) {
  layer.querySelectorAll(".meme-box-text").forEach((div) => {
    fitBoxText(div, startSize);
  });
}

function renderStickersIntoLayer(layer, stickers) {
  if (!layer) return;
  layer.innerHTML = "";
  (stickers || []).forEach((st) => {
    const span = document.createElement("span");
    span.className = "meme-sticker-item";
    span.style.left = `${st.x}%`;
    span.style.top = `${st.y}%`;
    span.textContent = st.emoji;
    layer.appendChild(span);
  });
}

function renderMemeIntoStage(prefix, templateId, imageUrl, texts, style, fontSize, color = "auto", font = "impact", drawing = "", stickers = [], customBoxes = null) {
  const imgEl = $(`${prefix}-meme-img`) || $(`${prefix}-template-img`);
  const bar = $(`${prefix}-caption-bar`);
  const layer = $(`${prefix}-boxes-layer`);
  const drawImg = $(`${prefix}-draw-img`);
  const stickerLayer = $(`${prefix}-stickers-layer`);
  const boxes = Array.isArray(customBoxes) && customBoxes.length > 0 ? customBoxes : getBoxesForTemplate(templateId);
  const fsize = fontSize || 26;

  if (drawImg) {
    if (drawing) {
      drawImg.src = drawing;
      drawImg.classList.remove("hidden");
    } else {
      drawImg.src = "";
      drawImg.classList.add("hidden");
    }
  }
  if (stickerLayer && prefix !== "editor") {
    renderStickersIntoLayer(stickerLayer, stickers);
  }

  if (style === "modern") {
    if (imgEl && imageUrl && imgEl.src !== imageUrl) imgEl.src = imageUrl;
    bar.classList.remove("hidden");
    bar.textContent = texts.map((t) => (t || "").trim()).filter(Boolean).join(" — ") || "Dein Text hier...";
    layer.innerHTML = "";
    return;
  }

  bar.classList.add("hidden");
  layer.innerHTML = "";

  boxes.forEach((box, idx) => {
    const val = (texts[idx] || "").trim();
    if (!val) return;
    const div = document.createElement("div");

    const useStroke = color === "black" ? false : (color === "white" || color === "yellow" ? true : box.stroke);
    const colorCls = color === "yellow" ? "color-yellow" : "";
    const fontCls = font === "sans" ? "font-sans" : font === "comic" ? "font-comic" : "";

    div.className = `meme-box-text ${useStroke ? "has-stroke" : "no-stroke"} ${colorCls} ${fontCls}`.trim();
    div.style.left = `${box.x}%`;
    div.style.top = `${box.y}%`;
    div.style.width = `${box.w}%`;
    div.style.height = `${box.h}%`;
    div.style.fontSize = `${fsize}px`;
    div.textContent = val;
    layer.appendChild(div);
  });

  if (imgEl && imageUrl) {
    if (imgEl.src !== imageUrl) {
      imgEl.onload = () => fitAllBoxesInLayer(layer, fsize);
      imgEl.src = imageUrl;
    } else if (imgEl.complete) {
      requestAnimationFrame(() => fitAllBoxesInLayer(layer, fsize));
    }
  } else {
    requestAnimationFrame(() => fitAllBoxesInLayer(layer, fsize));
  }
}

function updateRerollButtonLabel() {
  const btn = $("btn-reroll-template");
  if (!btn) return;
  if (state.rerollsLeft > 10) {
    btn.textContent = "🎲 Andere Vorlage (∞)";
    btn.disabled = false;
  } else {
    btn.textContent = `🎲 Andere Vorlage (${state.rerollsLeft}x)`;
    btn.disabled = state.rerollsLeft <= 0;
  }
}

function initCreatePhase() {
  state.submittedThisRound = false;
  state.rerollsLeft = state.room.mode === "relaxed" ? 99 : (state.room.max_rerolls ?? 1);
  state.drawMode = false;
  $("btn-toggle-draw").textContent = "✏️ Zeichnen: Aus";
  $("btn-toggle-draw").classList.remove("btn-accent");
  $("editor-draw-canvas").classList.remove("drawing-active");
  clearEditorDrawAndStickers();

  const pool = getEnabledTemplates();
  const all = pool.length > 0 ? pool : getAllTemplates();
  if (state.room.mode === "same_meme" && state.room.shared_template_id) {
    state.assignedTemplate = all.find((t) => t.id === state.room.shared_template_id) || all[0];
    $("btn-reroll-template").classList.add("hidden");
  } else {
    state.assignedTemplate = all[Math.floor(Math.random() * all.length)];
    $("btn-reroll-template").classList.remove("hidden");
  }

  $("select-caption-style").value = "classic";
  $("select-text-color").value = "auto";
  $("select-font-family").value = "impact";
  $("input-font-size").value = "26";
  $("font-size-label").textContent = "26";
  $("btn-submit-meme").disabled = false;
  $("create-waiting-hint").classList.add("hidden");

  $("create-round-badge").textContent = `Runde ${state.room.current_round} / ${state.room.total_rounds}`;
  const modeLabel = { normal: "Normal", same_meme: "Gleiches Meme", relaxed: "Entspannt", tournament: "K.O.-Turnier" }[state.room.mode];
  $("create-mode-badge").textContent = modeLabel;

  applyTemplateToEditor();
  updateRerollButtonLabel();
  startCreateTimer();
}

function applyTemplateToEditor() {
  const tpl = state.assignedTemplate;
  if (!tpl) return;
  state.editorCustomBoxes = null;
  $("editor-template-img").src = tpl.imageUrl;
  $("editor-template-name").textContent = tpl.name;

  const boxes = getBoxesForTemplate(tpl.id);
  state.editorTexts = boxes.map(() => "");
  buildEditorInputs(boxes);
  updateEditorPreview();
}

function buildEditorInputs(boxes) {
  const container = $("editor-inputs-container");
  container.innerHTML = "";
  boxes.forEach((box, idx) => {
    const wrap = document.createElement("div");
    const label = document.createElement("label");
    label.className = "field-label";
    label.htmlFor = `editor-box-input-${idx}`;
    label.textContent = `${idx + 1}. ${box.label}`;

    const ta = document.createElement("textarea");
    ta.id = `editor-box-input-${idx}`;
    ta.className = "input textarea";
    ta.rows = 2;
    ta.maxLength = 120;
    ta.placeholder = box.placeholder || "Text eingeben...";
    ta.value = state.editorTexts[idx] || "";
    ta.addEventListener("input", (e) => {
      state.editorTexts[idx] = e.target.value;
      updateEditorPreview();
    });

    wrap.appendChild(label);
    wrap.appendChild(ta);
    container.appendChild(wrap);
  });
}

function updateEditorPreview() {
  if (!state.assignedTemplate) return;
  const style = $("select-caption-style").value;
  const size = parseInt($("input-font-size").value, 10) || 26;
  const color = $("select-text-color").value;
  const font = $("select-font-family").value;
  renderMemeIntoStage(
    "editor",
    state.assignedTemplate.id,
    state.assignedTemplate.imageUrl,
    state.editorTexts,
    style,
    size,
    color,
    font,
    "",
    [],
    state.editorCustomBoxes
  );
}

function handleRerollTemplate() {
  if (state.rerollsLeft <= 0) {
    toast("Du hast deine Vorlage in dieser Runde schon einmal getauscht!", "error");
    return;
  }
  const pool = getEnabledTemplates();
  const base = pool.length > 0 ? pool : getAllTemplates();
  const all = base.filter((t) => t.id !== state.assignedTemplate?.id);
  if (all.length === 0) return;
  state.assignedTemplate = all[Math.floor(Math.random() * all.length)];
  state.rerollsLeft--;
  applyTemplateToEditor();
  updateRerollButtonLabel();
  playSound("pop");
}

function lockEditorInputs(locked) {
  document.querySelectorAll("#editor-inputs-container textarea").forEach((el) => {
    el.disabled = locked;
  });
  $("select-caption-style").disabled = locked;
  $("select-text-color").disabled = locked;
  $("select-font-family").disabled = locked;
  $("input-font-size").disabled = locked;
  $("btn-toggle-draw").disabled = locked;
  if (locked) {
    state.drawMode = false;
    $("editor-draw-canvas").classList.remove("drawing-active");
  }
}

function startCreateTimer() {
  clearInterval(state.timerInterval);
  lockEditorInputs(false);
  const timerEl = $("create-timer");
  if (!state.room.phase_ends_at || state.room.round_time === 0) {
    timerEl.textContent = "☕ Kein Limit";
    timerEl.classList.remove("urgent");
    return;
  }

  const tick = () => {
    const remaining = Math.max(0, Math.ceil((new Date(state.room.phase_ends_at).getTime() - Date.now()) / 1000));
    timerEl.textContent = `⏱️ ${remaining}s`;
    timerEl.classList.toggle("urgent", remaining <= 10);

    if (remaining <= 0) {
      clearInterval(state.timerInterval);
      lockEditorInputs(true);
      if (!state.submittedThisRound) {
        toast("⏱️ Zeit um! Dein Meme wird automatisch gesendet.", "info");
        handleSubmitMeme(true);
      }
      if (isHost() && !state.isDemo) {
        setTimeout(() => {
          if (state.room?.status === "creating") {
            advanceToVoting();
          }
        }, 1500);
      }
    }
  };
  tick();
  state.timerInterval = setInterval(tick, 400);
}

async function handleSubmitMeme(isAuto = false) {
  if (state.submittedThisRound) return;
  const cleaned = state.editorTexts.map((t) => (t || "").trim());
  const hasAny = cleaned.some(Boolean);

  if (!hasAny && !isAuto) {
    toast("Schreib mindestens einen kleinen Text in dein Meme!", "error");
    return;
  }

  if (!hasAny && isAuto) {
    cleaned[0] = "...";
  }

  state.submittedThisRound = true;
  $("btn-submit-meme").disabled = true;
  $("create-waiting-hint").classList.remove("hidden");

  const payload = {
    room_id: state.room.id,
    round: state.room.current_round,
    player_id: state.playerId,
    template_id: state.assignedTemplate.id,
    image_url: state.assignedTemplate.isCustom ? state.assignedTemplate.imageUrl : "builtin",
    top_text: encodeMemeTexts(
      cleaned,
      $("select-text-color").value,
      $("select-font-family").value,
      getEditorDrawingDataUrl(),
      state.editorStickers,
      state.editorCustomBoxes
    ),
    bottom_text: cleaned[1] || "",
    caption_style: $("select-caption-style").value,
    font_size: parseInt($("input-font-size").value, 10),
  };

  if (state.isDemo) {
    state.memes.push({ id: `meme-${state.playerId}-r${state.room.current_round}`, ...payload, skipped: false });
    clearInterval(state.timerInterval);
    advanceToVoting();
    return;
  }

  const { data: savedMeme, error } = await supabase
    .from("memes")
    .upsert(payload, { onConflict: "room_id,round,player_id" })
    .select()
    .single();
  if (error) {
    toast(`Fehler beim Absenden: ${error.message}`, "error");
    state.submittedThisRound = false;
    $("btn-submit-meme").disabled = false;
    return;
  }

  if (savedMeme) {
    state.memes = upsertById(state.memes, savedMeme);
  }
  updateCreateProgress();
  checkAutoAdvanceToVoting();
}

function updateCreateProgress() {
  const activeCount = state.players.filter((p) => !p.kicked).length;
  $("create-submitted-count").textContent = `${state.memes.length} / ${activeCount} fertig`;
}

function checkAutoAdvanceToVoting() {
  if (!isHost() || state.room?.status !== "creating") return;
  const activeCount = state.players.filter((p) => !p.kicked).length;
  if (activeCount > 0 && state.memes.length >= activeCount) {
    advanceToVoting();
  }
}

async function advanceToVoting() {
  clearInterval(state.timerInterval);
  if (state.isDemo) {
    state.room.status = "voting";
    state.room.current_meme_index = 0;
    syncUIWithRoom();
    return;
  }
  await supabase.from("rooms").update({ status: "voting", current_meme_index: 0 }).eq("id", state.room.id);
}

// ==================== VOTING PHASE ====================
function getActiveMemesForRound() {
  return state.memes.filter((m) => !m.skipped);
}

let lastVoteIndex = -1;

function startVoteTimer(idx) {
  clearInterval(state.voteTimerInterval);
  const badge = $("vote-timer-badge");
  if (!state.voteTime || state.voteTime <= 0) {
    badge.classList.add("hidden");
    return;
  }
  if (idx === lastVoteIndex) return;
  lastVoteIndex = idx;

  let remaining = state.voteTime;
  badge.classList.remove("hidden");
  badge.textContent = `⏱️ ${remaining}s`;

  state.voteTimerInterval = setInterval(() => {
    remaining -= 1;
    badge.textContent = `⏱️ ${Math.max(0, remaining)}s`;
    if (remaining <= 0) {
      clearInterval(state.voteTimerInterval);
      if (isHost() && state.room?.status === "voting") {
        handleNextMeme();
      }
    }
  }, 1000);
}

function sendLiveReaction(emoji) {
  spawnFloatingEmoji(emoji);
  playSound("pop");
  if (!state.isDemo && state.channel) {
    state.channel.send({
      type: "broadcast",
      event: "reaction",
      payload: { emoji },
    });
  }
}

function spawnFloatingEmoji(emoji) {
  const el = document.createElement("div");
  el.className = "floating-emoji";
  el.textContent = emoji;
  el.style.left = `${15 + Math.random() * 70}vw`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1900);
}

function renderVotingScreen() {
  const activeMemes = getActiveMemesForRound();
  const idx = state.room.current_meme_index || 0;
  const isTournament = state.room.mode === "tournament";

  if (isTournament) {
    const leftIdx = idx * 2;
    const rightIdx = idx * 2 + 1;
    if (activeMemes.length === 0 || leftIdx >= activeMemes.length) {
      if (isHost()) finishVotingRound();
      return;
    }
    if (rightIdx >= activeMemes.length) {
      // Odd number of memes: last meme gets bye, finish round
      if (isHost()) finishVotingRound();
      return;
    }

    $("vote-standard-view").classList.add("hidden");
    $("vote-tournament-view").classList.remove("hidden");

    const leftMeme = activeMemes[leftIdx];
    const rightMeme = activeMemes[rightIdx];
    const totalPairs = Math.floor(activeMemes.length / 2);

    $("vote-round-badge").textContent = `Runde ${state.room.current_round} / ${state.room.total_rounds}`;
    $("vote-index-badge").textContent = `Duell ${idx + 1} von ${totalPairs}`;
    $("vote-author-badge").textContent = "🏆 1v1 K.O.-Duell";
    $("vote-host-controls").classList.toggle("hidden", !isHost());
    $("btn-skip-meme").classList.add("hidden");

    const lMeta = decodeMemeMeta(leftMeme);
    renderMemeIntoStage("duel-left", leftMeme.template_id, getMemeImageUrl(leftMeme), lMeta.texts, leftMeme.caption_style, leftMeme.font_size || 26, lMeta.color, lMeta.font, lMeta.drawing, lMeta.stickers, lMeta.customBoxes);

    const rMeta = decodeMemeMeta(rightMeme);
    renderMemeIntoStage("duel-right", rightMeme.template_id, getMemeImageUrl(rightMeme), rMeta.texts, rightMeme.caption_style, rightMeme.font_size || 26, rMeta.color, rMeta.font, rMeta.drawing, rMeta.stickers, rMeta.customBoxes);

    const lVotes = state.votes.filter((v) => v.meme_id === leftMeme.id).length;
    const rVotes = state.votes.filter((v) => v.meme_id === rightMeme.id).length;
    $("duel-left-votes").textContent = lVotes;
    $("duel-right-votes").textContent = rVotes;

    startVoteTimer(idx);
    return;
  }

  $("vote-standard-view").classList.remove("hidden");
  $("vote-tournament-view").classList.add("hidden");
  $("btn-skip-meme").classList.remove("hidden");

  if (activeMemes.length === 0 || idx >= activeMemes.length) {
    if (isHost()) finishVotingRound();
    return;
  }

  const meme = activeMemes[idx];
  const author = state.players.find((p) => p.id === meme.player_id);

  $("vote-round-badge").textContent = `Runde ${state.room.current_round} / ${state.room.total_rounds}`;
  $("vote-index-badge").textContent = `Meme ${idx + 1} von ${activeMemes.length}`;

  if (isHost()) {
    $("vote-host-controls").classList.remove("hidden");
  } else {
    $("vote-host-controls").classList.add("hidden");
  }

  const meta = decodeMemeMeta(meme);
  renderMemeIntoStage(
    "vote",
    meme.template_id,
    getMemeImageUrl(meme),
    meta.texts,
    meme.caption_style,
    meme.font_size || 26,
    meta.color,
    meta.font,
    meta.drawing,
    meta.stickers,
    meta.customBoxes
  );

  startVoteTimer(idx);

  // Own meme check & Anonymous Voting
  const isOwn = meme.player_id === state.playerId;
  const myVote = state.votes.find((v) => v.meme_id === meme.id && v.voter_id === state.playerId);
  const isAnon = state.room.anon_voting !== false;

  if (isAnon && !isOwn && !myVote) {
    $("vote-author-badge").textContent = "🙈 Von: ??? (Erst abstimmen!)";
  } else {
    $("vote-author-badge").textContent = `Von: ${author ? author.avatar + " " + author.name : "Unbekannt"}`;
  }

  document.querySelectorAll(".vote-btn").forEach((btn) => {
    btn.disabled = isOwn;
    btn.classList.toggle("active-vote", myVote?.reaction === btn.dataset.reaction);
  });

  if (state.buddyUsedThisRound && myVote?.reaction !== "buddy") {
    $("btn-vote-buddy").disabled = true;
  }

  // Live stats
  const memeVotes = state.votes.filter((v) => v.meme_id === meme.id);
  const likes = memeVotes.filter((v) => v.reaction === "like").length;
  const mehs = memeVotes.filter((v) => v.reaction === "meh").length;
  const dislikes = memeVotes.filter((v) => v.reaction === "dislike").length;
  const buddies = memeVotes.filter((v) => v.reaction === "buddy").length;

  const activeVotersCount = Math.max(0, state.players.filter((p) => !p.kicked && p.id !== meme.player_id).length);

  $("vote-live-stats").innerHTML = `
    <span class="badge badge-ok">👍 ${likes}</span>
    <span class="badge badge-yellow">😐 ${mehs}</span>
    <span class="badge badge-neutral">👎 ${dislikes}</span>
    <span class="badge badge-blue">⭐ ${buddies}</span>
    <span class="badge badge-neutral">Abgestimmt: ${memeVotes.length} / ${activeVotersCount}</span>
  `;
}

async function handleVote(reaction) {
  const activeMemes = getActiveMemesForRound();
  const meme = activeMemes[state.room.current_meme_index || 0];
  if (!meme || meme.player_id === state.playerId) return;
  playSound("pop");

  const pointsMap = { like: 100, meh: 25, dislike: -25, buddy: 150 };
  const points = pointsMap[reaction] ?? 0;

  if (reaction === "buddy") {
    state.buddyUsedThisRound = true;
  }

  if (state.isDemo) {
    state.votes = state.votes.filter((v) => !(v.meme_id === meme.id && v.voter_id === state.playerId));
    state.votes.push({
      id: `v-${meme.id}-${state.playerId}`,
      room_id: state.room.id,
      round: state.room.current_round,
      meme_id: meme.id,
      voter_id: state.playerId,
      points,
      reaction,
    });
    // Bots also vote randomly
    state.players
      .filter((p) => p.id.startsWith("bot-") && p.id !== meme.player_id)
      .forEach((bot) => {
        if (!state.votes.some((v) => v.meme_id === meme.id && v.voter_id === bot.id)) {
          const r = ["like", "like", "meh", "dislike"][Math.floor(Math.random() * 4)];
          state.votes.push({
            id: `v-${meme.id}-${bot.id}`,
            room_id: state.room.id,
            round: state.room.current_round,
            meme_id: meme.id,
            voter_id: bot.id,
            points: pointsMap[r],
            reaction: r,
          });
        }
      });
    renderVotingScreen();
    return;
  }

  const { error } = await supabase.from("votes").upsert(
    {
      room_id: state.room.id,
      round: state.room.current_round,
      meme_id: meme.id,
      voter_id: state.playerId,
      points,
      reaction,
    },
    { onConflict: "meme_id,voter_id" }
  );

  if (error) toast(`Vote-Fehler: ${error.message}`, "error");
}

async function handleSkipMeme() {
  if (!isHost()) return;
  const activeMemes = getActiveMemesForRound();
  const meme = activeMemes[state.room.current_meme_index || 0];
  if (!meme) return;

  if (state.isDemo) {
    meme.skipped = true;
    renderVotingScreen();
    return;
  }

  await supabase.from("memes").update({ skipped: true }).eq("id", meme.id);
}

async function handleDuelVote(side) {
  const activeMemes = getActiveMemesForRound();
  const idx = state.room.current_meme_index || 0;
  const leftMeme = activeMemes[idx * 2];
  const rightMeme = activeMemes[idx * 2 + 1];
  if (!leftMeme || !rightMeme) return;

  const chosen = side === "left" ? leftMeme : rightMeme;
  const other = side === "left" ? rightMeme : leftMeme;
  playSound("pop");

  if (state.isDemo) {
    state.votes = state.votes.filter((v) => !(v.voter_id === state.playerId && (v.meme_id === leftMeme.id || v.meme_id === rightMeme.id)));
    state.votes.push({
      id: `duel-${chosen.id}-${state.playerId}`,
      room_id: state.room.id,
      round: state.room.current_round,
      meme_id: chosen.id,
      voter_id: state.playerId,
      points: 150,
      reaction: "like",
    });
    renderVotingScreen();
    return;
  }

  await supabase.from("votes").delete().eq("voter_id", state.playerId).in("meme_id", [leftMeme.id, rightMeme.id]);
  await supabase.from("votes").upsert(
    {
      room_id: state.room.id,
      round: state.room.current_round,
      meme_id: chosen.id,
      voter_id: state.playerId,
      points: 150,
      reaction: "like",
    },
    { onConflict: "meme_id,voter_id" }
  );
  if (other) renderVotingScreen();
}

async function handleNextMeme() {
  if (!isHost()) return;
  clearInterval(state.voteTimerInterval);
  const activeMemes = getActiveMemesForRound();
  const nextIdx = (state.room.current_meme_index || 0) + 1;
  const isTournament = state.room.mode === "tournament";
  const done = isTournament ? (nextIdx * 2 + 1 >= activeMemes.length) : (nextIdx >= activeMemes.length);

  if (done) {
    await finishVotingRound();
    return;
  }

  if (state.isDemo) {
    state.room.current_meme_index = nextIdx;
    renderVotingScreen();
    return;
  }
  await supabase.from("rooms").update({ current_meme_index: nextIdx }).eq("id", state.room.id);
}

async function finishVotingRound() {
  clearInterval(state.voteTimerInterval);
  lastVoteIndex = -1;
  // Tally points from this round's votes
  const roundPointsByPlayer = {};
  state.memes.forEach((m) => {
    if (m.skipped) return;
    const mVotes = state.votes.filter((v) => v.meme_id === m.id);
    const sum = mVotes.reduce((acc, v) => acc + v.points, 0);
    roundPointsByPlayer[m.player_id] = (roundPointsByPlayer[m.player_id] || 0) + sum;
  });

  const isFinal = state.room.current_round >= state.room.total_rounds;
  const nextStatus = isFinal ? "podium" : "round_end";

  if (state.isDemo) {
    state.players.forEach((p) => {
      p.score += roundPointsByPlayer[p.id] || 0;
    });
    state.room.status = nextStatus;
    syncUIWithRoom();
    return;
  }

  // Update each player's score
  for (const p of state.players) {
    const gained = roundPointsByPlayer[p.id] || 0;
    if (gained !== 0) {
      await supabase.from("players").update({ score: p.score + gained }).eq("id", p.id);
    }
  }
  await supabase.from("rooms").update({ status: nextStatus }).eq("id", state.room.id);
}

// ==================== PODIUM / ROUND END ====================
function renderPodiumScreen() {
  const isFinal = state.room.status === "podium";
  const sorted = [...state.players].filter((p) => !p.kicked).sort((a, b) => b.score - a.score);

  $("podium-title").textContent = isFinal ? "🏆 Endergebnis – Siegerehrung!" : `📊 Zwischenstand nach Runde ${state.room.current_round}`;
  $("podium-subtitle").textContent = isFinal
    ? `Herzlichen Glückwunsch, ${sorted[0]?.name || ""}!`
    : `Noch ${state.room.total_rounds - state.room.current_round} Runde(n) zu spielen.`;

  const medals = ["🥇", "🥈", "🥉"];
  const top3El = $("podium-top3");
  top3El.innerHTML = "";
  sorted.slice(0, 3).forEach((p, idx) => {
    const card = document.createElement("div");
    card.className = `podium-place rank-${idx + 1}`;
    card.innerHTML = `
      <div class="podium-medal">${medals[idx]}</div>
      <div style="font-size: 2rem;">${p.avatar}</div>
      <div class="podium-name">${escapeHtml(p.name)}</div>
      <div class="podium-score">${p.score} Punkte</div>
    `;
    top3El.appendChild(card);
  });

  const fullList = $("podium-full-list");
  fullList.innerHTML = "";
  sorted.forEach((p, idx) => {
    const li = document.createElement("li");
    li.className = "score-row";
    li.innerHTML = `<span>#${idx + 1} ${p.avatar} ${escapeHtml(p.name)}</span><span>${p.score} Pkt</span>`;
    fullList.appendChild(li);
  });

  $("btn-next-round").classList.toggle("hidden", !isHost() || isFinal);
  $("btn-play-again").classList.toggle("hidden", !isHost() || !isFinal);

  // Bestes Meme der Runde anzeigen
  const activeMemes = state.memes.filter((m) => !m.skipped);
  let bestMeme = null;
  let bestPoints = -Infinity;
  activeMemes.forEach((m) => {
    const pts = state.votes.filter((v) => v.meme_id === m.id).reduce((acc, v) => acc + v.points, 0);
    if (pts > bestPoints) {
      bestPoints = pts;
      bestMeme = m;
    }
  });

  state.lastBestMeme = bestMeme;
  const showcase = $("best-meme-showcase");
  if (bestMeme) {
    showcase.classList.remove("hidden");
    const author = state.players.find((p) => p.id === bestMeme.player_id);
    const meta = decodeMemeMeta(bestMeme);
    renderMemeIntoStage(
      "best",
      bestMeme.template_id,
      getMemeImageUrl(bestMeme),
      meta.texts,
      bestMeme.caption_style,
      bestMeme.font_size || 26,
      meta.color,
      meta.font,
      meta.drawing,
      meta.stickers,
      meta.customBoxes
    );
    $("best-meme-meta").textContent = `Von ${author ? author.avatar + " " + author.name : "Unbekannt"} • ${bestPoints} Punkte`;
  } else {
    showcase.classList.add("hidden");
  }

  // Klassen-Meme-Galerie (Hall of Fame)
  const hofSec = $("hall-of-fame-section");
  const hofGrid = $("hall-of-fame-grid");
  hofGrid.innerHTML = "";
  if (activeMemes.length > 0) {
    hofSec.classList.remove("hidden");
    activeMemes.forEach((m, i) => {
      const mAuthor = state.players.find((p) => p.id === m.player_id);
      const pts = state.votes.filter((v) => v.meme_id === m.id).reduce((acc, v) => acc + v.points, 0);
      const card = document.createElement("div");
      card.className = "hof-card";
      const prefix = `hof-${i}`;
      card.innerHTML = `
        <div class="hof-card-meta">
          <span>${mAuthor ? mAuthor.avatar + " " + escapeHtml(mAuthor.name) : "Unbekannt"}</span>
          <span>${pts} Pkt</span>
        </div>
        <div class="meme-stage style-classic">
          <div id="${prefix}-caption-bar" class="meme-caption-bar hidden"></div>
          <div class="meme-image-wrap">
            <img id="${prefix}-meme-img" src="" alt="Meme" />
            <img id="${prefix}-draw-img" class="meme-draw-overlay hidden" alt="" />
            <div id="${prefix}-stickers-layer" class="meme-stickers-layer"></div>
            <div id="${prefix}-boxes-layer" class="meme-boxes-layer"></div>
          </div>
        </div>
      `;
      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = "btn btn-sm btn-ghost";
      saveBtn.textContent = "💾 PNG";
      saveBtn.addEventListener("click", () => downloadMemeAsPng(m));
      card.appendChild(saveBtn);
      hofGrid.appendChild(card);

      const mMeta = decodeMemeMeta(m);
      renderMemeIntoStage(
        prefix,
        m.template_id,
        getMemeImageUrl(m),
        mMeta.texts,
        m.caption_style,
        Math.min(20, m.font_size || 20),
        mMeta.color,
        mMeta.font,
        mMeta.drawing,
        mMeta.stickers,
        mMeta.customBoxes
      );
    });
  } else {
    hofSec.classList.add("hidden");
  }

  if (isFinal) {
    launchConfetti();
    playSound("fanfare");
  }
}

function wrapLines(ctx, text, maxW) {
  const words = text.split(/\s+/);
  const lines = [];
  let current = "";
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxW || !current) {
      current = test;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function downloadMemeAsPng(meme) {
  const meta = decodeMemeMeta(meme);
  const texts = meta.texts;
  const boxes = Array.isArray(meta.customBoxes) && meta.customBoxes.length > 0
    ? meta.customBoxes
    : getBoxesForTemplate(meme.template_id);
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = async () => {
    const w = img.naturalWidth || 600;
    const h = img.naturalHeight || 450;
    const barHeight = meme.caption_style === "modern" ? 76 : 0;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h + barHeight;
    const ctx = canvas.getContext("2d");

    if (barHeight > 0) {
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, w, barHeight);
      ctx.fillStyle = "#18181B";
      ctx.font = "800 24px sans-serif";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      const txt = texts.map((t) => (t || "").trim()).filter(Boolean).join(" — ");
      ctx.fillText(txt, 16, barHeight / 2, w - 32);
    }

    ctx.drawImage(img, 0, barHeight, w, h);

    // Draw freehand drawing overlay if present
    if (meta.drawing) {
      await new Promise((res) => {
        const dImg = new Image();
        dImg.onload = () => {
          ctx.drawImage(dImg, 0, barHeight, w, h);
          res();
        };
        dImg.onerror = res;
        dImg.src = meta.drawing;
      });
    }

    // Draw stickers if present
    if (meta.stickers && meta.stickers.length > 0) {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `${Math.round(w * 0.08)}px sans-serif`;
      meta.stickers.forEach((st) => {
        ctx.fillText(st.emoji, (st.x / 100) * w, barHeight + (st.y / 100) * h);
      });
    }

    if (meme.caption_style !== "modern") {
      const startSize = Math.round(((meme.font_size || 26) / 480) * w);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      boxes.forEach((box, idx) => {
        const val = (texts[idx] || "").trim();
        if (!val) return;
        const cx = ((box.x + box.w / 2) / 100) * w;
        const cy = barHeight + ((box.y + box.h / 2) / 100) * h;
        const maxW = (box.w / 100) * w - 10;
        const maxH = (box.h / 100) * h - 6;
        const displayVal = box.stroke ? val.toUpperCase() : val;

        let fsize = startSize;
        let lines = [];
        while (fsize > 10) {
          ctx.font = box.stroke
            ? `900 ${fsize}px Impact, Anton, sans-serif`
            : `800 ${fsize}px sans-serif`;
          lines = wrapLines(ctx, displayVal, maxW);
          const totalH = lines.length * fsize * 1.12;
          const tooWide = lines.some((l) => ctx.measureText(l).width > maxW);
          if (totalH <= maxH && !tooWide) break;
          fsize -= 1;
        }

        const lineH = fsize * 1.12;
        const startY = cy - ((lines.length - 1) * lineH) / 2;
        lines.forEach((line, lIdx) => {
          const ly = startY + lIdx * lineH;
          if (box.stroke) {
            ctx.fillStyle = "#FFFFFF";
            ctx.strokeStyle = "#000000";
            ctx.lineWidth = Math.max(3, Math.round(fsize / 7));
            ctx.lineJoin = "round";
            ctx.strokeText(line, cx, ly, maxW);
            ctx.fillText(line, cx, ly, maxW);
          } else {
            ctx.fillStyle = "#18181B";
            ctx.fillText(line, cx, ly, maxW);
          }
        });
      });
    }

    const link = document.createElement("a");
    link.download = `memeklasse-${meme.template_id || "meme"}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
    toast("Meme als PNG gespeichert!", "success");
  };
  img.onerror = () => toast("Externes Bild blockiert PNG-Export (CORS).", "error");
  img.src = getMemeImageUrl(meme);
}

let audioCtx = null;
function playSound(type) {
  if (!state.soundEnabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtx) audioCtx = new AudioCtx();
    const now = audioCtx.currentTime;

    if (type === "pop") {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.08);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    } else if (type === "fanfare") {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now + i * 0.09);
        gain.gain.setValueAtTime(0.09, now + i * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.35);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(now + i * 0.09);
        osc.stop(now + i * 0.09 + 0.36);
      });
    }
  } catch {
    // ignore audio restrictions
  }
}

function launchConfetti() {
  const colors = ["#FF4D4D", "#FACC15", "#10B981", "#2563EB", "#EC4899"];
  for (let i = 0; i < 42; i++) {
    const el = document.createElement("div");
    el.className = "confetti-piece";
    el.style.left = `${Math.random() * 100}vw`;
    el.style.background = colors[i % colors.length];
    el.style.animationDelay = `${Math.random() * 0.6}s`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3400);
  }
}

async function handleNextRound() {
  if (!isHost()) return;
  await startRound(state.room.current_round + 1);
}

async function handlePlayAgain() {
  if (!isHost()) return;
  if (state.isDemo) {
    state.players.forEach((p) => (p.score = 0));
    state.room.status = "lobby";
    state.room.current_round = 1;
    syncUIWithRoom();
    return;
  }
  for (const p of state.players) {
    await supabase.from("players").update({ score: 0 }).eq("id", p.id);
  }
  await supabase.from("rooms").update({ status: "lobby", current_round: 1, current_meme_index: 0 }).eq("id", state.room.id);
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

init();
