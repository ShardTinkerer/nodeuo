import { Buffer } from 'node:buffer';

// The game port accepts HTTP upgrades and a classic desktop TCP fallback.
// Wait only for a 4-byte seed + opcode, even when the seed arrives in parts.
// Do not log any bytes here: the first chunk may include a complete login.
export function routeGameSocket(socket, onHttp, onClassic) {
  const abort = () => socket.destroy();
  const deadline = setTimeout(abort, 10_000);
  deadline.unref();
  const cleanup = () => {
    clearTimeout(deadline);
    socket.off('close', cleanup);
    socket.off('error', abort);
    socket.off('data', inspect);
  };
  let prefix;
  function inspect(chunk) {
    const bytes = prefix ? Buffer.concat([prefix, chunk]) : chunk;
    if (bytes.length < 5 && bytes[0] !== 0xef) {
      prefix = bytes;
      return;
    }
    cleanup();
    const direct = (b) => b === 0xef || b === 0x80 || b === 0x91 || b === 0x73;
    if (direct(bytes[0]) || direct(bytes[4])) {
      onClassic(socket, bytes);
    } else if (bytes[0] >= 0x41 && bytes[0] <= 0x5a) {
      socket.unshift(bytes);
      onHttp(socket);
    } else {
      socket.destroy();
    }
  }
  socket.once('error', abort);
  socket.once('close', cleanup);
  socket.on('data', inspect);
}
