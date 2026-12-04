function wav(samples, rate, count) {
  const buffer = new ArrayBuffer(44 + count * 2);
  const view = new DataView(buffer);
  const ascii = (offset, value) => [...value].forEach((letter, i) => view.setUint8(offset + i, letter.charCodeAt(0)));
  ascii(0, "RIFF");
  view.setUint32(4, 36 + count * 2, true);
  ascii(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, count * 2, true);
  let at = 44;
  for (const chunk of samples) {
    for (const sample of chunk) {
      view.setInt16(at, Math.max(-1, Math.min(1, sample)) * 32767, true);
      at += 2;
    }
  }
  return new Blob([buffer], {type:"audio/wav"});
}

export async function captureReply() {
  if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext) {
    throw new Error("Microphone access isn’t available in this browser.");
  }
  const context = new AudioContext({sampleRate:16000});
  let stream;
  const chunks = [];
  let count = 0;
  const dispose = () => {
    stream?.getTracks().forEach((track) => track.stop());
    if (context.state !== "closed") context.close().catch(() => {});
  };
  try {
    await context.resume();
    stream = await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true, noiseSuppression:true}});
    await context.audioWorklet.addModule("/static/mic-worklet.js");
    const mic = new AudioWorkletNode(context, "practice-mic");
    const mute = context.createGain();
    mute.gain.value = 0;
    context.createMediaStreamSource(stream).connect(mic).connect(mute).connect(context.destination);
    const limit = context.sampleRate * 19;
    mic.port.onmessage = ({data}) => {
      if (count + data.length <= limit) {
        chunks.push(data);
        count += data.length;
      }
    };
    return {
      cancel:dispose,
      stop() {
        mic.port.onmessage = null;
        dispose();
        return count < context.sampleRate / 5 ? null : wav(chunks, context.sampleRate, count);
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}

export async function transcribeReply(audio, signal) {
  const response = await fetch("/api/voice/transcribe", {
    method:"POST", headers:{"Content-Type":"audio/wav"}, body:audio, signal,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || (response.status === 403 ?
    "Voice calls are available to the workspace owner." : "Couldn’t hear this reply. Try again."));
  return result.text || "";
}
