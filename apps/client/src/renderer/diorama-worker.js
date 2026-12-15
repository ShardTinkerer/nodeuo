import { buildDiorama } from './diorama-mesh.js';
import { indexMesh } from './diorama-index.js';
import { groupScenery } from './diorama-visibility.js';

self.onmessage = ({ data }) => {
  const result = buildDiorama(data, false);
  const start = performance.now();
  groupScenery(result);
  result.boxes = indexMesh(result).boxes;
  result.ms += performance.now() - start;
  self.postMessage(result, [
    result.data.buffer,
    ...(result.serials ? [result.serials.buffer] : []),
    result.contact.buffer,
    result.boxes.buffer,
    result.field.buffer,
    ...(result.shade ? [result.shade.buffer] : []),
  ]);
};
