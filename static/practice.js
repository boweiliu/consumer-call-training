import {captureReply, transcribeReply} from "/static/call-audio.js";
import {chooseSpokenReply} from "/static/spoken-replies.js";

const $ = (id) => document.getElementById(id);
const audio = new Audio();
audio.preload = "none";
const callAudio = new Audio();
callAudio.preload = "none";
let session;
let call;
let scenes;
let currentCase;
let pollTimer;
let viewVersion = 0;
let pollDeadline = 0;
let submitting = false;
let attempt;
const casePattern = /^case\/([0-9a-f-]{36})$/;
const preparedPattern = /^prepared\/([a-z0-9-]+)$/;
const ranks = {menu:1, clarify:1, verify:2, details:3, transfer:4, dropped:4, followup:5};
const MOVES = {
  "greeting":"Opening the call",
  "routing":"Routing you",
  "verifying":"Checking who you are",
  "explaining":"Explaining the account",
  "policy-restatement":"Restating the policy",
  "official-channel":"“Use the official channel”",
  "next-queue":"Passing you on",
  "verification-wall":"Can’t see it without something you don’t have",
  "plan-instead-of-review":"Offering a payment plan",
  "payer-handoff":"“That’s your insurance”",
  "authority-limit":"The limit of their authority",
  "scripted-close":"The scheduled close",
};
const YIELDS = {
  "case-number":"a reference number",
  "written-summary":"it in writing",
  "document-request":"the document sent",
  "direct-number":"a direct number",
  "team-name":"the team that decides",
  "person-name":"a person to ask for",
  "account-hold":"a note on the account",
  "policy-document":"the policy, or the process",
  "screening":"a qualification check",
  "nothing":"nothing",
};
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
  audio.src = voiceUrl(session, stage);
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

function begin(mode, useVoice = false) {
  const selected = mode === "generated" ? currentCase : null;
  const stage = selected?.scenario?.simulator?.opening || (mode === "transfer" ? "transfer" : "menu");
  session = {mode, case:selected, stage, notes:[], turn:1, voice:useVoice, transcript:[], endedEarly:false, asked:[], last:null};
}

function voiceUrl(run, stage) {
  if (!run.case) return "/api/voice/bank/" + stage;
  return run.case.kind === "prepared"
    ? "/api/prepared/" + run.case.id + "/voice/" + stage
    : "/api/cases/" + run.case.id + "/voice/" + stage;
}

function caseHref(model) {
  return model?.kind === "prepared" ? "#prepared/" + model.id : "#case/" + model?.id;
}

function currentScene() {
  const generated = session.case?.scenario;
  const turn = generated?.simulator.turns.find((item) => item.id === session.stage);
  return turn ? {
    stage:turn.stage, speaker:turn.speaker, prompt:turn.line, coach:generated.coaching.hints[session.stage],
    moves:turn.moves || [],
    choices:turn.replies.map((reply) => [reply.text, reply.next, reply.feedback, reply.spoken_examples, reply.yields || []]),
  } : scenes?.[session.stage];
}

function advance(reply) {
  const [, next, note, , yields = []] = reply;
  if (note && session.notes.at(-1) !== note) session.notes.push(note);
  for (const key of yields) if (!session.asked.includes(key)) session.asked.push(key);
  session.last = {note, yields};
  if (next === "done") return false;
  session.stage = next;
  session.turn++;
  return true;
}

function finish(early = false) {
  if (!session) return;
  stopVoice();
  clearCall();
  session.endedEarly = early;
  session.stage = "done";
  try { if (!session.case && !early) localStorage.setItem("call-practice:last", session.mode); } catch { /* Optional. */ }
  location.hash = "review";
}

function practice() {
  stopVoice();
  const quick = session.mode === "transfer";
  const rank = ranks[session.stage] - (quick ? 3 : 0);
  const max = quick ? 2 : 5;
  const generated = session.case?.scenario;
  const scene = currentScene();
  $("run-title").textContent = generated?.title || (quick ? "The transfer" : "A duplicate charge");
  $("run-intro").textContent = generated?.coaching.goal || (quick ? "You’ve reached a rep. They’re sending you to another team." : "One purchase at Harbor Books appears twice. Find the team that can review it.");
  $("end-practice").href = generated ? caseHref(session.case) : "#bank";
  $("practice-guide").href = generated ? caseHref(session.case) : "#map";
  $("practice-guide").textContent = generated ? "See your call prep →" : "See the call map →";
  $("stage").textContent = scene.stage;
  $("position").textContent = generated ? "Turn " + session.turn : rank + " of " + max;
  $("progress").hidden = Boolean(generated);
  $("progress").max = max;
  if (!generated) $("progress").value = rank;
  $("speaker").textContent = scene.speaker;
  $("prompt").textContent = "“" + scene.prompt + "”";
  const moves = (scene.moves || []).map((key) => MOVES[key]).filter(Boolean);
  $("move-tag").hidden = !moves.length;
  $("move-tag").textContent = moves.join(" · ");
  renderLastReply();
  $("coach-copy").textContent = scene.coach;
  $("audio-status").textContent = "";
  $("choices").replaceChildren(...scene.choices.map((reply) => {
    const button = document.createElement("button");
    button.className = "choice";
    button.type = "button";
    button.textContent = reply[0];
    button.addEventListener("click", () => {
      if (!advance(reply)) return finish();
      practice();
      $("prompt").focus({preventScroll:true});
    });
    return button;
  }));
}

function callStatus(state, message) {
  if (!call) return;
  call.state = state;
  $("call-status").textContent = message;
  $("call-mic").disabled = !["ready","recording"].includes(state);
  $("call-replay").disabled = !["ready","audio-error"].includes(state);
  $("call-mic").classList.toggle("recording", state === "recording");
  $("call-mic-label").textContent = state === "recording" ? "Done speaking" : "Speak";
}

function clearCall() {
  if (!call) return;
  clearInterval(call.clock);
  clearTimeout(call.limit);
  call.controller?.abort();
  call.capture?.cancel();
  callAudio.onended = null;
  callAudio.onerror = null;
  callAudio.pause();
  callAudio.removeAttribute("src");
  callAudio.load();
  call = null;
}

async function playRep(logLine = true) {
  const running = call;
  const scene = currentScene();
  if (!running || !scene) return;
  const closing = running.closing;
  const line = closing ? "Thanks for calling. Take care." : scene.prompt;
  $("call-speaker").textContent = closing ? "Customer service" : scene.speaker;
  if (logLine && (closing || running.lastRepStage !== session.stage || running.lastRepTurn !== session.turn)) {
    session.transcript.push({speaker:closing ? "Customer service" : scene.speaker, line});
    running.lastRepStage = session.stage;
    running.lastRepTurn = session.turn;
  }
  const finishedPlayback = () => {
    if (call !== running) return;
    if (closing) finish();
    else callStatus("ready", "Your turn. Tap Speak when you’re ready.");
  };
  const failedPlayback = () => {
    if (call !== running) return;
    if (closing) finish();
    else callStatus("audio-error", "Couldn’t play the rep. Tap Replay to try again.");
  };
  callAudio.onended = finishedPlayback;
  callAudio.onerror = failedPlayback;
  callAudio.src = closing ? "/api/voice/bank/closing" : voiceUrl(session, session.stage);
  callStatus("speaking", "Rep speaking…");
  try {
    await callAudio.play();
  } catch {
    failedPlayback();
  }
}

function startVoiceCall() {
  if (call) return;
  const started = Date.now();
  const tick = () => {
    const elapsed = Math.floor((Date.now() - started) / 1000);
    $("call-time").textContent = [Math.floor(elapsed / 60), elapsed % 60].map((x) => String(x).padStart(2, "0")).join(":");
  };
  call = {state:"connecting", clock:setInterval(tick, 1000)};
  tick();
  playRep();
}

async function sendRecording(running) {
  if (call !== running || running.state !== "recording") return;
  clearTimeout(running.limit);
  const recording = running.capture.stop();
  running.capture = null;
  if (!recording) {
    callStatus("ready", "That was too short to hear. Tap Speak to try again.");
    return;
  }
  const controller = new AbortController();
  running.controller = controller;
  callStatus("processing", "Listening to your reply…");
  try {
    const text = await transcribeReply(recording, controller.signal);
    if (call !== running) return;
    if (text) session.transcript.push({speaker:"You", line:text});
    const reply = chooseSpokenReply(currentScene(), text, session.case ? undefined : session.stage);
    if (!reply) {
      callStatus("ready", text ? "The rep didn’t understand. Try saying what you need in a few words." : "Nothing came through. Tap Speak to try again.");
      return;
    }
    if (!advance(reply)) running.closing = true;
    playRep();
  } catch (error) {
    if (call === running) callStatus("ready", error.message || "Couldn’t hear this reply. Try again.");
  } finally {
    if (running.controller === controller) running.controller = null;
  }
}

$("call-replay").addEventListener("click", () => playRep(false));
$("call-end").addEventListener("click", () => finish(!call?.closing));
$("call-guided").addEventListener("click", () => { if (session) session.voice = false; });
$("call-mic").addEventListener("click", async () => {
  const running = call;
  if (!running) return;
  if (running.state === "recording") return sendRecording(running);
  if (running.state !== "ready") return;
  callStatus("opening", "Opening the microphone…");
  try {
    const capture = await captureReply();
    if (call !== running) return capture.cancel();
    running.capture = capture;
    callStatus("recording", "Listening. Tap Done speaking when you finish.");
    running.limit = setTimeout(() => sendRecording(running), 19000);
  } catch (error) {
    if (call !== running) return;
    const denied = ["NotAllowedError","SecurityError"].includes(error.name);
    callStatus("ready", denied ? "Allow microphone access to speak, or switch to guided practice." : "Couldn’t start the microphone. Try again, or switch to guided practice.");
  }
});

function renderLastReply() {
  const last = session?.last;
  const asks = (last?.yields || []).filter((key) => key !== "nothing" && YIELDS[key]);
  $("last-reply").hidden = !last || (!last.note && !asks.length);
  $("last-feedback").textContent = last?.note || "";
  $("last-feedback").hidden = !last?.note;
  $("last-asks").replaceChildren(...asks.map((key) => {
    const chip = document.createElement("span");
    chip.className = "chip ask";
    chip.textContent = "you asked for " + YIELDS[key];
    return chip;
  }));
  $("last-asks").hidden = !asks.length;
}

function renderAsks() {
  const scenario = session?.case?.scenario;
  $("asks-card").hidden = !scenario;
  if (!scenario) return;
  const available = [...new Set(scenario.simulator.turns.flatMap((turn) =>
    turn.replies.flatMap((reply) => reply.yields || [])))].filter((key) => key !== "nothing");
  const asked = session.asked.filter((key) => key !== "nothing" && YIELDS[key]);
  const missing = available.filter((key) => !asked.includes(key));
  const fill = (id, keys, fallback) => {
    $(id).replaceChildren(...(keys.length ? keys : [fallback]).map((text) => {
      const item = document.createElement("li");
      item.textContent = keys.length ? YIELDS[text] : text;
      return item;
    }));
  };
  fill("asks-got", asked, "Nothing was asked for. A call like this can end without a single ask.");
  fill("asks-missing", missing, "You asked for everything this call had to give.");
  $("asks-missing-wrap").hidden = !missing.length;
}

function review() {
  $("review-title").textContent = session.endedEarly ? "Call ended." : "Practice complete.";
  $("review-intro").textContent = session.endedEarly ? "You ended the call. Here’s what you can take into another try." : session.case ? session.case.scenario.coaching.goal : session.mode === "transfer" ? "You rehearsed the handoff and what to ask before hanging up." : "You rehearsed how to describe the charge and follow up.";
  const recap = session.notes.length ? session.notes : ["Try one short opening line next time. You can rehearse it in guided practice first."];
  $("review-list").replaceChildren(...recap.map((note) => {
    const item = document.createElement("li");
    item.textContent = note;
    return item;
  }));
  $("takeaway").textContent = "“" + (session.case?.scenario.coaching.takeaway || "Could you connect me to disputes? If the call drops, how do I reach them?") + "”";
  renderAsks();
  $("retry").dataset.start = session.mode;
  $("retry").toggleAttribute("data-voice", session.voice);
  $("retry").href = session.voice ? "#call" : "#practice";
  $("review-back").href = session.case ? caseHref(session.case) : "#bank";
  $("review-back").textContent = session.case ? "Back to call prep" : "Back to bank example";
  $("recap-transcript").hidden = !session.transcript.length;
  $("recap-transcript").open = false;
  $("recap-transcript-lines").replaceChildren(...session.transcript.map(({speaker,line}) => {
    const item = document.createElement("li");
    const paragraph = document.createElement("p");
    const label = document.createElement("strong");
    label.textContent = speaker + ": ";
    paragraph.append(label, line);
    item.append(paragraph);
    return item;
  }));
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
  $("start-case-voice").hidden = !data.scenario;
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
  $("case-original").querySelector("summary").textContent = data.kind === "prepared" ? "This situation" : "Your original request";
  const training = data.scenario.training;
  $("authority-card").hidden = !training;
  $("levers-card").hidden = !training;
  if (training) {
    $("authority-role").textContent = training.authority.role;
    $("authority-can").textContent = training.authority.can.join(" · ");
    $("authority-cannot").textContent = training.authority.cannot.join(" · ");
    $("authority-who").textContent = training.authority.who_can;
    $("levers-list").replaceChildren(...training.levers.map((lever) => {
      const item = document.createElement("li");
      const ask = document.createElement("strong");
      ask.textContent = lever.ask;
      const why = document.createElement("span");
      why.textContent = lever.why;
      item.append(ask, why);
      return item;
    }));
  }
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

async function loadPrepared(slug, version) {
  try {
    const response = await fetch("/api/prepared/" + slug);
    if (!response.ok) throw new Error(response.status === 404 ? "This practice call couldn’t be found." : "Couldn’t open this practice call.");
    const result = await response.json();
    if (version !== viewVersion) return;
    currentCase = result;
    renderCase(result);
  } catch (error) {
    if (version !== viewVersion) return;
    $("case-status").textContent = error.message || "Couldn’t open this practice call.";
    $("check-case").hidden = false;
  }
}

async function loadPreparedList() {
  try {
    const response = await fetch("/api/prepared");
    if (!response.ok) return;
    const {cases = []} = await response.json();
    if (!cases.length) return;
    $("prepared-list").replaceChildren(...cases.map((item) => {
      const link = document.createElement("a");
      link.className = "prepared-card";
      link.href = "#prepared/" + item.slug;
      const eyebrow = document.createElement("span");
      eyebrow.className = "eyebrow";
      eyebrow.textContent = item.eyebrow || "Prepared call";
      const title = document.createElement("strong");
      title.textContent = item.description || item.title;
      const meta = document.createElement("span");
      meta.className = "quiet";
      meta.textContent = item.turns + " turns · who answers, what they can’t do, what to ask for";
      link.append(eyebrow, title, meta);
      return link;
    }));
    $("prepared-block").hidden = false;
  } catch { /* The rest of the hub works without the prepared calls. */ }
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
$("start-case-voice").addEventListener("click", () => {
  if (!currentCase?.scenario) return;
  begin("generated", true);
  location.hash = "call";
});

async function show() {
  const version = ++viewVersion;
  clearTimeout(pollTimer);
  await ready;
  if (version !== viewVersion) return;
  stopVoice();
  const target = location.hash.slice(1);
  const caseId = target.match(casePattern)?.[1];
  const preparedSlug = target.match(preparedPattern)?.[1];
  let view = caseId || preparedSlug ? "case" : ["bank", "map", "practice", "call", "review"].includes(target) ? target : "home";
  if (view === "review" && session?.stage !== "done") view = "bank";
  if (["practice","call"].includes(view) && !scenes && !session?.case) view = "bank";
  if (view !== "call") clearCall();
  document.body.classList.toggle("call-active", view === "call");
  if (view === "bank") {
    let last;
    try { last = localStorage.getItem("call-practice:last"); } catch { /* Optional. */ }
    $("practice-status").textContent = !scenes ? "Practice is temporarily unavailable." : last ? (last === "transfer" ? "Last practiced: the transfer" : "Last practiced: the full call") : "";
  }
  if (view === "practice") {
    if (!session || session.stage === "done") begin("full");
    practice();
  }
  if (view === "call") {
    if (!session || session.stage === "done") begin("full", true);
    session.voice = true;
    startVoiceCall();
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
    if (!preparedSlug && currentCase?.id === caseId) renderCase(currentCase);
    else if (preparedSlug && currentCase?.kind === "prepared" && currentCase.id === preparedSlug) renderCase(currentCase);
    else {
      currentCase = undefined;
      $("case-title").textContent = "Opening your call";
      $("case-status").textContent = "Checking the request…";
      for (const id of ["case-chat","case-original","case-overview","case-sources","start-case","start-case-voice","check-case"]) $(id).hidden = true;
    }
    if (preparedSlug) loadPrepared(preparedSlug, version);
    else loadCase(caseId, version);
  }
  if (target !== "content") window.scrollTo(0, 0);
}

$("prompt").tabIndex = -1;
document.addEventListener("click", (event) => {
  const start = event.target.closest("[data-start]");
  if (start) {
    begin(start.dataset.start, start.hasAttribute("data-voice"));
    if (location.hash === "#practice") show();
  } else if (event.target.closest("#end-practice") && location.hash === "#practice") {
    session = undefined;
  }
});
window.addEventListener("hashchange", show);
window.addEventListener("pagehide", clearCall);
window.addEventListener("pageshow", (event) => { if (event.persisted) show(); });
syncBuildButton();
loadPreparedList();
show();
