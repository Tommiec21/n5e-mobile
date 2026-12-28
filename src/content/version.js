const parse = v => { const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-\w+\.(\d+))?$/.exec(v ?? ""); return m ? [m[1], m[2], m[3], m[4] ?? Infinity].map(Number) : [-1, 0, 0, 0]; };
/** Order two System versions: 0.9.2-alpha.1 < 0.117.1-alpha.1 < 0.117.1. */
export function compareVersions(a, b) {
  const x = parse(a), y = parse(b);
  for ( let i = 0; i < 4; i++ ) if ( x[i] !== y[i] ) return x[i] < y[i] ? -1 : 1;
  return 0;
}
