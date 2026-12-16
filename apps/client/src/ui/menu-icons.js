/** Small vector pictograms share the menu's brass palette and work without
 * extracted game art. Coordinates are local to a twelve-pixel square. */
export function drawMenuIcon(g, kind) {
  const line = () => g.stroke({ color: 0xd1ad68, width: 1.2, cap: 'round', join: 'round' });
  const person = (x, y, r = 2) => {
    g.circle(x, y, r).fill(0xd1ad68);
    line(g.moveTo(x - r - 1, y + r + 4).quadraticCurveTo(x, y + r, x + r + 1, y + r + 4));
  };
  switch (kind) {
    case 'field':
      line(g.circle(6, 6, 5));
      g.poly([2, 10, 5, 5, 10, 2, 7, 7], true).fill(0x75dfbf); break;
    case 'folio':
      line(g.poly([2, 1, 10, 1, 11, 10, 2, 11, 1, 9], true));
      line(g.moveTo(4, 1).lineTo(4, 10));
      g.poly([7, 3, 9, 5, 7, 7, 5, 5], true).fill(0x75dfbf); break;
    case 'paperdoll': person(6, 3); break;
    case 'party': person(3, 3, 1.5); person(9, 3, 1.5); break;
    case 'journal':
      line(g.poly([1, 1, 5, 2, 6, 3, 7, 2, 11, 1, 11, 10, 7, 10, 6, 11, 5, 10, 1, 10], true));
      line(g.moveTo(6, 3).lineTo(6, 10)); break;
    case 'skills':
    case 'resources':
      g.rect(1, 7, 2, 4).rect(5, 4, 2, 7).rect(9, 1, 2, 10).fill(0xd1ad68); break;
    case 'status':
      g.poly([6, 11, 1, 6, 1, 3, 3, 1, 6, 3, 9, 1, 11, 3, 11, 6], true).fill(0xd1ad68); break;
    case 'minimap':
      line(g.poly([1, 2, 4, 1, 8, 3, 11, 2, 11, 10, 8, 11, 4, 9, 1, 10], true));
      line(g.moveTo(4, 1).lineTo(4, 9).moveTo(8, 3).lineTo(8, 11)); break;
    case 'worldmap':
      line(g.circle(6, 6, 5).ellipse(6, 6, 2, 5).moveTo(1, 6).lineTo(11, 6)); break;
    case 'options':
      line(g.moveTo(1, 3).lineTo(11, 3).moveTo(1, 9).lineTo(11, 9));
      g.circle(4, 3, 2).circle(8, 9, 2).fill(0xd1ad68); break;
    case 'chat':
      line(g.poly([1, 1, 11, 1, 11, 8, 6, 8, 3, 11, 3, 8, 1, 8], true)); break;
    case 'macros':
      g.poly([7, 0, 2, 7, 6, 7, 5, 12, 11, 5, 7, 5], true).fill(0xd1ad68); break;
    case 'logout':
      line(g.moveTo(5, 1).lineTo(1, 1).lineTo(1, 11).lineTo(5, 11)
        .moveTo(5, 6).lineTo(12, 6).moveTo(9, 3).lineTo(12, 6).lineTo(9, 9)); break;
  }
  return g;
}
