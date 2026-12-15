import { decodeStatics } from './static-block-codec.js';

self.onmessage = ({ data: { bytes, ranges } }) => {
  const view = new DataView(bytes);
  self.postMessage(ranges.map(([offset, size]) => decodeStatics(view, offset, size)));
};
