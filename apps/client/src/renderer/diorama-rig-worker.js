import { makeRigPacket } from './diorama-rig-packet.js';

// This worker never receives a URL, credentials or world state.
globalThis.onmessage = async ({ data: { id, bytes, hash } }) => {
  try {
    const { packet, transfer } = await makeRigPacket(bytes, hash);
    globalThis.postMessage({ id, packet }, transfer);
  } catch (error) {
    globalThis.postMessage({ id, error: error.message || 'Invalid local rig.' });
  }
};
