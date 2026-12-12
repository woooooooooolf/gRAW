import type { CSSProperties } from "react";
import type { CfaPattern, PixelValues } from "../types";

type Channel = keyof PixelValues;
const labels: Record<Channel, string> = { mono: "M", r: "R", gr: "Gr", gb: "Gb", b: "B" };

function tile(rows: Channel[][], blockSize = 1) {
  // Grid coordinates are the identity of each CFA sample, including repeated Quad cells.
  const columns = rows[0].length * blockSize;
  const cells = Array.from({ length: rows.length * blockSize * columns }, (_, index) => {
    const x = index % columns;
    const y = Math.floor(index / columns);
    const channel = rows[Math.floor(y / blockSize)][Math.floor(x / blockSize)];
    return { position: `${x},${y}`, channel };
  });
  return { columns, cells };
}

const rggb: Channel[][] = [
  ["r", "gr"],
  ["gb", "b"],
];
const grbg: Channel[][] = [
  ["gr", "r"],
  ["b", "gb"],
];
const gbrg: Channel[][] = [
  ["gb", "b"],
  ["r", "gr"],
];
const bggr: Channel[][] = [
  ["b", "gb"],
  ["gr", "r"],
];
const matrices = {
  mono: tile([["mono"]]),
  rggb: tile(rggb),
  grbg: tile(grbg),
  gbrg: tile(gbrg),
  bggr: tile(bggr),
  quadRggb: tile(rggb, 2),
  quadGrbg: tile(grbg, 2),
  quadGbrg: tile(gbrg, 2),
  quadBggr: tile(bggr, 2),
} satisfies Record<CfaPattern, ReturnType<typeof tile>>;

export function CfaPreview({
  pattern,
  values,
  maxValue,
}: {
  pattern: CfaPattern;
  values: PixelValues;
  maxValue: number;
}) {
  const { columns, cells } = matrices[pattern];
  return (
    <div className="cfa-preview" role="img" aria-label={pattern}>
      <div className="cfa-grid" style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}>
        {cells.map(({ channel, position }) => (
          <div
            className={`cfa-cell channel-${labels[channel].toLowerCase()}`}
            key={position}
            style={
              {
                "--channel-intensity": Math.max(0.2, Math.min(1, values[channel] / maxValue)),
              } as CSSProperties
            }
          >
            {labels[channel]}
          </div>
        ))}
      </div>
      <span className="cfa-origin">0,0</span>
    </div>
  );
}
