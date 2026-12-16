import { supabase, testSupabaseConnection } from "./supabase-client.js?v=280";
import { BUILTIN_TEMPLATES, TEMPLATE_CATEGORIES, AVATARS, BOT_PLAYERS, BOT_CAPTIONS } from "./templates.js?v=280";
import { getTemplateBoxes } from "./layouts.js?v=280";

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
  assignedTemplate: null,
  rerollsLeft: 1,
  submittedThisRound: false,
  buddyUsedThisRound: false,
  activeCategory: "all",
  templateSearch: "",
  editorTexts: [],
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
      isCustom: true,
    })),
  ];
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
  $("select-mode").addEventListener("change", updateHostSettings);
  $("select-rounds").addEventListener("change", updateHostSettings);
  $("select-time").addEventListener("change", updateHostSettings);
  $("btn-start-game").addEventListener("click", handleStartGame);

  // Template uploads & category toggles
  $("input-upload-template").addEventListener("change", handleFileUpload);
  $("btn-add-external-url").addEventListener("click", handleAddExternalUrl);
  $("btn-enable-category").addEventListener("click", () => setCategoryEnabled(true));
  $("btn-disable-category").addEventListener("click", () => setCategoryEnabled(false));
  $("input-template-search").addEventListener("input", (e) => {
    state.templateSearch = e.target.value.trim().toLowerCase();
    renderTemplateGallery();
  });

  // Editor
  $("select-caption-style").addEventListener("change", updateEditorPreview);
  $("input-font-size").addEventListener("input", () => {
    $("font-size-label").textContent = $("input-font-size").value;
    updateEditorPreview();
  });
  $("btn-reroll-template").addEventListener("click", handleRerollTemplate);
  $("btn-submit-meme").addEventListener("click", handleSubmitMeme);

  // Voting
  document.querySelectorAll(".vote-btn").forEach((btn) => {
    btn.addEventListener("click", () => handleVote(btn.dataset.reaction));
  });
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

  const { error: playerErr } = await supabase.from("players").insert({
    id: state.playerId,
    room_id: room.id,
    name: state.playerName,
    avatar: state.playerAvatar,
    is_host: true,
  });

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

  const { error: playerErr } = await supabase.from("players").upsert({
    id: state.playerId,
    room_id: room.id,
    name: state.playerName,
    avatar: state.playerAvatar,
    is_host: room.host_id === state.playerId,
    kicked: false,
  });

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
    state.room = rRes.data;
    if (state.room.disabled_templates === undefined && Array.isArray(prevDisabled)) {
      state.room.disabled_templates = prevDisabled;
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

function subscribeToRoom(roomId) {
  if (state.channel) {
    supabase.removeChannel(state.channel);
  }
  state.channel = supabase
    .channel(`room-${roomId}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "rooms", filter: `id=eq.${roomId}` }, async () => {
      await fetchRoomData();
      syncUIWithRoom();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "players", filter: `room_id=eq.${roomId}` }, async () => {
      await fetchRoomData();
      syncUIWithRoom();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "custom_templates", filter: `room_id=eq.${roomId}` }, async () => {
      await fetchRoomData();
      renderTemplateGallery();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "memes", filter: `room_id=eq.${roomId}` }, async () => {
      await fetchRoomData();
      syncUIWithRoom();
      checkAutoAdvanceToVoting();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "votes", filter: `room_id=eq.${roomId}` }, async () => {
      await fetchRoomData();
      if (state.room?.status === "voting") renderVotingScreen();
    })
    .subscribe();
}

function leaveRoom() {
  clearInterval(state.timerInterval);
  if (state.channel && supabase) {
    supabase.removeChannel(state.channel);
  }
  state.channel = null;
  state.room = null;
  state.players = [];
  state.memes = [];
  state.votes = [];
  state.customTemplates = [];
  state.isDemo = false;
  showScreen("screen-home");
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

// ==================== LOBBY ====================
function renderLobby() {
  const room = state.room;
  const activePlayers = state.players.filter((p) => !p.kicked);

  $("lobby-room-code").textContent = room.code;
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
  } else {
    $("host-settings-panel").classList.add("hidden");
    $("guest-waiting-panel").classList.remove("hidden");
    const modeLabel = { normal: "Normal", same_meme: "Gleiches Meme", relaxed: "Entspannt" }[room.mode] || room.mode;
    $("guest-settings-summary").textContent = `Modus: ${modeLabel} • ${room.total_rounds} Runden • ${room.round_time === 0 ? "Kein Limit" : room.round_time + "s"}`;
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
    if (t.isCustom && isHost()) {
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
    if (isHost()) {
      card.addEventListener("click", () => toggleTemplateEnabled(t.id));
    }
    gal.appendChild(card);
  });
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

  state.room.mode = mode;
  state.room.total_rounds = total_rounds;
  state.room.round_time = round_time;

  if (!state.isDemo) {
    await supabase.from("rooms").update({ mode, total_rounds, round_time }).eq("id", state.room.id);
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
      const dataUrl = await compressImageToDataUrl(file, 720);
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
        resolve(canvas.toDataURL("image/jpeg", 0.82));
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

function encodeMemeTexts(texts) {
  return JSON.stringify({ v: 2, texts });
}

function decodeMemeTexts(meme) {
  if (!meme) return [];
  if (typeof meme.top_text === "string" && meme.top_text.startsWith('{"v":2,')) {
    try {
      const parsed = JSON.parse(meme.top_text);
      if (Array.isArray(parsed.texts)) return parsed.texts;
    } catch {
      // fallback
    }
  }
  return [meme.top_text || "", meme.bottom_text || ""];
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

function renderMemeIntoStage(prefix, templateId, imageUrl, texts, style, fontSize) {
  const imgEl = $(`${prefix}-meme-img`) || $(`${prefix}-template-img`);
  const bar = $(`${prefix}-caption-bar`);
  const layer = $(`${prefix}-boxes-layer`);
  const boxes = getTemplateBoxes(templateId);
  const fsize = fontSize || 26;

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
    div.className = `meme-box-text ${box.stroke ? "has-stroke" : "no-stroke"}`;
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
  state.rerollsLeft = state.room.mode === "relaxed" ? 99 : 1;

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
  $("input-font-size").value = "26";
  $("font-size-label").textContent = "26";
  $("btn-submit-meme").disabled = false;
  $("create-waiting-hint").classList.add("hidden");

  $("create-round-badge").textContent = `Runde ${state.room.current_round} / ${state.room.total_rounds}`;
  const modeLabel = { normal: "Normal", same_meme: "Gleiches Meme", relaxed: "Entspannt" }[state.room.mode];
  $("create-mode-badge").textContent = modeLabel;

  applyTemplateToEditor();
  updateRerollButtonLabel();
  startCreateTimer();
}

function applyTemplateToEditor() {
  const tpl = state.assignedTemplate;
  if (!tpl) return;
  $("editor-template-img").src = tpl.imageUrl;
  $("editor-template-name").textContent = tpl.name;

  const boxes = getTemplateBoxes(tpl.id);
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
    ta.rows = boxes.length >= 3 ? 2 : 2;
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
  renderMemeIntoStage(
    "editor",
    state.assignedTemplate.id,
    state.assignedTemplate.imageUrl,
    state.editorTexts,
    style,
    size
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

function startCreateTimer() {
  clearInterval(state.timerInterval);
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
      if (!state.submittedThisRound) {
        handleSubmitMeme(true);
      } else if (isHost()) {
        advanceToVoting();
      }
    }
  };
  tick();
  state.timerInterval = setInterval(tick, 500);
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
    image_url: state.assignedTemplate.imageUrl,
    top_text: encodeMemeTexts(cleaned),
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

  const { error } = await supabase.from("memes").upsert(payload, { onConflict: "room_id,round,player_id" });
  if (error) {
    toast(`Fehler beim Absenden: ${error.message}`, "error");
    state.submittedThisRound = false;
    $("btn-submit-meme").disabled = false;
    return;
  }

  await fetchRoomData();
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

function renderVotingScreen() {
  const activeMemes = getActiveMemesForRound();
  const idx = state.room.current_meme_index || 0;

  if (activeMemes.length === 0 || idx >= activeMemes.length) {
    if (isHost()) finishVotingRound();
    return;
  }

  const meme = activeMemes[idx];
  const author = state.players.find((p) => p.id === meme.player_id);

  $("vote-round-badge").textContent = `Runde ${state.room.current_round} / ${state.room.total_rounds}`;
  $("vote-index-badge").textContent = `Meme ${idx + 1} von ${activeMemes.length}`;
  $("vote-author-badge").textContent = `Von: ${author ? author.avatar + " " + author.name : "Unbekannt"}`;

  if (isHost()) {
    $("vote-host-controls").classList.remove("hidden");
  } else {
    $("vote-host-controls").classList.add("hidden");
  }

  renderMemeIntoStage(
    "vote",
    meme.template_id,
    meme.image_url,
    decodeMemeTexts(meme),
    meme.caption_style,
    meme.font_size || 26
  );

  // Own meme check
  const isOwn = meme.player_id === state.playerId;
  const myVote = state.votes.find((v) => v.meme_id === meme.id && v.voter_id === state.playerId);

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

async function handleNextMeme() {
  if (!isHost()) return;
  const activeMemes = getActiveMemesForRound();
  const nextIdx = (state.room.current_meme_index || 0) + 1;

  if (nextIdx >= activeMemes.length) {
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
    renderMemeIntoStage(
      "best",
      bestMeme.template_id,
      bestMeme.image_url,
      decodeMemeTexts(bestMeme),
      bestMeme.caption_style,
      bestMeme.font_size || 26
    );
    $("best-meme-meta").textContent = `Von ${author ? author.avatar + " " + author.name : "Unbekannt"} • ${bestPoints} Punkte`;
  } else {
    showcase.classList.add("hidden");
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
  const texts = decodeMemeTexts(meme);
  const boxes = getTemplateBoxes(meme.template_id);
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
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
  img.src = meme.image_url;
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
