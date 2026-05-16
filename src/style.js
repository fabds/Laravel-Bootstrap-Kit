const codes = {
  reset: 0,
  bold: 1,
  dim: 2,
  red: 31,
  green: 32,
  yellow: 33,
  blue: 34,
  magenta: 35,
  cyan: 36,
  white: 37,
  muted: 90
};

export const supportsColor = (() => {
  if (process.env.NO_COLOR) return false;
  if (process.env.FORCE_COLOR) return true;
  return Boolean(process.stdout.isTTY);
})();

export function color(value, name) {
  if (!supportsColor || !codes[name]) return String(value);
  return `[${codes[name]}m${value}[0m`;
}

export const symbol = supportsColor
  ? { check: "✔", cross: "✖", arrow: "→", bullet: "•", info: "ℹ" }
  : { check: "OK", cross: "X", arrow: "->", bullet: "*", info: "i" };
