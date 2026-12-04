const audio = new Audio();
audio.preload = "none";
const buttons = [...document.querySelectorAll(".listen")];
const status = document.querySelector(".audio-status");
let playing = null;

function reset() {
  buttons.forEach((button) => button.setAttribute("aria-pressed", "false"));
  buttons.forEach((button) => {
    button.textContent = "▶";
    button.setAttribute("aria-label", button.dataset.label ?? "Play this line");
  });
  playing = null;
}

for (const button of buttons) {
  button.dataset.label = button.getAttribute("aria-label");
  button.addEventListener("click", async () => {
    const wanted = button.dataset.audio;
    if (playing === wanted) {
      audio.pause();
      reset();
      return;
    }
    audio.pause();
    reset();
    if (status) status.textContent = "";
    playing = wanted;
    audio.src = "/audio/" + wanted + ".wav";
    button.setAttribute("aria-pressed", "true");
    button.textContent = "■";
    button.setAttribute("aria-label", "Stop this line");
    try {
      await audio.play();
    } catch {
      reset();
      if (status) status.textContent = "The voice didn’t play. The line is written out above.";
    }
  });
}

audio.addEventListener("ended", reset);
audio.addEventListener("error", () => {
  reset();
  if (status) status.textContent = "The voice didn’t play. The line is written out above.";
});
