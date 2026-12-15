export interface SpritePath {
  readonly key: string;
  readonly fill: string;
  readonly d: string;
}

/** One path per color, one 1px-tall rect per horizontal run of that color. '.' is transparent. */
export const buildSpritePaths = (rows: readonly string[], fills: Readonly<Record<string, string>>): SpritePath[] => {
  const runs = new Map<string, string>();
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const key = row[x];
      let end = x + 1;
      while (end < row.length && row[end] === key) end++;
      if (key !== '.') runs.set(key, `${runs.get(key) ?? ''}M${x} ${y}h${end - x}v1h${x - end}z`);
      x = end;
    }
  });
  return [...runs].map(([key, d]) => ({ key, fill: fills[key], d }));
};
