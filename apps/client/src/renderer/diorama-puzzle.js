import { rig } from './diorama-craft.js';

// Only animate the art pairs used by the classic switch and raise-switch
// scripts. A visual change never predicts activation, carries a puzzle
// answer or sends a command to the server.
const brass = 0xb68b49,
  iron = 0x424547;
export function puzzleSwitch(g, o, leaves) {
  const id = o.id;
  const base =
    id === 0x108c || id === 0x108d
      ? 0x108c
      : id === 0x1090 || id === 0x1091
        ? 0x1090
        : id === 0x1093 || id === 0x1094
          ? 0x1093
          : 0;
  if (!base || (o.name && !/^(?:switch|lever)$/.test(o.name))) return false;
  const { x, y, z, serial } = o;
  const descriptor = {
    x,
    y,
    z,
    serial,
    id,
    base,
    name: o.name,
    mechanism: true,
    doorOpen: id !== base,
    color: o.color,
  };
  if (serial && leaves && leaves.length < 108 && x * x + z * z < 196) leaves.push(descriptor);
  else drawSwitch(g, descriptor, Number(descriptor.doorOpen));
  return true;
}

export function drawSwitch(g, d, f) {
  const wall = d.base === 0x1093;
  const near = d.x * d.x + d.z * d.z < 109;
  const yaw = d.base === 0x108c ? Math.PI * 0.5 : 0;
  const { link, block, oval } = rig(g, d.x, d.y + 0.011, d.z, yaw);
  const c = d.color ?? brass;
  const angle = (f - 0.5) * 1.417;
  const end = wall
    ? [0, 0.245 - 0.297 * Math.sin(angle), 0.164 + 0.211 * Math.cos(angle)]
    : [0, 0.13 + 0.346 * Math.cos(angle), 0.346 * Math.sin(angle)];
  const pin = wall ? [0, 0.245, 0.097] : [0, 0.127, 0];
  if (wall) {
    block(0, 0, 0, 0.329, 0.49, 0.108, iron, 16);
    if (near) block(0, 0.049, 0.043, 0.194, 0.39, 0.083, 0x6a4830, 3);
  } else {
    block(0, 0, 0, 0.325, 0.098, 0.46, iron, 16);
    if (near) block(0, 0.095, 0, 0.145, 0.019, 0.362, 0x312c29, 0);
  }
  if (near) {
    for (const s of [-1, 1]) {
      if (wall) block(s * 0.143, 0, 0.066, 0.044, 0.49, 0.065, c, 16);
      else block(s * 0.136, 0.082, 0, 0.043, 0.071, 0.413, c, 16);
    }
    link([-0.164, pin[1], pin[2]], [0.164, pin[1], pin[2]], 0.047, 0.047, iron, 16, 7);
  }
  link(pin, end, 0.043, 0.035, c, 16, near ? 7 : 4);
  if (near) oval(...end, 0.088, 0.071, 0.083, 0x993927, 15, 7);
  else block(end[0], end[1] - 0.055, end[2], 0.143, 0.113, 0.124, 0x993927, 15);
}
