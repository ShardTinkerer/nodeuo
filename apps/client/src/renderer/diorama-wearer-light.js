import { beardStyle, hairStyle } from './diorama-hair-styles.js';

const ramp = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// Short-range light loss in model space. It stays attached to the wearer
// through turns, and is evaluated before posing or storing a vertex.
export function wearerLight(m, cover) {
  const gear = m.gear ?? {};
  const hat = cover !== 'none';
  const cut = hairStyle(gear[11]);
  const fringe = !['none', 'horns', 'mohawk', 'receding'].includes(cut);
  const beard = beardStyle(gear[16]);
  const chin = !['none', 'horns', 'moustache'].includes(beard);
  const shoulders = gear[19] || gear[13] || gear[22];
  return (x, y, z) => {
    const side = Math.abs(x);
    if (y > 1.49) {
      if ((!hat && !fringe) || side > 0.124) return 1;
      const temple = ramp((side - 0.049) * 20);
      const rim = (hat ? 1.55 : 1.617) - temple * 0.054;
      return 1 - (hat ? 0.26 : 0.18) * ramp((y - rim) * 14);
    }
    if (side > 0.14) {
      if (!shoulders) return 1;
      return (
        1 - 0.16 * ramp((0.092 - Math.abs(y - 1.225)) * 13) * ramp((0.112 - Math.abs(side - 0.209)) * 14)
      );
    }
    const under = ramp((0.127 - side) * 16) * ramp((y - (chin ? 1.26 : 1.34)) * 10) * ramp((1.49 - y) * 22);
    return 1 - (0.19 + (chin ? 0.13 * ramp(z * 13) : 0)) * under;
  };
}
