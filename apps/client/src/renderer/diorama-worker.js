import { buildDiorama } from './diorama-mesh.js';

self.onmessage = ({ data }) => {
  const result = buildDiorama(data, false);
  self.postMessage(result, [result.data.buffer, result.contact.buffer]);
};
