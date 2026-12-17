// One owner per bridge, including clustered deployments. All grants have the
// same lifetime, so insertion order also gives us cheap expiry and eviction.
export class RelayGrants {
  #entries = new Map();

  issue(id, now = Date.now()) {
    this.#entries.delete(id);
    for (const [key, expires] of this.#entries) {
      if (expires > now && this.#entries.size < 1024) break;
      this.#entries.delete(key);
    }
    this.#entries.set(id, now + 30_000);
  }

  take(id, now = Date.now()) {
    const expires = this.#entries.get(id);
    this.#entries.delete(id);
    return expires != null && expires > now;
  }
}

// Observe the raw login stream without changing or delaying the bytes sent
// to the client. A TCP read can split any header or contain several packets.
// Only an 0x8C at a packet boundary can authorize a different game endpoint.
export class LoginRelayReader {
  constructor() {
    this.header = Buffer.alloc(11);
    this.used = 0;
    this.skip = 0;
    this.done = false;
  }

  push(bytes) {
    let offset = 0;
    while (!this.done && offset < bytes.length) {
      if (this.skip) {
        const n = Math.min(this.skip, bytes.length - offset);
        this.skip -= n;
        offset += n;
        continue;
      }

      const opcode = this.used ? this.header[0] : bytes[offset];
      switch (opcode) {
        case 0x73: // ping
        case 0x53: // connection error
        case 0x82: // login rejection
        case 0xFD: // login delay
          this.skip = 2;
          continue;
        case 0xA8: // server list
        case 0xBD: // client version request
        case 0xBE: // assist version
        case 0x8C: // relay
          break;
        default:
          // Unknown login extension. Keep forwarding, but do not guess
          // which bytes inside its payload are valid relay instructions.
          this.done = true;
          return null;
      }

      const size = opcode === 0x8C ? 11 : 3;
      const n = Math.min(size - this.used, bytes.length - offset);
      this.header.set(bytes.subarray(offset, offset + n), this.used);
      this.used += n;
      offset += n;
      if (this.used < size) return null;
      if (opcode === 0x8C) {
        this.done = true;
        return this.header;
      }
      this.skip = this.header.readUInt16BE(1) - size;
      if (this.skip < 0) this.done = true;
      this.used = 0;
    }
    return null;
  }
}
