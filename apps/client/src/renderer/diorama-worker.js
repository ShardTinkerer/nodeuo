import { buildDiorama } from './diorama-mesh.js';
import { indexMesh } from './diorama-index.js';

self.onmessage = ({ data }) => {
  const result = buildDiorama(data, false);
  const start = performance.now();
  result.boxes = indexMesh(result).boxes;
  result.ms += performance.now() - start;
  self.postMessage(result, [result.data.buffer, result.contact.buffer, result.boxes.buffer]);
};
