// Short, opt-in silent replays. Store only compressed VP8 and start on a
// keyframe. Individual MediaRecorder timeslices are not standalone movies.
const WINDOW_MS = 30000;
const BYTE_LIMIT = 16 * 1024 * 1024;
const FPS = 20;
const STEP = 1000 / FPS;

export class ReplayBuffer {
  frames = [];
  size = 0;
  push(frame) {
    if (!this.frames.length && !frame.key) return;
    this.frames.push(frame);
    this.size += frame.bytes.length;
    while (this.frames.length && (this.size > BYTE_LIMIT || frame.ms - this.frames[0].ms >= WINDOW_MS || this.frames.length > 720)) {
      do { this.size -= this.frames.shift().bytes.length; }
      while (this.frames.length && !this.frames[0].key);
    }
  }
  clear() { this.size = 0; this.frames.length = 0; }
}

// Finite, single-track WebM. Millisecond ticks keep all relative timestamps
// within signed 16 bits. Each GOP gets its own cluster for seeking.
function uint(value) {
  const b = [value & 255];
  while ((value = Math.floor(value/256)) > 0) b.unshift(value & 255);
  return new Uint8Array(b);
}
function element(id,...parts) {
  const data = new Blob(parts);
  let length = 1;
  while (data.size >= 2 ** (7 * length) - 1) length++;
  return new Blob([uint(id),uint(2 ** (7 * length) + data.size),data]);
}
const integer = (id, value) => element(id, uint(value));
export function webm(frames, width, height) {
  if (!frames[0]?.key) return null;
  const start = frames[0].ms;
  const header = element(0x1a45dfa3, integer(0x4286,1),integer(0x42f7,1),integer(0x42f2,4),
    integer(0x42f3,8),element(0x4282,'webm'),integer(0x4287,2),integer(0x4285,2));
  const duration = new DataView(new ArrayBuffer(8));
  duration.setFloat64(0,frames.at(-1).ms - start + STEP);
  const info = element(0x1549a966,integer(0x2ad7b1,1000000),element(0x4d80,'NodeUO'),
    element(0x5741,'NodeUO'),element(0x4489,duration));
  const video = element(0xe0,integer(0xb0,width),integer(0xba,height));
  const track = element(0xae,integer(0xd7,1),integer(0x73c5,1),integer(0x83,1),
    element(0x86,'V_VP8'),integer(0x23e383,STEP * 1000000),video);
  const clusters = [];
  let base, blocks;
  for (const {key,ms,bytes} of frames) {
    if (key) {
      if (blocks) clusters.push(element(0x1f43b675,...blocks));
      base = ms;
      blocks = [integer(0xe7,ms-start)];
    }
    const offset = ms-base;
    blocks.push(element(0xa3,new Uint8Array([0x81,offset>>8,offset&255,key?128:0]),bytes));
  }
  clusters.push(element(0x1f43b675,...blocks));
  const segment = element(0x18538067,info,element(0x1654ae6b,track),...clusters);
  return new Blob([header, segment],{type:'video/webm'});
}

export function startReplay(canvas, onFailure) {
  const ratio = Math.min(1,1280/canvas.width,720/canvas.height);
  const width = Math.max(2,Math.floor(canvas.width*ratio/2)*2);
  const height = Math.max(2,Math.floor(canvas.height*ratio/2)*2);
  const buffer = new ReplayBuffer();
  const stream = canvas.captureStream(FPS);
  let reader, encoder, stopped=false;
  function stop() {
    if (stopped) return;
    stopped=true;
    stream.getTracks().forEach(track=>track.stop());
    reader?.cancel().catch(()=>{});
    if (encoder && encoder.state !== 'closed') encoder.close();
    buffer.clear();
  }
  function fail(error) {
    if (stopped) return;
    stop();
    onFailure(error);
  }
  async function encode() {
    let last = -Infinity, lastKey = -Infinity;
    while (!stopped) {
      const {value:frame, done} = await reader.read();
      if (done) return fail(new Error('Capture stopped'));
      try {
        const ms = frame.timestamp / 1000;
        if (stopped || encoder.encodeQueueSize > 2 || ms - last < STEP - 3) continue;
        const keyFrame = ms - lastKey >= 1000;
        encoder.encode(frame,{keyFrame});
        if (keyFrame) lastKey=ms;
        last=ms;
      } finally { frame.close(); }
    }
  }
  try {
    const [track] = stream.getVideoTracks();
    reader = new globalThis.MediaStreamTrackProcessor({track, maxBufferSize:1}).readable.getReader();
    encoder = new globalThis.VideoEncoder({
      error:fail,
      output(chunk) {
        if (stopped) return;
        const bytes = new Uint8Array(chunk.byteLength);
        chunk.copyTo(bytes);
        buffer.push({key:chunk.type==='key',ms:Math.round(chunk.timestamp/1000),bytes});
      },
    });
    encoder.configure({codec:'vp8',width,height,bitrate:1800000,framerate:FPS,latencyMode:'realtime'});
    encode().catch(fail);
    return {stop, snapshot:()=>webm(buffer.frames,width,height)};
  } catch (error) { stop(); throw error; }
}
