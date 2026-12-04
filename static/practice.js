const $ = (id) => document.getElementById(id);
const audio = new Audio();
audio.preload = "none";
let session;
let scenes;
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
  audio.src = "/static/audio/" + stage + ".wav";
  try {
    await audio.play();
    if (location.hash === "#practice" && session.stage === stage && !audio.paused) {
      $("listen-label").textContent = "Stop voice";
    }
  } catch (error) {
    if (error.name !== "AbortError" && session.stage === stage) {
      $("audio-status").textContent = "Voice isn’t available. You can read the line and keep going.";
    }
  }
});

function begin(mode) {
  session = {mode, stage: mode === "transfer" ? "transfer" : "menu", notes: []};
}

function practice() {
  stopVoice();
  const quick = session.mode === "transfer";
  const stage = session.stage;
  const rank = ranks[stage] - (quick ? 3 : 0);
  const max = quick ? 2 : 5;
  const scene = scenes[stage];
  $("run-title").textContent = quick ? "The transfer" : "A duplicate charge";
  $("run-intro").textContent = quick ? "You’ve reached a rep. They’re sending you to another team." : "One purchase at Harbor Books appears twice. Find the team that can review it.";
  $("stage").textContent = scene.stage;
  $("position").textContent = rank + " of " + max;
  $("progress").max = max;
  $("progress").value = rank;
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
        try { localStorage.setItem("call-practice:last", session.mode); } catch { /* Optional. */ }
        location.hash = "review";
      } else {
        session.stage = next;
        practice();
        $("prompt").focus({preventScroll:true});
      }
    });
    return button;
  }));
}

function review() {
  $("review-intro").textContent = session.mode === "transfer" ? "You rehearsed the handoff and what to ask before hanging up." : "You found the right team and rehearsed how to finish the call.";
  $("review-list").replaceChildren(...session.notes.map((note) => {
    const item = document.createElement("li");
    item.textContent = note;
    return item;
  }));
  $("takeaway").textContent = "“Could you connect me to disputes? If the call drops, how do I reach them?”";
  $("retry").dataset.start = session.mode;
}

async function show() {
  await ready;
  stopVoice();
  const target = location.hash.slice(1);
  let view = ["map", "practice", "review"].includes(target) ? target : "home";
  if (view === "review" && session?.stage !== "done") view = "home";
  if (view === "practice" && !scenes) view = "home";
  if (view === "home") {
    let last;
    try { last = localStorage.getItem("call-practice:last"); } catch { /* Optional. */ }
    $("practice-status").textContent = !scenes ? "Practice is temporarily unavailable." : last ? (last === "transfer" ? "Last practiced: the transfer" : "Last practiced: the full call") : "2 ways to practice";
  }
  if (view === "practice") {
    if (!session || session.stage === "done") begin("full");
    practice();
  }
  if (view === "review") review();
  document.querySelectorAll("[data-view]").forEach((section) => { section.hidden = section.dataset.view !== view; });
  document.querySelectorAll("[data-nav]").forEach((link) => {
    if (link.dataset.nav === view) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  if (target !== "content") window.scrollTo(0, 0);
}

$("prompt").tabIndex = -1;
document.addEventListener("click", (event) => {
  const start = event.target.closest("[data-start]");
  if (start) {
    begin(start.dataset.start);
    if (location.hash === "#practice") show();
  } else if (event.target.closest('a[href="#home"]') && location.hash === "#practice") {
    session = undefined;
  }
});
window.addEventListener("hashchange", show);
show();
