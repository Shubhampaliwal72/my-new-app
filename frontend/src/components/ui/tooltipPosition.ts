type Box = { left: number; right: number; top: number; bottom: number; width: number; height: number };
export function tooltipPosition(anchor: Box, tooltip: Pick<Box, 'width' | 'height'>, viewport: { width: number; height: number }) {
  const gap = 10, edge = 8;
  const middleX = anchor.left + (anchor.width - tooltip.width) / 2;
  const middleY = anchor.top + (anchor.height - tooltip.height) / 2;
  const candidates = [
    { side: 'right', left: anchor.right + gap, top: middleY },
    { side: 'left', left: anchor.left - tooltip.width - gap, top: middleY },
    { side: 'bottom', left: middleX, top: anchor.bottom + gap },
    { side: 'top', left: middleX, top: anchor.top - tooltip.height - gap },
  ];
  const fits = (position: typeof candidates[number]) => position.left >= edge && position.top >= edge && position.left + tooltip.width <= viewport.width - edge && position.top + tooltip.height <= viewport.height - edge;
  // A side can still fit after centering is clamped near the top/bottom edge.
  const clamped = candidates.map(position => ({ ...position,
    left: Math.max(edge, Math.min(position.left, viewport.width - tooltip.width - edge)),
    top: Math.max(edge, Math.min(position.top, viewport.height - tooltip.height - edge)),
  }));
  const chosen = clamped.find((position, index) => fits(position) && (
    index === 0 ? anchor.right + gap + tooltip.width <= viewport.width - edge :
    index === 1 ? anchor.left - tooltip.width - gap >= edge :
    index === 2 ? anchor.bottom + gap + tooltip.height <= viewport.height - edge : anchor.top - tooltip.height - gap >= edge
  )) || clamped[0];
  return chosen;
}
