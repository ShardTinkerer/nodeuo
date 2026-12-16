import { createSceneryBuilder } from './diorama-mesh.js';

const build = createSceneryBuilder();
self.onmessage = ({ data }) => {
  const result = build(data);
  self.postMessage(result, [
    result.data.buffer,
    ...(result.serials ? [result.serials.buffer] : []),
    result.contact.buffer,
    result.boxes.buffer,
    result.field.buffer,
    result.air.field.buffer,
    result.air.instances.buffer,
    ...(result.shade ? [result.shade.buffer] : []),
  ]);
};
