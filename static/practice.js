const $ = (id) => document.getElementById(id);
const audio = new Audio();
audio.preload = "none";
let session;
let scenes;
let currentCase;
let pollTimer;
let viewVersion = 0;
let pollDeadline = 0;
let submitting = false;
let attempt;
const casePattern = /^case\/([0-9a-f-]{36})$/;
const ranks = {menu:1, clarify:1, verify:2, details:3, transfer:4, dropped:4, followup:5};
const ready = fetch("/static/stages.json").then(async (response) => {
  if (!response.ok) throw new Error("Practice is unavailable.");
  scenes = await response.json();
}).catch(() => { scenes = null; });

function stopVoice() {
  audio.pause();
  if (Number.isFinite(audio.duration)) audio.currentTime = 0;
  $("listen-label").textContent = "Play voice";
}

audio.addEventListener("ended", () => { $("listen-label").textContent = "Play again"; });
$("listen").addEventListener("click", async () => {
  if (!session) return;
  if (!audio.paused) { stopVoice(); return; }
  $("audio-status").textContent = "";
  const stage = session.stage;
  audio.src = session.case ? "/api/cases/" + session.case.id + "/voice/" + stage : "/static/audio/" + stage + ".wav";
  try {
    await audio.play();
    if (location.hash === "#practice" && session?.stage === stage && !audio.paused) {
      $("listen-label").textContent = "Stop voice";
    }
  } catch (error) {
    if (error.name !== "AbortError" && session?.stage === stage) {
      $("audio-status").textContent = "Voice isn’t available. You can read the line and keep going.";
    }
  }
});

function begin(mode) {
  const selected = mode === "generated" ? currentCase : null;
  const stage = selected?.scenario?.simulator?.opening || (mode === "transfer" ? "transfer" : "menu");
  session = {mode, case:selected, stage, notes:[], turn:1};
}

function practice() {
  stopVoice();
  const quick = session.mode === "transfer";
  const stage = session.stage;
  const rank = ranks[stage] - (quick ? 3 : 0);
  const max = quick ? 2 : 5;
  const generated = session.case?.scenario;
  const turn = generated?.simulator.turns.find((item) => item.id === stage);
  const scene = turn ? {
    stage:turn.stage, speaker:turn.speaker, prompt:turn.line, coach:generated.coaching.hints[stage],
    choices:turn.replies.map((reply) => [reply.text, reply.next, reply.feedback]),
  } : scenes[stage];
  $("run-title").textContent = generated?.title || (quick ? "The transfer" : "A duplicate charge");
  $("run-intro").textContent = generated?.coaching.goal || (quick ? "You’ve reached a rep. They’re sending you to another team." : "One purchase at Harbor Books appears twice. Find the team that can review it.");
  $("end-practice").href = generated ? "#case/" + session.case.id : "#bank";
  $("practice-guide").href = generated ? "#case/" + session.case.id : "#map";
  $("practice-guide").textContent = generated ? "See your call prep →" : "See the call map →";
  $("stage").textContent = scene.stage;
  $("position").textContent = generated ? "Turn " + session.turn : rank + " of " + max;
  $("progress").hidden = Boolean(generated);
  $("progress").max = max;
  if (!generated) $("progress").value = rank;
  $("speaker").textContent = scene.speaker;
  $("prompt").textContent = "“" + scene.prompt + "”";
  $("coach-copy").textContent = scene.coach;
  $("audio-status").textContent = "";
  $("choices").replaceChildren(...scene.choices.map(([label, next, note]) => {
    const button = document.createElement("button");
    button.className = "choice";
    button.type = "button";
    button.textContent = label;
    button.addEventListener("click", () => {
      if (session.notes.at(-1) !== note) session.notes.push(note);
      if (next === "done") {
        stopVoice();
        session.stage = "done";
        try { if (!session.case) localStorage.setItem("call-practice:last", session.mode); } catch { /* Optional. */ }
        location.hash = "review";
      } else {
        session.stage = next;
        session.turn++;
        practice();
        $("prompt").focus({preventScroll:true});
      }
    });
    return button;
  }));
}

function review() {
  $("review-intro").textContent = session.case ? session.case.scenario.coaching.goal : session.mode === "transfer" ? "You rehearsed the handoff and what to ask before hanging up." : "You rehearsed how to describe the charge and follow up.";
  $("review-list").replaceChildren(...session.notes.map((note) => {
    const item = document.createElement("li");
    item.textContent = note;
    return item;
  }));
  $("takeaway").textContent = "“" + (session.case?.scenario.coaching.takeaway || "Could you connect me to disputes? If the call drops, how do I reach them?") + "”";
  $("retry").dataset.start = session.mode;
  $("review-back").href = session.case ? "#case/" + session.case.id : "#bank";
  $("review-back").textContent = session.case ? "Back to call prep" : "Back to bank example";
}

function selectedSituation() {
  const radio = $("intake-form").querySelector("input[name=starter]:checked");
  if (radio) return {starter: radio.value, description: radio.dataset.description};
  return {starter: null, description: $("call-description").value};
}

function syncBuildButton() {
  $("build-case").disabled = submitting || !selectedSituation().description.trim();
}

$("intake-form").addEventListener("input", (event) => {
  if (event.target.name === "starter") $("call-description").value = "";
  else $("intake-form").querySelectorAll("input[name=starter]").forEach((input) => { input.checked = false; });
  attempt = undefined;
  $("intake-error").textContent = "";
  syncBuildButton();
});

$("intake-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const selection = selectedSituation();
  if (submitting || !selection.description.trim()) return;
  try {
    submitting = true;
    syncBuildButton();
    $("intake-error").textContent = "Sending your situation to the chat…";
    attempt ??= crypto.randomUUID();
    const response = await fetch("/api/cases", {
      method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify({id:attempt, ...selection}),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || (response.status === 403 ?
      "Only the workspace owner can build a new call here." : "Couldn’t confirm the request. Try again."));
    currentCase = result;
    try { localStorage.setItem("call-practice:case", result.id); } catch { /* Optional. */ }
    attempt = undefined;
    $("intake-error").textContent = "";
    $("intake-form").reset();
    location.hash = "case/" + result.id;
  } catch (error) {
    $("intake-error").textContent = error.message || "Couldn’t reach the app. Try again.";
  } finally {
    submitting = false;
    syncBuildButton();
  }
});

function listOf(id, text) {
  $(id).replaceChildren(...text.map((line) => {
    const item = document.createElement("li");
    item.textContent = line;
    return item;
  }));
}

function renderCase(data) {
  $("case-title").textContent = data.scenario?.title || "Preparing your call";
  $("case-description").textContent = data.request.description;
  $("case-original").hidden = false;
  $("case-chat").hidden = !data.chat_url;
  if (data.chat_url) $("case-chat").href = data.chat_url;
  $("case-overview").hidden = !data.scenario;
  $("case-sources").hidden = !data.scenario;
  $("start-case").hidden = !data.scenario;
  $("check-case").hidden = Boolean(data.scenario);
  const message = {
    pending: "Sending this request to the chat…",
    submitted: "The chat is building the rep’s dialogue and your coaching. You can leave this page and come back.",
    unconfirmed: "Your request is saved. The chat didn’t confirm that it received it.",
    invalid: "The chat’s draft needs a correction before you can practice. Open the chat to check on it.",
  };
  const statusText = data.scenario?.coaching.goal || message[data.status] || "Checking the request…";
  if ($("case-status").textContent !== statusText) $("case-status").textContent = statusText;
  if (!data.scenario) return;
  const {coaching, simulator, sources} = data.scenario;
  listOf("case-prep", coaching.prep);
  $("case-opening").textContent = "“" + coaching.opening_line + "”";
  $("case-preview").textContent = "“" + simulator.turns.find((turn) => turn.id === simulator.opening).line + "”";
  listOf("case-stages", [...new Set(simulator.turns.map((turn) => turn.stage))]);
  $("case-source-list").replaceChildren(...sources.map((source) => {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = source.url;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = source.title;
    item.append(link, " · " + source.supports);
    return item;
  }));
}

async function loadCase(id, version) {
  try {
    const response = await fetch("/api/cases/" + id);
    if (!response.ok) throw new Error(response.status === 404 ? "This practice request couldn’t be found." : "Couldn’t check on this request.");
    const result = await response.json();
    if (version !== viewVersion) return;
    currentCase = result;
    renderCase(result);
    if (["pending","submitted","unconfirmed"].includes(result.status) && Date.now() < pollDeadline) {
      pollTimer = setTimeout(() => loadCase(id, version), 2200);
    }
  } catch (error) {
    if (version !== viewVersion) return;
    $("case-status").textContent = error.message || "Couldn’t check on this request.";
    $("check-case").hidden = false;
  }
}

$("check-case").addEventListener("click", show);
$("start-case").addEventListener("click", () => {
  if (!currentCase?.scenario) return;
  begin("generated");
  location.hash = "practice";
});

async function show() {
  const version = ++viewVersion;
  clearTimeout(pollTimer);
  await ready;
  if (version !== viewVersion) return;
  stopVoice();
  const target = location.hash.slice(1);
  const caseId = target.match(casePattern)?.[1];
  let view = caseId ? "case" : ["bank", "map", "practice", "review"].includes(target) ? target : "home";
  if (view === "review" && session?.stage !== "done") view = "bank";
  if (view === "practice" && !scenes && !session?.case) view = "bank";
  if (view === "bank") {
    let last;
    try { last = localStorage.getItem("call-practice:last"); } catch { /* Optional. */ }
    $("practice-status").textContent = !scenes ? "Practice is temporarily unavailable." : last ? (last === "transfer" ? "Last practiced: the transfer" : "Last practiced: the full call") : "";
  }
  if (view === "practice") {
    if (!session || session.stage === "done") begin("full");
    practice();
  }
  if (view === "review") review();
  document.querySelectorAll("[data-view]").forEach((section) => { section.hidden = section.dataset.view !== view; });
  $("hub-menu").open = false;
  let lastCase;
  try { lastCase = localStorage.getItem("call-practice:case"); } catch { /* Optional. */ }
  $("latest-case").hidden = !lastCase || !casePattern.test("case/" + lastCase);
  if (!$("latest-case").hidden) $("latest-case").href = "#case/" + lastCase;
  if (view === "case") {
    pollDeadline = Date.now() + 180_000;
    if (currentCase?.id === caseId) renderCase(currentCase);
    else {
      currentCase = undefined;
      $("case-title").textContent = "Opening your call";
      $("case-status").textContent = "Checking the request…";
      for (const id of ["case-chat","case-original","case-overview","case-sources","start-case","check-case"]) $(id).hidden = true;
    }
    loadCase(caseId, version);
  }
  if (target !== "content") window.scrollTo(0, 0);
}

$("prompt").tabIndex = -1;
document.addEventListener("click", (event) => {
  const start = event.target.closest("[data-start]");
  if (start) {
    begin(start.dataset.start);
    if (location.hash === "#practice") show();
  } else if (event.target.closest("#end-practice") && location.hash === "#practice") {
    session = undefined;
  }
});
window.addEventListener("hashchange", show);
syncBuildButton();
show();
