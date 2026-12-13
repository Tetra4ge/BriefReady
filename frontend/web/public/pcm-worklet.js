class Pcm16kProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetRate = 16000;
    this.frameSamples = 1600; // 100 ms at 16 kHz
    this.buffer = [];
    this.ratio = sampleRate / this.targetRate;
    this.phase = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const channelData = input[0];
    if (!channelData || channelData.length === 0) return true;

    let sumSq = 0;
    for (let i = 0; i < channelData.length; i++) {
      sumSq += channelData[i] * channelData[i];
    }
    const rms = Math.sqrt(sumSq / channelData.length);

    while (this.phase < channelData.length) {
      const idx = Math.floor(this.phase);
      const sample = Math.max(-1, Math.min(1, channelData[idx]));
      this.buffer.push(sample < 0 ? sample * 0x8000 : sample * 0x7fff);
      this.phase += this.ratio;
    }
    this.phase -= channelData.length;

    while (this.buffer.length >= this.frameSamples) {
      const chunk = this.buffer.splice(0, this.frameSamples);
      const pcm = new Int16Array(chunk);
      this.port.postMessage({ pcm: pcm.buffer, rms }, [pcm.buffer]);
    }

    return true;
  }
}

registerProcessor("pcm-16k-processor", Pcm16kProcessor);
