type Box = { left: number; right: number; top: number; bottom: number; width: number; height: number };
export type TooltipSide = 'right' | 'left' | 'bottom' | 'top';
export function tooltipPosition(anchor: Box, tooltip: Pick<Box, 'width' | 'height'>, viewport: { width: number; height: number }, preferred: TooltipSide = 'right') {
  const gap = 10, edge = 8;
  const middleX = anchor.left + (anchor.width - tooltip.width) / 2;
  const middleY = anchor.top + (anchor.height - tooltip.height) / 2;
  const candidates = [
    { side: 'right', left: anchor.right + gap, top: middleY },
    { side: 'left', left: anchor.left - tooltip.width - gap, top: middleY },
    { side: 'bottom', left: middleX, top: anchor.bottom + gap },
    { side: 'top', left: middleX, top: anchor.top - tooltip.height - gap },
  ];
  const order = preferred === 'top' ? ['top', 'bottom', 'right', 'left'] : preferred === 'bottom' ? ['bottom', 'top', 'right', 'left'] : preferred === 'left' ? ['left', 'right', 'bottom', 'top'] : ['right', 'left', 'bottom', 'top'];
  candidates.sort((a, b) => order.indexOf(a.side) - order.indexOf(b.side));
  const fits = (position: typeof candidates[number]) => position.left >= edge && position.top >= edge && position.left + tooltip.width <= viewport.width - edge && position.top + tooltip.height <= viewport.height - edge;
  // A side can still fit after centering is clamped near the top/bottom edge.
  const clamped = candidates.map(position => ({ ...position,
    left: Math.max(edge, Math.min(position.left, viewport.width - tooltip.width - edge)),
    top: Math.max(edge, Math.min(position.top, viewport.height - tooltip.height - edge)),
  }));
  const chosen = clamped.find(position => fits(position) && (
    position.side === 'right' ? anchor.right + gap + tooltip.width <= viewport.width - edge :
    position.side === 'left' ? anchor.left - tooltip.width - gap >= edge :
    position.side === 'bottom' ? anchor.bottom + gap + tooltip.height <= viewport.height - edge : anchor.top - tooltip.height - gap >= edge
  )) || clamped[0];
  return chosen;
}
